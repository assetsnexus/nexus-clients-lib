import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { CommandClient, NexusChat } from '@nexus/chat-core';
import { HomeCommandError, type HomeCache } from '@nexus/chat-home';
import { ChatHome } from './ChatHome.js';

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

async function mount(routes: Routes): Promise<HTMLElement> {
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
      />,
    );
  });
  await act(async () => {
    await Promise.resolve();
  });
  return container;
}

afterEach(async () => {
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
        items: [{ clientId: 'app1', clientName: 'Xcamp', clientHomepageUrl: 'https://x' }],
      }),
      'anx.ai-agents.virtual-employees.list': () => [
        { _id: 've1', employeeId: 'emp1', name: 'Rune', oauthClientId: 'app1' },
      ],
    });
    expect(container.textContent).toContain('Xcamp');
    const chatButtons = Array.from(container.querySelectorAll('button')).filter(
      (button) => button.textContent === 'Chat',
    );
    expect(chatButtons).toHaveLength(1);
  });

  it('turns an access failure into a grant action instead of an error', async () => {
    const container = await mount({
      'anx.notification.list': () => {
        throw new HomeCommandError({ message: 'Forbidden', status: 403 });
      },
    });
    expect(container.textContent).toContain('Grant access');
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
