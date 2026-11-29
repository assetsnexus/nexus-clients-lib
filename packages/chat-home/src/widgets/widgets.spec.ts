import { describe, expect, it } from 'vitest';
import { runHomeWidget } from '../cache.js';
import { HomeCommandError } from '../command.js';
import type { HomeCache, HomeIdentity, HomeWidgetContext } from '../contracts.js';
import { notificationsWidget } from './notifications.js';
import { appsWidget } from './apps.js';
import { workWidget } from './work.js';
import { recentFilesWidget } from './recent-files.js';
import { actionInboxWidget } from './action-inbox.js';

type Routes = Record<string, (payload?: Record<string, unknown>) => unknown>;

class MemoryHomeCache implements HomeCache {
  readonly map = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }
}

function ctx(routes: Routes, identity?: Partial<HomeIdentity>): HomeWidgetContext {
  return {
    command: {
      async send(command: string, payload?: Record<string, unknown>) {
        const route = routes[command];
        if (!route) throw new Error(`unexpected command ${command}`);
        return route(payload);
      },
    },
    cache: new MemoryHomeCache(),
    identity: { key: 'u1:o1', userId: 'u1', orgId: 'o1', ...identity },
    now: () => 1,
  };
}

const ok = (responseObject: unknown) => ({
  responseCode: 200,
  responseObject,
});

describe('notifications widget', () => {
  it('maps unread notifications and drops malformed rows', async () => {
    const out = await runHomeWidget(
      notificationsWidget,
      ctx({
        'anx.notification.list': () =>
          ok({
            notifications: [
              {
                _id: 'n1',
                title: 'Lead replied',
                body: 'Hello',
                createdAt: '2026-01-02T03:04:05.000Z',
                oauthClientId: 'app1',
                data: { deepLink: '/b2b/crm/leads/1' },
              },
              { title: 'no id' },
            ],
            total: 2,
          }),
      }),
    );
    expect(out.status).toBe('ok');
    expect(out.data).toHaveLength(1);
    expect(out.data?.[0]).toMatchObject({
      id: 'n1',
      title: 'Lead replied',
      read: false,
      appId: 'app1',
      deepLink: '/b2b/crm/leads/1',
    });
  });

  it('reports empty when nothing is unread', async () => {
    const out = await runHomeWidget(
      notificationsWidget,
      ctx({ 'anx.notification.list': () => ok({ notifications: [] }) }),
    );
    expect(out.status).toBe('empty');
  });
});

describe('apps widget', () => {
  it('joins installed app grants with app agents from both agent rails', async () => {
    const out = await runHomeWidget(
      appsWidget,
      ctx({
        'anx.oauth2.grants.list': () =>
          ok({
            items: [
              {
                clientId: 'app1',
                clientName: 'Xcamp',
                clientLogoFileRef: '/public-files/app1.png',
                clientHomepageUrl: 'https://xcamp.example',
                clientTagline: 'Partner app',
              },
              { clientId: 'app2', clientName: 'Other' },
            ],
          }),
        'anx.ai-agents.virtual-employees.list': () => [
          { _id: 've1', employeeId: 'emp1', name: 'Rune', oauthClientId: 'app1' },
          { _id: 've2', employeeId: 'emp2', name: 'Unrelated' },
        ],
        'anx.ai-agents.virtual-employees.list-public': () => [
          { _id: 've1', employeeId: 'emp1', name: 'Rune', oauthClientId: 'app1' },
          { _id: 've3', employeeId: 'emp3', name: 'Global', oauthClientId: 'app1' },
        ],
        'anx.ai-agents.app-installs.list': () =>
          ok({
            installs: [
              { oauthClientId: 'app1', enabled: true, target: { kind: 've', veId: 've1' } },
            ],
          }),
      }),
    );
    expect(out.status).toBe('ok');
    expect(out.partial).toBe(false);
    expect(out.data?.map((app) => app.clientId)).toEqual(['app1', 'app2']);
    expect(out.data?.[0].agents.map((a) => a.name)).toEqual(['Rune', 'Global']);
    expect(out.data?.[0].installedOnAgentIds).toEqual(['ve1']);
    expect(out.data?.[0]).toMatchObject({
      name: 'Xcamp',
      logoUrl: '/public-files/app1.png',
      homepageUrl: 'https://xcamp.example',
    });
  });

  it('degrades to partial when one agent rail fails', async () => {
    const out = await runHomeWidget(
      appsWidget,
      ctx({
        'anx.oauth2.grants.list': () => ok({ items: [{ clientId: 'app1', clientName: 'A' }] }),
        'anx.ai-agents.virtual-employees.list': () => [
          { _id: 've1', employeeId: 'emp1', name: 'Agent', oauthClientId: 'app1' },
        ],
        'anx.ai-agents.virtual-employees.list-public': () => {
          throw new Error('nope');
        },
        'anx.ai-agents.app-installs.list': () => ok({ installs: [] }),
      }),
    );
    expect(out.status).toBe('ok');
    expect(out.partial).toBe(true);
  });

  it('surfaces a permission gap when the grants rail is denied', async () => {
    const out = await runHomeWidget(
      appsWidget,
      ctx({
        'anx.oauth2.grants.list': () => {
          throw new HomeCommandError({ message: 'Forbidden', status: 403 });
        },
      }),
    );
    expect(out.status).toBe('permission');
    expect(out.gap?.kind).toBe('org_access');
  });
});

