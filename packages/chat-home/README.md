# @nexus/chat-home

Framework-free business logic for the Nexus chat **home dashboard** — the
screen a client shows when no conversation is selected.

Each card on that dashboard is an **applet**. It ships:

- a small applet **registry** (`defineHomeApplet`, `resolveHomeAppletLayout`) so
  the native applets and Nexus-app applets compose into one ordered, toggleable
  list (the `*Widget*` names remain as compatibility aliases);
- **loaders** for the native applets (notifications, installed apps, tasks/notes/
  CRM activity, recent files, pending actions);
- **multi-identity fan-out**: a Nexus client manages the private context plus
  every org membership, so org-scoped applets query all memberships and the
  results merge/dedupe with an identity label (`appletIdentities`, `sendAs`);
- **permission-gap normalization** that maps an access failure onto the existing
  install/grant rails — the dashboard never invents a second permission system;
- **stale-while-revalidate caching** over the host's `ChatCacheStore` adapter;
- a `runHomeApplet` wrapper that guarantees one broken applet cannot take down
  the dashboard.

The package imports neither React nor Vue. `@nexus/chat-react`, `@nexus/chat-vue2`
/ `chat-vue3` and the React Native app render the same results.

## Usage

```ts
import {
  registerNativeHomeApplets,
  resolveHomeAppletLayout,
  loadHomeApplet,
} from '@nexus/chat-home';

registerNativeHomeApplets();

const layout = resolveHomeAppletLayout({ widgets: ['notifications', 'apps', 'work'] });
const snapshot = await loadHomeApplet(layout[2], {
  command: { send: (cmd, payload) => client.send(cmd, payload) },
  cache: chatCacheStore,
  identity: { key: `${userId}:${orgId ?? 'personal'}`, userId, orgId },
  identities,          // private + every org membership
  sendAs,              // (identityKey, command, payload) => Promise<unknown>
  publicFilesBaseUrl,  // absolutizes /public-files logos
  openConversation: (agentId) => chat.openConversation(agentId),
});
// paint snapshot.cached immediately, then snapshot.fresh
```

## Writing an applet

```ts
import { defineHomeApplet, registerHomeApplets } from '@nexus/chat-home';

const myApplet = defineHomeApplet({
  id: 'xcamp-deliveries',
  titleKey: 'xcamp.home.deliveries',
  order: 60,
  async load(ctx) {
    const data = await ctx.command.send('anxcamp.deliveries.list', { limit: 5 });
    return { status: 'ok', data };
  },
});

registerHomeApplets([myApplet]);
```

Applets should:

- use the injected `ctx.command` (the app's own tools / region commands) and the
  injected identity — never read global state;
- use `ctx.identities` + `ctx.sendAs` for org-scoped data instead of assuming the
  active identity is an org;
- return `{ status: 'empty' }` for a genuinely empty list and let thrown access
  errors become `permission` gaps;
- put only display summaries in `data` (never agent context bodies or secrets).

## Caching

`writeCachedHomeApplet` stores `ok`/`empty` results under
`home:<applet>:<identity-scope>:<variant>` through the host cache adapter. The
scope covers the whole identity set, so adding/removing a membership refreshes
the merged result. Permission gaps and errors are not cached, so a freshly
granted permission is visible on the next paint. The default TTL is five
minutes; a host may pass its own.
