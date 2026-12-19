import { describe, expect, it, vi } from 'vitest';
import { createDataRail, createSignalReceiver } from './data-rail.js';
import { createMockCall, fixtureObjectList } from '../testing/index.js';

const rail = createDataRail({
  packageName: '@acme/work',
  objects: [
    {
      slug: 'generic:task',
      label: 'Task',
      direction: 'both',
      handling: 'store',
      fields: {
        title: 'title',
        body: 'body_markdown',
        due: 'end_date',
        blockedBy: { ref: 'generic:task', field: 'blocked_by_ids', many: true },
        project: { ref: 'generic:project', field: 'project_id' },
      },
      operations: { list: { toolset: 'acme-objects', op: 'listTasks' } },
    },
    {
      slug: 'generic:note',
      label: 'Note',
      direction: 'in',
      handling: 'index',
      fields: { title: 'title', body: 'body_markdown' },
    },
  ],
  signals: { emits: [{ slug: 'work.task.changed' }], consumes: [{ slug: 'work.note.changed' }] },
});

describe('createDataRail — manifest', () => {
  it('derives objectTypes and splits signals into emits/consumes', () => {
    const m = rail.buildManifest();
    expect(m.packageName).toBe('@acme/work');
    expect(m.objectTypes.map((o) => o.slug)).toEqual(['generic:task', 'generic:note']);
    expect(m.objectTypes[0]).toMatchObject({ direction: 'both', handling: 'store' });
    expect(m.objectTypes[0].fields?.blockedBy).toEqual({ ref: 'generic:task', field: 'blocked_by_ids', many: true });
    expect(m.signals.emits.map((s) => s.slug)).toEqual(['work.task.changed']);
    expect(m.signals.consumes.map((s) => s.slug)).toEqual(['work.note.changed']);
  });

  it('hashes the manifest deterministically', async () => {
    const a = await rail.manifestHash();
    const b = await rail.manifestHash();
    expect(a).toBe(b);
    expect(a).toMatch(/^sha256:/);
  });
});

describe('createDataRail — mapping', () => {
  it('maps native -> Nexus, including refs', async () => {
    const out = await rail.toNexus('generic:task', {
      id: 't1',
      title: 'Ship it',
      body_markdown: 'body',
      end_date: '2026-01-01',
      blocked_by_ids: ['t2'],
      project_id: 'p1',
    });
    expect(out).toMatchObject({ title: 'Ship it', body: 'body', due: '2026-01-01' });
    expect(out.refs).toEqual({
      blockedBy: [{ ref: 'generic:task', id: 't2' }],
      project: { ref: 'generic:project', id: 'p1' },
    });
  });

  it('maps Nexus -> native, including refs', () => {
    const out = rail.fromNexus('generic:task', {
      id: 't1',
      title: 'Ship it',
      body: 'body',
      due: '2026-01-01',
      refs: { blockedBy: [{ ref: 'generic:task', id: 't2' }], project: { ref: 'generic:project', id: 'p1' } },
    });
    expect(out).toMatchObject({ id: 't1', title: 'Ship it', body_markdown: 'body', end_date: '2026-01-01' });
    expect(out.blocked_by_ids).toEqual(['t2']);
    expect(out.project_id).toBe('p1');
  });

  it('round-trips without losing a mapped field', async () => {
    const native = { id: 't1', title: 'A', body_markdown: 'B', end_date: 'D', blocked_by_ids: ['x'], project_id: 'p' };
    const nexus = await rail.toNexus('generic:task', native);
    const back = rail.fromNexus('generic:task', nexus);
    expect(back).toMatchObject({ id: 't1', title: 'A', body_markdown: 'B', end_date: 'D', blocked_by_ids: ['x'], project_id: 'p' });
  });

  it('runs a field adapter with the ingestion context (billTo)', async () => {
    const adapter = vi.fn(async (ctx: any, value: unknown) => `${ctx.billTo.orgId}:${value}`);
    const r = createDataRail({
      packageName: '@acme/work',
      objects: [{ slug: 'generic:note', label: 'Note', direction: 'in', fields: { body: adapter as any } }],
    });
    const out = await r.toNexus('generic:note', { id: 'n1', body: 'raw' }, { billTo: { orgId: 'org-1' } });
    expect(out.body).toBe('org-1:raw');
    expect(adapter).toHaveBeenCalledOnce();
  });

  it('records an unmapped field as an explicit drop (not silent)', async () => {
    const logger = { debug: vi.fn() };
    const r2 = createDataRail(
      { packageName: '@acme/work', objects: [{ slug: 'generic:note', label: 'Note', direction: 'in', fields: { title: 'title' } }], debug: true },
      logger,
    );
    await r2.toNexus('generic:note', { id: 'n1', title: 'T', secret_extra: 'x' });
    expect(r2.debugStats().unmapped_field).toBe(1);
    expect(logger.debug).toHaveBeenCalledOnce();
    expect(logger.debug.mock.calls[0][1]).toMatchObject({ field: 'secret_extra', reason: 'unmapped_field' });
  });

  it('does not log when debug is off', async () => {
    const logger = { debug: vi.fn() };
    const r = createDataRail(
      { packageName: '@acme/work', objects: [{ slug: 'generic:note', label: 'Note', direction: 'in', fields: { title: 'title' } }], debug: false },
      logger,
    );
    await r.toNexus('generic:note', { id: 'n1', title: 'T', extra: 'x' });
    expect(r.debugStats().unmapped_field).toBe(1);
    expect(logger.debug).not.toHaveBeenCalled();
  });
});

