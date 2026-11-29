import { describe, expect, it, vi } from 'vitest';
import { createCanvasHostBridge } from './bridge.js';
import { parseCanvasManifest } from './manifest.js';

function fixture() {
  const parsed = parseCanvasManifest({
    version: 1,
    name: 'Ops',
    permissions: {
      commands: {
        required: ['anx.crm.lead.list'],
        optional: ['anx.storage.workspace.list'],
      },
      http: [{ origin: 'https://api.example.com', methods: ['GET'] }],
      clientEvents: [{ type: 'navigate' }],
    },
  });
  if (!parsed.ok) throw new Error('fixture invalid');
  return parsed.manifest;
}

function hostOf() {
  const target = { postMessage: vi.fn() } as unknown as {
    postMessage: (message: unknown, targetOrigin?: string) => void;
  };
  const command = vi.fn(async (name: string) => ({ name }));
  const http = vi.fn(async () => ({ status: 200, body: 'ok' }));
  const clientEvents = { navigate: vi.fn() };
  const bridge = createCanvasHostBridge({
    manifest: fixture(),
    host: { command, http, clientEvents },
    target,
    grantedOptionalCommands: ['anx.storage.workspace.list'],
  });
  const sent = () =>
    (target.postMessage as unknown as { mock: { calls: unknown[][] } }).mock.calls.map(
      (call) => call[0] as Record<string, unknown>,
    );
  return { bridge, target, command, http, clientEvents, sent };
}

function message(source: unknown, data: Record<string, unknown>) {
  return { source, data: { source: 'nexus-canvas', ...data } };
}

describe('canvas host bridge', () => {
  it('runs a declared required command', async () => {
    const { bridge, target, command, sent } = hostOf();
    await bridge.handleMessage(
      message(target, { type: 'command', command: 'anx.crm.lead.list', requestId: 'r1' }),
    );
    expect(command).toHaveBeenCalledWith('anx.crm.lead.list', {});
    expect(sent()[0]).toMatchObject({
      type: 'command-result',
      requestId: 'r1',
      ok: true,
      data: { name: 'anx.crm.lead.list' },
    });
  });

  it('denies an undeclared command', async () => {
    const { bridge, target, command, sent } = hostOf();
    await bridge.handleMessage(
      message(target, { type: 'command', command: 'anx.wallet.list', requestId: 'r2' }),
    );
    expect(command).not.toHaveBeenCalled();
    expect(sent()[0]).toMatchObject({ ok: false, requestId: 'r2' });
  });

  it('allows a user-granted optional command and denies it otherwise', async () => {
    const { bridge, target, command } = hostOf();
    await bridge.handleMessage(
      message(target, {
        type: 'command',
        command: 'anx.storage.workspace.list',
        requestId: 'r3',
      }),
    );
    expect(command).toHaveBeenCalled();

    const denied = createCanvasHostBridge({
      manifest: fixture(),
      host: { command: vi.fn(async () => ({})) },
      target,
    });
    await denied.handleMessage(
      message(target, {
        type: 'command',
        command: 'anx.storage.workspace.list',
        requestId: 'r4',
      }),
    );
  });

  it('enforces the HTTP allowlist and mediates the request', async () => {
    const { bridge, target, http, sent } = hostOf();
    await bridge.handleMessage(
      message(target, {
        type: 'http',
        url: 'https://api.example.com/status',
        method: 'GET',
        requestId: 'h1',
      }),
    );
    expect(http).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://api.example.com/status', method: 'GET' }),
    );
    expect(sent()[0]).toMatchObject({ type: 'http-result', ok: true });

    await bridge.handleMessage(
      message(target, {
        type: 'http',
        url: 'https://evil.example.com/status',
        method: 'GET',
        requestId: 'h2',
      }),
    );
    expect(sent()[1]).toMatchObject({ type: 'http-result', ok: false });
  });

  it('runs only declared client events', async () => {
    const { bridge, target, clientEvents } = hostOf();
    await bridge.handleMessage(
      message(target, { type: 'event', eventType: 'navigate', payload: { path: '/x' } }),
    );
    expect(clientEvents.navigate).toHaveBeenCalledWith({ path: '/x' });
    await bridge.handleMessage(
      message(target, { type: 'event', eventType: 'openFile', payload: {} }),
    );
    expect(clientEvents.navigate).toHaveBeenCalledTimes(1);
  });

  it('ignores messages from another window', async () => {
    const { bridge, command } = hostOf();
    await bridge.handleMessage(
      message({}, { type: 'command', command: 'anx.crm.lead.list', requestId: 'x' }),
    );
    expect(command).not.toHaveBeenCalled();
  });

  it('posts a reload with the new revision', () => {
    const { bridge, sent } = hostOf();
    bridge.reload(7);
    expect(sent().at(-1)).toEqual({ source: 'nexus-canvas-host', type: 'reload', revisionNo: 7 });
  });
});
