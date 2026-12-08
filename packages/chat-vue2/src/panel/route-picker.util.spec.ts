import { describe, it, expect } from 'vitest';
import {
  routeLabel,
  normalizeRoutes,
  resolvePin,
  activeRouteUrl,
  reachableRoutes,
  routeState,
  isSelectableRoute,
} from './route-picker.util';

describe('route-picker.util', () => {
  it('labels a route by its url without the scheme', () => {
    expect(routeLabel({ url: 'https://region.example.com:30400' })).toBe('region.example.com:30400');
    expect(routeLabel({ url: 'https://x:1', label: 'Local' })).toBe('Local');
  });

  it('dedupes routes by url and keeps order', () => {
    const out = normalizeRoutes([
      { url: 'https://a:1' },
      { url: 'https://a:1' },
      { url: 'https://b:2' },
    ]);
    expect(out.map((r) => r.url)).toEqual(['https://a:1', 'https://b:2']);
  });

  it('resolves a pin only when it matches a route', () => {
    const routes = [{ url: 'https://a:1' }, { url: 'https://b:2' }];
    expect(resolvePin(routes, 'https://b:2')).toBe('https://b:2');
    expect(resolvePin(routes, 'https://gone:9')).toBeNull();
    expect(resolvePin(routes, null)).toBeNull();
  });

  it('finds the active route', () => {
    expect(activeRouteUrl([{ url: 'https://a:1' }, { url: 'https://b:2', active: true }])).toBe(
      'https://b:2',
    );
    expect(activeRouteUrl([{ url: 'https://a:1' }])).toBeNull();
  });

  it('keeps only probe-confirmed reachable, non-blocked routes', () => {
    const out = reachableRoutes([
      { url: 'https://a:1', reachable: true },
      { url: 'http://b:2', reachable: false },
      { url: 'http://c:3', reachable: true, blocked: true },
      { url: 'https://d:4' },
    ]);
    expect(out.map((r) => r.url)).toEqual(['https://a:1']);
  });

  it('classifies every advertised route so the cards can list them all', () => {
    expect(routeState({ url: 'https://a:1', active: true, reachable: true })).toBe('active');
    expect(routeState({ url: 'https://a:1', reachable: true })).toBe('reachable');
    expect(routeState({ url: 'http://b:2', reachable: true, blocked: true })).toBe('blocked');
    expect(routeState({ url: 'http://c:3', reachable: false })).toBe('unreachable');
    // Unknown reachability is treated as reachable (not falsely marked down).
    expect(routeState({ url: 'https://d:4' })).toBe('reachable');
  });

  it('only lets probe-confirmed, non-blocked routes be selected', () => {
    expect(isSelectableRoute({ url: 'https://a:1', reachable: true })).toBe(true);
    expect(isSelectableRoute({ url: 'http://b:2', reachable: false })).toBe(false);
    expect(isSelectableRoute({ url: 'http://c:3', reachable: true, blocked: true })).toBe(false);
    expect(isSelectableRoute({ url: 'https://d:4' })).toBe(false);
  });
});