describe('createDataRail — refs and transport', () => {
  it('resolves refs through the object rail and degrades on failure', async () => {
    const call = vi.fn(async ({ payload }: any) => {
      if (payload.id === 'missing') throw new Error('nope');
      return { object: { id: payload.id, providerId: 'acme' } };
    });
    const out = await rail.resolveRefs(
      [{ ref: 'generic:task', id: 't1' }, { ref: 'generic:task', id: 'missing' }],
      { call },
    );
    expect(out['generic:task:t1']).toMatchObject({ resolved: true, origin: { kind: 'app', packageName: 'acme' } });
    expect(out['generic:task:missing']).toMatchObject({ resolved: false, reason: 'fetch_failed' });
    expect(rail.debugStats().fetch_failed).toBe(1);
  });

  it('pushChange sends a signal, never a payload', async () => {
    const call = vi.fn(async () => ({}));
    await rail.pushChange({ type: 'generic:task', id: 't1', action: 'update' }, { call });
    expect(call).toHaveBeenCalledWith({ command: 'anx.objects.signal', payload: { type: 'generic:task', id: 't1', action: 'update' } });
  });

  it('query reads the object rail', async () => {
    const call = vi.fn(async () => ({ items: [{ id: 't1' }], gaps: [] }));
    const out = await rail.query({ type: 'generic:task' }, { call });
    expect(out.items).toEqual([{ id: 't1' }]);
  });
});


