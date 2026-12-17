/**
 * Portable "open a home file" rail.
 *
 * The Recent files applet knows a file's id, bucket and source, but the SDK
 * must not assume the host has a storage explorer, viewer or preview pane. A
 * host registers a `HomeFileOpenAction` (for example the app's storage
 * explorer) and the SDK uses it; when none is registered, the click opens the
 * file in the current region's Nexus portal storage browser instead. That is
 * the same pattern `@nexus/canvas` uses for canvases: host-native view first,
 * portal deep link as the fallback.
 *
 * The registry is framework-free and process-global, like the applet registry.
 * Registration returns an unsubscribe so a host can unregister on unmount.
 */
import type { HomeFileRef, HomeFileSource } from './contracts.js';

export type HomeFilePortalSurface = 'user' | 'org';

/** One host-provided opener. Lower `priority` runs first. */
export type HomeFileOpenAction = {
  id: string;
  /** Lower numbers run first; default 100. Ties keep registration order. */
  priority?: number;
  /** Return false when this opener cannot handle the file (e.g. a mime type). */
  canOpen?: (file: HomeFileRef) => boolean;
  /** Open the file. Throwing lets the next opener / the portal fallback run. */
  open: (file: HomeFileRef) => void | Promise<void>;
};

const actions = new Map<string, HomeFileOpenAction>();

function priorityOf(action: HomeFileOpenAction): number {
  return typeof action.priority === 'number' && Number.isFinite(action.priority)
    ? action.priority
    : 100;
}

/**
 * Register a host file opener. Returns an unsubscribe function.
 *
 * A later registration with the same id replaces the earlier one, so a host
 * that re-mounts does not accumulate stale handlers.
 */
export function registerHomeFileOpenAction(action: HomeFileOpenAction): () => void {
  if (!action?.id) throw new Error('A home file open action needs a stable id');
  if (typeof action.open !== 'function') {
    throw new Error(`Home file open action "${action.id}" needs an open() function`);
  }
  actions.set(action.id, { ...action });
  return () => unregisterHomeFileOpenAction(action.id);
}

export function unregisterHomeFileOpenAction(id: string): void {
  actions.delete(id);
}

/** Registered openers in run order (priority, then id). */
export function getHomeFileOpenActions(): HomeFileOpenAction[] {
  return Array.from(actions.values()).sort(
    (a, b) => priorityOf(a) - priorityOf(b) || a.id.localeCompare(b.id),
  );
}

/** Test/shell helper: drop every registered opener. */
export function resetHomeFileOpenActions(): void {
  actions.clear();
}

/** The first registered opener that accepts the file, or null. */
export function resolveHomeFileOpenAction(file: HomeFileRef): HomeFileOpenAction | null {
  for (const action of getHomeFileOpenActions()) {
    try {
      if (!action.canOpen || action.canOpen(file)) return action;
    } catch {
      // A broken predicate must not hide a working opener behind it.
    }
  }
  return null;
}

/** Run one opener. Returns false when it threw, so the caller can fall through. */
export async function runHomeFileOpenAction(
  action: HomeFileOpenAction,
  file: HomeFileRef,
): Promise<boolean> {
  try {
    await action.open(file);
    return true;
  } catch {
    return false;
  }
}

/** Org-owned rows target the portal's `/b2b` surface; private rows `/user`. */
export function homeFilePortalSurface(file: HomeFileRef): HomeFilePortalSurface {
  if (file.identityKind === 'org') return 'org';
  if (file.source === 'data_room') return 'org';
  return 'user';
}

/**
 * Portal storage-browser path, byte-compatible with the region's
 * `formatStorageExplorerPath`: `/user/storage/browser/<bucketId>?file=<fileId>`
 * (or `/b2b/...` for an org surface). A private row without a bucket keeps the
 * file id so the portal can still resolve it.
 */
