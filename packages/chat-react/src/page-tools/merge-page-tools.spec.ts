import { describe, expect, it, vi } from 'vitest';
import type { PageToolSource } from '@nexus/chat-core';
import { mergePageToolSources } from './merge-page-tools.js';

function source(name: string, result: unknown): PageToolSource {
  return {
    schemas: () => [{ name }],
    canExecute: (tool) => tool === name,
    execute: vi.fn().mockResolvedValue(result),
  };
}

describe('mergePageToolSources', () => {
  it('returns null when nothing is supplied', () => {
    expect(mergePageToolSources(null, undefined)).toBeNull();
  });

  it('passes through a single source', () => {
    const one = source('a', 1);
    expect(mergePageToolSources(one)).toBe(one);
  });

  it('concatenates schemas and dispatches to the owning source', async () => {
    const a = source('a', 'A');
    const b = source('b', 'B');
    const merged = mergePageToolSources(a, b)!;
    expect(merged.schemas().map((s) => s.name).sort()).toEqual(['a', 'b']);
    expect(merged.canExecute('b')).toBe(true);
    expect(await merged.execute('b', {}, {})).toBe('B');
    expect(b.execute).toHaveBeenCalledWith('b', {}, {});
  });

  it('lets the earlier source win on a duplicate name', async () => {
    const first = source('same', 'first');
    const second = source('same', 'second');
    const merged = mergePageToolSources(first, second)!;
    expect(merged.schemas()).toHaveLength(1);
    expect(await merged.execute('same', {}, {})).toBe('first');
  });

  it('throws for an unknown tool when merging several sources', async () => {
    const merged = mergePageToolSources(source('a', 1), source('b', 2))!;
    await expect(merged.execute('zzz', {}, {})).rejects.toThrow(/No page tool source/);
  });
});
