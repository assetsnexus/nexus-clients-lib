# Nexus partner SDK (`@nexus/*`)

Publishable TypeScript packages for integrating with Nexus (Login with Nexus, commands API, chat, webhooks).

## Screenshots

![3D scene render: robot arm, PCB and wheeled base](docs/screenshots/scene-3d.png)

## Packages

| Package | Purpose |
|---|---|
| [`@nexus/commands-client`](packages/commands-client) | Command envelope, SCA/2FA, OAuth helpers, region discovery |
| [`@nexus/webhooks`](packages/webhooks) | HMAC verification + typed privacy/subscription event handlers |
| [`@nexus/notifications-core`](packages/notifications-core) | Headless notification routing, actions, and Ask AI context |
| [`@nexus/chat-core`](packages/chat-core) | Headless chat (framework-free) |
| [`@nexus/chat-vue2`](packages/chat-vue2) | Vue 2.7 UI adapter (portal) |
| [`@nexus/chat-vue3`](packages/chat-vue3) | Vue 3 reference UI (docs / partners) |
| [`@nexus/sphere-core`](packages/sphere-core) | Framework-free Sphere (virtual org) wizard |

## Hard rules

- No imports from `anx-portal-management_2` or `anx-region-node_2` source trees.
- Dual ESM + CJS via `exports` maps; `sideEffects: false`.
- Semver starts at `0.1.0`.

## Develop

```bash
npm install
npm run build
npm test
```

See `examples/` for runnable minimal integrations.

## GitLab: one repo, not one repo per package

Keep this **npm workspaces monorepo**. Each `packages/*` directory is an npm package (`@nexus/...`), not a git repository.

Push this tree to a **single** GitLab project (recommended path: `nexus/anx-npm-modules` so the `@nexus` scope matches the GitLab group). CI publishes tarballs to that project's **Package Registry**.

| Package | npm name |
|---|---|
| `packages/commands-client` | `@nexus/commands-client` |
| `packages/webhooks` | `@nexus/webhooks` |
| `packages/notifications-core` | `@nexus/notifications-core` |
| `packages/chat-core` | `@nexus/chat-core` |
| `packages/chat-vue2` | `@nexus/chat-vue2` |
| `packages/chat-vue3` | `@nexus/chat-vue3` |
| `packages/sphere-core` | `@nexus/sphere-core` |

Do not rename to `@anx/*` — portal, peers, and examples already import `@nexus/*`.

### Publish

On the default branch and on tags, `.gitlab-ci.yml` runs `npm run build` then `scripts/publish-gitlab.sh`. A version that already exists in the registry is skipped; bump `version` in the package's `package.json` to release.

`publishConfig.access` is `public` because npm 7+ requires that for scoped packages. GitLab still treats the tarball as project-private (enable **Settings → General → Visibility → Package registry**).

### Consume from another GitLab project (portal, app, …)

CI/CD variables on the **consumer**:

- `NEXUS_NPM_PROJECT_ID` — numeric project id of this repo (Package Registry), **or**
- `NEXUS_NPM_MODULES_PROJECT` — git path (`nexus/anx-npm-modules`) if you want a clone fallback before the first publish

Allow the consumer's job token to read this project: **Settings → CI/CD → Job token permissions** (inbound from portal).

`.npmrc` used in CI (do not commit tokens):

```
@nexus:registry=${CI_API_V4_URL}/projects/<NEXUS_NPM_PROJECT_ID>/packages/npm/
//<gitlab-host>/api/v4/projects/<id>/packages/npm/:_authToken=${CI_JOB_TOKEN}
always-auth=true
```

If this project lives under group `nexus`, the instance endpoint also works: `${CI_API_V4_URL}/packages/npm/`.

Local portal development keeps `file:../anx-npm-modules/packages/...` — no GitLab token required.

## Install from GitHub (external apps)

The public mirror is `github.com/assetsnexus/nexus-clients-lib`. Release tags such as `sdk-v0.5.42` cover `@nexus/commands-client`, `@nexus/webhooks`, and `@nexus/privacy` together. `dist/` is not in git. Each of those packages runs `prepare` on install (`scripts/git-prepare.mjs`), which builds one package at a time so privacy can typecheck against the webhooks declarations. Its `tsconfig` does not depend on the monorepo root.

pnpm 10:

```json
{
  "dependencies": {
    "@nexus/commands-client": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/commands-client",
    "@nexus/webhooks": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/webhooks",
    "@nexus/privacy": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/privacy"
  },
  "pnpm": {
    "onlyBuiltDependencies": ["@nexus/commands-client", "@nexus/webhooks", "@nexus/privacy"]
  }
}
```

`onlyBuiltDependencies` is required.

Chat UI packages ship from the same tag (they build via their own `prepare` scripts):

```json
{
  "dependencies": {
    "@nexus/chat-core": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/chat-core",
    "@nexus/chat-react": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/chat-react",
    "@nexus/page-agent": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/page-agent"
  },
  "pnpm": {
    "onlyBuiltDependencies": ["@nexus/chat-core", "@nexus/chat-react", "@nexus/page-agent"]
  }
}
```

