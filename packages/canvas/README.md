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

## Opening a canvas (host view or portal)

`openCanvas(target, host)` opens a canvas in the host's native view when one
exists, and otherwise redirects to the current region's portal deep link. The
portal origin is derived from the region URL (`*.region.<suffix>` →
`portal.<suffix>`) unless the host passes one explicitly.

```ts
import { openCanvas } from '@nexus/canvas';

await openCanvas(
  { workspaceId, fileId, name },
  {
    // Electron / mobile / desktop: return false to fall back to the portal.
    openCanvas: (target) => bridge.openCanvasWindow(target),
    openExternal: (url) => bridge.openExternal(url),
    regionBaseUrl: config.nexusIssuer,     // or pass portalBaseUrl
  },
);
// → 'host' | 'portal' | 'unavailable'
```

Portal links are `/user|/b2b/workspaces/:workspaceId?fileId=…&folderId=…`.
