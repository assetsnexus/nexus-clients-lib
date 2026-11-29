# @nexus/canvas

Framework-free primitives for Nexus **canvases** — markdown documents and
sandboxed HTML/CSS/JS mini-apps stored in a storage bucket.

It ships:

- **path rules** for private, org-shared, and member-private canvases
  (`defaultCanvasPath`, `canvasFileName`, `isCanvasName`);
- **manifest validation** (`parseCanvasManifest`) for the version-1
  `manifest.json` — declared `anx.*` commands (required/optional), HTTP
  origin/method allowlists, client events, and libraries;
- **allowlist checks** (`isCommandAllowed`, `isHttpAllowed`,
  `isClientEventAllowed`, `describeCanvasPermissions`);
- a **strict SRCDoc/CSP builder** (`buildCanvasSrcdoc`, `buildCanvasCsp`) that
  injects the policy and the bridge before any canvas script;
- a **parent-side bridge** (`createCanvasHostBridge`) that runs declared
  commands/HTTP/client events on the host's normal rails and rejects everything
  else.

The iframe must be mounted with `sandbox="allow-scripts"` (no
`allow-same-origin`). The canvas has no direct network (`connect-src 'none'`);
HTTP goes through the parent bridge and is checked against the manifest.

```ts
const parsed = parseCanvasManifest(json);
if (!parsed.ok) throw new Error(parsed.errors.join('\n'));

const srcdoc = buildCanvasSrcdoc(parsed.manifest, { html, css, js });
const bridge = createCanvasHostBridge({
  manifest: parsed.manifest,
  target: iframeRef.current?.contentWindow ?? null,
  grantedOptionalCommands,
  host: {
    command: (cmd, payload) => client.send(cmd, payload),
    http: (req) => fetchViaHost(req),
    clientEvents: { navigate: (p) => router.push(String(p.path)) },
  },
});
window.addEventListener('message', (event) => void bridge.handleMessage(event));
```
