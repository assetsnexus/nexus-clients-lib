import { partitionTimelineRuns, selectPromotedCheckBackRun } from '@nexus/chat-core';

/** How many live tool rows stay on screen before older ones are only a count. */
export const TOOL_TIMELINE_COMPACT_VISIBLE = 3;

export function isToolErrorStatus(status: string | undefined): boolean {
  return status === 'error' || status === 'reverted';
}

export function formatToolsSummary(total: number, errors: number): string {
  const tools = total === 1 ? '1 tool called' : `${total} tools called`;
  if (errors <= 0) return tools;
  return `${tools} · ${errors === 1 ? '1 error' : `${errors} errors`}`;
}

export type ToolTimelineItem<T> = { run: T; fadeLevel: number };

export type ToolTimelineMode = 'empty' | 'summary' | 'working' | 'full';

function pickPromotedCheckBack<
  T extends { status?: string; tool?: string; result?: unknown },
>(runs: readonly T[]): T | null {
  const checkBackRuns = runs.filter(
    (run): run is T & { tool: string } => typeof run.tool === 'string',
  );
  return selectPromotedCheckBackRun(checkBackRuns);
}

/**
 * Same rules as the portal timeline.
 * A collapsed turn is one headline. Questions, approvals, navigation, files and a
 * waiting check-back stay in `items`. Plain calls appear only after expand.
 * While the turn is live the headline is "Working on: …" and plain rows are not
 * mounted, so a stream of tool calls does not reflow the thread.
 */
export function toolTimelinePresentation<
  T extends { status?: string; tool?: string; result?: unknown },
>(input: {
  runs: readonly T[];
  streaming: boolean;
  expanded: boolean;
}): {
  mode: ToolTimelineMode;
  items: ToolTimelineItem<T>[];
  hiddenCount: number;
  errorCount: number;
  summary: string;
  promotedCheckBack: T | null;
} {
  const runs = input.runs;
  const errorCount = runs.filter((run) => isToolErrorStatus(run.status)).length;
  const summary = formatToolsSummary(runs.length, errorCount);
  if (!runs.length) {
    return {
      mode: 'empty' as const,
      items: [],
      hiddenCount: 0,
      errorCount,
      summary,
      promotedCheckBack: null,
    };
  }
  const { pinned, plain } = partitionTimelineRuns(runs);
  if (!input.expanded) {
    const live = input.streaming;
    const current = [...runs].reverse().find((run) => run.status === 'running') ?? runs[runs.length - 1];
    const currentName = (current && 'tool' in current && current.tool) || 'a tool';
    return {
      mode: live ? ('working' as const) : ('summary' as const),
      items: pinned.map((run) => ({ run, fadeLevel: 0 })),
      hiddenCount: plain.length,
      errorCount,
      summary: live ? `Working on: ${String(currentName)} · ${summary}` : summary,
      promotedCheckBack: live ? null : pickPromotedCheckBack(runs),
    };
  }
  return {
    mode: 'full',
    items: runs.map((run) => ({ run, fadeLevel: 0 })),
    hiddenCount: 0,
    errorCount,
    summary,
    promotedCheckBack: null,
  };
}
