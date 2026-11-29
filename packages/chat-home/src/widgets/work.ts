import type { HomeWidgetDefinition, HomeWidgetLoadResult } from '../contracts.js';
import { asRecord, firstStr, iso, listFrom, str, unwrapCommandResult } from '../command.js';

export type HomeWorkKind = 'task' | 'note' | 'crm';
export type HomeWorkVariant = 'tasks' | 'notes' | 'crm';

export type HomeWorkItem = {
  id: string;
  kind: HomeWorkKind;
  title: string;
  subtitle?: string;
  status?: string;
  priority?: string;
  dueAt?: string;
  updatedAt?: string;
  deepLink?: string;
};

export const WORK_VARIANTS = [
  { id: 'tasks', titleKey: 'home.work.tasks' },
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
  const title = firstStr(rec.title);
  if (!id || !title) return null;
  return {
    id,
    kind: 'task',
    title,
    subtitle: str(rec.description),
    status: str(rec.status),
    priority: str(rec.priority),
    dueAt: iso(rec.dueDate),
    updatedAt: iso(rec.updatedAt),
    deepLink: deepLinkOf(rec),
  };
}

function noteOf(raw: unknown): HomeWorkItem | null {
  const rec = asRecord(raw);
  const id = firstStr(rec.id, rec._id, rec.noteId);
  const title = firstStr(rec.title);
  if (!id || !title) return null;
  const body = str(rec.body);
  return {
    id,
    kind: 'note',
    title,
    subtitle: body ? body.slice(0, 160) : undefined,
    updatedAt: iso(rec.updatedAt),
    deepLink: deepLinkOf(rec),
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
    title,
    subtitle: leadTitle && leadTitle !== title ? leadTitle : content?.slice(0, 160),
    status: firstStr(rec.type, rec.direction),
    updatedAt: iso(rec.createdAt),
    deepLink: deepLinkOf(rec),
  };
}

function orgGap(
  kind: HomeWorkVariant,
): HomeWidgetLoadResult<HomeWorkItem[]> {
  return {
    status: 'permission',
    data: [],
    gap: {
      kind: 'org_access',
      message: `${kind} are only available inside an organisation.`,
    },
  };
}

/**
 * Tabbed "work" block: recent tasks, notes and CRM activity. Each variant hits
 * the module that owns the data; the future object-type rail replaces the tasks
 * variant's source with `anx.objects.list` without changing the renderer.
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

    if (variant === 'notes') {
      const payload = unwrapCommandResult(
        await ctx.command.send('anx.notes.list', { limit: 6 }),
      );
      const items = listFrom(payload)
        .map(noteOf)
        .filter((item): item is HomeWorkItem => item !== null)
        .slice(0, 6);
      return items.length ? { status: 'ok', data: items } : { status: 'empty', data: [] };
    }

    if (!ctx.identity.orgId) return orgGap(variant);

    if (variant === 'crm') {
      const payload = unwrapCommandResult(
        await ctx.command.send('anx.crm.interaction.recent', {
          orgId: ctx.identity.orgId,
          limit: 6,
        }),
      );
      const items = listFrom(payload)
        .map(crmOf)
        .filter((item): item is HomeWorkItem => item !== null)
        .slice(0, 6);
      return items.length ? { status: 'ok', data: items } : { status: 'empty', data: [] };
    }

    const payload = unwrapCommandResult(
      await ctx.command.send('anx.tasks.list', {
        orgId: ctx.identity.orgId,
        limit: 6,
      }),
    );
    const items = listFrom(payload)
      .map(taskOf)
      .filter((item): item is HomeWorkItem => item !== null)
      .slice(0, 6);
    return items.length ? { status: 'ok', data: items } : { status: 'empty', data: [] };
  },
};
