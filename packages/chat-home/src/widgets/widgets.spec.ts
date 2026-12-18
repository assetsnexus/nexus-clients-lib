import { describe, expect, it } from 'vitest';
import { runHomeWidget } from '../cache.js';
import { HomeCommandError } from '../command.js';
import type { HomeCache, HomeIdentity, HomeIdentityRef, HomeWidgetContext } from '../contracts.js';
import { notificationsWidget } from './notifications.js';
import { recentMessagesWidget } from './recent-messages.js';
import { appsWidget } from './apps.js';
import { workWidget } from './work.js';
import { workspacesWidget } from './workspaces.js';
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

function ctx(
  routes: Routes,
  identity?: Partial<HomeIdentity>,
  extra?: Partial<HomeWidgetContext>,
): HomeWidgetContext {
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
    ...extra,
  };
}

const ok = (responseObject: unknown) => ({
  responseCode: 200,
  responseObject,
});

describe('multi-identity applets', () => {
  const priv: HomeIdentityRef = {
    key: 'u1:private',
    label: 'Private',
    userId: 'u1',
    kind: 'private',
  };
  const orgA: HomeIdentityRef = {
    key: 'u1:orgA',
    label: 'Org A',
    userId: 'u1',
    orgId: 'orgA',
    kind: 'org',
  };
  const orgB: HomeIdentityRef = {
    key: 'u1:orgB',
    label: 'Org B',
    userId: 'u1',
    orgId: 'orgB',
    kind: 'org',
  };

  function multiCtx() {
    const calls: Array<{ key: string; command: string }> = [];
    const context = ctx(
      {},
      { key: 'u1:private', userId: 'u1' },
      {
        identities: [priv, orgA, orgB],
        sendAs: async (key: string, command: string, payload?: Record<string, unknown>) => {
          calls.push({ key, command });
          if (command === 'anx.objects.list') {
            if (payload?.type === 'generic:task') {
              return ok({ items: [{ id: `task-${key}`, title: `Task ${key}` }] });
            }
            if (payload?.type === 'generic:note') {
              return ok({ items: [{ id: `note-${key}`, title: `Note ${key}` }] });
            }
            return ok({ items: [] });
          }
          if (command === 'anx.tasks.list') {
            return ok({ items: [{ id: `task-${key}`, title: `Task ${key}` }] });
          }
          if (command === 'anx.notes.list') {
            return ok({ items: [{ id: `note-${key}`, title: `Note ${key}` }] });
          }
          if (command === 'anx.notification.list') {
            return ok({
              notifications: [
                { _id: `n-${key}`, title: `N ${key}`, createdAt: '2026-01-01T00:00:00.000Z' },
              ],
              total: 1,
            });
          }
          if (command === 'anx.file.list') {
            return ok({ items: [{ _id: `f-${key}`, originalName: `${key}.txt` }] });
          }
          if (command === 'anx.file.display-url') return ok({ url: null });
          return ok({ items: [] });
        },
      },
    );
    return { context, calls };
  }

  it('tasks fan out over private + every org membership', async () => {
    const { context, calls } = multiCtx();
    const out = await runHomeWidget(workWidget, context, { variant: 'tasks' });
    expect(out.status).toBe('ok');
    expect(out.data?.map((row) => row.id).sort()).toEqual([
      'task-u1:orgA',
      'task-u1:orgB',
      'task-u1:private',
    ]);
    expect(out.data?.map((row) => row.identityLabel).sort()).toEqual(['Org A', 'Org B', 'Private']);
    expect(calls.map((c) => c.key).sort()).toEqual(['u1:orgA', 'u1:orgB', 'u1:private']);
  });

  it('notes fan out over private + org identities', async () => {
    const { context, calls } = multiCtx();
    const out = await runHomeWidget(workWidget, context, { variant: 'notes' });
    expect(out.status).toBe('ok');
    expect(out.data).toHaveLength(3);
    expect(calls.map((c) => c.key).sort()).toEqual(['u1:orgA', 'u1:orgB', 'u1:private']);
  });

  it('notifications merge and dedupe across identities', async () => {
    const { context } = multiCtx();
    const out = await runHomeWidget(notificationsWidget, context);
    expect(out.status).toBe('ok');
    expect(out.data).toHaveLength(3);
    expect(out.total).toBe(3);
    expect(out.data?.map((row) => row.identityLabel).sort()).toEqual([
      'Org A',
      'Org B',
      'Private',
    ]);
  });

  it('recent files merge across identities', async () => {
    const { context } = multiCtx();
    const out = await runHomeWidget(recentFilesWidget, context);
    expect(out.status).toBe('ok');
    expect(out.data).toHaveLength(3);
  });
});