Every package listed above runs `prepare`, so every one of them belongs in
`onlyBuiltDependencies`. `@nexus/wake-word` is an optional peer of `chat-react`: it is
imported lazily and is never needed to build or to import `chat-react`, which is why
`chat-react` now externalizes it.
 Without it pnpm 10 does not run `prepare`, and the install has no `dist/`. The machine that runs `pnpm install` needs `git` and outbound access to GitHub.

The same tag also ships `@nexus/chat-vue2`, `@nexus/chat-vue3`,
`@nexus/meetings-core` (+ `meetings-react` / `meetings-vue2` / `meetings-vue3`),
`@nexus/voice-capture`, `@nexus/storage-browser`, and `@nexus/wake-word` — add any you
depend on to `onlyBuiltDependencies` the same way.

### Payments (`sdk-v0.5.42`)

`@nexus/payments-core` is the headless "pay / buy" client for marketplace offers
(app subscriptions, prepaid credits, top-ups) plus a Stripe Payment Element
helper. It wraps `anx.marketplace.*` and `anx.subscription.credits.*` behind a
small typed surface, so desktop, the Nexus app, and OAuth apps share one
implementation. The element mounts `payment` (not `card`), so Wero, SEPA,
Klarna, iDEAL and Bancontact appear next to cards.

```json
{
  "dependencies": {
    "@nexus/payments-core": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/payments-core"
  },
  "pnpm": {
    "onlyBuiltDependencies": ["@nexus/payments-core"]
  }
}
```

`@nexus/commands-client` is a peer. React Native has no DOM: use the headless
client there and a WebView (or the native Stripe SDK) for the element.

### Spheres (`sdk-v0.5.42`)

`@nexus/sphere-core` is a framework-free wizard for Spheres (virtual orgs):
create, read, checklist, invite, archive/restore/promote.

```json
{
  "dependencies": {
    "@nexus/sphere-core": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/sphere-core"
  }
}
```

### Canvases (`sdk-v0.5.42`)

`@nexus/canvas` is the framework-free canvas core (paths, manifest, sandbox,
storage commands, document loader, live-reload watcher, portable opener) and
`@nexus/canvas-react` is the React viewer. A canvas is either a markdown file or a
folder with `manifest.json` + an entry file, stored in a normal storage bucket.

```json
{
  "dependencies": {
    "@nexus/canvas": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/canvas",
    "@nexus/canvas-react": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/canvas-react"
  },
  "pnpm": {
    "onlyBuiltDependencies": ["@nexus/canvas", "@nexus/canvas-react"]
  }
}
```

`@nexus/canvas-react` has `@nexus/canvas`, `react`, and `react-dom` as peers. The
canvas commands are the generic storage commands (`anx.storage.file.read-text`,
`apply-edits`, `create-text`, `stream-token`), so the same rail works for any
file-backed surface, not only canvases.

### Post-quantum and key helpers (`sdk-v0.5.42`)

`@nexus/keys-core` is the generic key-export archive (`anxkeyexport` v1 `scrypt`/`rsa` + v2 `mlkem`) and the expiring/cancelable share-link helpers. `@nexus/commands-client` gains opt-in command-payload encryption (`NexusClient({ crypto: true })`) and key-change warnings/rehandshake. Client-side sealing supports **ML-KEM-768** (`alg: 'ml-kem-768-hkdf-sha256-aes256gcm'`, via `@noble/post-quantum`, byte-compatible with the region) with P-256 as a fallback; use `generateMlKemIdentity()` / `createMlKemIdentity()` and publish the SPKI via `anx.crypto.keys.publish`. Both are additive; existing apps need no change. Requires Node.js 24+ (native ML-KEM/ML-DSA and the TLS hybrid group).

```json
{
  "dependencies": {
    "@nexus/keys-core": "github:assetsnexus/nexus-clients-lib#sdk-v0.5.42&path:/packages/keys-core"
  }
}
```

### Cross-app app-kit helpers (`sdk-v0.5.19`)

`@nexus/commands-client/app-kit` now exports the cross-app manifest helpers:
`createAppManifest` (canonical JSON + `catalogHash`), `diffAppManifest` for the
boot re-seed no-op, the consent dependency readers (`requirementAction`,
`blocksApproval`, `pendingRequirements`), and the pure tool-exposure rule
(`isToolExposed`, `exposedTools`, `disabledNativeCommands`) so an app can predict
what a linked consumer sees without re-deriving the region's logic.

## Security

`sdk-v0.5.14` clears the consumer-facing dependency advisories:

- `dompurify` is `^3.4.17` in `chat-react` / `chat-vue2` / `chat-vue3` (was `^3.3.2`).
- `chat-react` replaced the abandoned `xlsx@0.18.5` (no npm fix) with the maintained
  `@e965/xlsx` fork.
- `media-generation-vue2` moved `three` / `@pixiv/three-vrm` to `peerDependencies` so
  hosts keep a single `three`; `storage-browser` moved `@nexus/files-core` to a peer.


