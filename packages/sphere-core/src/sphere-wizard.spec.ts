import { describe, it, expect } from 'vitest';
import {
  SphereWizard,
  createSphereWizard,
  SPHERE_INITIATIVE_TYPES,
  SphereCommandError,
  type SphereCommandClient,
} from './sphere-wizard';

/** A tiny in-memory fake of the region's Sphere commands. */
function makeFakeClient() {
  const spheres = new Map<string, any>();
  const calls: Array<{ command: string; payload: any; options?: any }> = [];
  let seq = 0;

  const client: SphereCommandClient = {
    async send<T = unknown>(command: string, payload: Record<string, unknown> = {}, options?: any) {
      calls.push({ command, payload, options });
      const p = payload as any;
      switch (command) {
        case 'anx.sphere.create': {
          const id = `sphere-${++seq}`;
          const org = {
            id,
            name: p.name,
            description: p.description,
            sphere: { kind: p.kind, status: 'active', customFields: p.customFields, access: p.access },
            hosting: p.hosting,
            responsibleOrgs: p.responsibleOrgs,
          };
          spheres.set(id, org);
          return { ok: true, data: { org } as T };
        }
        case 'anx.sphere.get': {
          const org = spheres.get(p.orgId);
          return org
            ? { ok: true, data: { org } as T }
            : { ok: false, error: { code: 'NOT_FOUND', message: 'Sphere not found' } };
        }
        case 'anx.sphere.list':
          return { ok: true, data: { orgs: [...spheres.values()] } as T };
        case 'anx.sphere.setup.checklist':
          return {
            ok: true,
            data: {
              checks: [{ id: 'public_page', level: 'warn', message: 'Not published', fix: 'Publish it' }],
              placement: spheres.get(p.orgId)?.hosting?.placement ?? 'home',
            } as T,
          };
        case 'anx.sphere.members.invite':
          return { ok: true, data: { membership: { orgId: p.orgId, memberOrgId: p.memberOrgId } } as T };
        case 'anx.sphere.archive': {
          const org = spheres.get(p.orgId);
          if (org) org.sphere.status = 'archived';
          return { ok: true, data: { org } as T };
        }
        case 'anx.sphere.restore': {
          const org = spheres.get(p.orgId);
          if (org) org.sphere.status = 'active';
          return { ok: true, data: { org } as T };
        }
        case 'anx.sphere.promote': {
          const org = spheres.get(p.orgId);
          if (org) org.sphere.status = 'promoted';
          return { ok: true, data: { org } as T };
        }
        case 'anx.sphere.access.get': {
          const org = spheres.get(p.orgId);
          if (!org) return { ok: false, error: { code: 'NOT_FOUND', message: 'Sphere not found' } };
          return {
            ok: true,
            data: { access: org.sphere.access ?? { profileVisibility: 'private', joinPolicy: 'closed' } } as T,
          };
        }
        case 'anx.sphere.access.set': {
          const org = spheres.get(p.orgId);
          if (!org) return { ok: false, error: { code: 'NOT_FOUND', message: 'Sphere not found' } };
          org.sphere.access = p.access;
          return { ok: true, data: { org } as T };
        }
        case 'anx.sphere.app.list':
          return { ok: true, data: { spheres: [...spheres.values()] } as T };
        case 'anx.sphere.app.annotate': {
          const org = spheres.get(p.sphereId);
          if (!org) return { ok: false, error: { code: 'NOT_FOUND', message: 'Sphere not found' } };
          org.sphere.appAnnotations = [
            ...(org.sphere.appAnnotations || []),
            { clientId: 'client-1', objectRef: p.objectRef, label: p.label },
          ];
          return { ok: true, data: { org } as T };
        }
        case 'anx.sphere.agent.list':
          return { ok: true, data: { agents: [{ id: 'a1', name: 'Garden' }] } as T };
        case 'anx.sphere.agent.configure':
          return { ok: true, data: { agent: { id: p.agentId || 'a1', ...p } } as T };
        default:
          return { ok: false, error: { code: 'COMMAND_NOT_FOUND', message: command } };
      }
    },
  };
  return { client, spheres, calls };
}

