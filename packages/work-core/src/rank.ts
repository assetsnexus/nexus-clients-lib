/**
 * Lexicographic rank ordering for board columns and manual task ordering.
 *
 * Ranks are opaque strings compared lexicographically. `rankBetween` produces a
 * string strictly between two neighbours so a card can be inserted without
 * renumbering the rest of the column.
 */

const DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
const MID = DIGITS[Math.floor(DIGITS.length / 2)]; // 'i'

/** Compare two ranks lexicographically (empty sorts first). */
export function compareRank(a?: string | null, b?: string | null): number {
  const ra = a || '';
  const rb = b || '';
  if (ra === rb) return 0;
  return ra < rb ? -1 : 1;
}

/**
 * A rank strictly between `prev` and `next` (either may be empty). When the two
 * neighbours are adjacent at every position, `prev` is extended so the result
 * still sorts after it.
 */
export function rankBetween(prev?: string | null, next?: string | null): string {
  const p = prev || '';
  const n = next || '';
  if (!p && !n) return MID;
  if (!p) {
    const idx = DIGITS.indexOf(n[0]);
    if (idx > 0) return DIGITS[Math.floor(idx / 2)];
    // `next` starts at the lowest digit; fall back to appending (rare).
    return n + '0';
  }
  if (!n) return p + MID;
  let i = 0;
  while (i < p.length && i < n.length && p[i] === n[i]) i++;
  const pIdx = i < p.length ? DIGITS.indexOf(p[i]) : -1;
  const nIdx = i < n.length ? DIGITS.indexOf(n[i]) : DIGITS.length;
  if (nIdx - pIdx > 1) {
    return p.slice(0, i) + DIGITS[Math.floor((pIdx + nIdx) / 2)];
  }
  return p + MID;
}