describe('work widget', () => {
  it('lists tasks for an org', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx({
        'anx.tasks.list': () =>
          ok({ items: [{ id: 't1', title: 'Follow up', status: 'todo', dueDate: '2026-02-01' }] }),
      }),
      { variant: 'tasks' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ id: 't1', kind: 'task', title: 'Follow up', status: 'todo' });
  });

  it('asks for org context instead of erroring without an org', async () => {
    const out = await runHomeWidget(workWidget, ctx({}, { orgId: undefined }), {
      variant: 'tasks',
    });
    expect(out.status).toBe('permission');
    expect(out.gap?.kind).toBe('org_access');
  });

  it('lists notes without an org', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx(
        { 'anx.notes.list': () => ok({ items: [{ id: 'n1', title: 'Idea', body: 'A note body' }] }) },
        { orgId: undefined },
      ),
      { variant: 'notes' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ id: 'n1', kind: 'note', subtitle: 'A note body' });
  });

  it('lists recent CRM interactions', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx({
        'anx.crm.interaction.recent': () =>
          ok({
            items: [
              {
                id: 'i1',
                leadTitle: 'Acme',
                subject: 'Re: intro',
                content: 'Sounds good',
                createdAt: '2026-03-01T00:00:00.000Z',
              },
            ],
          }),
      }),
      { variant: 'crm' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ id: 'i1', kind: 'crm', title: 'Re: intro', subtitle: 'Acme' });
  });
});

describe('recent files widget', () => {
  it('maps file records and builds the open path', async () => {
    const out = await runHomeWidget(
      recentFilesWidget,
      ctx({
        'anx.file.list': () =>
          ok({
            items: [
              {
                _id: 'f1',
                originalName: 'report.pdf',
                workspaceId: 'w1',
                contentType: 'application/pdf',
                sizeBytes: 2048,
                updatedAt: '2026-04-01T00:00:00.000Z',
              },
            ],
          }),
      }),
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({
      id: 'f1',
      name: 'report.pdf',
      openPath: 'bfstorage://w1/f1',
      sizeBytes: 2048,
    });
  });
});

describe('action inbox widget', () => {
  it('maps pending actions', async () => {
    const out = await runHomeWidget(
      actionInboxWidget,
      ctx({
        'anx.action-inbox.list': () =>
          ok({
            items: [
              {
                source: 'accounting.proof_required',
                itemId: 'p1',
                title: 'Upload proof',
                urgency: 'high',
                actions: ['open'],
              },
            ],
          }),
      }),
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({
      id: 'p1',
      source: 'accounting.proof_required',
      title: 'Upload proof',
      urgency: 'high',
      actions: ['open'],
    });
  });
});
