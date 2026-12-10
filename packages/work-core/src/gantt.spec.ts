import { describe, expect, it } from 'vitest';
import { buildGanttRows } from './gantt';

describe('buildGanttRows', () => {
  it('computes planned, actual and baseline spans and the range', () => {
    const model = buildGanttRows(
      [
        {
          id: 't1',
          title: 'A',
          startDate: '2026-01-01',
          dueDate: '2026-01-10',
          createdAt: '2026-01-02',
          completedAt: '2026-01-12',
        },
      ],
      { baseline: { entries: [{ taskId: 't1', startDate: '2026-01-01', dueDate: '2026-01-08' }] } },
    );
    expect(model.rows).toHaveLength(1);
    const row = model.rows[0];
    expect(row.planned?.start.toISOString().slice(0, 10)).toBe('2026-01-01');
    expect(row.planned?.end.toISOString().slice(0, 10)).toBe('2026-01-10');
    expect(row.actual?.end.toISOString().slice(0, 10)).toBe('2026-01-12');
    expect(row.baseline?.end.toISOString().slice(0, 10)).toBe('2026-01-08');
    expect(model.range?.start.toISOString().slice(0, 10)).toBe('2026-01-01');
    expect(model.range?.end.toISOString().slice(0, 10)).toBe('2026-01-12');
  });

  it('attaches milestones inside the planned span and phase names', () => {
    const model = buildGanttRows(
      [{ id: 't1', title: 'A', startDate: '2026-01-01', dueDate: '2026-01-10', phaseId: 'p1' }],
      {
        phases: [{ id: 'p1', name: 'Phase 1', order: 'a' }],
        milestones: [
          { id: 'm1', name: 'Beta', dueDate: '2026-01-05' },
          { id: 'm2', name: 'Later', dueDate: '2026-02-01' },
        ],
      },
    );
    expect(model.rows[0].phaseName).toBe('Phase 1');
    expect(model.rows[0].milestones.map((m) => m.id)).toEqual(['m1']);
  });

  it('keeps only dependencies whose endpoints exist', () => {
    const model = buildGanttRows(
      [{ id: 't1', title: 'A' }, { id: 't2', title: 'B' }],
      { dependencies: [{ from: 't1', to: 't2', kind: 'blocks' }, { from: 't1', to: 'x', kind: 'relates' }] },
    );
    expect(model.rows[0].dependencies).toEqual([{ from: 't1', to: 't2', kind: 'blocks' }]);
  });

  it('returns a null range when there are no dates', () => {
    const model = buildGanttRows([{ id: 't1', title: 'A' }]);
    expect(model.range).toBeNull();
  });
});

import { ganttToCsv } from './gantt';

describe('ganttToCsv', () => {
  it('renders a header and one row per task with planned/actual/baseline dates', () => {
    const model = buildGanttRows(
      [
        {
          id: 't1',
          title: 'A, with comma',
          startDate: '2026-01-01',
          dueDate: '2026-01-10',
          createdAt: '2026-01-02',
          completedAt: '2026-01-12',
        },
      ],
      { baseline: { entries: [{ taskId: 't1', startDate: '2026-01-01', dueDate: '2026-01-08' }] } },
    );
    const csv = ganttToCsv(model);
    const lines = csv.split('\n');
    expect(lines[0]).toContain('plannedStart');
    expect(lines[1]).toContain('2026-01-01');
    expect(lines[1]).toContain('2026-01-12');
    expect(lines[1]).toContain('2026-01-08');
    // A comma in the title is quoted.
    expect(lines[1]).toContain('"A, with comma"');
  });
});
