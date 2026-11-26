import { isScheduleCheckBackTool, parseScheduleCheckBackResult } from './schedule-check-back.js';

/**
 * Where a tool run sits in the chat timeline.
 *
 * `interactive` and `output` stay on screen after the turn ends and while later
 * plain calls stream. `plain` folds into "N tools called".
 */
export type ToolTimelineLane = 'interactive' | 'output' | 'plain';

const OUTPUT_TOOLS = new Set([
  'generate_image',
  'generate_audio',
  'get_illustration_status',
  'present_file',
  'present_files',
]);

export function isNavigationTool(toolName: string | undefined | null): boolean {
  const name = toolName || '';
  return (
    name.startsWith('navigate_') ||
    name === 'open_studio_page' ||
    name.startsWith('anx_page_') ||
    name.startsWith('page_') ||
    name.startsWith('anx.page.') ||
    name.startsWith('page.')
  );
}

function waitingCheckBack(run: { tool?: string; result?: unknown }): boolean {
  if (!isScheduleCheckBackTool(run.tool || '')) return false;
  const parsed = parseScheduleCheckBackResult(run.result);
  return Boolean(parsed && !parsed.wakeUp);
}

export function classifyToolRun(run: {
  tool?: string;
  status?: string;
  result?: unknown;
  kind?: string;
}): ToolTimelineLane {
  const tool = run.tool || '';
  const status = run.status || '';
  if (isScheduleCheckBackTool(tool)) {
    return waitingCheckBack(run) ? 'interactive' : 'plain';
  }
  if (
    tool === 'ask_user_choice' ||
    tool === 'run_sub_agent' ||
    run.kind === 'sub_agent' ||
    status === 'needs_approval' ||
    status === 'mode_blocked' ||
    status === 'paused' ||
    isNavigationTool(tool)
  ) {
    return 'interactive';
  }
  if (OUTPUT_TOOLS.has(tool)) return 'output';
  return 'plain';
}

export function partitionTimelineRuns<
  T extends { tool?: string; status?: string; result?: unknown; kind?: string },
>(runs: readonly T[]): { pinned: T[]; plain: T[] } {
  const pinned: T[] = [];
  const plain: T[] = [];
  for (const run of runs) {
    const lane = classifyToolRun(run);
    if (lane === 'plain') plain.push(run);
    else pinned.push(run);
  }
  return { pinned, plain };
}
