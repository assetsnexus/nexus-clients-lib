# @nexus/sphere-core

Framework-free helper for creating and managing **Spheres** (virtual orgs)
through the Nexus command API.

A Sphere is a collaboration container with its own projects, notes, files,
rooms and agents. It can later be promoted to a real organisation in place
(same id).

## Install

```bash
npm install @nexus/sphere-core @nexus/commands-client
```

## Usage

```ts
import { NexusClient } from '@nexus/commands-client';
import { createSphereWizard } from '@nexus/sphere-core';

const client = new NexusClient({ baseUrl, tokenProvider });
const spheres = createSphereWizard(client);

// Create a Sphere for a generic initiative type.
const garden = await spheres.create('community_garden', 'Community garden');

// Read the setup checklist (rows are mirrored as tasks by the region).
const checklist = await spheres.checklist(garden.id);
for (const row of checklist.checks) {
  if (row.level !== 'ok') console.log(row.message, row.fix);
}

// Invite a member organisation, then archive/restore/promote.
await spheres.inviteMemberOrg(garden.id, 'org-123', 'member');
await spheres.archive(garden.id);
await spheres.restore(garden.id);
```

## Initiative types

The package ships three **generic** example types (`community_garden`,
`energy_cooperative`, `neighbourhood_sensors`) that map to a Sphere `kind` and
a hosting placement. They are examples only — an app can define its own mapping
and pass `customFields` through `create`.

## Client contract

The wizard only needs a `send(command, payload)` method that returns
`{ ok, data?, error? }`. `@nexus/commands-client`'s `NexusClient` satisfies it,
and a fake can be used in tests.

## Commands used

- `anx.sphere.create`, `anx.sphere.get`, `anx.sphere.list`
- `anx.sphere.setup.checklist`
- `anx.sphere.members.invite`
- `anx.sphere.archive`, `anx.sphere.restore`, `anx.sphere.promote`
