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

## Opening a file from Recent files

The SDK does not assume a host has a storage explorer or a viewer. A host that
does registers an opener; otherwise a click opens the file in the current
region's Nexus portal storage browser. The portal origin is taken from
`portalBaseUrl` when the host passes it, or derived from `regionBaseUrl`.

```ts
import {
  registerHomeFileOpenAction,
  homeFilePortalUrl,
} from '@nexus/chat-home';

// The host's own explorer/viewer. Lower priority runs first; return false from
// `canOpen` when this opener does not handle the file.
const off = registerHomeFileOpenAction({
  id: 'my-app.storage',
  priority: 10,
  canOpen: (file) => Boolean(file.id),
  open: (file) => myExplorer.open({ bucketId: file.workspaceId, fileId: file.id }),
});

// On unmount:
off();
```

A consumer with no opener gets the portal deep link
(`/user/storage/browser/<bucketId>?file=<fileId>`, `/b2b/...` for an org row),
or `openPath` (`bfstorage://…`) as the last resort. Use `openHomeFile` directly
when a custom surface needs the same decision:

```ts
import { openHomeFile } from '@nexus/chat-home';

await openHomeFile(file, {
  portalBaseUrl: config.portalOrigin,
  onOpenUrl: (url) => window.open(url, '_blank', 'noopener'),
});
```

`openHomeFile` returns `{ via: 'host' | 'action' | 'portal' | 'deep-link' |
'unavailable' }` and never throws. Pass `events` (a `HomeFileOpenEventSink`) to
receive `file.open`, `file.opened` and `file.open_failed`; the sink is shaped
like `sessions.events`, so a host can forward the events to the SDK event bus.

## Opening a Work object in your own app

The Work applet reads `anx.objects.list`; a row may belong to Nexus or to an
installed app. Register a resolver for the objects you own so a click opens your
viewer instead of a generic deep link:

```ts
import { registerHomeObjectViewResolver, fillObjectViewPath } from '@nexus/chat-home';

const off = registerHomeObjectViewResolver({
  id: 'my-app.objects',
  priority: 10,
  canResolve: (ref) => ref.appId === MY_CLIENT_ID,
  resolve: (ref) =>
    ref.type === 'generic:task'
      ? fillObjectViewPath('/notes?open={id}', ref.id)
      : null,
});
```

Declare the same path in the app manifest's `objectTypes[].view.path` so the
route and the Nexus object declaration cannot drift. The resolver receives
`{ id, type, kind, appId, providerId, source, label, edit, row }`; `row` is the
mapped Work row, never a token or a note body. Work rows without a resolver and
without a `deepLink` stay inert.

## Caching

`writeCachedHomeApplet` stores `ok`/`empty` results under
`home:<applet>:<identity-scope>:<variant>` through the host cache adapter. The
scope covers the whole identity set, so adding/removing a membership refreshes
the merged result. Permission gaps and errors are not cached, so a freshly
granted permission is visible on the next paint. The default TTL is five
minutes; a host may pass its own.
