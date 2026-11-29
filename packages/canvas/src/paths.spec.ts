import { describe, expect, it } from 'vitest';
import {
  canvasFileName,
  canvasKindFromName,
  canvasLabel,
  defaultCanvasPath,
  isCanvasName,
  slugCanvasName,
} from './paths.js';

describe('canvas paths', () => {
  it('slugs names and enforces the suffix', () => {
    expect(slugCanvasName('Ops Board')).toBe('ops-board');
    expect(slugCanvasName('release.plan.md')).toBe('release-plan-md');
    expect(canvasFileName('Ops Board')).toBe('ops-board.canvas.md');
    expect(isCanvasName('ops.canvas.md')).toBe(true);
    expect(isCanvasName('ops.md')).toBe(false);
    expect(canvasLabel('ops-board.canvas.md')).toBe('ops board');
    expect(canvasKindFromName('x.canvas.md', true)).toBe('mini-app');
    expect(canvasKindFromName('x.canvas.md', false)).toBe('markdown');
  });

  it('defaults private buckets to /nexus/canvas', () => {
    expect(
      defaultCanvasPath({ bucketScope: 'private', name: 'Ops Board' }),
    ).toBe('/nexus/canvas/ops-board.canvas.md');
  });

  it('defaults org buckets to /nexus/org or /nexus/org_members/<memberId>', () => {
    expect(
      defaultCanvasPath({ bucketScope: 'org', visibility: 'org', name: 'Ops' }),
    ).toBe('/nexus/org/canvas/ops.canvas.md');
    expect(
      defaultCanvasPath({
        bucketScope: 'org',
        visibility: 'member',
        memberId: 'm-1',
        name: 'Ops',
      }),
    ).toBe('/nexus/org_members/m-1/canvas/ops.canvas.md');
  });

  it('honours a user-edited base path', () => {
    expect(
      defaultCanvasPath({
        bucketScope: 'org',
        visibility: 'org',
        name: 'Ops',
        basePath: 'nexus/custom/',
      }),
    ).toBe('/nexus/custom/ops.canvas.md');
  });
});
