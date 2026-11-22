# @nexus/chat-react

React 19 UI for Nexus messenger embeds (WebView, portal experiments). Headless logic lives in [`@nexus/chat-core`](../chat-core).

## Install

```bash
npm install @nexus/chat-react @nexus/chat-core react react-dom
```

Monorepo dev: this package depends on `file:../chat-core`.

## Mount

```tsx
import { NexusChatApp, createNexusChat } from '@nexus/chat-react';
import '@nexus/chat-react/style.css';

const chat = createNexusChat({ client: myCommandClient });

root.render(
  <NexusChatApp
    chat={chat}
    client={myCommandClient}
    theme={{ colorAccent: '#6ea8fe', density: 'comfortable' }}
    features={{ adminPanels: false }}
    onPostToHost={(msg) => nativeBridge.postMessage(JSON.stringify(msg))}
  />,
);
```

Or pass `createOptions` instead of a pre-built `chat` instance.

## Widget shell

`NexusChatWidgetShell` wraps `NexusChatApp` in a floating/split shell for hosts
without their own window manager. It is draggable and resizable in floating mode,
docks as a split pane, and persists mode/layout in `localStorage`.

```tsx
import { NexusChatWidgetShell } from '@nexus/chat-react';
import '@nexus/chat-react/style.css';

<NexusChatWidgetShell
  client={myCommandClient}
  title="Nexus chat"
  storageKey="acme-chat-v1"
  defaultMode="floating"
  grantUrl="/api/auth/nexus/start?prompt=consent"
/>
```

Props: `title`, `storageKey`, `defaultMode` (`floating` | `split`),
`defaultWidth` / `defaultHeight`, `minWidth` / `minHeight`, `maxWidthRatio` /
`maxHeightRatio`, `splitRatio` (0.22–0.7), `onModeChange`; every other
`NexusChatApp` prop is forwarded.

## Missing permissions

When the app grant refuses a command while the chat surface loads,
`ChatState.permissionDenied` lists `{ command, message }`. `NexusChatApp` shows
a banner and, when `grantUrl` is set, a **Grant in Nexus** link. The rest of the
chat keeps working; one denied command does not abort the contact load. Point
`grantUrl` at your app's OAuth start endpoint with `prompt=consent` so the user
lands on the same consent screen they saw during login.

## CSS variables

Theme tokens are applied on the root `.nexus-chat` element (see `themeToCssVars`):

| Variable | Purpose |
|----------|---------|
| `--nx-chat-bg` | App background |
| `--nx-chat-surface` | Panels / composer |
| `--nx-chat-text` | Primary text |
| `--nx-chat-muted` | Secondary text |
| `--nx-chat-accent` | Buttons / highlights |
| `--nx-chat-border` | Dividers |
| `--nx-chat-font` | Font family |
| `--nx-chat-font-size` | Base size |
| `--nx-chat-radius` | Corner radius |
| `--nx-chat-gap` / `--nx-chat-pad` | Spacing (density) |

## Slots

Optional `slots` prop on `NexusChatApp`:

- `header` — top bar
- `composer` — replace default textarea composer
- `empty` — empty thread state
- `contactRow` — custom contact list row

## Feature flag: `adminPanels`

`features.adminPanels` defaults to **`false`**. When enabled, the header shows an **Admin** toggle with placeholder routes: Brain, Memory, Automations, Cost, Proxy key.

Other flags mirror `@nexus/chat-core` `ChatFeatures` (`groups`, `calls`, …).

## WebView host bridge

`createHostBridge` / `listenWindowMessages` typed `postMessage` contract:

**Shell → SDK:** `auth`, `theme`, `locale`, `route` (`chat` \| `scene`), `openContact`

**SDK → shell:** `minimize`, `unread`, `openScene`, `voiceActive`

Pass `onPostToHost` to `NexusChatApp` to emit SDK messages.

## Participant presence (VRM / voice)

`parseParticipantPresenceV1`, `createPresenceStore`, `readPresenceFromProfile`, and `writePresenceIntoProfilePatch` help persist avatar/voice prefs when the backend has no dedicated field yet.

When saving profiles via existing region commands, merge `writePresenceIntoProfilePatch(doc)` into `user.profile` or `membership.publicProfile` (sets nested `presence` plus soft `vrmUrl` / `avatar3dUrl`).

## Local dev playground

```bash
cd packages/chat-react
npm install
npm run dev
```

Opens `dev/index.html` with a mock `CommandClient` (port **5179**).

## Build

```bash
npm run build   # dist/index.mjs, dist/index.js, dist/style.css
npm run typecheck
npm test
```
