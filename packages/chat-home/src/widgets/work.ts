import type {
  HomeWidgetContext,
  HomeWidgetDefinition,
  HomeWidgetLoadResult,
} from '../contracts.js';
import { asRecord, firstStr, iso, listFrom, str, unwrapCommandResult } from '../command.js';
import {
  appletIdentities,
  dedupeBy,
  fanOutIdentities,
  sendAsIdentity,
  sortByDateDesc,
} from '../identities.js';
import type { HomeIdentityRef } from '../contracts.js';

export type HomeWorkKind = 'task' | 'project' | 'note' | 'crm';
export type HomeWorkVariant = 'tasks' | 'projects' | 'notes' | 'crm';

export type HomeWorkItem = {
  id: string;
  kind: HomeWorkKind;
  /** Object type slug from `anx.objects.list` (`generic:task`, …). */
  type?: string;
  title: string;
  subtitle?: string;
  status?: string;
  priority?: string;
  dueAt?: string;
  updatedAt?: string;
  deepLink?: string;
  /** Identity (private context / org membership) the row came from. */
  identityKey?: string;
  identityLabel?: string;
  /** Object-rail provenance: which provider/app the row came from. */
  source?: string;
  providerId?: string;
  /** Nexus app (or integration) that owns the row; drives the app icon. */
  appId?: string;
  /** Org/sphere the row belongs to; drives the owner logo. */
  orgId?: string;
};

export const WORK_VARIANTS = [
  { id: 'tasks', titleKey: 'home.work.tasks' },
  { id: 'projects', titleKey: 'home.work.projects' },
  { id: 'notes', titleKey: 'home.work.notes' },
  { id: 'crm', titleKey: 'home.work.crm' },
] as const;

function deepLinkOf(rec: Record<string, unknown>): string | undefined {
  const direct = firstStr(rec.deepLink, rec.url, rec.href);
  if (direct) return direct;
  for (const link of listFrom(rec, 'links')) {
    const url = firstStr(asRecord(link).url, asRecord(link).deepLink);
    if (url) return url;
  }
  return undefined;
}

function taskOf(raw: unknown): HomeWorkItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.taskId);
  const title = firstStr(rec.title, rec.label);
  if (!id || !title) return null;
  return {
    id,
    kind: 'task',
    type: str(rec.type) ?? 'generic:task',
    title,
    subtitle: str(rec.description),
    status: str(rec.status),
    priority: str(rec.priority),
    dueAt: iso(rec.dueDate),
    updatedAt: iso(rec.updatedAt),
    deepLink: deepLinkOf(rec),
    source: str(rec.source),
    providerId: str(rec.providerId),
    appId: firstStr(rec.appId, rec.oauthClientId, rec.originClientId, rec.clientId, asRecord(rec.source).appId),
    orgId: firstStr(rec.orgId, rec.sourceOrgId, asRecord(rec.source).orgId),
  };
}

function projectOf(raw: unknown): HomeWorkItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.projectId);
  const title = firstStr(rec.name, rec.title, rec.label);
  if (!id || !title) return null;
  return {
    id,
    kind: 'project',
    type: str(rec.type) ?? 'generic:project',
    title,
    subtitle: str(rec.description),
    status: str(rec.status),
    updatedAt: iso(rec.updatedAt),
    deepLink: deepLinkOf(rec),
    source: str(rec.source),
    providerId: str(rec.providerId),
    appId: firstStr(rec.appId, rec.oauthClientId, rec.originClientId, rec.clientId, asRecord(rec.source).appId),
    orgId: firstStr(rec.orgId, rec.sourceOrgId, asRecord(rec.source).orgId),
  };
}

function noteOf(raw: unknown): HomeWorkItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.noteId);
  const title = firstStr(rec.title, rec.label);
  if (!id || !title) return null;
  const body = str(rec.body);
  return {
    id,
    kind: 'note',
    type: str(rec.type) ?? 'generic:note',
    title,
    subtitle: body ? body.slice(0, 160) : undefined,
    updatedAt: iso(rec.updatedAt),
    deepLink: deepLinkOf(rec),
    source: str(rec.source),
    providerId: str(rec.providerId),
    appId: firstStr(rec.appId, rec.oauthClientId, rec.originClientId, rec.clientId, asRecord(rec.source).appId),
    orgId: firstStr(rec.orgId, rec.sourceOrgId, asRecord(rec.source).orgId),
  };
}

function crmOf(raw: unknown): HomeWorkItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.interactionId);
  const leadTitle = firstStr(rec.leadTitle);
  const subject = firstStr(rec.subject);
  const content = str(rec.content);
  const title = subject || leadTitle || (content ? content.slice(0, 80) : undefined);
  if (!id || !title) return null;
  return {
    id,
    kind: 'crm',
    type: str(rec.type) ?? 'generic:crm_interaction',
    title,
    subtitle: leadTitle && leadTitle !== title ? leadTitle : content?.slice(0, 160),
    status: firstStr(rec.type, rec.direction),
    updatedAt: iso(rec.createdAt),
    deepLink: deepLinkOf(rec),
    appId: firstStr(rec.appId, rec.oauthClientId, rec.originClientId, rec.clientId, asRecord(rec.source).appId),
    orgId: firstStr(rec.orgId, rec.sourceOrgId, asRecord(rec.source).orgId),
  };
}

