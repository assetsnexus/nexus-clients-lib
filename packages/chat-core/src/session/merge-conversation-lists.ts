/**
 * Merge per-node conversation lists into one client list.
 *
 * A user's conversations can live on several nodes (home region + hosted
 * Spheres). The client fetches each node's list through the directory and
 * merges them here: dedupe by `conversationId`, keep the freshest row, and sort
 * newest-first. Pure so it is unit-tested without a transport.
 */
import type { ChatSessionSummary } from './session-summary.js';

/** A row plus the epoch-ms timestamp the node reported for it. */
export type MergeableConversationRow = ChatSessionSummary & {
  /** Epoch ms of the last activity; used for ordering. */
  updatedAt?: number;
};

function fresher(
  a: MergeableConversationRow,
  b: MergeableConversationRow,
): MergeableConversationRow {
  const at = a.updatedAt ?? 0;
  const bt = b.updatedAt ?? 0;
  if (at !== bt) return at > bt ? a : b;
  // Tie: prefer the row that is actively streaming, then the one with unread.
  if (a.generationInProgress !== b.generationInProgress) {
    return a.generationInProgress ? a : b;
  }
  if ((a.unreadCount || 0) !== (b.unreadCount || 0)) {
    return (a.unreadCount || 0) > (b.unreadCount || 0) ? a : b;
  }
  return a;
}

/**
 * Merge several per-node lists into one, deduped by `conversationId` and sorted
 * newest-first. Rows without an `updatedAt` sort last but are kept.
 */
export function mergeConversationLists(
  lists: Array<Array<MergeableConversationRow>>,
): MergeableConversationRow[] {
  const byId = new Map<string, MergeableConversationRow>();
  for (const list of lists) {
    for (const row of list) {
      if (!row || !row.conversationId) continue;
      const existing = byId.get(row.conversationId);
      byId.set(row.conversationId, existing ? fresher(existing, row) : row);
    }
  }
  return [...byId.values()].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}
