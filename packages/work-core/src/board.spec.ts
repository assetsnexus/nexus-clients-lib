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

import { dropRowToPhase, groupByPhase } from './board';

describe('phase board helpers', () => {
  it('groups tasks into ordered phase columns with an unassigned bucket', () => {
    const phases = [
      { id: 'p2', name: 'Phase 2', order: 'b' },
      { id: 'p1', name: 'Phase 1', order: 'a' },
    ];
    const tasks = [
      { id: 't1', phaseId: 'p1', rank: 'b' },
      { id: 't2', phaseId: 'p1', rank: 'a' },
      { id: 't3', phaseId: 'p2', rank: 'a' },
      { id: 't4', phaseId: null },
      { id: 't5', phaseId: 'unknown' },
    ];
    const { phases: cols, unassigned } = groupByPhase(tasks, phases);
    expect(cols.map((c) => c.id)).toEqual(['p1', 'p2']);
    expect(cols[0].tasks.map((t) => t.id)).toEqual(['t2', 't1']);
    expect(cols[1].tasks.map((t) => t.id)).toEqual(['t3']);
    expect(unassigned.map((t) => t.id).sort()).toEqual(['t4', 't5']);
  });

  it('builds a drop row with phaseId and rank', () => {
    const column = [{ id: 'x', rank: 'a' }, { id: 'y', rank: 'c' }];
    const row = dropRowToPhase({ id: 'z', revision: 2 }, 'p1', 1, column);
    expect(row).toMatchObject({ taskId: 'z', phaseId: 'p1', expectedRevision: 2 });
    expect(row.rank > 'a' && row.rank < 'c').toBe(true);
  });
});
