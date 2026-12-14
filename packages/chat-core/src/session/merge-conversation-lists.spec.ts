import { describe, expect, it } from 'vitest';
import { mergeConversationLists, type MergeableConversationRow } from './merge-conversation-lists.js';

function row(overrides: Partial<MergeableConversationRow> & { conversationId: string }): MergeableConversationRow {
  return {
    generationInProgress: false,
    isStreaming: false,
    unreadCount: 0,
    activeSubAgentCount: 0,
    backgroundSubAgentCompleted: false,
    ...overrides,
  };
}

describe('mergeConversationLists', () => {
  it('returns an empty list for no input', () => {
    expect(mergeConversationLists([])).toEqual([]);
    expect(mergeConversationLists([[], []])).toEqual([]);
  });

  it('merges per-node lists and sorts newest-first', () => {
    const home = [row({ conversationId: 'a', updatedAt: 100 }), row({ conversationId: 'b', updatedAt: 300 })];
    const node = [row({ conversationId: 'c', updatedAt: 200 })];
    const merged = mergeConversationLists([home, node]);
    expect(merged.map((r) => r.conversationId)).toEqual(['b', 'c', 'a']);
  });

  it('dedupes by conversationId keeping the freshest row', () => {
    const a = [row({ conversationId: 'x', updatedAt: 100, unreadCount: 1 })];
    const b = [row({ conversationId: 'x', updatedAt: 200, unreadCount: 5 })];
    const merged = mergeConversationLists([a, b]);
    expect(merged).toHaveLength(1);
    expect(merged[0].updatedAt).toBe(200);
    expect(merged[0].unreadCount).toBe(5);
  });

  it('breaks a timestamp tie in favour of the streaming row', () => {
    const a = [row({ conversationId: 'x', updatedAt: 100, generationInProgress: false })];
    const b = [row({ conversationId: 'x', updatedAt: 100, generationInProgress: true })];
    const merged = mergeConversationLists([a, b]);
    expect(merged[0].generationInProgress).toBe(true);
  });

  it('breaks a tie in favour of the row with more unread', () => {
    const a = [row({ conversationId: 'x', updatedAt: 100, unreadCount: 0 })];
    const b = [row({ conversationId: 'x', updatedAt: 100, unreadCount: 3 })];
    const merged = mergeConversationLists([a, b]);
    expect(merged[0].unreadCount).toBe(3);
  });

  it('keeps rows without updatedAt but sorts them last', () => {
    const a = [row({ conversationId: 'no-ts' })];
    const b = [row({ conversationId: 'ts', updatedAt: 50 })];
    const merged = mergeConversationLists([a, b]);
    expect(merged.map((r) => r.conversationId)).toEqual(['ts', 'no-ts']);
  });

  it('skips rows without a conversationId', () => {
    const merged = mergeConversationLists([
      [row({ conversationId: '' }), row({ conversationId: 'ok', updatedAt: 1 })],
    ]);
    expect(merged.map((r) => r.conversationId)).toEqual(['ok']);
  });
});
