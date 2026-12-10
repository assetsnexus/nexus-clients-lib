import { describe, expect, it } from 'vitest';
import {
  canSubmitDirectly,
  canWrite,
  filterVisibleThreads,
  rightsLabel,
  threadTargetLabel,
  threadTargetOptions,
} from './assignment';

describe('assignment helpers', () => {
  it('labels rights', () => {
    expect(rightsLabel('read_only')).toBe('Read only');
    expect(rightsLabel('draft')).toContain('Draft');
    expect(rightsLabel('submit')).toContain('submit');
  });

  it('gates writing by rights', () => {
    expect(canWrite('read_only')).toBe(false);
    expect(canWrite('draft')).toBe(true);
    expect(canWrite('submit')).toBe(true);
    expect(canSubmitDirectly('draft')).toBe(false);
    expect(canSubmitDirectly('submit')).toBe(true);
  });

  it('offers the thread-target options', () => {
    const values = threadTargetOptions().map((o) => o.value);
    expect(values).toEqual(['default', 'latest_conversation_with_me']);
  });

  it('labels thread targets', () => {
    expect(threadTargetLabel({ kind: 'default' })).toBe('Default notification channel');
    expect(threadTargetLabel({ kind: 'latest_conversation_with_me' })).toBe(
      'Latest conversation with me',
    );
    expect(threadTargetLabel({ kind: 'conversation', conversationId: 'c1' })).toBe(
      'Specific conversation',
    );
  });

  it('filters threads to those visible to the caller', () => {
    const threads = [{ id: 'c1' }, { id: 'c2' }, { id: 'c3' }];
    expect(filterVisibleThreads(threads, ['c1', 'c3']).map((t) => t.id)).toEqual(['c1', 'c3']);
    // null/undefined means "no filter" (agent admin sees all).
    expect(filterVisibleThreads(threads, null)).toHaveLength(3);
  });
});
