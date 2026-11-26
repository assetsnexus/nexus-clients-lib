import { describe, expect, it } from 'vitest';
import { classifyToolRun, partitionTimelineRuns } from './timeline-lanes.js';

describe('timeline lanes', () => {
  it('pins questions, approvals, navigation and a waiting check-back', () => {
    const runs = [
      { id: '1', tool: 'anx.crm.lead.list', status: 'success' },
      { id: '2', tool: 'ask_user_choice', status: 'success' },
      { id: '3', tool: 'anx_command', status: 'needs_approval' },
      { id: '4', tool: 'anx_page_navigate', status: 'success' },
      {
        id: '5',
        tool: 'schedule_check_back',
        status: 'paused',
        result: { scheduled: true, delaySec: 10, reason: 'wait', wakeAt: '2099-01-01T00:00:00.000Z' },
      },
      {
        id: '6',
        tool: 'schedule_check_back',
        status: 'paused',
        result: {
          scheduled: true,
          delaySec: 10,
          reason: 'done',
          wakeAt: '2099-01-01T00:00:00.000Z',
          wakeUp: true,
        },
      },
    ];
    const { pinned, plain } = partitionTimelineRuns(runs);
    expect(pinned.map((run) => run.id)).toEqual(['2', '3', '4', '5']);
    expect(plain.map((run) => run.id)).toEqual(['1', '6']);
    expect(classifyToolRun({ tool: 'present_file' })).toBe('output');
  });
});