describe('SphereWizard', () => {
  it('creates each generic initiative type with the right kind and placement', async () => {
    const { client, calls } = makeFakeClient();
    const wizard = new SphereWizard(client);

    const garden = await wizard.create('community_garden', 'Community garden');
    expect(garden).toMatchObject({ kind: 'community', placement: 'home', status: 'active' });

    const coop = await wizard.create('energy_cooperative', 'Energy cooperative');
    expect(coop).toMatchObject({ kind: 'initiative', placement: 'managed' });

    const sensors = await wizard.create('neighbourhood_sensors', 'Neighbourhood sensors');
    expect(sensors).toMatchObject({ kind: 'initiative', placement: 'self_hosted' });

    const createCalls = calls.filter((c) => c.command === 'anx.sphere.create');
    expect(createCalls).toHaveLength(3);
    expect(createCalls[0].payload.customFields).toMatchObject({
      initiativeType: 'community_garden',
      domain: 'gardening',
    });
    expect(createCalls[1].payload.hosting).toEqual({ placement: 'managed', state: 'active' });
    expect(createCalls[2].payload.customFields).toMatchObject({ domain: 'sensors' });
  });

  it('passes responsible orgs and description through', async () => {
    const { client, calls } = makeFakeClient();
    const wizard = new SphereWizard(client);
    await wizard.create('energy_cooperative', 'Solar park', {
      description: 'A shared solar park',
      responsibleOrgs: [{ orgId: 'org-1', roles: ['billing'] }],
    });
    const create = calls.find((c) => c.command === 'anx.sphere.create')!;
    expect(create.payload.description).toBe('A shared solar park');
    expect(create.payload.responsibleOrgs).toEqual([{ orgId: 'org-1', roles: ['billing'] }]);
  });

  it('applies an access policy at creation and can read/update it', async () => {
    const { client, calls } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const access = {
      profileVisibility: 'public' as const,
      joinPolicy: 'request' as const,
      requiredAgreements: ['cooperation', 'nda'],
      minRegulatoryBundles: { individual: ['IDENTIFICATION_L1'], org: ['BUSINESS_VERIFICATION_L1'] },
      joinableRoles: [{ role: 'member', requiresApproval: true }],
      allowMultipleRoleApplications: true,
    };
    const created = await wizard.create('community_garden', 'Garden', { access });
    const create = calls.find((c) => c.command === 'anx.sphere.create')!;
    expect(create.payload.access).toEqual(access);

    const fetched = await wizard.getAccess(created.id);
    expect(fetched).toEqual(access);

    const updated = await wizard.setAccess(created.id, { profileVisibility: 'members', joinPolicy: 'closed' });
    expect(updated.id).toBe(created.id);
    expect((await wizard.getAccess(created.id)).profileVisibility).toBe('members');
  });

  it('lists created spheres and reads one back', async () => {
    const { client } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.create('community_garden', 'Garden');
    const list = await wizard.list();
    expect(list.map((s) => s.id)).toContain(created.id);
    const fetched = await wizard.get(created.id);
    expect(fetched.name).toBe('Garden');
  });

  it('returns the setup checklist rows', async () => {
    const { client } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.create('community_garden', 'Garden');
    const checklist = await wizard.checklist(created.id);
    expect(checklist.placement).toBe('home');
    expect(checklist.checks[0]).toMatchObject({ id: 'public_page', level: 'warn' });
  });

  it('archives and restores a sphere (side effect, not just HTTP ok)', async () => {
    const { client, spheres } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.create('community_garden', 'Garden');
    const archived = await wizard.archive(created.id);
    expect(archived.status).toBe('archived');
    expect(spheres.get(created.id).sphere.status).toBe('archived');
    const restored = await wizard.restore(created.id);
    expect(restored.status).toBe('active');
  });

  it('promotes a sphere to an organisation in place', async () => {
    const { client, spheres } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.create('community_garden', 'Garden');
    const promoted = await wizard.promote(created.id);
    expect(promoted.status).toBe('promoted');
    expect(spheres.get(created.id).sphere.status).toBe('promoted');
  });

  it('routes org-scoped calls through metadata.routing', async () => {
    const { client, calls } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.create('community_garden', 'Garden');
    await wizard.get(created.id);
    const get = calls.find((c) => c.command === 'anx.sphere.get')!;
    expect(get.options).toEqual({ metadata: { routing: { targetOrgId: created.id } } });
  });

  it('creates a neighbourhood initiative and maps it to an app object', async () => {
    const { client, calls } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.createNeighbourhoodInitiative('Neighbourhood', {
      objectRef: 'eco-1',
      label: 'Ecosystem 1',
    });
    const create = calls.find((c) => c.command === 'anx.sphere.create')!;
    expect(create.payload).toMatchObject({
      kind: 'initiative',
      templateRef: 'neighbourhood',
      hosting: { placement: 'home', state: 'active' },
    });
    const annotate = calls.find((c) => c.command === 'anx.sphere.app.annotate')!;
    expect(annotate.payload).toMatchObject({ sphereId: created.id, objectRef: 'eco-1', label: 'Ecosystem 1' });
  });

  it('lists the app-visible spheres', async () => {
    const { client } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.create('community_garden', 'Garden');
    const list = await wizard.listAppSpheres();
    expect(list.map((s) => s.id)).toContain(created.id);
  });

  it('lists and configures Sphere agents (incomplete step allowed)', async () => {
    const { client, calls } = makeFakeClient();
    const wizard = new SphereWizard(client);
    const created = await wizard.create('community_garden', 'Garden');
    const agents = await wizard.listAgents(created.id);
    expect(agents[0]).toMatchObject({ id: 'a1' });

    const configured = await wizard.configureAgent(created.id, {
      agentId: 'a1',
      subscriptionIds: ['sub-1'],
      agentNotificationVisibility: 'members',
    });
    expect(configured).toMatchObject({ agentId: 'a1', subscriptionIds: ['sub-1'] });
    const call = calls.find((c) => c.command === 'anx.sphere.agent.configure')!;
    expect(call.options).toEqual({ metadata: { routing: { targetOrgId: created.id } } });
  });

  it('throws a typed error when the region rejects a command', async () => {
    const { client } = makeFakeClient();
    const wizard = new SphereWizard(client);
    await expect(wizard.get('missing')).rejects.toBeInstanceOf(SphereCommandError);
  });

  it('exposes a factory and exactly three generic initiative types', () => {
    const { client } = makeFakeClient();
    expect(createSphereWizard(client)).toBeInstanceOf(SphereWizard);
    expect(Object.keys(SPHERE_INITIATIVE_TYPES)).toEqual([
      'community_garden',
      'energy_cooperative',
      'neighbourhood_sensors',
    ]);
  });
});
