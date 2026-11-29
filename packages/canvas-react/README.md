# @nexus/canvas-react

React viewer for [**@nexus/canvas**](../canvas) — the framework-free canvas
core. The business logic (paths, manifest validation, sandbox/CSP builder, host
bridge, error console, storage commands) lives in `@nexus/canvas`; this package
is a thin UI adapter, so the same canvases render in the desktop client, the
mobile app and Nexus OAuth apps. A Vue adapter can mirror it later.

```tsx
import { CanvasViewer } from '@nexus/canvas-react';

<CanvasViewer
  command={{ send: (name, payload) => client.command(name, payload) }}
  canvas={{ fileId, name: 'notes.canvas.md' }}
  theme="dark"
  onEditWithAi={(prompt) => composer.insert(prompt)}
  onClose={() => setOpen(null)}
/>
```

## What it renders

- **Markdown canvases** — inline, with an optional `renderMarkdown` host hook.
- **Mini-app canvases** — `manifest.json` + entry HTML in a sandboxed iframe
  (`sandbox="allow-scripts"`, never same-origin). The iframe talks to the host
  only through the `@nexus/canvas` bridge, which enforces the manifest allowlist
  for `anx.*` commands, HTTP origins and client events.
- **Data disclosure** — a "Data access" panel lists the required/optional
  commands, HTTP origins, client events, libraries and Nexus app dependencies the
  canvas declares.
- **Scoped error console** — a badge counts only *this* canvas' errors (iframe
  runtime errors, failed/denied command + HTTP calls) with a copy button so they
  can be pasted into agent chat. Errors never break the canvas.
- **Edit with AI** — prefills the host composer with a prompt that names the
  right `anx.storage.file.*` commands; it never auto-sends.

## Notes

- `command` is the host's command rail with the user's normal identity/auth; the
  viewer adds no privileged path.
- No stylesheet: styles are inline and follow the `theme` prop (CSS variables
  are honoured by the host around it).
