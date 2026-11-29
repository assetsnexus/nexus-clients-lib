# @nexus/chat-home

Framework-free business logic for the Nexus chat **home dashboard** — the
screen a client shows when no conversation is selected.

It ships:

- a small widget **registry** (`defineHomeWidget`, `resolveHomeLayout`) so the
  native widgets and Nexus-app widgets compose into one ordered, toggleable list;
- **loaders** for the native blocks (notifications, installed apps, tasks/notes/
  CRM activity, recent files, pending actions);
- **permission-gap normalization** that maps an access failure onto the existing
  install/grant rails — the dashboard never invents a second permission system;
- **stale-while-revalidate caching** over the host's `ChatCacheStore` adapter;
- a `runHomeWidget` wrapper that guarantees one broken block cannot take down
  the dashboard.

The package imports neither React nor Vue. `@nexus/chat-react`, `@nexus/chat-vue2`
/ `chat-vue3` and the React Native app render the same results.

## Usage

```ts
import {
  registerNativeHomeWidgets,
  resolveHomeLayout,
  loadHomeWidget,
} from '@nexus/chat-home';

registerNativeHomeWidgets();

const layout = resolveHomeLayout({ widgets: ['notifications', 'apps', 'work'] });
const snapshot = await loadHomeWidget(layout[2], {
  command: { send: (cmd, payload) => client.send(cmd, payload) },
  cache: chatCacheStore,
  identity: { key: `${userId}:${orgId ?? 'personal'}`, userId, orgId },
  openConversation: (agentId) => chat.openConversation(agentId),
});
// paint snapshot.cached immediately, then snapshot.fresh
```

## Writing a widget

```ts
import { defineHomeWidget, registerHomeWidgets } from '@nexus/chat-home';

const myWidget = defineHomeWidget({
  id: 'xcamp-deliveries',
  titleKey: 'xcamp.home.deliveries',
  order: 60,
  async load(ctx) {
    const data = await ctx.command.send('anxcamp.deliveries.list', { limit: 5 });
    return { status: 'ok', data };
  },
});

registerHomeWidgets([myWidget]);
```

Widgets should:

- use the injected `ctx.command` (the app's own tools / region commands) and the
  injected identity — never read global state;
- return `{ status: 'empty' }` for a genuinely empty list and let thrown access
  errors become `permission` gaps;
- put only display summaries in `data` (never agent context bodies or secrets).

## Caching

`writeCachedHomeWidget` stores `ok`/`empty` results under
`home:<widget>:<identity>:<variant>` through the host cache adapter. Permission
gaps and errors are not cached, so a freshly granted permission is visible on
the next paint. The default TTL is five minutes; a host may pass its own.
