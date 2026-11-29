import type {
  HomeWidgetContext,
  HomeWidgetDefinition,
  HomeWidgetLoadResult,
  HomeWidgetReview,
} from '../contracts.js';
import {
  asRecord,
  firstStr,
  iso,
  listFrom,
  num,
  str,
  unwrapCommandResult,
} from '../command.js';
import {
  appletIdentities,
  dedupeBy,
  fanOutIdentities,
  sendAsIdentity,
  sortByDateDesc,
} from '../identities.js';
import type { HomeIdentityRef } from '../contracts.js';

export type RecentMessageKind = 'conversation' | 'contact_request' | 'approval';

export type RecentMessageItem = {
  id: string;
  kind: RecentMessageKind;
  title: string;
  subtitle?: string;
  updatedAt?: string;
  unreadCount?: number;
  conversationId?: string;
  agentId?: string;
  avatarUrl?: string;
  identityKey?: string;
  identityLabel?: string;
  /** Present when the row can be approved/denied from a quick-review popup. */
  review?: HomeWidgetReview;
  /** Approval rows only: true for outreach / CRM-style actions. */
  outreach?: boolean;
};

export const RECENT_MESSAGE_VARIANTS = [
  { id: 'unread', titleKey: 'home.recentMessages.unread' },
  { id: 'pending', titleKey: 'home.recentMessages.pending' },
] as const;

const GATE_LABEL: Record<string, string> = {
  first_contact: 'First contact',
  new_conversation: 'New conversation',
  outbound_message: 'Outbound message',
  contact_reach: 'Contact reach',
  supervisor_join: 'Supervisor join',
  conversation_access: 'Conversation access',
  tool_call: 'Tool call',
};

async function settle<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch {
    return null;
  }
}

async function loadAgentNames(
  ctx: HomeWidgetContext,
  identity: HomeIdentityRef,
): Promise<Map<string, string>> {
  const [org, pub] = await Promise.all([
    settle(() =>
      sendAsIdentity(ctx, identity, 'anx.ai-agents.virtual-employees.list', {}).then(
        unwrapCommandResult,
      ),
    ),
    settle(() =>
      sendAsIdentity(ctx, identity, 'anx.ai-agents.virtual-employees.list-public', {}).then(
        unwrapCommandResult,
      ),
    ),
  ]);
  const map = new Map<string, string>();
  for (const rail of [org, pub]) {
    if (!rail) continue;
    for (const raw of listFrom(rail, 'virtualEmployees', 'employees', 'agents')) {
      const rec = asRecord(raw);
      const name = firstStr(rec.name);
      if (!name) continue;
      for (const key of [firstStr(rec.employeeId), firstStr(rec._id), firstStr(rec.id)]) {
        if (key) map.set(key, name);
      }
    }
  }
  return map;
}

function tag(item: RecentMessageItem, identity: HomeIdentityRef): RecentMessageItem {
  return { ...item, identityKey: identity.key, identityLabel: identity.label };
}

function conversationOf(raw: unknown): RecentMessageItem | null {
  const rec = asRecord(raw);
  const conversationId = firstStr(rec.conversationId);
  if (!conversationId) return null;
  const unread = num(rec.unreadCount) ?? 0;
  if (unread <= 0) return null;
  const role = str(rec.conversationRole);
  if (role && role !== 'primary') return null;
  const agentId = firstStr(rec.agentId, rec.virtualEmployeeId);
  return {
    id: conversationId,
    kind: 'conversation',
    title: firstStr(rec.agentName, rec.title) || 'Agent',
    subtitle: firstStr(rec.lastMessagePreview, rec.oneLineSummary),
    updatedAt: iso(rec.lastMessageAt) ?? iso(rec.updatedAt),
    unreadCount: unread,
    conversationId,
    agentId,
    avatarUrl: firstStr(rec.avatarUrl),
  };
}

