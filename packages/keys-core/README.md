# @nexus/keys-core

Generic key-export archive and expiring share-link helpers for Nexus clients.

This package contains **standard crypto with no secrets and no internal policy**,
so partner apps and Nexus apps can reuse the same archive and share-link format
the region uses.

## In scope

- `sealKeyExportArchive` / `openKeyExportArchive` — the `anxkeyexport` archive:
  - `v1:scrypt` — passphrase KDF (scrypt) + AES-256-GCM.
  - `v1:rsa` — recipient key wrap (RSA-OAEP-SHA256) + AES-256-GCM.
  - `v2:mlkem` — ML-KEM-768 → HKDF-SHA256 → AES-256-GCM (Node 24+).
- `shareLinkExpiryFromTtl`, `isShareLinkActive`, `canViewShareLink`,
  `recordShareLinkView`, `revokeShareLink` — expiring/cancelable share links
  (TTL clamp, view cap, audience, email allowlist).

## Out of scope (stays in the region)

Authority/policy (org owner/special role, region admin/dual control), 2FA
authorization metadata, dynamic-linking hashes and internal identifiers.

## Key backup is optional (and app-declared)

Nexus pulling a user's/org's keys and backups on a **user-triggered export** is
**optional**. It is a compliance setting on the integrating app's manifest, not a
platform default: most cloud apps do not implement it, and an app may instead
manage its own keys and backups. It matters for compliance regimes such as
BSI C5 (key management / key backup).

**Recommended:** an app that stores user/org data can declare a **required sidecar** in its manifest (`sidecarCatalog`) or blueprint; the asset self-deploys it on the asset or registry. For **edge-hosted Spheres** (the `self_hosted` placement: a Nexus asset with a sub `anx-region-node` sidecar on a VM or edge/office hardware), that sidecar is what backs up the app's data and keys for recovery. The component reuses this package's archive format; the region keeps the authority/2FA policy.

## Usage

```ts
import { sealKeyExportArchive, openKeyExportArchive } from '@nexus/keys-core';

const archive = sealKeyExportArchive(payload, { passphrase: 'correct horse' });
const opened = openKeyExportArchive(archive, { passphrase: 'correct horse' });
```

Requires Node.js 24+ (native ML-KEM/ML-DSA and the TLS hybrid group).
