/**
 * Canvas collaboration presence (Phase 6 client rail).
 *
 * `anx.storage.collab.subscribe` registers this viewer as a peer and returns the
 * current peer list; `anx.storage.collab.presence` refreshes it. The region
 * service keeps peers in Redis with a 120s staleness cutoff, so a periodic
 * refresh is enough — no socket is required. The same commands are used by the
 * portal's storage editor, so "who else is editing" is one rail everywhere.
 *
 * Framework-free: the React/Vue viewers own the timer and rendering.
 */
import type { CanvasCommandClient } from './api.js';

export type CanvasPresencePeer = {
  userId: string;
  displayName?: string;
  /** Epoch ms of the peer's last heartbeat. */
  lastSeen?: number;
};

export type CanvasPresence = {
  start(): void;
  stop(): void;
  /** Refresh now (e.g. on window focus). */
  refresh(): Promise<void>;
  peers(): readonly CanvasPresencePeer[];
};

export type CanvasPresenceOptions = {
  fileId: string;
  /** Shown to other peers; defaults to the server's own resolution. */
  displayName?: string;
  /** Refresh cadence; the region cutoff is 120s so 20s is plenty. */
  intervalMs?: number;
  /** Called on every successful refresh and on the initial subscribe. */
  onPeers?: (peers: readonly CanvasPresencePeer[]) => void;
  /** Called when a refresh fails; presence is best-effort and never fatal. */
  onError?: (error: unknown) => void;
};

function unwrap(result: unknown): Record<string, unknown> | null {
  const rec = result && typeof result === 'object' ? (result as Record<string, unknown>) : null;
  if (!rec) return null;
  if (rec.ok === false) return null;
  if (typeof rec.responseCode === 'number' && rec.responseCode >= 400) return null;
  return (rec.responseObject as Record<string, unknown>) ?? (rec.data as Record<string, unknown>) ?? rec;
}

function toPeers(body: Record<string, unknown> | null): CanvasPresencePeer[] {
  const raw = body?.peers;
  if (!Array.isArray(raw)) return [];
  const peers: CanvasPresencePeer[] = [];
  for (const entry of raw) {
    const rec = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : null;
    const userId = typeof rec?.userId === 'string' ? rec.userId : '';
    if (!userId) continue;
    peers.push({
      userId,
      ...(typeof rec?.displayName === 'string' && rec.displayName ? { displayName: rec.displayName } : {}),
      ...(typeof rec?.lastSeen === 'number' ? { lastSeen: rec.lastSeen } : {}),
    });
  }
  return peers;
}

export function createCanvasPresence(
  command: CanvasCommandClient,
  options: CanvasPresenceOptions,
): CanvasPresence {
  const intervalMs = Math.max(5000, Number(options.intervalMs) || 20_000);
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;
  let inFlight = false;
  let current: CanvasPresencePeer[] = [];

  async function refresh(): Promise<void> {
    if (inFlight) return;
    inFlight = true;
    try {
      const body = unwrap(await command.send('anx.storage.collab.presence', { fileId: options.fileId }));
      current = toPeers(body);
      options.onPeers?.(current);
    } catch (error) {
      options.onError?.(error);
    } finally {
      inFlight = false;
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      // Subscribe first so this viewer appears in the peer list, then refresh.
      void command
        .send('anx.storage.collab.subscribe', {
          fileId: options.fileId,
          ...(options.displayName ? { displayName: options.displayName } : {}),
        })
        .then((result) => {
          const body = unwrap(result);
          if (body) {
            current = toPeers(body);
            options.onPeers?.(current);
          }
        })
        .catch((error) => options.onError?.(error));
      timer = setInterval(() => void refresh(), intervalMs);
    },
    stop() {
      if (!running) return;
      running = false;
      if (timer) clearInterval(timer);
      timer = null;
      current = [];
    },
    refresh,
    peers() {
      return current;
    },
  };
}
