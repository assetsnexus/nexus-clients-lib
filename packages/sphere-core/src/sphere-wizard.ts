/**
 * Sphere wizard — a small, framework-free helper that creates and manages
 * Spheres (virtual orgs) through the Nexus command API.
 *
 * A Sphere is a collaboration container with its own projects, notes, files,
 * rooms and agents. It can later be promoted to a real organisation in place
 * (same id). The wizard is deliberately free of any partner-specific
 * vocabulary: the three initiative types below are generic examples that any
 * ecosystem app can map onto its own concepts.
 *
 * The wizard only depends on a minimal `SphereCommandClient` shape, so it works
 * with `@nexus/commands-client`'s `NexusClient` and with a fake in tests.
 */

import type { SphereKind } from './sphere-types';

export type SphereInitiativeType =
  | 'community_garden'
  | 'energy_cooperative'
  | 'neighbourhood_sensors';

export type SpherePlacement = 'home' | 'managed' | 'self_hosted';

export interface SphereInitiativeSpec {
  kind: SphereKind;
  placement: SpherePlacement;
  /** App-defined fields stored opaquely on the Sphere. */
  customFields: Record<string, unknown>;
}

/** The three generic initiative types used by the example app and its e2e. */
export const SPHERE_INITIATIVE_TYPES: Record<SphereInitiativeType, SphereInitiativeSpec> = {
  community_garden: {
    kind: 'community',
    placement: 'home',
    customFields: { initiativeType: 'community_garden', domain: 'gardening' },
  },
  energy_cooperative: {
    kind: 'initiative',
    placement: 'managed',
    customFields: { initiativeType: 'energy_cooperative', domain: 'energy' },
  },
  neighbourhood_sensors: {
    kind: 'initiative',
    placement: 'self_hosted',
    customFields: { initiativeType: 'neighbourhood_sensors', domain: 'sensors' },
  },
};

/**
 * Minimal command-client shape the wizard needs. `@nexus/commands-client`'s
 * `NexusClient.send` satisfies it directly.
 */
export interface SphereCommandClient {
  send<T = unknown>(
    command: string,
    payload?: Record<string, unknown>,
    options?: { metadata?: Record<string, unknown> },
  ): Promise<{ ok: boolean; data?: T; error?: { code?: string; message?: string } }>;
}

export class SphereCommandError extends Error {
  constructor(
    readonly command: string,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'SphereCommandError';
  }
}

export interface CreateSphereOptions {
  responsibleOrgs?: Array<{
    orgId: string;
    roles: Array<'billing' | 'regulatory' | 'legal'>;
  }>;
  description?: string;
  workingLanguage?: string;
  /** Openness/access policy applied at creation. */
  access?: SphereAccessPolicy;
  /** Optional agent overrides. Omit for one default agent named after the Sphere. */
  agents?: SphereAgentSeed[];
}

/** Optional per-agent override applied when a Sphere is created. */
export interface SphereAgentSeed {
  key?: string;
  name?: string;
  title?: string;
  description?: string;
  personality?: string;
  profilePictureUrl?: string;
  interactionModes?: Record<string, unknown>;
  brainWritePolicyByFace?: Record<string, unknown>;
  defaultModelId?: string;
  /** Template rules copied onto the agent. */
  ruleIds?: string[];
  /** Template instructions copied onto the agent. */
  instructions?: string[];
  /** Template client tools/concepts. */
  clientTools?: Record<string, unknown>;
}

/** Agent config accepted by `configureAgent` (a superset of the seed). */
export interface SphereAgentConfig extends SphereAgentSeed {
  id?: string;
  agentId?: string;
  subscriptionIds?: string[];
  selectedSubscriptionId?: string;
  agentNotificationVisibility?: 'owner_only' | 'members' | 'admins';
  notifyResponsibleUserOnNewConversation?: boolean;
}

/** Who can see a Sphere's public profile page. */
export type SphereProfileVisibility = 'public' | 'members' | 'private';

/** How people and orgs may join a Sphere. */
export type SphereJoinPolicy = 'closed' | 'request' | 'open';

/** A member role that can be applied for, with its own requirements. */
export interface SphereJoinableRole {
  role: string;
  label?: string;
  minRegulatoryBundles?: string[];
  requiredSelfOnboardings?: string[];
  requiredAgreements?: string[];
  requiresApproval?: boolean;
  maxSlots?: number;
}

