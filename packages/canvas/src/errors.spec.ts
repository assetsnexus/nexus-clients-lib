import { describe, expect, it } from 'vitest';
import { CanvasErrorCollector } from './errors.js';

describe('canvas error collector', () => {
  it('collects, counts, clears and formats entries', () => {
    const now = () => new Date('2026-01-01T00:00:00.000Z');
    const log = new CanvasErrorCollector(3, now);
    log.push({ kind: 'error', message: 'boom', stack: 'stack', source: 'index.html:1:2' });
    log.push({ kind: 'command', message: 'denied', requestId: 'r1', context: 'anx.x.y' });
    expect(log.count()).toBe(2);
    const text = log.toText();
    expect(text).toContain('error: boom');
    expect(text).toContain('at index.html:1:2');
    expect(text).toContain('context: anx.x.y');
    log.push({ kind: 'console', message: 'c1' });
    log.push({ kind: 'http', message: 'h1' });
    expect(log.count()).toBe(3);
    expect(log.list()[0].message).toBe('denied');
    log.clear();
    expect(log.count()).toBe(0);
  });
});