function contactRequestOf(
  raw: unknown,
  identity: HomeIdentityRef,
): RecentMessageItem | null {
  const rec = asRecord(raw);
  const requestId = firstStr(rec.requestId, rec.id, rec._id);
  if (!requestId) return null;
  const peer = asRecord(rec.peer);
  const name = firstStr(peer.displayName) || 'Contact request';
  const message = str(rec.message);
  return tag(
    {
      id: requestId,
      kind: 'contact_request',
      title: name,
      subtitle: message || 'Wants to connect',
      updatedAt: iso(rec.createdAt),
      avatarUrl: firstStr(peer.avatarUrl),
      review: {
        title: 'Review contact request',
        summary: message || `${name} wants to connect.`,
        details: [{ label: 'From', value: name }],
        approve: {
          command: 'anx.communicate.contacts.request.accept',
          payload: { requestId },
        },
        deny: {
          command: 'anx.communicate.contacts.request.reject',
          payload: { requestId },
        },
        identityKey: identity.key,
      },
    },
    identity,
  );
}

function approvalOf(
  raw: unknown,
  identity: HomeIdentityRef,
  agentNames: Map<string, string>,
): RecentMessageItem | null {
  const rec = asRecord(raw);
  const approvalId = firstStr(rec.approvalId, rec._id);
  if (!approvalId) return null;
  const gate = str(rec.gateKind);
  const command = str(rec.commandName);
  const preview = firstStr(rec.preview, rec.context);
  const agentRef = firstStr(rec.virtualEmployeeId);
  const agentName = (agentRef ? agentNames.get(agentRef) : undefined) || agentRef;
  const gateText = gate ? GATE_LABEL[gate] ?? gate : undefined;
  const title = gateText
    ? `${gateText}${agentName ? ` · ${agentName}` : ''}`
    : command || 'Agent action';
  const details = [
    agentName ? { label: 'Agent', value: agentName } : null,
    gateText || command ? { label: 'Action', value: gateText ?? command ?? '' } : null,
    str(rec.channel) ? { label: 'Channel', value: String(rec.channel) } : null,
    str(rec.contactKey) ? { label: 'Contact', value: String(rec.contactKey) } : null,
  ].filter((row): row is { label: string; value: string } => Boolean(row?.value));
  return tag(
    {
      id: approvalId,
      kind: 'approval',
      title,
      subtitle: preview,
      updatedAt: iso(rec.createdAt),
      agentId: agentRef,
      outreach: Boolean(gate && gate !== 'tool_call'),
      review: {
        title: 'Review agent action',
        summary: preview || command || 'An agent is waiting for your decision.',
        details,
        approve: {
          command: 'anx.ai-agents.approvals.approve',
          payload: { approvalId },
        },
        deny: {
          command: 'anx.ai-agents.approvals.reject',
          payload: { approvalId },
          commentField: 'comment',
        },
        identityKey: identity.key,
      },
    },
    identity,
  );
}

async function loadUnread(
  ctx: HomeWidgetContext,
): Promise<HomeWidgetLoadResult<RecentMessageItem[]>> {
  const identities = appletIdentities(ctx, 'all');
  const conversations = await fanOutIdentities(identities, async (identity) => {
    const payload = unwrapCommandResult(
      await sendAsIdentity(ctx, identity, 'anx.communicate.conversations.list', {
        limit: 50,
        status: 'active',
      }),
    );
    return listFrom(payload, 'conversations')
      .map(conversationOf)
      .filter((item): item is RecentMessageItem => item !== null)
      .map((item) => tag(item, identity));
  });

  const requests = await fanOutIdentities(identities, async (identity) => {
    const payload = unwrapCommandResult(
      await sendAsIdentity(ctx, identity, 'anx.communicate.contacts.requests.list', {}),
    );
    return listFrom(payload, 'incoming')
      .map((raw) => contactRequestOf(raw, identity))
      .filter((item): item is RecentMessageItem => item !== null);
  });

  const unreadTotal = conversations.items.reduce(
    (sum, item) => sum + (item.unreadCount ?? 0),
    0,
  );
  const requestItems = sortByDateDesc(
    dedupeBy(requests.items, (item) => item.id),
    (item) => item.updatedAt,
  );
  const conversationItems = sortByDateDesc(
    dedupeBy(conversations.items, (item) => item.id),
    (item) => item.updatedAt,
  );
  const items = [...requestItems, ...conversationItems].slice(0, 8);
  const stats = [
    {
      id: 'unread',
      labelKey: 'home.recentMessages.unreadCount',
      value: unreadTotal,
      tone: unreadTotal > 0 ? ('warning' as const) : ('muted' as const),
    },
    {
      id: 'requests',
      labelKey: 'home.recentMessages.requestCount',
      value: requestItems.length,
      tone: requestItems.length > 0 ? ('warning' as const) : ('muted' as const),
    },
  ];
  const failed = conversations.failed + requests.failed;
  if (!items.length) {
    const error = conversations.error ?? requests.error;
    if (error && failed === identities.length * 2) throw error;
    return { status: 'empty', data: [], stats, partial: failed > 0 };
  }
  return { status: 'ok', data: items, stats, partial: failed > 0 };
}

