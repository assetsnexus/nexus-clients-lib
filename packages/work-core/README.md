# @nexus/work-core

Framework-free logic for the Nexus tasks/projects surfaces. No React/Vue, no
network calls — the portal, the Nexus app and the desktop app share it.

## What it covers

- **Identity** — `identityKind(actor)` → `individual` / `org_member` /
  `org_admin`; `canManage(actor)`; `identityLabel(actor, orgName)` for the
  identity badge (never a raw id).
- **Soft delete / trash** — `isDeleted`, `canRestore`, `canPurge`,
  `trashSummary`. Mirrors the backend: `anx.tasks.delete` soft-deletes, an
  admin/owner (or the author/assignee) can restore, only an admin/owner can
  purge, and the retention cron hard-deletes after the window.
- **Visibility** — `canSeeRow(row, actor)`. A personal row is never visible to a
  business org (even to its owner while acting in that org); an org row is
  visible to org members, except `self`/`as_task` rows limited to the author and
  assignee. Client-side preview only — the backend is the authority.

## Usage

```ts
import { identityKind, canRestore, canSeeRow } from '@nexus/work-core';

const kind = identityKind({ userId, orgId, isOrgAdmin }); // 'org_admin'
const rows = tasks.filter((t) => canSeeRow(t, actor));
```

## Test

```bash
npm test -w @nexus/work-core
```
