/**
 * Editor-ref formatting.
 *
 * An editor ref records who made a change: a human, an org member, an org
 * automation, a headless agent, an agent acting in a conversation, or a Nexus
 * app. The UI must always render a resolved label — never a raw id.
 */

export type EditorActorKind =
  | 'user'
  | 'org_member'
  | 'org_automation'
  | 'headless_agent'
  | 'agent'
  | 'app';

export interface EditorRefLike {
  kind: EditorActorKind;
  /** Resolved label, never a raw id. */
  displayName?: string;
  /** Human the agent acted for. */
  onBehalfOfUserId?: string;
  /** Resolved label of the human the agent acted for, if known. */
  onBehalfOfLabel?: string;
  aiEmployeeId?: string;
  appClientId?: string;
}

const KIND_LABELS: Record<EditorActorKind, string> = {
  user: 'Member',
  org_member: 'Member',
  org_automation: 'Automation',
  headless_agent: 'Agent',
  agent: 'Agent',
  app: 'App',
};

/**
 * A human-readable label for an editor ref. Prefers the resolved
 * `displayName`; never falls back to an id.
 */
export function editorRefLabel(ref: EditorRefLike | null | undefined): string {
  if (!ref) return 'Unknown';
  const base = ref.displayName?.trim() || KIND_LABELS[ref.kind] || 'Unknown';
  if ((ref.kind === 'agent' || ref.kind === 'headless_agent') && ref.onBehalfOfLabel) {
    return `${base} (on behalf of ${ref.onBehalfOfLabel})`;
  }
  return base;
}

export interface EditorRefBadge {
  label: string;
  /** Coarse tone the UI maps to a colour. */
  tone: 'neutral' | 'agent' | 'automation' | 'app';
}

export function editorRefBadge(ref: EditorRefLike | null | undefined): EditorRefBadge {
  const label = editorRefLabel(ref);
  if (!ref) return { label, tone: 'neutral' };
  if (ref.kind === 'agent' || ref.kind === 'headless_agent') return { label, tone: 'agent' };
  if (ref.kind === 'org_automation') return { label, tone: 'automation' };
  if (ref.kind === 'app') return { label, tone: 'app' };
  return { label, tone: 'neutral' };
}