async function loadPending(
  ctx: HomeWidgetContext,
): Promise<HomeWidgetLoadResult<RecentMessageItem[]>> {
  const identities = appletIdentities(ctx, 'all');
  const namesByKey = new Map<string, Map<string, string>>();
  await Promise.all(
    identities.map(async (identity) => {
      namesByKey.set(identity.key, await loadAgentNames(ctx, identity));
    }),
  );

  const approvals = await fanOutIdentities(identities, async (identity) => {
    const payload = unwrapCommandResult(
      await sendAsIdentity(ctx, identity, 'anx.ai-agents.approvals.list', {
        status: 'pending',
      }),
    );
    const names = namesByKey.get(identity.key) ?? new Map<string, string>();
    return listFrom(payload)
      .map((raw) => approvalOf(raw, identity, names))
      .filter((item): item is RecentMessageItem => item !== null);
  });

  const deduped = dedupeBy(approvals.items, (item) => item.id);
  const items = deduped
    .sort((a, b) => {
      if (Boolean(a.outreach) !== Boolean(b.outreach)) return a.outreach ? -1 : 1;
      return (Date.parse(b.updatedAt ?? '') || 0) - (Date.parse(a.updatedAt ?? '') || 0);
    })
    .slice(0, 8);
  const outreach = items.filter((item) => item.outreach).length;
  const stats = [
    {
      id: 'pending',
      labelKey: 'home.recentMessages.pendingCount',
      value: items.length,
      tone: items.length > 0 ? ('warning' as const) : ('muted' as const),
    },
    {
      id: 'outreach',
      labelKey: 'home.recentMessages.outreachCount',
      value: outreach,
      tone: outreach > 0 ? ('warning' as const) : ('muted' as const),
    },
  ];
  if (!items.length) {
    if (approvals.error && approvals.failed === identities.length) throw approvals.error;
    return { status: 'empty', data: [], stats, partial: approvals.failed > 0 };
  }
  return { status: 'ok', data: items, stats, partial: approvals.failed > 0 };
}

/**
 * "Recent messages": unread agent conversations + incoming contact/DM requests,
 * and a review queue for pending agent approvals/outreach. Both tabs fan out
 * over the client's private context and every org membership.
 */
export const recentMessagesWidget: HomeWidgetDefinition<RecentMessageItem[]> = {
  id: 'recent-messages',
  titleKey: 'home.recentMessages.title',
  order: 15,
  defaultVariant: 'unread',
  variants: RECENT_MESSAGE_VARIANTS.map((v) => ({ id: v.id, titleKey: v.titleKey })),
  refreshOn: ['message', 'notification', 'approval', 'contact-request'],
  async load(ctx, opts): Promise<HomeWidgetLoadResult<RecentMessageItem[]>> {
    const variant = opts?.variant === 'pending' ? 'pending' : 'unread';
    return variant === 'pending' ? loadPending(ctx) : loadUnread(ctx);
  },
};
