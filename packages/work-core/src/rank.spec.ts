import { describe, expect, it } from 'vitest';
import { compareRank, rankBetween } from './rank';

describe('rank ordering', () => {
  it('compares ranks lexicographically', () => {
    expect(compareRank('a', 'b')).toBe(-1);
    expect(compareRank('b', 'a')).toBe(1);
    expect(compareRank('a', 'a')).toBe(0);
    expect(compareRank(undefined, 'a')).toBe(-1);
    expect(compareRank('a', undefined)).toBe(1);
  });

  it('produces a rank strictly between two neighbours', () => {
    const mid = rankBetween('a', 'c');
    expect(mid > 'a' && mid < 'c').toBe(true);

    const adjacent = rankBetween('a', 'b');
    expect(adjacent > 'a' && adjacent < 'b').toBe(true);
  });

  it('produces a rank before the first and after the last', () => {
    expect(rankBetween(undefined, 'i') < 'i').toBe(true);
    expect(rankBetween('i', undefined) > 'i').toBe(true);
    expect(rankBetween(undefined, undefined)).toBe('i');
  });

  it('stays ordered across repeated inserts', () => {
    let prev: string | undefined = undefined;
    let next: string | undefined = 'i';
    const ranks: string[] = [];
    for (let i = 0; i < 20; i++) {
      const r = rankBetween(prev, next);
      ranks.push(r);
      prev = r;
    }
    const sorted = [...ranks].sort();
    expect(ranks).toEqual(sorted);
    expect(ranks.every((r) => r < 'i')).toBe(true);
  });
});