function withIdentity(item: HomeWorkItem, identity: HomeIdentityRef): HomeWorkItem {
  return { ...item, identityKey: identity.key, identityLabel: identity.label };
}

type ObjectVariant = 'tasks' | 'projects' | 'notes';

const OBJECT_TYPE: Record<ObjectVariant, string> = {
  tasks: 'generic:task',
  projects: 'generic:project',
  notes: 'generic:note',
};
const NATIVE_COMMAND: Record<ObjectVariant, string> = {
  tasks: 'anx.tasks.list',
  projects: 'anx.projects.list',
  notes: 'anx.notes.list',
};

/**
 * Prefer the generic object rail so tasks/projects/notes from installed apps
 * (partner apps, DIY Nexus, …) appear alongside Nexus-native rows. Fall back to the
 * native command when the region does not serve `anx.objects.list` yet.
 */
async function loadWorkRows(
  ctx: HomeWidgetContext,
  identity: HomeIdentityRef,
  variant: ObjectVariant,
  limit: number,
): Promise<unknown[]> {
  try {
    const payload = unwrapCommandResult(
      await sendAsIdentity(ctx, identity, 'anx.objects.list', {
        type: OBJECT_TYPE[variant],
        limit,
      }),
    );
    // A successful object-rail response is authoritative, even when empty.
    return listFrom(payload);
  } catch {
    const payload = unwrapCommandResult(
      await sendAsIdentity(ctx, identity, NATIVE_COMMAND[variant], {
        ...(identity.orgId ? { orgId: identity.orgId } : {}),
        limit,
      }),
    );
    return listFrom(payload);
  }
}

function orgGap(kind: HomeWorkVariant): HomeWidgetLoadResult<HomeWorkItem[]> {
  return {
    status: 'permission',
    data: [],
    gap: {
      kind: 'org_access',
      message: `${kind} need an organisation membership on this client.`,
    },
  };
}

const MAPPER: Record<ObjectVariant, (raw: unknown) => HomeWorkItem | null> = {
  tasks: taskOf,
  projects: projectOf,
  notes: noteOf,
};

/**
 * Tabbed "work" applet. Tasks, projects and notes fan out over every identity
 * the client manages (private + each org membership) so an individual sees
 * their personal work and every org's work, tagged with the identity badge. CRM
 * interactions stay org-scoped.
 */
export const workWidget: HomeWidgetDefinition<HomeWorkItem[]> = {
  id: 'work',
  titleKey: 'home.work.title',
  order: 30,
  defaultVariant: 'tasks',
  variants: WORK_VARIANTS.map((v) => ({ id: v.id, titleKey: v.titleKey })),
  refreshOn: ['task', 'note', 'crm'],
  async load(ctx, opts): Promise<HomeWidgetLoadResult<HomeWorkItem[]>> {
    const variant = (opts?.variant || 'tasks') as HomeWorkVariant;

    if (variant === 'crm') {
      const identities = appletIdentities(ctx, 'org');
      if (!identities.length) return orgGap(variant);
      const out = await fanOutIdentities(identities, async (identity) => {
        const payload = unwrapCommandResult(
          await sendAsIdentity(ctx, identity, 'anx.crm.interaction.recent', {
            ...(identity.orgId ? { orgId: identity.orgId } : {}),
            limit: 6,
          }),
        );
        return listFrom(payload)
          .map(crmOf)
          .filter((item): item is HomeWorkItem => item !== null)
          .map((item) => withIdentity(item, identity));
      });
      if (!out.items.length && out.failed === identities.length) {
        if (out.error) throw out.error;
        return {
          status: 'permission',
          data: [],
          gap: { kind: 'org_access', message: 'Could not read crm for your organisations.' },
        };
      }
      const items = sortByDateDesc(
        dedupeBy(out.items, (item) => item.id),
        (item) => item.updatedAt ?? item.dueAt,
      ).slice(0, 6);
      return items.length
        ? { status: 'ok', data: items, partial: out.failed > 0 }
        : { status: 'empty', data: [], partial: out.failed > 0 };
    }

    // tasks / projects / notes: private + every org membership.
    const objectVariant = variant as ObjectVariant;
    const identities = appletIdentities(ctx, 'all');
    const out = await fanOutIdentities(identities, async (identity) => {
      const rows = await loadWorkRows(ctx, identity, objectVariant, 6);
      return rows
        .map(MAPPER[objectVariant])
        .filter((item): item is HomeWorkItem => item !== null)
        .map((item) => withIdentity(item, identity));
    });
    if (!out.items.length && identities.length > 0 && out.failed === identities.length) {
      if (out.error) throw out.error;
    }
    const items = sortByDateDesc(
      dedupeBy(out.items, (item) => item.id),
      (item) => item.updatedAt ?? item.dueAt,
    ).slice(0, 6);
    return items.length
      ? { status: 'ok', data: items, partial: out.failed > 0 }
      : { status: 'empty', data: [], partial: out.failed > 0 };
  },
};