describe('recent files canvas bundling', () => {
  const routes: Routes = {
    'anx.file.list': () =>
      ok({
        items: [
          {
            _id: 'f-index',
            originalName: 'index.html',
            workspaceId: 'w1',
            folderId: 'folder-canvas',
            createdAt: '2026-01-03T00:00:00.000Z',
          },
          {
            _id: 'f-manifest',
            originalName: 'manifest.json',
            workspaceId: 'w1',
            folderId: 'folder-canvas',
            createdAt: '2026-01-02T00:00:00.000Z',
          },
          {
            _id: 'f-notes',
            originalName: 'notes.md',
            workspaceId: 'w1',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    'anx.workspace.list.all': () =>
      ok({ workspaces: [{ id: 'w1', name: 'Engineering' }] }),
    'anx.data-room.list': () => ok({ dataRooms: [] }),
    'anx.storage.workspace.folder.list': () =>
      ok({
        items: [
          { _id: 'folder-canvas', name: 'dashboard.canvas.md' },
          { _id: 'folder-plain', name: 'documents' },
        ],
      }),
    'anx.file.display-url': () => ok({ url: 'https://files.example/notes.md' }),
  };

  it('collapses a mini-app canvas folder into one row', async () => {
    const out = await runHomeWidget(recentFilesWidget, ctx(routes));
    expect(out.status).toBe('ok');
    expect(out.data).toHaveLength(2);
    const canvas = out.data?.find((row) => row.kind === 'canvas');
    expect(canvas).toMatchObject({
      id: 'folder-canvas',
      folderId: 'folder-canvas',
      name: 'dashboard.canvas.md',
      kind: 'canvas',
      workspaceId: 'w1',
    });
    expect(canvas?.url).toBeUndefined();
    expect(canvas?.openPath).toBe('bfstorage://w1/folder-canvas');
    const plain = out.data?.find((row) => row.kind === 'file');
    expect(plain).toMatchObject({ id: 'f-notes', name: 'notes.md' });
    expect(plain?.url).toBe('https://files.example/notes.md');
  });
});

describe('workspaces applet', () => {
  const routes: Routes = {
    'anx.workspace.list.all': () =>
      ok({
        workspaces: [
          {
            id: 'w1',
            name: 'Engineering',
            updatedAt: '2026-01-05T00:00:00.000Z',
            accessMode: 'owner',
            items: [
              { id: 'i1', fileId: 'f-plan', label: 'release.plan.md', mimeType: 'text/markdown' },
              { id: 'i2', fileId: 'f-notes', label: 'notes.md', mimeType: 'text/markdown' },
              { id: 'i3', fileId: 'f-pdf', label: 'deck.pdf', mimeType: 'application/pdf' },
            ],
          },
        ],
        total: 1,
      }),
  };

  it('lists own/shared workspaces with item counts', async () => {
    const out = await runHomeWidget(workspacesWidget, ctx(routes), { variant: 'workspaces' });
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({
      kind: 'workspace',
      title: 'Engineering',
      workspaceId: 'w1',
      itemCount: 3,
    });
    expect(out.data?.[0].subtitle).toContain('3 items');
    expect(out.stats?.[0].value).toBe(1);
  });

  it('shows only markdown/plan files in the Canvases tab, plans first', async () => {
    const out = await runHomeWidget(workspacesWidget, ctx(routes), { variant: 'canvases' });
    expect(out.status).toBe('ok');
    expect(out.data).toHaveLength(2);
    expect(out.data?.[0]).toMatchObject({ kind: 'canvas', plan: true, fileId: 'f-plan' });
    expect(out.data?.[1]).toMatchObject({ kind: 'canvas', plan: false, fileId: 'f-notes' });
    expect(out.stats?.[0].value).toBe(2);
  });
});

describe('recent messages applet', () => {
  const routes: Routes = {
    'anx.communicate.conversations.list': () =>
      ok({
        conversations: [
          {
            conversationId: 'c1',
            agentName: 'Selene',
            unreadCount: 2,
            lastMessagePreview: 'Hi there',
            lastMessageAt: '2026-01-02T00:00:00.000Z',
            conversationRole: 'primary',
            agentId: 'emp1',
          },
        ],
      }),
    'anx.communicate.contacts.requests.list': () =>
      ok({
        incoming: [
          {
            requestId: 'r1',
            message: 'Let us connect',
            createdAt: '2026-01-03T00:00:00.000Z',
            peer: { displayName: 'Alice' },
          },
        ],
        outgoing: [],
      }),
    'anx.ai-agents.approvals.list': () => [
      {
        approvalId: 'a1',
        gateKind: 'first_contact',
        virtualEmployeeId: 'emp1',
        preview: 'Message to Acme about a demo',
        channel: 'nexus_chat',
        createdAt: '2026-01-04T00:00:00.000Z',
      },
    ],
    'anx.ai-agents.virtual-employees.list': () => [
      { employeeId: 'emp1', name: 'Rune' },
    ],
    'anx.ai-agents.virtual-employees.list-public': () => [],
  };

  it('lists unread conversations and incoming requests, with counts', async () => {
    const out = await runHomeWidget(recentMessagesWidget, ctx(routes), { variant: 'unread' });
    expect(out.status).toBe('ok');
    expect(out.data?.map((item) => item.kind)).toEqual(['contact_request', 'conversation']);
    expect(out.data?.[1]).toMatchObject({
      conversationId: 'c1',
      unreadCount: 2,
      title: 'Selene',
    });
    expect(out.stats).toEqual([
      { id: 'unread', labelKey: 'home.recentMessages.unreadCount', value: 2, tone: 'warning' },
      { id: 'requests', labelKey: 'home.recentMessages.requestCount', value: 1, tone: 'warning' },
    ]);
    expect(out.data?.[0].review?.approve).toEqual({
      command: 'anx.communicate.contacts.request.accept',
      payload: { requestId: 'r1' },
    });
  });

  it('lists pending approvals with the agent name and a review payload', async () => {
    const out = await runHomeWidget(recentMessagesWidget, ctx(routes), { variant: 'pending' });
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ kind: 'approval', outreach: true });
    expect(out.data?.[0].title).toContain('First contact');
    expect(out.data?.[0].title).toContain('Rune');
    expect(out.data?.[0].review).toMatchObject({
      approve: { command: 'anx.ai-agents.approvals.approve', payload: { approvalId: 'a1' } },
      deny: {
        command: 'anx.ai-agents.approvals.reject',
        payload: { approvalId: 'a1' },
        commentField: 'comment',
      },
    });
    expect(out.stats).toEqual([
      { id: 'pending', labelKey: 'home.recentMessages.pendingCount', value: 1, tone: 'warning' },
      { id: 'outreach', labelKey: 'home.recentMessages.outreachCount', value: 1, tone: 'warning' },
    ]);
  });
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

  it('shows the latest four, carries the total, and exposes mark-read', async () => {
    const out = await runHomeWidget(
      notificationsWidget,
      ctx({
        'anx.notification.list': (payload) => {
          const rows = [
            { _id: 'n1', title: 'Critical', priority: 'highest', body: 'Body' },
            { _id: 'n2', title: 'High', priority: 'high' },
            { _id: 'n3', title: 'Normal', priority: 'normal' },
            { _id: 'n4', title: 'Read', priority: 'low', readAt: '2026-01-01T00:00:00Z' },
            { _id: 'n5', title: 'Overflow', priority: 'low' },
          ];
          if (payload?.unreadOnly) {
            return ok({ notifications: rows.filter((row) => !row.readAt), total: 4 });
          }
          return ok({ notifications: rows, total: 9 });
        },
      }),
    );
    expect(out.status).toBe('ok');
    expect(out.data).toHaveLength(4);
    expect(out.total).toBe(9);
    expect(out.stats).toEqual([
      { id: 'unread', labelKey: 'home.notifications.unread', value: 4, tone: 'muted' },
      {
        id: 'important',
        labelKey: 'home.notifications.important',
        value: 2,
        tone: 'warning',
      },
    ]);
    expect(out.data?.[0]).toMatchObject({ id: 'n1', priority: 'highest', attention: true });
    expect(out.data?.[1]).toMatchObject({ id: 'n2', attention: true });
    expect(out.data?.[2]).toMatchObject({ id: 'n3', attention: false });
    const unreadActions = notificationsWidget.itemActions?.(out.data?.[0]) ?? [];
    expect(unreadActions.map((a) => a.id)).toEqual(['mark-read']);
    const readActions = notificationsWidget.itemActions?.(out.data?.[3]) ?? [];
    expect(readActions).toEqual([]);
  });
});

describe('apps widget', () => {
  it('joins installed app grants with app agents from both agent rails', async () => {
    const out = await runHomeWidget(
      appsWidget,
      ctx(
        {
          'anx.oauth2.grants.list': () =>
            ok({
              items: [
                {
                  clientId: 'app1',
                  clientName: 'Acme',
                  clientLogoFileRef: '/public-files/app1.png',
                  clientHomepageUrl: 'https://acme.example',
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
          'anx.ai-agents.app-installs.list-installed': () =>
            ok({
              installs: [{ clientId: 'app1', name: 'Acme', logoFileRef: '/public-files/app1.png' }],
            }),
        },
        undefined,
        { publicFilesBaseUrl: 'https://r.example' },
      ),
    );
    expect(out.status).toBe('ok');
    expect(out.partial).toBe(false);
    expect(out.data?.map((app) => app.clientId)).toEqual(['app1', 'app2']);
    expect(out.data?.[0].agents.map((a) => a.name)).toEqual(['Rune', 'Global']);
    expect(out.data?.[0].installedOnAgentIds).toEqual(['emp1', 'emp3']);
    expect(out.data?.[0]).toMatchObject({
      name: 'Acme',
      logoUrl: 'https://r.example/public-files/app1.png',
      homepageUrl: 'https://acme.example',
    });
  });

  it('marks the current client as self and ignores a portal-launcher-only URL', async () => {
    const out = await runHomeWidget(
      appsWidget,
      ctx(
        {
          'anx.oauth2.grants.list': () =>
            ok({
              items: [
                {
                  clientId: 'self',
                  clientName: 'Self App',
                  clientHomepageUrl: 'https://self.example',
                },
                {
                  clientId: 'brain',
                  clientName: 'Brain App',
                  clientPortalLauncher: { enabled: true, launchUrl: 'https://launch.example' },
                },
              ],
            }),
          'anx.ai-agents.virtual-employees.list': () => [],
          'anx.ai-agents.virtual-employees.list-public': () => [],
          'anx.ai-agents.app-installs.list-installed': () => ok({ installs: [] }),
        },
        undefined,
        { selfClientId: 'self' },
      ),
    );
    expect(out.data?.find((app) => app.clientId === 'self')).toMatchObject({
      isSelf: true,
      homepageUrl: 'https://self.example',
    });
    const brain = out.data?.find((app) => app.clientId === 'brain');
    expect(brain?.isSelf).toBe(false);
    // A portal launcher is not the manifest's public app URL.
    expect(brain?.homepageUrl).toBeUndefined();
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
        'anx.ai-agents.app-installs.list-installed': () => ok({ installs: [] }),
      }),
    );
    expect(out.status).toBe('ok');
    expect(out.partial).toBe(true);
  });

  it('lists an installed app that has no direct grant (e.g. a dependency brain)', async () => {
    const out = await runHomeWidget(
      appsWidget,
      ctx(
        {
          'anx.oauth2.grants.list': () => ok({ items: [] }),
          'anx.ai-agents.virtual-employees.list': () => [],
          'anx.ai-agents.virtual-employees.list-public': () => [],
          'anx.ai-agents.app-installs.list-installed': () =>
            ok({
              installs: [{ clientId: 'brain', name: 'Brain App', logoFileRef: '/public-files/brain.png' }],
            }),
        },
        undefined,
        { publicFilesBaseUrl: 'https://r.example' },
      ),
    );
    expect(out.status).toBe('ok');
    expect(out.data?.map((app) => app.clientId)).toEqual(['brain']);
    expect(out.data?.[0]).toMatchObject({
      name: 'Brain App',
      logoUrl: 'https://r.example/public-files/brain.png',
    });
  });

  it('links each app to the portal settings page', async () => {
    const out = await runHomeWidget(
      appsWidget,
      ctx(
        {
          'anx.oauth2.grants.list': () => ok({ items: [{ clientId: 'app1', clientName: 'A' }] }),
          'anx.ai-agents.virtual-employees.list': () => [],
          'anx.ai-agents.virtual-employees.list-public': () => [],
          'anx.ai-agents.app-installs.list-installed': () => ok({ installs: [] }),
        },
        undefined,
        { portalBaseUrl: 'https://portal.example' },
      ),
    );
    expect(out.data?.[0].settingsUrl).toBe(
      'https://portal.example/user/settings/connected-apps?clientId=app1',
    );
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
        'anx.objects.list': () =>
          ok({ items: [{ id: 't1', title: 'Follow up', status: 'todo', dueDate: '2026-02-01' }] }),
      }),
      { variant: 'tasks' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ id: 't1', kind: 'task', title: 'Follow up', status: 'todo' });
  });

  it('surfaces app-provided tasks from the object rail', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx({
        'anx.objects.list': () =>
          ok({
            items: [
              { id: 'x1', label: 'Acme task', source: 'app', providerId: 'acme' },
            ],
          }),
      }),
      { variant: 'tasks' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({
      id: 'x1',
      kind: 'task',
      title: 'Acme task',
      source: 'app',
      providerId: 'acme',
    });
  });

  it('falls back to the native command when the object rail is unavailable', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx({
        'anx.objects.list': () => {
          throw new Error('COMMAND_NOT_FOUND');
        },
        'anx.tasks.list': () => ok({ items: [{ id: 't1', title: 'Native task' }] }),
      }),
      { variant: 'tasks' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ id: 't1', title: 'Native task' });
  });

  it('lists tasks for the private identity without an org', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx(
        { 'anx.objects.list': () => ok({ items: [{ id: 't1', title: 'Personal task' }] }) },
        { orgId: undefined },
      ),
      { variant: 'tasks' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ id: 't1', title: 'Personal task' });
  });

  it('lists projects from the object rail', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx({
        'anx.objects.list': () => ok({ items: [{ id: 'p1', name: 'Launch', status: 'active' }] }),
      }),
      { variant: 'projects' },
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({ id: 'p1', kind: 'project', title: 'Launch' });
  });

  it('lists notes without an org', async () => {
    const out = await runHomeWidget(
      workWidget,
      ctx(
        {
          'anx.objects.list': () =>
            ok({ items: [{ id: 'n1', title: 'Idea', body: 'A note body' }] }),
        },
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
      ctx(
        {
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
          'anx.file.display-url': () => ok({ url: '/public-files/files/f1.pdf' }),
        },
        undefined,
        { publicFilesBaseUrl: 'https://r.example' },
      ),
    );
    expect(out.status).toBe('ok');
    expect(out.data?.[0]).toMatchObject({
      id: 'f1',
      name: 'report.pdf',
      openPath: 'bfstorage://w1/f1',
      sizeBytes: 2048,
      source: 'workspace',
      url: 'https://r.example/public-files/files/f1.pdf',
    });
  });

  it('labels plain storage, workspaces and data rooms', async () => {
    const out = await runHomeWidget(
      recentFilesWidget,
      ctx({
        'anx.file.list': () =>
          ok({
            items: [
              { _id: 'f0', originalName: 'loose.txt' },
              { _id: 'f1', originalName: 'deal.pdf', workspaceId: 'w1' },
              { _id: 'f2', originalName: 'deck.pdf', workspaceId: 'r1' },
            ],
          }),
        'anx.workspace.list.all': () => ok({ items: [{ id: 'w1', name: 'Engineering' }] }),
        'anx.data-room.list': () => ok({ items: [{ id: 'r1', name: 'Series A' }] }),
      }),
    );
    expect(out.data?.map((f) => [f.id, f.source, f.sourceName])).toEqual([
      ['f0', 'storage', undefined],
      ['f1', 'workspace', 'Engineering'],
      ['f2', 'data_room', 'Series A'],
    ]);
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