/** How a join request is decided. */
export type SphereJoinApproval = 'auto' | 'member' | 'vote';

/** Pass rule for a vote-based approval. */
export interface SphereVotingPassRule {
  kind: 'min_members_with_role' | 'percent_of_validated_members' | 'majority';
  minCount?: number;
  roles?: string[];
  percent?: number;
  quorumPercent?: number;
}

/** Voting rail config. */
export interface SphereVotingPolicy {
  enabled: boolean;
  decisions?: Array<'join_request' | 'membership_removal' | 'agreement' | 'budget_spend' | 'custom'>;
  passRule?: SphereVotingPassRule;
  responsibleAgentIds?: string[];
  durationHours?: number;
}

/** Openness and access policy for a Sphere. */
export interface SphereAccessPolicy {
  profileVisibility: SphereProfileVisibility;
  joinPolicy: SphereJoinPolicy;
  joinApproval?: SphereJoinApproval;
  requiredAgreements?: string[];
  minRegulatoryBundles?: { individual?: string[]; org?: string[] };
  minSelfOnboardings?: { individual?: string[]; org?: string[] };
  joinableRoles?: SphereJoinableRole[];
  allowMultipleRoleApplications?: boolean;
  votingPolicy?: SphereVotingPolicy;
}

export interface SphereSummary {
  id: string;
  name: string;
  kind: string;
  status: string;
  placement: SpherePlacement;
}

export interface SphereSetupCheck {
  id: string;
  level: 'ok' | 'warn' | 'fail';
  message: string;
  fix?: string;
}

export interface SphereSetupChecklist {
  checks: SphereSetupCheck[];
  placement: SpherePlacement;
  mirrored?: number;
  closed?: number;
}

export class SphereWizard {
  constructor(private readonly client: SphereCommandClient) {}

  /** Create a Sphere for one of the generic initiative types. */
  async create(
    type: SphereInitiativeType,
    name: string,
    opts: CreateSphereOptions = {},
  ): Promise<SphereSummary> {
    const spec = SPHERE_INITIATIVE_TYPES[type];
    if (!spec) {
      throw new SphereCommandError('anx.sphere.create', 'UNKNOWN_TYPE', `Unknown initiative type ${type}`);
    }
    const org = await this.call<{ org: any }>('anx.sphere.create', {
      name,
      kind: spec.kind,
      hosting: { placement: spec.placement, state: 'active' },
      customFields: spec.customFields,
      ...(opts.description ? { description: opts.description } : {}),
      ...(opts.workingLanguage ? { workingLanguage: opts.workingLanguage } : {}),
      ...(opts.responsibleOrgs?.length ? { responsibleOrgs: opts.responsibleOrgs } : {}),
      ...(opts.access ? { access: opts.access } : {}),
      ...(opts.agents?.length ? { agents: opts.agents } : {}),
    });
    return this.summarize(org.org);
  }

  async get(orgId: string): Promise<SphereSummary> {
    const out = await this.call<{ org: any }>('anx.sphere.get', { orgId }, orgId);
    return this.summarize(out.org);
  }

  async list(): Promise<SphereSummary[]> {
    const out = await this.call<{ orgs: any[] }>('anx.sphere.list', {});
    return (out.orgs || []).map((o) => this.summarize(o));
  }

  async checklist(orgId: string, opts: { mirrorTasks?: boolean } = {}): Promise<SphereSetupChecklist> {
    return this.call<SphereSetupChecklist>(
      'anx.sphere.setup.checklist',
      {
        orgId,
        ...(opts.mirrorTasks === false ? { mirrorTasks: false } : {}),
      },
      orgId,
    );
  }

  async inviteMemberOrg(orgId: string, memberOrgId: string, role = 'member'): Promise<void> {
    await this.call('anx.sphere.members.invite', { orgId, memberOrgId, role }, orgId);
  }

  /** Read the Sphere's openness/access policy. */
  async getAccess(orgId: string): Promise<SphereAccessPolicy> {
    const out = await this.call<{ access: SphereAccessPolicy }>('anx.sphere.access.get', { orgId }, orgId);
    return out.access;
  }

