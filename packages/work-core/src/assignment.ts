/**
 * Agent-assignment helpers.
 *
 * When an agent is assigned to a task/project, the caller chooses a rights level
 * and where the agent is pinged. These helpers give the UI the labels and the
 * "visible to me" thread filter without guessing.
 */

export type WorkAgentRights = 'read_only' | 'draft' | 'submit';

export type WorkAgentThreadTarget =
  | { kind: 'default' }
  | { kind: 'latest_conversation_with_me' }
  | { kind: 'conversation'; conversationId: string };

const RIGHTS_LABELS: Record<WorkAgentRights, string> = {
  read_only: 'Read only',
  draft: 'Draft only (needs approval)',
  submit: 'Can submit directly',
};

export function rightsLabel(rights: WorkAgentRights): string {
  return RIGHTS_LABELS[rights] || rights;
}

/** A `draft` or `submit` agent may write; `read_only` may not. */
export function canWrite(rights: WorkAgentRights): boolean {
  return rights === 'draft' || rights === 'submit';
}

/** Only a `submit` agent may write without a human applying the change. */
export function canSubmitDirectly(rights: WorkAgentRights): boolean {
  return rights === 'submit';
}

export interface ThreadTargetOption {
  value: string;
  label: string;
}

/** The thread-target choices shown in the assign dialog. */
export function threadTargetOptions(): ThreadTargetOption[] {
  return [
    { value: 'default', label: 'Default notification channel' },
    { value: 'latest_conversation_with_me', label: 'Latest conversation with me' },
  ];
}

export function threadTargetLabel(target: WorkAgentThreadTarget | null | undefined): string {
  if (!target || target.kind === 'default') return 'Default notification channel';
  if (target.kind === 'latest_conversation_with_me') return 'Latest conversation with me';
  return 'Specific conversation';
}

export interface ThreadLike {
  id: string;
  title?: string;
}

/**
 * Filter the thread dropdown to threads the caller may see. An org member who is
 * not the agent admin only sees their own conversations with the agent.
 */
export function filterVisibleThreads<T extends ThreadLike>(
  threads: T[],
  visibleConversationIds: string[] | null | undefined,
): T[] {
  if (!visibleConversationIds) return threads;
  const allowed = new Set(visibleConversationIds);
  return threads.filter((t) => allowed.has(t.id));
}
