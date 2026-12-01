/**
 * Pure helpers for the reusable route picker.
 *
 * A "route" is one reachable origin for a resource (a registry replica, a live
 * stream endpoint, …). The picker shows the options and lets the caller pin one;
 * `null` means "auto" (the backend picks the best route).
 */

export interface RouteOption {
  url: string;
  label?: string;
  /** The route the backend is currently using. */
  active?: boolean;
  /** The catalog/primary route (shown first / marked). */
  primary?: boolean;
  /** Probe confirmed the route answers. */
  reachable?: boolean;
  /** HTTPS portal cannot reach an HTTP edge (mixed content). */
  blocked?: boolean;
}

/** Display label: explicit label, else the URL with the scheme stripped. */
export function routeLabel(route: RouteOption): string {
  if (route && route.label) return route.label;
  return String((route && route.url) || '').replace(/^https?:\/\//, '');
}

/** Dedupe by url, keep order. */
export function normalizeRoutes(routes: RouteOption[] | null | undefined): RouteOption[] {
  const out: RouteOption[] = [];
  const seen = new Set<string>();
  for (const r of routes || []) {
    if (!r || !r.url || seen.has(r.url)) continue;
    seen.add(r.url);
    out.push(r);
  }
  return out;
}

/** The pinned url if it is one of the routes, else null (auto). */
export function resolvePin(routes: RouteOption[], pinned: string | null | undefined): string | null {
  if (!pinned) return null;
  return routes.some((r) => r.url === pinned) ? pinned : null;
}

/** The active route's url, if any. */
export function activeRouteUrl(routes: RouteOption[]): string | null {
  const active = (routes || []).find((r) => r.active);
  return active ? active.url : null;
}

/**
 * Routes the probe already confirmed reachable, excluding mixed-content-blocked
 * ones. Used by the P2P route warning so only usable options are offered.
 */
export function reachableRoutes(routes: RouteOption[] | null | undefined): RouteOption[] {
  return normalizeRoutes(routes).filter((r) => r.reachable === true && !r.blocked);
}

/**
 * Reachability state of a route, for the P2P route cards. Every advertised route
 * is listed; the state decides the badge and whether it can be selected.
 */
export type RouteState = 'active' | 'reachable' | 'blocked' | 'unreachable';

export function routeState(route: RouteOption): RouteState {
  if (route.active) return 'active';
  if (route.blocked) return 'blocked';
  if (route.reachable === false) return 'unreachable';
  return 'reachable';
}

/** Only a probe-confirmed, non-blocked route may be selected. */
export function isSelectableRoute(route: RouteOption): boolean {
  return route.reachable === true && !route.blocked;
}