export function homeFilePortalPath(
  file: HomeFileRef,
  opts?: { surface?: HomeFilePortalSurface },
): string | null {
  const fileId = (file.id ?? '').trim();
  const bucket = (file.workspaceId ?? '').trim();
  if (!fileId && !bucket) return null;
  const surface = opts?.surface ?? homeFilePortalSurface(file);
  const prefix = surface === 'org' ? '/b2b' : '/user';
  const query = fileId ? `?${new URLSearchParams({ file: fileId }).toString()}` : '';
  return bucket
    ? `${prefix}/storage/browser/${encodeURIComponent(bucket)}${query}`
    : `${prefix}/storage/browser${query}`;
}

/**
 * Derive the portal origin from a region URL.
 *
 *   `https://1.west.eu.region.sandbox.assetsnexus.org` → `https://portal.sandbox.assetsnexus.org`
 *   `https://127.0.0.1:3005` → `null` (the host must pass `portalBaseUrl`)
 *
 * Mirrors `@nexus/canvas` so a host that already uses the canvas opener gets the
 * same portal origin for files.
 */
export function deriveNexusPortalBaseUrl(regionBaseUrl?: string | null): string | null {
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

/** Explicit portal origin wins; otherwise derive it from the active region. */
export function resolveNexusPortalBaseUrl(input: {
  portalBaseUrl?: string | null;
  regionBaseUrl?: string | null;
}): string | null {
  const explicit = (input.portalBaseUrl ?? '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  return deriveNexusPortalBaseUrl(input.regionBaseUrl);
}

/** Absolute portal URL for a file, or null when no portal origin is known. */
export function homeFilePortalUrl(
  file: HomeFileRef,
  input: {
    portalBaseUrl?: string | null;
    regionBaseUrl?: string | null;
    surface?: HomeFilePortalSurface;
  } = {},
): string | null {
  const base = resolveNexusPortalBaseUrl(input);
  if (!base) return null;
  const path = homeFilePortalPath(file, { surface: input.surface });
  return path ? `${base}${path}` : null;
}

/** How a file was opened. */
export type HomeFileOpenVia = 'host' | 'action' | 'portal' | 'deep-link';

/** Events a host can forward to its own analytics or SDK event bus. */
export type HomeFileOpenEvent =
  | {
      type: 'file.open';
      fileId: string;
      name: string;
      source?: HomeFileSource;
      workspaceId?: string;
      identityKey?: string;
      mimeType?: string;
    }
  | { type: 'file.opened'; fileId: string; via: HomeFileOpenVia; actionId?: string }
  | {
      type: 'file.open_failed';
      fileId: string;
      via: HomeFileOpenVia | 'unavailable';
      actionId?: string;
    };

export type HomeFileOpenListener = (event: HomeFileOpenEvent) => void;

/** Minimal sink: pass `sessions.events` (or an adapter) from a host. */
export type HomeFileOpenEventSink = {
  emit(event: HomeFileOpenEvent): void;
};

export type HomeFileOpenBus = {
  on(type: HomeFileOpenEvent['type'] | '*', listener: HomeFileOpenListener): () => void;
  once(type: HomeFileOpenEvent['type'] | '*', listener: HomeFileOpenListener): () => void;
  emit(event: HomeFileOpenEvent): void;
  clear(): void;
  listenerCount(): number;
};

/** A tiny typed bus for hosts that do not already have one. */
export function createHomeFileOpenBus(): HomeFileOpenBus {
  const entries: Array<{
    match: (event: HomeFileOpenEvent) => boolean;
    listener: HomeFileOpenListener;
    once: boolean;
  }> = [];
  const add = (type: HomeFileOpenEvent['type'] | '*', listener: HomeFileOpenListener, once: boolean) => {
    const entry = {
      match: type === '*' ? () => true : (event: HomeFileOpenEvent) => event.type === type,
      listener,
      once,
    };
    entries.push(entry);
    return () => {
      const index = entries.indexOf(entry);
      if (index >= 0) entries.splice(index, 1);
    };
  };
  return {
    on: (type, listener) => add(type, listener, false),
    once: (type, listener) => add(type, listener, true),
    emit(event) {
      for (const entry of [...entries]) {
        if (!entry.match(event)) continue;
        if (entry.once) {
          const index = entries.indexOf(entry);
          if (index >= 0) entries.splice(index, 1);
        }
        try {
          entry.listener(event);
        } catch {
          // A listener must never break the open operation.
        }
      }
    },
    clear() {
      entries.length = 0;
    },
    listenerCount() {
      return entries.length;
    },
  };
}

/** How a click resolves: `auto` (host → action → portal), `host`, or `portal`. */
export type HomeFileOpenMode = 'auto' | 'host' | 'portal';

export type HomeFileOpenHost = {
  mode?: HomeFileOpenMode;
  /** The host's own viewer/explorer (highest priority in `auto`). */
  onOpenFile?: (file: HomeFileRef) => void | Promise<void>;
  /** Open a URL (portal or a `bfstorage://` deep link). */
  onOpenUrl?: (url: string) => void;
  portalBaseUrl?: string | null;
  regionBaseUrl?: string | null;
  events?: HomeFileOpenEventSink;
};

export type HomeFileOpenOutcome = {
  via: HomeFileOpenVia | 'unavailable';
  actionId?: string;
};

function emit(sink: HomeFileOpenEventSink | undefined, event: HomeFileOpenEvent): void {
  try {
    sink?.emit(event);
  } catch {
    // Never let analytics break the user's click.
  }
}

/**
 * Open a home file. Never throws.
 *
 * - `auto` (default): host `onOpenFile`, then a registered opener, then the
 *   Nexus portal, then the row's `openPath`.
 * - `host`: only the host handler / `openPath`.
 * - `portal`: only the portal / `openPath`.
 */
export async function openHomeFile(
  file: HomeFileRef,
  host: HomeFileOpenHost = {},
): Promise<HomeFileOpenOutcome> {
  const mode = host.mode ?? 'auto';
  const fileId = (file.id ?? '').trim();
  emit(host.events, {
    type: 'file.open',
    fileId,
    name: file.name,
    source: file.source,
    workspaceId: file.workspaceId,
    identityKey: file.identityKey,
    mimeType: file.mimeType,
  });

  if (mode !== 'portal' && host.onOpenFile) {
    try {
      await host.onOpenFile(file);
      emit(host.events, { type: 'file.opened', fileId, via: 'host' });
      return { via: 'host' };
    } catch {
      emit(host.events, { type: 'file.open_failed', fileId, via: 'host' });
    }
  }

  if (mode !== 'host') {
    const action = resolveHomeFileOpenAction(file);
    if (action && (await runHomeFileOpenAction(action, file))) {
      emit(host.events, {
        type: 'file.opened',
        fileId,
        via: 'action',
        actionId: action.id,
      });
      return { via: 'action', actionId: action.id };
    }

    const url = homeFilePortalUrl(file, {
      portalBaseUrl: host.portalBaseUrl,
      regionBaseUrl: host.regionBaseUrl,
    });
    if (url) {
      try {
        if (host.onOpenUrl) host.onOpenUrl(url);
        else if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
        else return { via: 'unavailable' };
        emit(host.events, { type: 'file.opened', fileId, via: 'portal' });
        return { via: 'portal' };
      } catch {
        emit(host.events, { type: 'file.open_failed', fileId, via: 'portal' });
      }
    }
  }

  if (file.openPath && host.onOpenUrl) {
    try {
      host.onOpenUrl(file.openPath);
      emit(host.events, { type: 'file.opened', fileId, via: 'deep-link' });
      return { via: 'deep-link' };
    } catch {
      emit(host.events, { type: 'file.open_failed', fileId, via: 'deep-link' });
    }
  }

  emit(host.events, { type: 'file.open_failed', fileId, via: 'unavailable' });
  return { via: 'unavailable' };
}
