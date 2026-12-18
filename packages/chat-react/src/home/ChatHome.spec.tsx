import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { CommandClient, NexusChat } from '@nexus/chat-core';
import {
  HomeCommandError,
  registerHomeFileOpenAction,
  registerHomeObjectViewResolver,
  resetHomeFileOpenActions,
  resetHomeObjectViewResolvers,
  type HomeCache,
} from '@nexus/chat-home';
import { ChatHome, type ChatHomeProps } from './ChatHome.js';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Routes = Record<string, (payload?: Record<string, unknown>) => unknown>;

const EMPTY_ROUTES: Routes = {
  'anx.notification.list': () => ({ notifications: [] }),
  'anx.oauth2.grants.list': () => ({ items: [] }),
  'anx.oauth2.client.public-branding': () => ({ clientId: 'app1', name: 'App' }),
  'anx.ai-agents.virtual-employees.list': () => [],
  'anx.ai-agents.virtual-employees.list-public': () => [],
  'anx.ai-agents.app-installs.list': () => ({ installs: [] }),
  'anx.tasks.list': () => ({ items: [] }),
  'anx.notes.list': () => ({ items: [] }),
  'anx.file.list': () => ({ items: [] }),
  'anx.file.display-url': () => ({ url: null }),
  'anx.workspace.list.all': () => ({ items: [] }),
  'anx.data-room.list': () => ({ items: [] }),
  'anx.action-inbox.list': () => ({ items: [] }),
};

function client(routes: Routes): CommandClient {
  return {
    async send(command: string, payload?: Record<string, unknown>) {
      const route = routes[command] ?? EMPTY_ROUTES[command];
      if (!route) throw new Error(`unexpected command ${command}`);
      return route(payload);
    },
  } as CommandClient;
}

function memoryCache(): HomeCache {
  const map = new Map<string, string>();
  return {
    async get(key) {
      return map.get(key) ?? null;
    },
    async set(key, value) {
      map.set(key, value);
    },
  };
}

const mounted: Array<{ container: HTMLElement; root: Root }> = [];