describe('createSignalReceiver', () => {
  const secret = 'whsec';
  const body = JSON.stringify({ eventId: 'e1', event: 'work.task.changed', data: { id: 't1' } });

  async function sign(ts: number, raw: string, s: string): Promise<string> {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(s), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${ts}.${raw}`));
    return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  it('verifies the signature, runs the handler once, then dedupes', async () => {
    const ts = 1700000000;
    const v1 = await sign(ts, body, secret);
    const handler = vi.fn(async (_e: unknown) => {});
    const receiver = createSignalReceiver({ secrets: [secret], handler });
    const headers = {
      'X-Nexus-Signature': `t=${ts},v1=${v1}`,
      'X-Nexus-Event-Id': 'e1',
      'X-Nexus-Event': 'work.task.changed',
    };
    expect((await receiver.receive({ headers, body })).ok).toBe(true);
    expect(handler).toHaveBeenCalledOnce();
    expect(handler.mock.calls[0][0]).toMatchObject({ eventId: 'e1', event: 'work.task.changed', data: { id: 't1' } });
    expect(await receiver.receive({ headers, body })).toMatchObject({ ok: true, reason: 'duplicate' });
    expect(handler).toHaveBeenCalledOnce();
  });

  it('rejects a bad signature', async () => {
    const receiver = createSignalReceiver({ secrets: [secret], handler: vi.fn(async () => {}) });
    const headers = { 'X-Nexus-Signature': 't=1,v1=deadbeef', 'X-Nexus-Event-Id': 'e1', 'X-Nexus-Event': 'x' };
    expect(await receiver.receive({ headers, body })).toMatchObject({ ok: false, reason: 'invalid_signature' });
  });

  it('accepts a previous secret in rotation', async () => {
    const ts = 1700000001;
    const v1 = await sign(ts, body, 'old-secret');
    const handler = vi.fn(async () => {});
    const receiver = createSignalReceiver({ secrets: [secret, 'old-secret'], handler });
    const headers = { 'X-Nexus-Signature': `t=${ts},v1=${v1}`, 'X-Nexus-Event-Id': 'e2', 'X-Nexus-Event': 'x' };
    expect((await receiver.receive({ headers, body })).ok).toBe(true);
    expect(handler).toHaveBeenCalledOnce();
  });
});


describe('createDataRail — view and read-only', () => {
  it('isReadOnly is true without create/update operations', () => {
    expect(rail.isReadOnly('generic:task')).toBe(true);
    expect(rail.isReadOnly('unknown:type')).toBe(true);
  });

  it('isReadOnly is false when create/update are declared', () => {
    const r = createDataRail({
      packageName: '@acme/work',
      objects: [
        { slug: 'generic:task', label: 'Task', direction: 'both', operations: { update: { toolset: 'x', op: 'updateTask' } } },
      ],
    });
    expect(r.isReadOnly('generic:task')).toBe(false);
  });

  it('viewUrl joins the base URL and replaces {id}', () => {
    const r = createDataRail({
      packageName: '@acme/work',
      objects: [{ slug: 'generic:task', label: 'Task', direction: 'both', view: { path: '/notes?open={id}' } }],
    });
    expect(r.viewUrl('generic:task', 't1', 'https://app.example')).toBe('https://app.example/notes?open=t1');
    expect(r.viewUrl('generic:task', 't1')).toBe('/notes?open=t1');
    expect(r.viewUrl('generic:note', 'n1')).toBeNull();
  });
});


describe('createDataRail — E2E mapping (Nexus task -> app model)', () => {
  const appRail = createDataRail({
    packageName: '@xchange/xcamp',
    objects: [
      {
        slug: 'generic:task',
        label: 'Task',
        direction: 'both',
        handling: 'store',
        fields: {
          title: 'title',
          body: 'body_markdown',
          status: 'status',
          due: 'end_date',
          blockedBy: { ref: 'generic:task', field: 'blocked_by_ids', many: true },
          project: { ref: 'generic:project', field: 'project_id' },
        },
        view: { path: '/notes?open={id}' },
      },
    ],
  });

  it('maps a Nexus-owned task into the app model with no field loss', () => {
    const nexusTask = {
      id: 't1',
      title: 'Nexus task',
      body: 'body',
      status: 'open',
      due: '2026-01-01',
      refs: {
        blockedBy: [{ ref: 'generic:task', id: 't2' }],
        project: { ref: 'generic:project', id: 'p1' },
      },
      providerId: 'native',
      origin: { kind: 'nexus' },
    };
    const mapped = appRail.fromNexus('generic:task', nexusTask);
    expect(mapped).toMatchObject({
      id: 't1',
      title: 'Nexus task',
      body_markdown: 'body',
      status: 'open',
      end_date: '2026-01-01',
      blocked_by_ids: ['t2'],
      project_id: 'p1',
    });
  });

  it('is read-only and exposes a view URL for an out-only provider', () => {
    expect(appRail.isReadOnly('generic:task')).toBe(true);
    expect(appRail.viewUrl('generic:task', 't1', 'https://app.example')).toBe('https://app.example/notes?open=t1');
  });
});


describe('createDataRail — E2E with the Nexus mock', () => {
  it('merges a Nexus task and an app task via the mock rail', async () => {
    const call = createMockCall({
      'anx.objects.list': async () =>
        fixtureObjectList([
          { id: 't1', title: 'Nexus task', providerId: 'native:tasks', origin: { kind: 'nexus' }, body: 'b', status: 'open' },
          { id: 't2', title: 'App task', providerId: 'acme', origin: { kind: 'app', packageName: 'acme' } },
        ]),
    });
    const out = await rail.query({ type: 'generic:task' }, { call });
    expect(out.items.map((r) => r.id)).toEqual(['t1', 't2']);
    expect(out.items[0].origin).toEqual({ kind: 'nexus' });
    expect(out.items[1].origin).toEqual({ kind: 'app', packageName: 'acme' });
  });
});
