/**
 * Portable canvas opener for SDK consumers.
 *
 * A host may have a native canvas view/window (the desktop). If it does, the
 * opener hands the canvas over and nothing else happens. If it does not (a web
 * app, a Nexus OAuth app, the mobile app before it renders canvases), the opener
 * redirects to the current region's portal deep link instead. The portal origin
 * is derived from the active region when the host does not pass one.
 */

export type CanvasOpenTarget = {
  fileId?: string;
  /** Mini-app canvas folder. */
  folderId?: string;
  workspaceId?: string;
  name?: string;
  /** Set for an org-owned canvas so the portal opens the B2B surface. */
  orgId?: string;
};

export type CanvasOpenHost = {
  /**
   * Host-native canvas view/window. Return `false` to fall through to the
   * portal (e.g. the view failed to mount).
   */
  openCanvas?: (
    target: CanvasOpenTarget,
  ) => boolean | void | Promise<boolean | void>;
  /** Open an external/browser URL (Electron shell, `window.open`, …). */
  openExternal?: (url: string) => void | Promise<void>;
  /** Explicit portal origin; otherwise derived from `regionBaseUrl`. */
  portalBaseUrl?: string | null;
  /** Active region REST origin, used to derive the portal origin. */
  regionBaseUrl?: string | null;
  /** Optional display name used in the portal deep link. */
  name?: string;
};

export type CanvasOpenResult = 'host' | 'portal' | 'unavailable';

/**
 * Derive the portal origin from a region URL.
 *
 *   `https://1.west.eu.region.sandbox.assetsnexus.org` → `https://portal.sandbox.assetsnexus.org`
 *   `https://comhub.west.eu.region.sandbox.assetsnexus.org` → same
 *   `https://127.0.0.1:3005` → `null` (caller must pass `portalBaseUrl`)
 */
export function derivePortalBaseUrl(regionBaseUrl: string | null | undefined): string | null {
  const raw = (regionBaseUrl ?? '').trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  const region = /(?:^|\.)region\.(.+)$/.exec(host);
  if (region) {
    return `${url.protocol}//portal.${region[1]}${url.port ? `:${url.port}` : ''}`;
  }
  // A local/self-hosted region (IP or localhost) cannot be derived safely.
  if (/^[\d.]+$/.test(host) || host === 'localhost' || host === '127.0.0.1') return null;
  const parts = host.split('.');
  if (parts.length > 2 && /^(comhub|api|gateway|region\d*)$/i.test(parts[0])) {
    return `${url.protocol}//portal.${parts.slice(1).join('.')}${url.port ? `:${url.port}` : ''}`;
  }
  return null;
}

export function resolvePortalBaseUrl(input: {
  portalBaseUrl?: string | null;
  regionBaseUrl?: string | null;
}): string | null {
  const explicit = (input.portalBaseUrl ?? '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  return derivePortalBaseUrl(input.regionBaseUrl);
}

/**
 * Portal deep link for a canvas. Portal routes are `/user|/b2b/workspaces/:id`
 * with the file/folder carried as a query so the storage browser can focus it.
 */
export function canvasPortalUrl(
  target: CanvasOpenTarget,
  input: { portalBaseUrl?: string | null; regionBaseUrl?: string | null },
): string | null {
  const base = resolvePortalBaseUrl(input);
  if (!base) return null;
  const scope = target.orgId ? 'b2b' : 'user';
  const workspace = (target.workspaceId ?? '').trim();
  const path = workspace
    ? `/${scope}/workspaces/${encodeURIComponent(workspace)}`
    : `/${scope}/storage/overview`;
  const query = new URLSearchParams();
  if (target.fileId) query.set('fileId', target.fileId);
  if (target.folderId) query.set('folderId', target.folderId);
  if (target.name) query.set('name', target.name);
  const suffix = query.toString();
  return `${base}${path}${suffix ? `?${suffix}` : ''}`;
}

/**
 * Open a canvas: host-native view first, portal deep link otherwise. Safe to
 * call from any framework; never throws.
 */
export async function openCanvas(
  target: CanvasOpenTarget,
  host: CanvasOpenHost = {},
): Promise<CanvasOpenResult> {
  if (host.openCanvas) {
    try {
      const handled = await host.openCanvas(target);
      if (handled !== false) return 'host';
    } catch {
      // Fall through to the portal rather than trapping the user.
    }
  }
  const url = canvasPortalUrl(target, {
    portalBaseUrl: host.portalBaseUrl,
    regionBaseUrl: host.regionBaseUrl,
  });
  if (!url) return 'unavailable';
  try {
    if (host.openExternal) {
      await host.openExternal(url);
      return 'portal';
    }
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener');
      return 'portal';
    }
    if (typeof globalThis !== 'undefined' && typeof (globalThis as any).location?.assign === 'function') {
      (globalThis as any).location.assign(url);
      return 'portal';
    }
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}
