import { describe, expect, it } from 'vitest';
import { BOARD_STATUSES, dropRow, groupByStatus } from './board';

describe('board helpers', () => {
  it('groups tasks into columns by status, ordered by rank then createdAt', () => {
    const columns = groupByStatus([
      { id: 'a', status: 'open', rank: 'b', createdAt: '2026-01-01' },
      { id: 'b', status: 'open', rank: 'a', createdAt: '2026-01-02' },
      { id: 'c', status: 'done', rank: 'a', createdAt: '2026-01-01' },
    ]);
    expect(Object.keys(columns)).toEqual([...BOARD_STATUSES]);
    expect(columns.open.map((t) => t.id)).toEqual(['b', 'a']);
    expect(columns.done.map((t) => t.id)).toEqual(['c']);
  });

  it('builds a drop row with status, rank and expectedRevision', () => {
    const column = [
      { id: 'x', rank: 'a' },
      { id: 'y', rank: 'c' },
    ];
    const row = dropRow({ id: 'z', revision: 3 }, 'in_progress', 1, column);
    expect(row.taskId).toBe('z');
    expect(row.status).toBe('in_progress');
    expect(row.expectedRevision).toBe(3);
    expect(row.rank > 'a' && row.rank < 'c').toBe(true);
  });
});