  /** Replace the Sphere's openness/access policy. */
  async setAccess(orgId: string, access: SphereAccessPolicy): Promise<SphereSummary> {
    const out = await this.call<{ org: any }>('anx.sphere.access.set', { orgId, access }, orgId);
    return this.summarize(out.org);
  }

  /**
   * Create a neighbourhood initiative Sphere from the app's template and map it
   * to an app object. Generic example: any ecosystem app can use its own
   * `templateRef` and `objectRef`.
   */
  async createNeighbourhoodInitiative(
    name: string,
    opts: CreateSphereOptions & { objectRef?: string; label?: string } = {},
  ): Promise<SphereSummary> {
    const org = await this.call<{ org: any }>('anx.sphere.create', {
      name,
      kind: 'initiative',
      templateRef: 'neighbourhood',
      hosting: { placement: 'home', state: 'active' },
      customFields: { initiativeType: 'neighbourhood' },
      ...(opts.description ? { description: opts.description } : {}),
      ...(opts.access ? { access: opts.access } : {}),
      ...(opts.agents?.length ? { agents: opts.agents } : {}),
    });
    const created = this.summarize(org.org);
    if (opts.objectRef) {
      await this.annotateAppSphere(created.id, opts.objectRef, opts.label);
    }
    return created;
  }

  /** Spheres this Nexus app created or is annotated on (app identity only). */
  async listAppSpheres(): Promise<SphereSummary[]> {
    const out = await this.call<{ spheres: any[] }>('anx.sphere.app.list', {});
    return (out.spheres || []).map((s) => this.summarize(s));
  }

  /** Map a Sphere to an app object (app identity only, after the grant). */
  async annotateAppSphere(sphereId: string, objectRef: string, label?: string): Promise<void> {
    await this.call('anx.sphere.app.annotate', {
      sphereId,
      objectRef,
      ...(label ? { label } : {}),
    });
  }

  /** List the agents seeded for a Sphere. */
  async listAgents(sphereId: string): Promise<SphereAgentConfig[]> {
    const out = await this.call<{ agents: SphereAgentConfig[] }>(
      'anx.sphere.agent.list',
      { sphereId },
      sphereId,
    );
    return out.agents || [];
  }

  /**
   * Create or update a Sphere agent. Only provided fields are applied, so a
   * wizard can save an incomplete step and resume later.
   */
  async configureAgent(
    sphereId: string,
    config: SphereAgentConfig,
  ): Promise<SphereAgentConfig> {
    const out = await this.call<{ agent: SphereAgentConfig }>(
      'anx.sphere.agent.configure',
      { sphereId, ...config },
      sphereId,
    );
    return out.agent;
  }

  async archive(orgId: string): Promise<SphereSummary> {
    const out = await this.call<{ org: any }>('anx.sphere.archive', { orgId }, orgId);
    return this.summarize(out.org);
  }

  async restore(orgId: string): Promise<SphereSummary> {
    const out = await this.call<{ org: any }>('anx.sphere.restore', { orgId }, orgId);
    return this.summarize(out.org);
  }

  /** Promote a Sphere to a real organisation in place (same id). */
  async promote(orgId: string): Promise<SphereSummary> {
    const out = await this.call<{ org: any }>('anx.sphere.promote', { orgId }, orgId);
    return this.summarize(out.org);
  }

  private async call<T>(
    command: string,
    payload: Record<string, unknown>,
    orgId?: string,
  ): Promise<T> {
    const options = orgId
      ? { metadata: { routing: { targetOrgId: orgId } } }
      : undefined;
    const res = await this.client.send<T>(command, payload, options);
    if (!res.ok) {
      throw new SphereCommandError(command, res.error?.code, res.error?.message || `${command} failed`);
    }
    return res.data as T;
  }

  private summarize(org: any): SphereSummary {
    return {
      id: org.id,
      name: org.name,
      kind: org.sphere?.kind ?? 'custom',
      status: org.sphere?.status ?? 'active',
      placement: (org.hosting?.placement ?? 'home') as SpherePlacement,
    };
  }
}

/** Convenience factory. */
export function createSphereWizard(client: SphereCommandClient): SphereWizard {
  return new SphereWizard(client);
}
