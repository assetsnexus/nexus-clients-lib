import { describe, expect, it } from 'vitest';
import {
  AI_DISCLOSURE_REQUIRED,
  assertAiDisclosureAlwaysOn,
  createNexusChat,
  DEFAULT_I18N,
  DEFAULT_FEATURES,
  mergePageToolSources,
  selectClientToolHandler,
} from './index.js';

describe('chat-core', () => {
  it('keeps AI disclosure required', () => {
    expect(AI_DISCLOSURE_REQUIRED).toBe(true);
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: { text: 'hi' } }) },
      features: { contacts: false, groups: false },
    });
    assertAiDisclosureAlwaysOn(chat.getState());
    expect(chat.getState().aiDisclosureVisible).toBe(true);
  });

  it('maps deliveryMode steer/interrupt to the wire `steer` flag, and omits it otherwise', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { text: 'ok', conversationId: 'c1' } };
          }
          return { ok: true, data: {} };
        },
      },
      features: { contacts: false, groups: false },
    });
    const payloads = () =>
      sent
        .filter((e) => e.command === 'anx.communicate.message.send')
        .map((e) => e.payload ?? {});

    await chat.sendMessage('steer please', { conversationId: 'c1', deliveryMode: 'steer' });
    await chat.sendMessage('interrupt please', { conversationId: 'c1', deliveryMode: 'interrupt' });
    await chat.sendMessage('just queue', { conversationId: 'c1', deliveryMode: 'queue' });
    await chat.sendMessage('default', { conversationId: 'c1' });

    const [steer, interrupt, queued, plain] = payloads();
    expect(steer.steer).toBe(true);
    expect(interrupt.steer).toBe(true);
    // Queue / absent must NOT set the flag: a false positive would cancel a live
    // turn the user only wanted to queue behind.
    expect(queued.steer).toBeUndefined();
    expect(plain.steer).toBeUndefined();
  });

  it('sends registerTool descriptors as browserFunctionCalls; explicit schemas win', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { text: 'ok', conversationId: 'c1' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    chat.registerTool(
      {
        name: 'app.inventory.reserve',
        description: 'Reserve stock',
        parameters: { type: 'object', properties: { sku: { type: 'string' } }, required: ['sku'] },
      },
      async () => ({ reserved: true }),
    );
    chat.registerTool({ name: 'app.cart.get' }, () => ({ items: [] }));
    await chat.sendMessage('reserve', {
      conversationId: 'c1',
      browserFunctionCalls: [
        { name: 'app.cart.get', description: 'Explicit cart', parameters: { type: 'object' } },
      ],
    });
    const calls = sent.find((e) => e.command === 'anx.communicate.message.send')?.payload
      ?.browserFunctionCalls as Array<{ name: string; description: string }>;
    expect(calls.map((c) => c.name)).toEqual(['app.cart.get', 'app.inventory.reserve']);
    expect(calls[0].description).toBe('Explicit cart');
    expect(calls[1]).toMatchObject({
      description: 'Reserve stock',
      parameters: { type: 'object', required: ['sku'] },
    });
  });

  it('registers `tools` at create time and merges `pageTools.schemas()` on send', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { text: 'ok', conversationId: 'c1' } };
          }
          return { ok: true, data: {} };
        },
      },
      tools: [
        {
          descriptor: { name: 'app.inventory.reserve', description: 'Reserve stock' },
          handler: () => ({ reserved: true }),
        },
      ],
      pageTools: {
        schemas: () => [
          { name: 'anx.page.outline', description: 'Landmarks' },
          { name: 'page.cluster.focus_asset', description: 'Focus an asset' },
        ],
        canExecute: (name) => name === 'anx.page.outline',
        execute: () => ({ ok: true }),
        pointer: () => ({ path: '/clusters/editor', prompt: 'Cluster editor' }),
      },
    });

    await chat.sendMessage('what is on this page', { conversationId: 'c1' });
    const payload = sent.find((e) => e.command === 'anx.communicate.message.send')?.payload;
    const names = (payload?.browserFunctionCalls as Array<{ name: string }>).map((c) => c.name);
    expect(names).toEqual(['app.inventory.reserve', 'anx.page.outline', 'page.cluster.focus_asset']);
    // Page pointer flows into path + injected prompt when the caller did not set them.
    expect(payload?.currentPagePath).toBe('/clusters/editor');
    expect(payload?.injectedSystemPrompts).toEqual(['Cluster editor']);
  });

  it('resolves a page tool for a name learned mid-turn, then falls through for unknown', async () => {
    const executed: Array<{ name: string; args: Record<string, unknown>; conversationId?: string | null }> = [];
    const pageTools = {
      schemas: () => [{ name: 'anx.page.navigate', description: 'Navigate' }],
      // Extra function schemas from anx.page.understand land here.
      canExecute: (name: string) => name === 'page.cluster.focus_asset',
      execute: (
        name: string,
        args: Record<string, unknown>,
        context: { conversationId?: string | null },
      ) => {
        executed.push({ name, args, conversationId: context?.conversationId });
        return { ok: true, focused: true };
      },
    };
    const handler = selectClientToolHandler('page.cluster.focus_asset', new Map(), pageTools);
    expect(handler).toBeTypeOf('function');
    await handler!({ assetId: 'a1' }, { conversationId: 'c1' });
    expect(executed).toEqual([
      { name: 'page.cluster.focus_asset', args: { assetId: 'a1' }, conversationId: 'c1' },
    ]);
    // A registered tool wins on name; anything else has no handler.
    const registered = new Map([
      ['app.cart.get', { descriptor: { name: 'app.cart.get' }, handler: () => ({ items: [] }) }],
    ]);
    expect(selectClientToolHandler('app.cart.get', registered, pageTools)).toBeTypeOf('function');
    expect(selectClientToolHandler('nope', registered, pageTools)).toBeUndefined();
    // A wire-form name resolves to the same registered (dotted) tool: the
    // `client_tool_request` names a discoverable tool with underscores, and an
    // exact map lookup silently missed it, so the handler never ran.
    expect(selectClientToolHandler('app_cart_get', registered, pageTools)).toBeTypeOf('function');
  });

  it('exposes setPageTools so a host can swap the open screen', () => {
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: {} }) },
    });
    expect(typeof chat.setPageTools).toBe('function');
    chat.setPageTools({
      schemas: () => [{ name: 'anx.page.search', description: 'Search pages' }],
      canExecute: () => true,
      execute: () => ({ ok: true }),
    });
    chat.setPageTools(null);
  });

  it('merges page-tool sources: earlier wins on name, dispatch and hooks fan out', async () => {
    const calls: string[] = [];
    const host = {
      schemas: () => [
        { name: 'anx.page.navigate', description: 'Navigate' },
        { name: 'anx.crm.lead.update', description: 'Host update' },
      ],
      canExecute: (name: string) => name === 'anx.page.navigate' || name === 'anx.crm.lead.update',
      execute: async (name: string) => {
        calls.push(`host:${name}`);
        return { ok: true, from: 'host' };
      },
      afterResult: async () => {
        calls.push('host:afterResult');
      },
      pointer: () => ({ path: '/sp/crm/leads/l1' }),
    };
    const surface = {
      schemas: () => [
        { name: 'anx.crm.lead.update', description: 'Live surface update' },
        { name: 'surface_save', description: 'Save' },
      ],
      canExecute: (name: string) => name === 'anx.crm.lead.update' || name === 'surface_save',
      execute: async (name: string) => {
        calls.push(`surface:${name}`);
        return { ok: true, from: 'surface' };
      },
    };

    const merged = mergePageToolSources(host, surface)!;
    expect(merged).not.toBeNull();

    // Earlier source wins on a name collision.
    const schemas = merged.schemas();
    expect(schemas.find((s) => s.name === 'anx.crm.lead.update')?.description).toBe('Host update');
    expect(schemas.map((s) => s.name)).toEqual([
      'anx.page.navigate',
      'anx.crm.lead.update',
      'surface_save',
    ]);

    // Dispatch goes to the first source that can handle the tool.
    expect(merged.canExecute('anx.page.navigate')).toBe(true);
    expect(merged.canExecute('surface_save')).toBe(true);
    expect(merged.canExecute('nope')).toBe(false);
    await merged.execute('anx.crm.lead.update', {}, { conversationId: 'c1' });
    await merged.execute('surface_save', {}, { conversationId: 'c1' });
    expect(calls).toEqual(['host:anx.crm.lead.update', 'surface:surface_save']);

    // afterResult runs on every source that provides it; pointer is first non-null.
    await merged.afterResult?.({ ok: true }, { conversationId: 'c1' });
    expect(calls).toContain('host:afterResult');
    expect(merged.pointer?.()).toEqual({ path: '/sp/crm/leads/l1' });

    // Null/undefined sources are ignored; a single source is returned as-is.
    expect(mergePageToolSources(null, undefined)).toBeNull();
    expect(mergePageToolSources(host)).toBe(host);
  });

  it('defaults spendLimits to true', () => {
    expect(DEFAULT_FEATURES.spendLimits).toBe(true);
  });

  it('dispatches sendMessage', async () => {
    const sentPayloads: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sentPayloads.push({ command, payload });
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { text: 'pong', conversationId: 'c1' } };
          }
          if (command === 'anx.communicate.conversations.messages.list') {
            return { ok: true, data: { messages: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    const result = await chat.sendMessage('ping', {
      conversationId: 'c1',
      attachments: [
        { kind: 'entity', entityType: 'conversation_attachment', ref: 'att-1', mimeType: 'image/png' },
      ],
    });
    expect(result).toEqual({ ok: true });
    expect(chat.getState().messages.length).toBe(2);
    expect(chat.getState().messages[1].content).toContain('pong');
    expect(
      sentPayloads.find((entry) => entry.command === 'anx.communicate.message.send')?.payload,
    ).toMatchObject({
      text: 'ping',
      conversationId: 'c1',
      attachments: [
        { kind: 'entity', entityType: 'conversation_attachment', ref: 'att-1', mimeType: 'image/png' },
      ],
    })
    expect(
      sentPayloads.find((entry) => entry.command === 'anx.communicate.message.send')?.payload?.pageContext,
    ).toBeUndefined()
    expect(chat.getState().panels[0]?.conversationId).toBe('c1');
    expect(
      sentPayloads.find((entry) => entry.command === 'anx.workspace.items.add')?.payload,
    ).toMatchObject({
      conversationId: 'c1',
      fileId: 'att-1',
      source: 'conversation_media',
      mimeType: 'image/png',
    });
  });

  it('does not paint the previous assistant reply when the socket is down', async () => {
    let listCalls = 0;
    const chat = createNexusChat({
      replyPoll: { intervalMs: 0, maxAttempts: 4 },
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { conversationId: 'c1' } };
          }
          if (command === 'anx.communicate.conversations.messages.list') {
            listCalls += 1;
            const previous = {
              id: 'old',
              role: 'assistant',
              content: 'Hello again!',
              createdAt: '2020-01-01T00:00:00.000Z',
            };
            if (listCalls < 3) {
              return { ok: true, data: { messages: [previous] } };
            }
            return {
              ok: true,
              data: {
                messages: [
                  previous,
                  { id: 'new', role: 'assistant', content: 'Fresh reply' },
                ],
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.sendMessage('ping', { conversationId: 'c1' });
    const assistant = chat.getState().turns.find((turn) => turn.role === 'assistant');
    expect(assistant?.text).toBe('Fresh reply');
  });

  it('shows a timeout instead of the previous reply when no new assistant row arrives', async () => {
    const errors: string[] = [];
    const chat = createNexusChat({
      replyPoll: { intervalMs: 0, maxAttempts: 2 },
      hooks: {
        onError: (err) => {
          errors.push(err instanceof Error ? err.message : String(err));
        },
      },
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { conversationId: 'c1' } };
          }
          if (command === 'anx.communicate.conversations.messages.list') {
            return {
              ok: true,
              data: {
                messages: [{ id: 'old', role: 'assistant', content: 'Hello again!' }],
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    const result = await chat.sendMessage('ping', { conversationId: 'c1' });
    expect(result.ok).toBe(true);
    const assistant = chat.getState().turns.find((turn) => turn.role === 'assistant');
    expect(assistant?.text).toContain('did not arrive');
    expect(assistant?.text).not.toContain('Hello again');
    expect(errors.some((message) => message.includes('did not arrive'))).toBe(true);
    expect(chat.getState().streaming).toBe(false);
  });

  it('keeps previewUrl on the optimistic turn and strips it from the command', async () => {
    const sentPayloads: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sentPayloads.push({ command, payload });
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { text: 'ok', conversationId: 'c1' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.sendMessage('see this', {
      conversationId: 'c1',
      attachments: [
        {
          kind: 'entity',
          entityType: 'conversation_attachment',
          ref: 'file-1',
          mimeType: 'image/png',
          filename: 'a.png',
          previewUrl: 'blob:http://localhost/keep',
        },
      ],
    });
    const userTurn = chat.getState().turns.find((t) => t.role === 'user');
    expect(userTurn?.attachments?.[0]).toMatchObject({
      ref: 'file-1',
      previewUrl: 'blob:http://localhost/keep',
    });
    const sendPayload = sentPayloads.find((e) => e.command === 'anx.communicate.message.send')?.payload;
    expect(sendPayload?.attachments).toEqual([
      {
        kind: 'entity',
        entityType: 'conversation_attachment',
        ref: 'file-1',
        mimeType: 'image/png',
        filename: 'a.png',
      },
    ]);
    expect(sendPayload?.pageContext).toBeUndefined();
  });

  it('surfaces soft-fail sendMessage results to the host', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.communicate.message.send') {
            return { ok: false, kind: 'error', message: 'quota exceeded' };
          }
          return { ok: true, data: {} };
        },
      },
    });
    const result = await chat.sendMessage('ping', { conversationId: 'c1' });
    expect(result.ok).toBe(false);
    if (result.ok === false) {
      expect(result.message).toContain('quota');
      expect(result.code).toBe('error');
    }
    expect(chat.getState().streaming).toBe(false);
  });

  it.each(['NO_NEXUS_GRANT', 'NEEDS_NEXUS_LOGIN'] as const)(
    'reports %s from message.send on onError for chatFailureInfo',
    async (code) => {
      const errors: unknown[] = [];
      const chat = createNexusChat({
        hooks: {
          onError: (err) => {
            errors.push(err);
          },
        },
        client: {
          send: async (command: string) => {
            if (command === 'anx.communicate.stream-init') {
              return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
            }
            if (command === 'anx.communicate.message.send') {
              return { ok: false, code, message: 'Sign in with Nexus to chat.' };
            }
            return { ok: true, data: {} };
          },
        },
      });
      const result = await chat.sendMessage('ping', { conversationId: 'c1' });
      expect(result).toMatchObject({
        ok: false,
        code,
        message: 'Sign in with Nexus to chat.',
      });
      expect(errors).toHaveLength(1);
      const err = errors[0] as Error & { code?: string };
      expect(err).toBeInstanceOf(Error);
      expect({ message: err.message, code: err.code }).toEqual({
        message: 'Sign in with Nexus to chat.',
        code,
      });
      const turn = chat.getState().turns.find((entry) => entry.role === 'user');
      expect(turn?.deliveryError?.code).toBe(code);
    },
  );

  it('keeps NO_NEXUS_GRANT on openContact when conversations.create fails', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.conversations.create') {
            return { ok: false, code: 'NO_NEXUS_GRANT', message: 'Sign in with Nexus to chat.' };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await expect(chat.openContact('ve-1')).rejects.toMatchObject({
      message: 'Sign in with Nexus to chat.',
      code: 'NO_NEXUS_GRANT',
    });
  });

  it('openContact resumes the latest active conversation instead of creating a new one', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [{ employeeId: 've-1', name: 'Helper' }] };
          }
          if (command === 'anx.communicate.conversations.list') {
            return {
              ok: true,
              data: {
                conversations: [
                  {
                    conversationId: 'shared-thread',
                    virtualEmployeeId: 've-1',
                    status: 'active',
                    lastActivityAt: '2026-01-02T00:00:00.000Z',
                  },
                ],
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const opened = await chat.openContact('ve-1');
    // The companion/chat share the same session: no second thread is minted.
    expect(opened.conversationId).toBe('shared-thread');
    expect(chat.getState().conversationId).toBe('shared-thread');
    expect(sent.some((e) => e.command === 'anx.communicate.conversations.create')).toBe(false);
  });

  it('openContact with forceNew still allocates a fresh conversation', async () => {
    const sent: Array<{ command: string }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          sent.push({ command });
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [{ employeeId: 've-1', name: 'Helper' }] };
          }
          if (command === 'anx.communicate.conversations.list') {
            return {
              ok: true,
              data: {
                conversations: [
                  {
                    conversationId: 'shared-thread',
                    virtualEmployeeId: 've-1',
                    status: 'active',
                    lastActivityAt: '2026-01-02T00:00:00.000Z',
                  },
                ],
              },
            };
          }
          if (command === 'anx.communicate.conversations.create') {
            return { ok: true, data: { conversationId: 'fresh-thread', agentId: 'agent-1' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const opened = await chat.openContact('ve-1', { forceNew: true });
    expect(opened.conversationId).toBe('fresh-thread');
    expect(sent.some((e) => e.command === 'anx.communicate.conversations.create')).toBe(true);
  });

  it('openContact resumes an existing thread by id when the contact is not loaded yet', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.communicate.conversations.list') {
            return {
              ok: true,
              data: {
                conversations: [
                  {
                    conversationId: 'shared-thread',
                    virtualEmployeeId: 've-1',
                    status: 'active',
                    lastActivityAt: '2026-01-02T00:00:00.000Z',
                  },
                ],
              },
            };
          }
          if (command === 'anx.communicate.conversations.create') {
            return { ok: true, data: { conversationId: 'wrong-new-thread' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    // Deliberately skip loadContacts: a cold companion open has no contact row yet.
    const opened = await chat.openContact('ve-1');
    expect(opened.conversationId).toBe('shared-thread');
    expect(sent.some((e) => e.command === 'anx.communicate.conversations.create')).toBe(false);
  });

  it('openContact falls back to an archived thread when create is denied', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [{ employeeId: 've-1', name: 'Helper' }] };
          }
          if (command === 'anx.communicate.conversations.list') {
            // Active list is empty; the contact only has an archived thread.
            const status = payload?.status;
            return {
              ok: true,
              data: {
                conversations:
                  status === 'active'
                    ? []
                    : [
                        {
                          conversationId: 'archived-thread',
                          virtualEmployeeId: 've-1',
                          status: 'archived',
                          lastActivityAt: '2026-01-02T00:00:00.000Z',
                        },
                      ],
              },
            };
          }
          if (command === 'anx.communicate.conversations.create') {
            return {
              ok: false,
              code: 'FORBIDDEN',
              message: 'conversations.create denied: not owner, no org match',
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const opened = await chat.openContact('ve-1');
    // The denied create must not surface as "conversations.create failed"; the
    // window binds to the one readable thread instead.
    expect(opened.conversationId).toBe('archived-thread');
    expect(chat.getState().conversationId).toBe('archived-thread');
  });

  it('openContact falls back to create when the reuse list is empty', async () => {
    const sent: Array<{ command: string }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          sent.push({ command });
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [{ employeeId: 've-1', name: 'Helper' }] };
          }
          if (command === 'anx.communicate.conversations.list') {
            return { ok: true, data: { conversations: [] } };
          }
          if (command === 'anx.communicate.conversations.create') {
            return { ok: true, data: { conversationId: 'first-thread' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const opened = await chat.openContact('ve-1');
    expect(opened.conversationId).toBe('first-thread');
    expect(sent.some((e) => e.command === 'anx.communicate.conversations.create')).toBe(true);
  });

  it('surfaces NO_NEXUS_GRANT when send has to open the agent conversation', async () => {
    const errors: unknown[] = [];
    const chat = createNexusChat({
      hooks: {
        onError: (err) => {
          errors.push(err);
        },
      },
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [{ employeeId: 've-1', name: 'Helper' }] };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.communicate.conversations.create') {
            return { ok: false, code: 'NO_NEXUS_GRANT', message: 'Sign in with Nexus to chat.' };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const result = await chat.sendMessage('hello', { contactId: 've-1' });
    expect(result).toMatchObject({
      ok: false,
      code: 'NO_NEXUS_GRANT',
      message: 'Sign in with Nexus to chat.',
    });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toBeInstanceOf(Error);
    expect(errors[0]).toMatchObject({
      message: 'Sign in with Nexus to chat.',
      code: 'NO_NEXUS_GRANT',
    });
  });

  it('flattens updateRoomOrchestration payload', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          return { ok: true, data: {} };
        },
      },
    });
    await chat.updateRoomOrchestration({
      roomId: 'r1',
      orchestration: { defaultAiResponseMode: 'always' },
      maxAgentTurnsLimit: 3,
    });
    const entry = sent.find((s) => s.command === 'anx.communicate.rooms.orchestration.update');
    expect(entry?.payload).toMatchObject({
      roomId: 'r1',
      defaultAiResponseMode: 'always',
      maxAgentTurnsLimit: 3,
    });
    expect(entry?.payload).not.toHaveProperty('orchestration');
  });

  it('sends a direct contact message without opening an agent conversation', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.communicate.contacts.list') {
            return {
              ok: true,
              data: {
                contacts: [{ displayName: 'Ada', peer: { contactUserId: 'user-1' } }],
              },
            };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') return { ok: true, data: [] };
          if (command === 'anx.ai-agents.virtual-employees.list-public') return { ok: true, data: [] };
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null } };
          }
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { text: 'pong', conversationId: 'c-user' } };
          }
          if (command === 'anx.communicate.conversations.messages.list') {
            return { ok: true, data: { messages: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });

    await chat.loadContacts();
    await chat.sendMessage('hello', { contactId: 'user-1' });

    expect(sent.some((entry) => entry.command === 'anx.communicate.conversations.create')).toBe(false);
    expect(
      sent.find((entry) => entry.command === 'anx.communicate.message.send')?.payload?.contactId,
    ).toBe('user-1');
    expect(chat.getState().panels[0]?.contactId).toBe('user-1');
  });

  it('keeps configurable fallback copy defaults', () => {
    expect(DEFAULT_I18N.messageAccepted).toBe('(message accepted)');
    expect(DEFAULT_I18N.awaitingResponse).toBe('Awaiting response...');
  });

  it('merges VE agents into contacts and opens via virtualEmployeeId', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push(command);
          if (command === 'anx.communicate.contacts.list') {
            return {
              ok: true,
              data: {
                contacts: [
                  {
                    displayName: 'Ada',
                    peer: { contactUserId: 'user-1' },
                  },
                ],
              },
            };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [{ employeeId: 've-1', name: 'Helper' }] };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.communicate.conversations.create') {
            expect(payload?.virtualEmployeeId).toBe('ve-1');
            return { ok: true, data: { conversationId: 'conv-1', agentId: 'agent-1', anxVeId: 've-1' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const contacts = chat.getState().contacts;
    expect(contacts.some((c) => c.id === 've-1' && c.type === 'agent' && c.canConfigure === true)).toBe(true);
    expect(contacts.some((c) => c.id === 'user-1' && c.type === 'user')).toBe(true);
    const opened = await chat.openContact('ve-1');
    expect(opened.conversationId).toBe('conv-1');
    expect(chat.getState().conversationId).toBe('conv-1');
    expect(sent).toContain('anx.communicate.conversations.create');
  });

  it('merges asset_agent contacts from asset-agents.list', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.communicate.contacts.asset-agents.list') {
            return {
              ok: true,
              data: {
                contacts: [
                  {
                    type: 'asset_agent',
                    assetId: 'asset-1',
                    assetAgentKey: 'tank-driver',
                    name: 'Tank Driver · Tank',
                    assetName: 'Tank',
                    relation: 'operator',
                  },
                ],
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    await Promise.resolve();
    await Promise.resolve();
    const hit = chat.getState().contacts.find((c) => c.type === 'asset_agent');
    expect(hit).toMatchObject({
      id: 'asset-1:tank-driver',
      assetId: 'asset-1',
      assetAgentKey: 'tank-driver',
      assetName: 'Tank',
      relation: 'operator',
    });
  });

  it('includes scope:global agents from list-public in contacts', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return {
              ok: true,
              data: [{ employeeId: 've-global', name: 'Nexus', scope: 'global' }],
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const hit = chat.getState().contacts.find((c) => c.id === 've-global');
    expect(hit?.type).toBe('agent');
    expect(hit?.scope).toBe('global');
    expect(hit?.name).toBe('Nexus');
  });

  it('merges the owned and global-public catalogs by agent id (owned wins)', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          sent.push(command);
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            // Rune is an org-scoped agent the caller owns (configurable).
            return {
              ok: true,
              data: [{ employeeId: 've-rune', name: 'Rune', scope: 'org', orgId: 'org-1' }],
            };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            // The region returns the same org agent again plus the global rows.
            // `list-public` is the ONLY catalog that carries global agents
            // (Veyla/Varic for every authenticated caller; Nox for staff only).
            return {
              ok: true,
              data: [
                { employeeId: 've-rune', name: 'Rune (public copy)', scope: 'org', orgId: 'org-1' },
                { employeeId: 've-veyla', name: 'Veyla', scope: 'global', isPublicFacing: true },
                { employeeId: 've-varic', name: 'Varic', scope: 'global', isPublicFacing: true },
                // Staff-only by region config. The client is not an audience
                // gate: it must pass the row through, never re-filter it.
                { employeeId: 've-nox', name: 'Nox', scope: 'global', isPublicFacing: false },
              ],
            };
          }
          if (command === 'anx.communicate.contacts.asset-agents.list') {
            return { ok: true, data: { contacts: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();

    // Both catalogs are requested — the union is the whole fix.
    expect(sent).toContain('anx.ai-agents.virtual-employees.list');
    expect(sent).toContain('anx.ai-agents.virtual-employees.list-public');

    const contacts = chat.getState().contacts;
    const byId = new Map(contacts.map((c) => [c.id, c]));

    // Dedupe by agent id: the org listing wins, no duplicate row ships.
    expect(contacts.filter((c) => c.id === 've-rune')).toHaveLength(1);
    expect(byId.get('ve-rune')?.canConfigure).toBe(true);
    expect(byId.get('ve-rune')?.name).toBe('Rune');

    // Global public-facing agents surface to a normal authenticated caller.
    expect(byId.get('ve-veyla')).toMatchObject({ type: 'agent', scope: 'global', canConfigure: false });
    expect(byId.get('ve-varic')).toMatchObject({ type: 'agent', scope: 'global', canConfigure: false });

    // Staff-only global rows arrive only when the region decides the caller is
    // staff; the client keeps them (it cannot and must not re-derive staff).
    expect(byId.get('ve-nox')).toMatchObject({ type: 'agent', scope: 'global', canConfigure: false });
  });

  it('keeps org-scoped agents unchanged when list-public is empty', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [{ id: 'user-alice', name: 'Alice', type: 'user' }] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return {
              ok: true,
              data: [{ employeeId: 've-rune', name: 'Rune', scope: 'org', orgId: 'org-1' }],
            };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.communicate.contacts.asset-agents.list') {
            return { ok: true, data: { contacts: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const contacts = chat.getState().contacts;
    expect(contacts.find((c) => c.id === 've-rune')).toMatchObject({
      type: 'agent',
      scope: 'org',
      canConfigure: true,
    });
    expect(contacts.find((c) => c.id === 'user-alice')).toMatchObject({ type: 'user' });
  });

  it("keeps the caller's own user-scoped agent (orgId:null) listed in an org context", async () => {
    // The region returns the caller's own `scope:'user', orgId:null` rows in
    // `virtual-employees.list` when their session has an orgId (so a private
    // agent stays reachable while acting in an org). The client must NOT assume
    // every directory row carries the listing identity's orgId and drop or
    // re-attribute the rows where it does not: a `scope:'user'` row with no org
    // is retained, owner-scoped (canConfigure), and keeps its own (absent) org —
    // it is never fabricated onto the org it was listed under.
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return {
              ok: true,
              data: [
                { employeeId: 've-rune', name: 'Rune', scope: 'org', orgId: 'org-1' },
                // Selene: the caller's own private agent, no org of its own.
                { employeeId: 've-selene', name: 'Selene', scope: 'user', orgId: null },
              ],
            };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return {
              ok: true,
              data: [{ employeeId: 've-veyla', name: 'Veyla', scope: 'global', isPublicFacing: true }],
            };
          }
          if (command === 'anx.communicate.contacts.asset-agents.list') {
            return { ok: true, data: { contacts: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();

    const contacts = chat.getState().contacts;
    // Retained, owner-scoped, attributed to the agent's own (absent) org.
    expect(contacts.find((c) => c.id === 've-selene')).toMatchObject({
      type: 'agent',
      scope: 'user',
      orgId: null,
      canConfigure: true,
    });
    // The org row keeps its own org; the global row stays global with no org —
    // the private row did not leak org attribution onto them, and vice versa.
    expect(contacts.find((c) => c.id === 've-rune')).toMatchObject({ scope: 'org', orgId: 'org-1' });
    expect(contacts.find((c) => c.id === 've-veyla')).toMatchObject({ scope: 'global', orgId: null });
  });

  it('surfaces a global-public agent whose display name is absent without showing its id', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            // No name/title/publicRole: `mapVeAgents` must use a neutral
            // literal, never the raw employee id.
            return { ok: true, data: [{ employeeId: 've-nameless', scope: 'global' }] };
          }
          if (command === 'anx.communicate.contacts.asset-agents.list') {
            return { ok: true, data: { contacts: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.loadContacts();
    const hit = chat.getState().contacts.find((c) => c.id === 've-nameless');
    expect(hit?.name).toBe('Agent');
    expect(hit?.name).not.toBe('ve-nameless');
  });

  it('binds /ai-agents/ve HTTP media paths immediately without media.get', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          sent.push(command);
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return {
              ok: true,
              data: [
                {
                  employeeId: 've-pic',
                  name: 'Pixie',
                  profilePictureRef: {
                    kind: 'url',
                    value: '/ai-agents/ve/ve-pic/avatar',
                    slot: 'profilePicture',
                  },
                },
              ],
            };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return { ok: true, data: [] };
          }
          return { ok: true, data: {} };
        },
      },
      publicFilesBaseUrl: 'https://gateway.test',
    });
    await chat.loadContacts();
    const first = chat.getState().contacts.find((c) => c.id === 've-pic');
    expect(first?.avatarUrl).toBe('https://gateway.test/ai-agents/ve/ve-pic/avatar');
    expect(sent).not.toContain('anx.ai-agents.virtual-employees.media.get');
  });

  it('keeps deferred list avatars and hydrates via media.get URL', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          sent.push(command);
          if (command === 'anx.communicate.contacts.list') {
            return { ok: true, data: { contacts: [] } };
          }
          if (command === 'anx.ai-agents.virtual-employees.list') {
            return {
              ok: true,
              data: [
                {
                  employeeId: 've-pic',
                  name: 'Pixie',
                  profilePictureRef: { kind: 'deferred', slot: 'profilePicture' },
                },
              ],
            };
          }
          if (command === 'anx.ai-agents.virtual-employees.list-public') {
            return { ok: true, data: [] };
          }
          if (command === 'anx.ai-agents.virtual-employees.media.get') {
            return {
              ok: true,
              data: { media: { src: '/ai-agents/ve/ve-pic/avatar', slot: 'profilePicture', delivery: 'url' } },
            };
          }
          return { ok: true, data: {} };
        },
      },
      publicFilesBaseUrl: 'https://gateway.test',
    });
    await chat.loadContacts();
    const first = chat.getState().contacts.find((c) => c.id === 've-pic');
    expect(first?.avatarUrl).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(sent).toContain('anx.ai-agents.virtual-employees.media.get');
    expect(chat.getState().contacts.find((c) => c.id === 've-pic')?.avatarUrl).toBe(
      'https://gateway.test/ai-agents/ve/ve-pic/avatar',
    );
  });

  it('lists rooms and creates a browser voice call', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.rooms.list') {
            return { ok: true, data: { rooms: [{ roomId: 'room-1', title: 'Writers', participantCount: 3 }] } };
          }
          if (command === 'anx.agents.voice-channel.browser-call.create') {
            return { ok: true, data: { callSid: 'call-1', conversationId: 'conv-2' } };
          }
          return { ok: true, data: {} };
        },
      },
    });

    const rooms = await chat.listRooms();
    const call = await chat.createBrowserCall('agent-1', 'conv-2');

    expect(rooms[0]).toMatchObject({ id: 'room-1', title: 'Writers' });
    expect(call).toMatchObject({ agentId: 'agent-1', callSid: 'call-1', conversationId: 'conv-2' });
    expect(chat.getState().calls[0]?.callSid).toBe('call-1');
  });

  it('listRooms uses a custom name for multi-party rooms and peer labels for DMs', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.rooms.list') {
            return {
              ok: true,
              data: {
                rooms: [
                  { roomId: 'g1', name: 'Standup', type: 'group', participantCount: 4, participantNames: ['Ada', 'Bob'] },
                  { roomId: 'g2', name: null, type: 'group', participantCount: 5, participantNames: ['Ada'] },
                  { roomId: 'd1', name: 'Project X', type: 'dm', participantCount: 2, participantNames: ['Ada'] },
                  { roomId: 'd2', name: '', type: 'dm', participantCount: 2, participantNames: ['Bob'] },
                ],
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    const rooms = await chat.listRooms();
    expect(rooms.find((r) => r.id === 'g1')).toMatchObject({ title: 'Standup', name: 'Standup' });
    expect(rooms.find((r) => r.id === 'g2')).toMatchObject({ title: 'Room', name: null });
    expect(rooms.find((r) => r.id === 'd1')).toMatchObject({ title: 'Project X', name: 'Project X' });
    expect(rooms.find((r) => r.id === 'd2')).toMatchObject({ title: 'Bob', name: null });
  });

  it('createRoom allows an empty DM name and updateRoom patches the cached title', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.communicate.rooms.create') {
            return { ok: true, data: { roomId: 'dm-1', name: null, type: 'dm' } };
          }
          if (command === 'anx.communicate.rooms.update') {
            return { ok: true, data: { roomId: 'dm-1', name: 'Later', type: 'dm' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.createRoom({
      title: '',
      type: 'dm',
      participants: [{ type: 'user', id: 'u-1', displayName: 'Ada' }],
    });
    expect(sent.find((s) => s.command === 'anx.communicate.rooms.create')?.payload).toMatchObject({
      name: '',
      type: 'dm',
    });
    const updated = await chat.updateRoom({ roomId: 'dm-1', name: 'Later' });
    expect(updated).toMatchObject({ roomId: 'dm-1', name: 'Later' });
    expect(chat.getState().rooms.find((r) => r.id === 'dm-1')?.title).toBe('Later');
  });

  it('prepares inbound dial-in and creates outbound call', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          sent.push(command);
          if (command === 'anx.agents.voice-channel.get') {
            return {
              ok: true,
              data: {
                id: 'ch-1',
                accessCode: '1234',
                phone: { phoneE164: '+15551212' },
              },
            };
          }
          if (command === 'anx.agents.voice-channel.outbound-call.create') {
            return { ok: true, data: { callSid: 'out-1', toMasked: '+1***1212' } };
          }
          return { ok: true, data: {} };
        },
      },
    });

    const inbound = await chat.prepareInboundCall('agent-9');
    expect(inbound).toMatchObject({
      mode: 'inbound',
      status: 'waiting_inbound',
      dialIn: { accessCode: '1234', phoneE164: '+15551212' },
    });

    const outbound = await chat.createOutboundCall({ agentId: 'agent-9' });
    expect(outbound).toMatchObject({ mode: 'outbound', callSid: 'out-1', status: 'ringing' });
    expect(sent).toContain('anx.agents.voice-channel.get');
    expect(sent).toContain('anx.agents.voice-channel.outbound-call.create');
  });

  it('signalBillingCredits ends live runtime via credits hook', async () => {
    const exhausted: Array<{ callSid: string | null }> = [];
    const chat = createNexusChat({
      client: {
        send: async () => ({ ok: true, data: { callSid: 'c-bill', conversationId: 'conv' } }),
      },
      hooks: {
        onCreditsExhausted: (info) => exhausted.push(info),
      },
    });
    await chat.createBrowserCall('agent-1', 'conv');
    chat.signalBillingCredits(0);
    // no live runtime yet — should no-op without throwing
    expect(exhausted).toEqual([]);
  });

  it('triggerCheckBack sends anx.communicate.check-back.trigger', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          return { ok: true, data: { triggered: true, status: 'processing' } };
        },
      },
    });
    const result = await chat.triggerCheckBack('conv-cb');
    expect(sent[0]).toEqual({
      command: 'anx.communicate.check-back.trigger',
      payload: { conversationId: 'conv-cb' },
    });
    expect(result).toMatchObject({ triggered: true, status: 'processing' });
  });

  it('leaveRoom calls rooms.leave and drops the room from state', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          if (command === 'anx.communicate.rooms.list') {
            return {
              ok: true,
              data: { rooms: [{ roomId: 'room-1', title: 'Ops', participantCount: 2 }] },
            };
          }
          if (command === 'anx.communicate.rooms.leave') {
            return {
              ok: true,
              data: {
                ok: true,
                archived: true,
                roomId: 'room-1',
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
    });

    await chat.listRooms();
    expect(chat.getState().rooms).toHaveLength(1);

    const result = await chat.leaveRoom({ roomId: 'room-1', action: 'archive' });

    expect(sent.some((row) => row.command === 'anx.communicate.rooms.leave')).toBe(true);
    expect(sent.find((row) => row.command === 'anx.communicate.rooms.leave')?.payload).toEqual({
      roomId: 'room-1',
      action: 'archive',
    });
    expect(result).toMatchObject({ ok: true, archived: true, roomId: 'room-1' });
    expect(chat.getState().rooms).toHaveLength(0);
  });

  it('rehydrateTurns maps attachments onto turns', () => {
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: {} }) },
    });
    chat.rehydrateTurns([
      {
        id: 'm1',
        role: 'user',
        content: 'see image',
        attachments: [
          { kind: 'entity', entityType: 'conversation_attachment', ref: 'file-1', filename: 'a.png' },
        ],
      },
      { id: 'm2', role: 'assistant', content: 'ok' },
    ]);
    expect(chat.getState().turns[0]?.attachments?.[0]).toMatchObject({
      kind: 'entity',
      entityType: 'conversation_attachment',
      ref: 'file-1',
      filename: 'a.png',
    });
    expect(chat.getState().turns[1]?.attachments).toBeUndefined();
  });

  it('rehydrateTurns keeps local previewUrl for the same file ref', () => {
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: {} }) },
    });
    chat.rehydrateTurns([
      {
        id: 'm1',
        role: 'user',
        content: 'see image',
        attachments: [
          {
            kind: 'entity',
            entityType: 'conversation_attachment',
            ref: 'file-1',
            previewUrl: 'blob:http://localhost/keep',
          },
        ],
      },
    ]);
    chat.rehydrateTurns([
      {
        id: 'm1',
        role: 'user',
        content: 'see image',
        attachments: [
          { kind: 'entity', entityType: 'conversation_attachment', ref: 'file-1', filename: 'a.png' },
        ],
      },
    ]);
    expect(chat.getState().turns[0]?.attachments?.[0]).toMatchObject({
      ref: 'file-1',
      filename: 'a.png',
      previewUrl: 'blob:http://localhost/keep',
    });
  });

  it('applyUsage hydrates panel context snapshot from conversations.get', () => {
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: {} }) },
    });
    chat.applyUsage({
      tokensUsed: 1200,
      maxContextTokens: 128000,
      costCents: 3,
      contextSnapshot: {
        totalTokens: 5000,
        dispatchedTokens: 4200,
        maxContextTokens: 128000,
        dispatchBudgetTokens: 100000,
      },
    });
    const panel = chat.getState().panels[0];
    expect(panel?.usage?.tokensUsed).toBe(1200);
    expect(panel?.usage?.maxContextTokens).toBe(128000);
    expect((panel?.usage?.contextSnapshot as { dispatchedTokens?: number })?.dispatchedTokens).toBe(
      4200,
    );
  });

  it('applyUsage prefers displayCostMinor + currency for BYOK chrome', () => {
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: {} }) },
    });
    chat.applyUsage({
      tokensUsed: 187,
      maxContextTokens: 128000,
      costCents: 0,
      displayCostMinor: 42,
      displayCurrency: 'EUR',
      billingMode: 'byok',
      creditsChargedCents: 0,
    });
    const panel = chat.getState().panels[0];
    expect(panel?.credits?.usedCents).toBe(42);
    expect(panel?.credits?.displayCurrency).toBe('EUR');
    expect(panel?.credits?.billingMode).toBe('byok');
    expect(panel?.usage?.displayCostMinor).toBe(42);
  });

  it('rehydrateTurns preserves createdAt and sender fields', () => {
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: {} }) },
    });
    chat.rehydrateTurns(
      [
        {
          id: 'm1',
          role: 'user',
          content: 'hi',
          createdAt: '2026-09-11T14:00:00.000Z',
          senderId: 'u1',
          senderName: 'Alex',
        },
        {
          id: 'a1',
          role: 'assistant',
          content: 'hello',
          createdAt: '2026-09-11T14:00:05.000Z',
          senderId: 'agent-1',
        },
      ],
      { conversationId: 'conv-1' },
    );
    const turns = chat.getState().turns;
    expect(turns[0]?.createdAt).toBe('2026-09-11T14:00:00.000Z');
    expect(turns[0]?.senderId).toBe('u1');
    expect(turns[0]?.senderName).toBe('Alex');
    expect(turns[1]?.createdAt).toBe('2026-09-11T14:00:05.000Z');
    expect(chat.getState().conversationId).toBe('conv-1');
  });

  it('uploadAttachment runs region presign+register path and returns fileId', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const putBodies: ArrayBuffer[] = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      if (init?.body instanceof ArrayBuffer) putBodies.push(init.body);
      else if (init?.body instanceof Uint8Array) {
        // Copy into a fresh ArrayBuffer (avoids SharedArrayBuffer + BodyInit.slice overloads).
        const src = init.body;
        const ab = new ArrayBuffer(src.byteLength);
        new Uint8Array(ab).set(src);
        putBodies.push(ab);
      }
      return new Response(null, { status: 200 });
    }) as typeof fetch;

    try {
      const chat = createNexusChat({
        client: {
          send: async (command: string, payload?: Record<string, unknown>) => {
            sent.push({ command, payload });
            if (command === 'anx.file.upload-init') {
              return {
                ok: true,
                data: { fileId: 'f-99', storageKey: 'chat/f-99.bin', workspaceId: 'ws-1' },
              };
            }
            if (command === 'anx.storage.presign.put') {
              return { ok: true, data: { url: 'https://storage.test/put', expiresInSeconds: 60 } };
            }
            if (command === 'anx.file.upload-complete-presign') {
              return { ok: true, data: { fileId: 'f-99' } };
            }
            return { ok: true, data: {} };
          },
        },
      });

      const bytes = new Uint8Array([1, 2, 3, 4]);
      const result = await chat.uploadAttachment({
        name: 'note.txt',
        type: 'text/plain',
        size: bytes.byteLength,
        body: bytes,
      });

      expect(result.fileId).toBe('f-99');
      expect(result.descriptor).toEqual({
        kind: 'entity',
        entityType: 'conversation_attachment',
        ref: 'f-99',
        mimeType: 'text/plain',
        filename: 'note.txt',
      });
      expect(sent.map((s) => s.command)).toEqual([
        'anx.file.upload-init',
        'anx.storage.presign.put',
        'anx.file.upload-complete-presign',
      ]);
      expect(sent[0]?.payload).toMatchObject({
        module: 'chat-attachment',
        originalName: 'note.txt',
        contentType: 'text/plain',
        expectedSize: 4,
      });
      expect(sent[0]?.payload?.encryptionTier).toBeUndefined();
      expect(sent[1]?.payload).toMatchObject({
        workspaceId: 'ws-1',
        objectKey: 'chat/f-99.bin',
        fileId: 'f-99',
        contentType: 'text/plain',
        contentLength: 4,
      });
      expect(putBodies.length).toBe(1);
      expect(sent.some((s) => s.command === 'anx.workspace.items.add')).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploadAttachment links the file into the conversation workspace', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(null, { status: 200 })) as typeof fetch;
    try {
      const chat = createNexusChat({
        client: {
          send: async (command: string, payload?: Record<string, unknown>) => {
            sent.push({ command, payload });
            if (command === 'anx.file.upload-init') {
              return {
                ok: true,
                data: { fileId: 'f-ws', storageKey: 'chat/f-ws.bin', workspaceId: 'storage-ws' },
              };
            }
            if (command === 'anx.storage.presign.put') {
              return { ok: true, data: { url: 'https://storage.test/put', expiresInSeconds: 60 } };
            }
            if (command === 'anx.file.upload-complete-presign') {
              return { ok: true, data: { fileId: 'f-ws' } };
            }
            if (command === 'anx.workspace.items.add') {
              return { ok: true, data: { created: true } };
            }
            return { ok: true, data: {} };
          },
        },
      });

      await chat.uploadAttachment(
        {
          name: 'shot.png',
          type: 'image/png',
          size: 4,
          body: new Uint8Array([1, 2, 3, 4]),
        },
        { conversationId: 'c-ws' },
      );

      expect(sent.find((s) => s.command === 'anx.workspace.items.add')?.payload).toMatchObject({
        conversationId: 'c-ws',
        fileId: 'f-ws',
        source: 'conversation_media',
        label: 'shot.png',
        mimeType: 'image/png',
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploadAttachment forwards encryptionTier when provided', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(null, { status: 200 })) as typeof fetch;
    try {
      const chat = createNexusChat({
        client: {
          send: async (command: string, payload?: Record<string, unknown>) => {
            sent.push({ command, payload });
            if (command === 'anx.file.upload-init') {
              return {
                ok: true,
                data: { fileId: 'f-org', storageKey: 'chat/f-org.bin', workspaceId: 'ws-1' },
              };
            }
            if (command === 'anx.storage.presign.put') {
              return { ok: true, data: { url: 'https://storage.test/put', expiresInSeconds: 60 } };
            }
            if (command === 'anx.file.upload-complete-presign') {
              return { ok: true, data: { fileId: 'f-org' } };
            }
            return { ok: true, data: {} };
          },
        },
      });
      const bytes = new Uint8Array([9, 8, 7]);
      await chat.uploadAttachment(
        { name: 'pic.png', type: 'image/png', size: bytes.byteLength, body: bytes },
        { encryptionTier: 'org' },
      );
      expect(sent[0]?.payload).toMatchObject({
        module: 'chat-attachment',
        encryptionTier: 'org',
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploadAttachment forwards retentionPolicy and folderId', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(null, { status: 200 })) as typeof fetch;
    try {
      const chat = createNexusChat({
        client: {
          send: async (command: string, payload?: Record<string, unknown>) => {
            sent.push({ command, payload });
            if (command === 'anx.file.upload-init') {
              return {
                ok: true,
                data: { fileId: 'f-ttl', storageKey: 'chat/f-ttl.bin', workspaceId: 'ws-1' },
              };
            }
            if (command === 'anx.storage.presign.put') {
              return { ok: true, data: { url: 'https://storage.test/put', expiresInSeconds: 60 } };
            }
            if (command === 'anx.file.upload-complete-presign') {
              return { ok: true, data: { fileId: 'f-ttl' } };
            }
            return { ok: true, data: {} };
          },
        },
      });
      const bytes = new Uint8Array([1, 2]);
      await chat.uploadAttachment(
        { name: 'tmp.csv', type: 'text/csv', size: bytes.byteLength, body: bytes },
        {
          module: 'chat-attachment',
          folderId: 'fold-1',
          retentionPolicy: { kind: 'temporary', maxRetentionMs: 60_000 },
        },
      );
      expect(sent[0]?.payload).toMatchObject({
        module: 'chat-attachment',
        folderId: 'fold-1',
        retentionPolicy: { kind: 'temporary', maxRetentionMs: 60_000 },
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploadAttachment uses upload-complete when upload-init.presignPut is false', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('fetch must not run on the base64 complete path');
    }) as typeof fetch;
    try {
      const chat = createNexusChat({
        client: {
          send: async (command: string, payload?: Record<string, unknown>) => {
            sent.push({ command, payload });
            if (command === 'anx.file.upload-init') {
              return {
                ok: true,
                data: {
                  fileId: 'f-local',
                  storageKey: 'chat-attachment/f-local.bin',
                  workspaceId: 'ws-1',
                  presignPut: false,
                },
              };
            }
            if (command === 'anx.file.upload-complete') {
              return { ok: true, data: { fileId: 'f-local' } };
            }
            return { ok: true, data: {} };
          },
        },
      });
      const bytes = new Uint8Array([1, 2, 3, 4]);
      const result = await chat.uploadAttachment({
        name: 'note.txt',
        type: 'text/plain',
        size: bytes.byteLength,
        body: bytes,
      });
      expect(result.fileId).toBe('f-local');
      expect(sent.map((s) => s.command)).toEqual([
        'anx.file.upload-init',
        'anx.file.upload-complete',
      ]);
      expect(sent[1]?.payload).toMatchObject({
        fileId: 'f-local',
        base64Data: Buffer.from(bytes).toString('base64'),
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploadAttachment falls back to upload-complete when presign.put is unsupported', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('fetch must not run when presign is unsupported');
    }) as typeof fetch;
    try {
      const chat = createNexusChat({
        client: {
          send: async (command: string, payload?: Record<string, unknown>) => {
            sent.push({ command, payload });
            if (command === 'anx.file.upload-init') {
              return {
                ok: true,
                data: { fileId: 'f-fb', storageKey: 'chat/f-fb.bin', workspaceId: 'ws-1' },
              };
            }
            if (command === 'anx.storage.presign.put') {
              return {
                ok: false,
                kind: 'error',
                error: { code: 'STORAGE_CAPABILITY_UNSUPPORTED', message: 'presignPut' },
              };
            }
            if (command === 'anx.file.upload-complete') {
              return { ok: true, data: { fileId: 'f-fb' } };
            }
            return { ok: true, data: {} };
          },
        },
      });
      const bytes = new Uint8Array([9, 8]);
      await chat.uploadAttachment({
        name: 'a.bin',
        type: 'application/octet-stream',
        size: bytes.byteLength,
        body: bytes,
      });
      expect(sent.map((s) => s.command)).toEqual([
        'anx.file.upload-init',
        'anx.storage.presign.put',
        'anx.file.upload-complete',
      ]);
      expect(sent.some((s) => s.command === 'anx.storage.bucket.trash-file')).toBe(false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploadAttachment uses upload-complete when presign is forbidden for an app identity', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('fetch must not run when presign is forbidden');
    }) as typeof fetch;
    try {
      const chat = createNexusChat({
        client: {
          send: async (command: string) => {
            sent.push({ command });
            if (command === 'anx.file.upload-init') {
              return {
                ok: true,
                data: {
                  fileId: 'f-app',
                  storageKey: 'chat/f-app.bin',
                  workspaceId: 'ws-1',
                  presignPut: true,
                },
              };
            }
            if (command === 'anx.storage.presign.put') {
              return {
                ok: false,
                error: {
                  code: 'APP_ACCESS_FORBIDDEN',
                  message: 'This command is not available to app identities',
                },
              };
            }
            if (command === 'anx.file.upload-complete') {
              return { ok: true, data: { fileId: 'f-app' } };
            }
            return { ok: true, data: {} };
          },
        },
      });
      const bytes = new Uint8Array([4, 5]);
      const result = await chat.uploadAttachment({
        name: 'note.txt',
        type: 'text/plain',
        size: bytes.byteLength,
        body: bytes,
      });
      expect(result.fileId).toBe('f-app');
      expect(sent.map((s) => s.command)).toEqual([
        'anx.file.upload-init',
        'anx.storage.presign.put',
        'anx.file.upload-complete',
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('uploadAttachment reports progress on the base64 complete path', async () => {
    const fractions: number[] = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.file.upload-init') {
            return {
              ok: true,
              data: {
                fileId: 'f-p',
                storageKey: 'chat/f-p.bin',
                workspaceId: 'ws-1',
                presignPut: false,
              },
            };
          }
          if (command === 'anx.file.upload-complete') {
            return { ok: true, data: { fileId: 'f-p' } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    const bytes = new Uint8Array([1, 2, 3]);
    await chat.uploadAttachment(
      { name: 'a.bin', type: 'application/octet-stream', size: bytes.byteLength, body: bytes },
      { onProgress: (evt) => fractions.push(evt.fraction) },
    );
    expect(fractions.length).toBeGreaterThan(1);
    expect(fractions[0]).toBeLessThan(1);
    expect(fractions[fractions.length - 1]).toBe(1);
  });

  it('fires onSendOutcome exactly once per sendMessage call', async () => {
    const outcomes: string[] = [];
    const chat = createNexusChat({
      client: {
        send: async () => ({ ok: true, data: {} }),
      },
      hooks: {
        onSendOutcome: (code) => outcomes.push(code),
      },
    });
    const result = await chat.sendMessage('ping', {});
    expect(result.ok).toBe(false);
    if (result.ok === false) expect(result.code).toBe('client_preflight');
    expect(outcomes).toEqual(['client_preflight']);
  });

  it('maps orchestration.aiParticipants onto participant.aiConfig in getRoom', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.rooms.get') {
            return {
              ok: true,
              data: {
                roomId: 'r1',
                title: 'Room',
                viewerIsOwner: true,
                participants: [
                  { type: 'agent', id: 'a1', displayName: 'Ada' },
                  { type: 'user', id: 'u1', displayName: 'Bob' },
                ],
                orchestration: {
                  defaultAiResponseMode: 'mention_only',
                  aiParticipants: [
                    {
                      participantType: 'agent',
                      participantId: 'a1',
                      modelId: 'm1',
                      responseMode: 'always',
                      compactBeforeReply: true,
                    },
                  ],
                },
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    const detail = await chat.getRoom('r1');
    expect(detail.participants[0].aiConfig).toEqual({
      modelId: 'm1',
      responseMode: 'always',
      compactBeforeReply: true,
    });
    expect(detail.participants[1].aiConfig).toBeNull();
    expect(detail.viewerCanManage).toBe(true);
    expect(detail.viewerIsModerator).toBe(false);
  });

  it('sends flat ai-participant.upsert payload', async () => {
    const sent: Array<{ command: string; payload?: Record<string, unknown> }> = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          sent.push({ command, payload });
          return { ok: true, data: {} };
        },
      },
    });
    await chat.upsertAiParticipant({
      roomId: 'r1',
      participantType: 'agent',
      participantId: 'a1',
      responseMode: null,
      compactBeforeReply: true,
      modelId: null,
    });
    expect(sent[0]?.payload).toMatchObject({
      roomId: 'r1',
      participantType: 'agent',
      participantId: 'a1',
      responseMode: null,
      compactBeforeReply: true,
      modelId: null,
    });
    expect(sent[0]?.payload).not.toHaveProperty('participant');
  });

  it('marks user turns sending → sent on successful sendMessage', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.communicate.message.send') {
            return { ok: true, data: { text: 'pong', conversationId: 'c1' } };
          }
          if (command === 'anx.communicate.conversations.messages.list') {
            return { ok: true, data: { messages: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    await chat.sendMessage('ping', { conversationId: 'c1' });
    const userTurn = chat.getState().turns.find((t) => t.role === 'user');
    expect(userTurn?.deliveryStatus).toBe('sent');
  });

  it('marks user turns failed with deliveryError on stream_init failure', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.stream-init') {
            return {
              ok: false,
              kind: 'STREAM_ENDPOINTS_UNCONFIGURED',
              message: 'No public stream endpoints configured',
            };
          }
          return { ok: true, data: {} };
        },
      },
    });
    const result = await chat.sendMessage('hi', { conversationId: 'c1' });
    expect(result.ok).toBe(false);
    const userTurn = chat.getState().turns.find((t) => t.role === 'user');
    expect(userTurn?.deliveryStatus).toBe('failed');
    expect(userTurn?.deliveryError?.message).toMatch(/stream endpoint/i);
  });

  it('does not copy a room resource id into conversationId', async () => {
    const chat = createNexusChat({
      client: {
        send: async (command: string, payload?: Record<string, unknown>) => {
          if (command === 'anx.communicate.stream-init') {
            const resourceId = payload?.roomId || payload?.conversationId || 'c1';
            return { ok: true, data: { endpoints: [], token: null, resourceId } };
          }
          return { ok: true, data: {} };
        },
      },
    });
    chat.getState().conversationId = 'room-9';
    await chat.streamInit({ roomId: 'room-9' });
    expect(chat.getState().conversationId).toBeNull();

    await chat.streamInit({ conversationId: 'c1' });
    expect(chat.getState().conversationId).toBe('c1');
  });

  it('seeds a pending-pause card from a reload and clears it with null', () => {
    const chat = createNexusChat({
      client: { send: async () => ({ ok: true, data: {} }) },
    });
    expect(chat.getPendingPause()).toBeNull();

    chat.seedPendingPause({
      callId: 'c9',
      kind: 'approval',
      name: 'refund',
      command: 'anx.finance.refund',
      arguments: { orderId: 'o1' },
      mutationClass: 'business_write',
      mode: 'plan',
      preview: { amount: 10 },
    });
    expect(chat.getState().pendingPauseKind).toBe('approval');
    expect(chat.getState().pausedCallId).toBe('c9');
    expect(chat.getPendingPause()).toMatchObject({ kind: 'approval', command: 'anx.finance.refund' });

    chat.seedPendingPause(null);
    expect(chat.getPendingPause()).toBeNull();
    expect(chat.getState().pendingPauseKind).toBeNull();
    expect(chat.getState().pausedCallId).toBeNull();
  });
});

describe('loadThreadHistory usage hydration', () => {
  it('paints the last Context/Cache meter from conversations.get without a new turn', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          sent.push(command);
          if (command === 'anx.communicate.conversations.messages.list') {
            return {
              ok: true,
              data: {
                messages: [
                  { id: 'm1', role: 'user', content: 'hi', createdAt: '2026-01-01T00:00:00.000Z' },
                ],
                hasMore: false,
                oldest: null,
                newest: { messageId: 'm1', createdAt: '2026-01-01T00:00:00.000Z' },
                hasNewer: false,
              },
            };
          }
          if (command === 'anx.communicate.conversations.get') {
            return {
              ok: true,
              data: {
                usage: {
                  tokensUsed: 2000,
                  maxContextTokens: 100000,
                  contextSnapshot: { cacheHitRate: 0.49 },
                },
              },
            };
          }
          return { ok: true, data: {} };
        },
      },
      features: { contacts: false, groups: false },
    });

    const result = await chat.loadThreadHistory('c1');

    expect(result.fetched).toBe(1);
    expect(sent).toContain('anx.communicate.conversations.get');
    const panel = chat.getState().panels[chat.getState().activePanelIndex];
    expect(panel?.usage?.tokensUsed).toBe(2000);
    expect(panel?.usage?.maxContextTokens).toBe(100000);
    expect(panel?.usage?.cacheHitRate).toBe(0.49);
  });

  it('does not paint a meter for a different conversation', async () => {
    let resolveGet: (value: unknown) => void = () => {};
    const getPromise = new Promise((resolve) => {
      resolveGet = resolve;
    });
    const chat = createNexusChat({
      client: {
        send: async (command: string) => {
          if (command === 'anx.communicate.conversations.messages.list') {
            return {
              ok: true,
              data: { messages: [], hasMore: false, oldest: null, newest: null, hasNewer: false },
            };
          }
          if (command === 'anx.communicate.conversations.get') {
            return getPromise;
          }
          return { ok: true, data: {} };
        },
      },
      features: { contacts: false, groups: false },
    });

    const loading = chat.loadThreadHistory('c1');
    // Wait until c1 is rehydrated, then switch away before the meter resolves.
    for (let i = 0; i < 100 && chat.getState().panels[0]?.conversationId !== 'c1'; i += 1) {
      await Promise.resolve();
    }
    chat.rehydrateTurns([], { conversationId: 'c2', detachStream: true });
    resolveGet({ ok: true, data: { usage: { tokensUsed: 999, maxContextTokens: 1000 } } });
    await loading;

    const panel = chat.getState().panels[chat.getState().activePanelIndex];
    expect(panel?.usage?.tokensUsed).toBeUndefined();
  });

  it('routes a raw-model send through the edge relay when the model has edgeRoutes', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      agentSource: 'raw_models',
      replyPoll: { intervalMs: 0, maxAttempts: 1 },
      client: {
        send: async (command: string) => {
          sent.push(command);
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.inference.models.available') {
            return {
              ok: true,
              data: {
                models: [
                  {
                    id: 'edge-1',
                    displayName: 'Edge',
                    capabilities: ['chat_agent'],
                    category: 'chat',
                    edgeRoutes: [
                      { providerId: 'p1', intranet: ['http://10.0.0.5:3050'], internet: [] },
                    ],
                  },
                ],
              },
            };
          }
          if (command === 'anx.inference.edge.session.issue') {
            return {
              ok: true,
              data: {
                sessionToken: 't',
                edgePublicKey: 'not-a-key',
                urls: { intranet: ['http://10.0.0.5:3050'], internet: [] },
              },
            };
          }
          if (command === 'anx.inference.chat.completions') {
            return { ok: true, data: { text: 'fallback reply' } };
          }
          if (command === 'anx.communicate.conversations.messages.list') {
            return { ok: true, data: { messages: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });

    const result = await chat.sendMessage('hello', {
      conversationId: 'c1',
      modelOverride: { modelId: 'edge-1' },
    });
    expect(result.ok).toBe(true);
    // The edge rail is attempted first; the invalid key makes it fall through.
    expect(sent).toContain('anx.inference.edge.session.issue');
    expect(sent).toContain('anx.inference.chat.completions');
  });

  it('does not attempt the edge relay for a raw model without edgeRoutes', async () => {
    const sent: string[] = [];
    const chat = createNexusChat({
      agentSource: 'raw_models',
      replyPoll: { intervalMs: 0, maxAttempts: 1 },
      client: {
        send: async (command: string) => {
          sent.push(command);
          if (command === 'anx.communicate.stream-init') {
            return { ok: true, data: { endpoints: [], token: null, resourceId: 'c1' } };
          }
          if (command === 'anx.inference.models.available') {
            return {
              ok: true,
              data: {
                models: [
                  {
                    id: 'cloud-1',
                    displayName: 'Cloud',
                    capabilities: ['chat_agent'],
                    category: 'chat',
                  },
                ],
              },
            };
          }
          if (command === 'anx.inference.chat.completions') {
            return { ok: true, data: { text: 'cloud reply' } };
          }
          if (command === 'anx.communicate.conversations.messages.list') {
            return { ok: true, data: { messages: [] } };
          }
          return { ok: true, data: {} };
        },
      },
    });

    const result = await chat.sendMessage('hello', {
      conversationId: 'c1',
      modelOverride: { modelId: 'cloud-1' },
    });
    expect(result.ok).toBe(true);
    expect(sent).not.toContain('anx.inference.edge.session.issue');
    expect(sent).toContain('anx.inference.chat.completions');
  });
});
