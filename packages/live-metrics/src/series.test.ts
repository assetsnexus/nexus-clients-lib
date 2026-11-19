import { describe, expect, it } from 'vitest'
import {
  baseMetricId,
  mergeTrimPoints,
  normalizeSeriesKey,
  parseSeriesKey,
  trimPoints,
  trimPointsSince,
  tsMs,
} from './series.js'

describe('series keys', () => {
  it('normalizes the edge unit-separator component key', () => {
    expect(normalizeSeriesKey('robot.servo.arm\u001fleft')).toBe('robot.servo.arm@left')
    expect(normalizeSeriesKey('robot.servo.camera_deg')).toBe('robot.servo.camera_deg')
  })

  it('parses prometheus, unit-sep and @component keys', () => {
    expect(parseSeriesKey('cpu{core="0"}')).toEqual({ name: 'cpu', labels: { core: '0' } })
    expect(parseSeriesKey('a\u001fb')).toEqual({ name: 'a', labels: { component: 'b' } })
    expect(parseSeriesKey('a@b')).toEqual({ name: 'a', labels: { component: 'b' } })
  })

  it('extracts the base metric id', () => {
    expect(baseMetricId('robot.servo@arm')).toBe('robot.servo')
    expect(baseMetricId('cpu{core="0"}')).toBe('cpu')
  })
})

describe('point trimming', () => {
  const pts = [
    { t: '2026-01-01T00:00:00.000Z', v: 1 },
    { t: '2026-01-01T00:00:01.000Z', v: 2 },
    { t: '2026-01-01T00:00:02.000Z', v: 3 },
  ]

  it('caps length to the newest points', () => {
    expect(trimPoints(pts, 2)).toEqual(pts.slice(1))
  })

  it('drops points older than the window', () => {
    const from = Date.parse('2026-01-01T00:00:01.000Z')
    expect(trimPointsSince(pts, from)).toEqual(pts.slice(1))
  })

  it('merges by timestamp and sorts ascending', () => {
    const merged = mergeTrimPoints(
      [{ t: '2026-01-01T00:00:02.000Z', v: 3 }],
      [
        { t: '2026-01-01T00:00:01.000Z', v: 2 },
        { t: '2026-01-01T00:00:02.000Z', v: 9 },
      ],
    )
    expect(merged).toEqual([
      { t: '2026-01-01T00:00:01.000Z', v: 2 },
      { t: '2026-01-01T00:00:02.000Z', v: 9 },
    ])
  })
})

describe('hot-path identity + append', () => {
  const at = (sec: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, sec)).toISOString()

  it('trimPointsSince returns the same array when nothing is dropped', () => {
    const pts = [{ t: at(10), v: 1 }, { t: at(20), v: 2 }]
    const from = Date.parse(at(5))
    expect(trimPointsSince(pts, from)).toBe(pts)
  })

  it('trimPointsSince returns a shorter array when points fall out', () => {
    const pts = [{ t: at(1), v: 1 }, { t: at(20), v: 2 }]
    const out = trimPointsSince(pts, Date.parse(at(10)))
    expect(out).toEqual([{ t: at(20), v: 2 }])
  })

  it('mergeTrimPoints appends strictly-newer points without reordering', () => {
    const existing = [{ t: at(1), v: 1 }, { t: at(2), v: 2 }]
    const incoming = [{ t: at(3), v: 3 }]
    expect(mergeTrimPoints(existing, incoming)).toEqual([
      { t: at(1), v: 1 },
      { t: at(2), v: 2 },
      { t: at(3), v: 3 },
    ])
  })

  it('mergeTrimPoints still merges out-of-order and duplicate timestamps', () => {
    const existing = [{ t: at(1), v: 1 }, { t: at(3), v: 3 }]
    const incoming = [{ t: at(2), v: 2 }, { t: at(3), v: 33 }]
    expect(mergeTrimPoints(existing, incoming)).toEqual([
      { t: at(1), v: 1 },
      { t: at(2), v: 2 },
      { t: at(3), v: 33 },
    ])
  })

  it('mergeTrimPoints dedupes duplicates inside one batch', () => {
    const out = mergeTrimPoints([], [{ t: at(1), v: 1 }, { t: at(1), v: 9 }])
    expect(out).toEqual([{ t: at(1), v: 9 }])
  })

  it('tsMs caches and matches Date.parse', () => {
    expect(tsMs(at(42))).toBe(Date.parse(at(42)))
    expect(tsMs(at(42))).toBe(Date.parse(at(42)))
    expect(Number.isNaN(tsMs('not-a-date'))).toBe(true)
  })
})