async function mount(
  routes: Routes,
  props: Partial<ChatHomeProps> = {},
): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  mounted.push({ container, root });
  await act(async () => {
    root.render(
      <ChatHome
        chat={{} as NexusChat}
        client={client({ ...EMPTY_ROUTES, ...routes })}
        identity={{ key: 'u1:o1', userId: 'u1', orgId: 'o1' }}
        cache={memoryCache()}
        {...props}
      />,
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
  return container;
}

afterEach(async () => {
  resetHomeFileOpenActions();
  resetHomeObjectViewResolvers();
  for (const entry of mounted.splice(0)) {
    await act(async () => entry.root.unmount());
    entry.container.remove();
  }
});

describe('ChatHome', () => {
  it('renders native widget titles and loaded items', async () => {
    const container = await mount({
      'anx.notification.list': () => ({
        notifications: [{ _id: 'n1', title: 'Lead replied', createdAt: '2026-01-02T00:00:00.000Z' }],
      }),
    });
    expect(container.textContent).toContain('Home');
    expect(container.textContent).toContain('Notifications');
    expect(container.textContent).toContain('Lead replied');
    expect(container.textContent).toContain('Apps');
    expect(container.textContent).toContain('Recent files');
  });

  it('shows the apps card with a chat action for an app-owned agent', async () => {
    const container = await mount({
      'anx.oauth2.grants.list': () => ({
        items: [{ clientId: 'app1', clientName: 'Acme', clientHomepageUrl: 'https://x' }],
      }),
      'anx.ai-agents.virtual-employees.list': () => [
        { _id: 've1', employeeId: 'emp1', name: 'Rune', oauthClientId: 'app1' },
      ],
    });
    expect(container.textContent).toContain('Acme');
    const chatButtons = Array.from(container.querySelectorAll('button')).filter(
      (button) => button.textContent === 'Chat',
    );
    expect(chatButtons).toHaveLength(1);
    const openButtons = Array.from(container.querySelectorAll('button')).filter(
      (button) => button.textContent === 'Open',
    );
    expect(openButtons).toHaveLength(1);
  });

  it('hides Open for the current client but keeps Chat', async () => {
    const container = await mount(
      {
        'anx.oauth2.grants.list': () => ({
          items: [
            {
              clientId: 'self',
              clientName: 'Self App',
              clientHomepageUrl: 'https://self.example',
            },
          ],
        }),
        'anx.ai-agents.virtual-employees.list': () => [
          { _id: 've1', employeeId: 'emp1', name: 'Rune', oauthClientId: 'self' },
        ],
      },
      { selfClientId: 'self' },
    );
    const labels = Array.from(container.querySelectorAll('button')).map((button) =>
      button.textContent,
    );
    expect(labels).toContain('Chat');
    expect(labels).not.toContain('Open');
  });

  it('hides both actions for an app without a public homepage', async () => {
    const container = await mount({
      'anx.oauth2.grants.list': () => ({
        items: [{ clientId: 'brain-app', clientName: 'Brain App' }],
      }),
      'anx.ai-agents.virtual-employees.list': () => [
        { _id: 've1', employeeId: 'emp1', name: 'Brain', oauthClientId: 'brain-app' },
      ],
    });
    const labels = Array.from(container.querySelectorAll('button')).map((button) =>
      button.textContent,
    );
    expect(labels).not.toContain('Chat');
    expect(labels).not.toContain('Open');
  });

  it('opens a Work row through the host object-view resolver', async () => {
    const onOpenUrl = vi.fn();
    registerHomeObjectViewResolver({
      id: 'app-object-view',
      canResolve: (ref) => ref.appId === 'self' && ref.type === 'generic:task',
      resolve: (ref) => `/notes?open=${ref.id}`,
    });
    const container = await mount(
      {
        'anx.objects.list': () => ({
          items: [
            {
              id: 't1',
              type: 'generic:task',
              label: 'Ship the thing',
              appId: 'self',
              providerId: 'self',
            },
          ],
        }),
      },
      { onOpenUrl },
    );
    const row = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('Ship the thing'),
    );
    expect(row).toBeTruthy();
    await act(async () => {
      row!.click();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onOpenUrl).toHaveBeenCalledWith('/notes?open=t1');
  });

  it('turns an access failure into a grant action instead of an error', async () => {
    const container = await mount({
      'anx.notification.list': () => {
        throw new HomeCommandError({ message: 'Forbidden', status: 403 });
      },
    });
    expect(container.textContent).toContain('Grant access');
  });

  it('opens a recent file in the portal when no host viewer is wired', async () => {
    const onOpenUrl = vi.fn();
    const container = await mount(
      {
        'anx.file.list': () => ({
          items: [
            {
              _id: 'f1',
              originalName: 'report.pdf',
              workspaceId: 'w1',
              createdAt: '2026-01-02T00:00:00.000Z',
            },
          ],
        }),
        'anx.workspace.list.all': () => ({ workspaces: [{ id: 'w1', name: 'Engineering' }] }),
        'anx.file.display-url': () => ({ url: 'https://files.example/report.pdf' }),
      },
      {
        identity: { key: 'u1', userId: 'u1' },
        portalBaseUrl: 'https://portal.example',
        onOpenUrl,
      },
    );
    const row = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('report.pdf'),
    );
    expect(row).toBeTruthy();
    await act(async () => {
      row!.click();
      await Promise.resolve();
    });
    expect(onOpenUrl).toHaveBeenCalledWith(
      'https://portal.example/user/storage/browser/w1?file=f1',
    );
  });

  it('uses a registered file opener before the portal', async () => {
    const open = vi.fn();
    const onOpenUrl = vi.fn();
    registerHomeFileOpenAction({ id: 'test-explorer', open });
    const container = await mount(
      {
        'anx.file.list': () => ({
          items: [
            {
              _id: 'f1',
              originalName: 'report.pdf',
              workspaceId: 'w1',
              createdAt: '2026-01-02T00:00:00.000Z',
            },
          ],
        }),
        'anx.workspace.list.all': () => ({ workspaces: [{ id: 'w1', name: 'Engineering' }] }),
        'anx.file.display-url': () => ({ url: 'https://files.example/report.pdf' }),
      },
      {
        identity: { key: 'u1', userId: 'u1' },
        portalBaseUrl: 'https://portal.example',
        onOpenUrl,
      },
    );
    const row = Array.from(container.querySelectorAll('button')).find((button) =>
      button.textContent?.includes('report.pdf'),
    );
    expect(row).toBeTruthy();
    await act(async () => {
      row!.click();
      await Promise.resolve();
    });
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0]?.[0]).toMatchObject({
      id: 'f1',
      workspaceId: 'w1',
      source: 'workspace',
      kind: 'file',
    });
    expect(onOpenUrl).not.toHaveBeenCalled();
  });

  it('renders the work tabs and notes variant', async () => {
    const container = await mount({
      'anx.notes.list': () => ({ items: [{ id: 'n1', title: 'Idea', body: 'A note' }] }),
    });
    expect(container.textContent).toContain('Work');
    expect(container.textContent).toContain('Tasks');
    expect(container.textContent).toContain('Notes');
    expect(container.textContent).toContain('CRM activity');
  });
});
