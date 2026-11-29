/**
 * Canvas file watcher (Phase 4 client rail).
 *
 * `anx.storage.file.watch` registers interest; while a canvas window is open we
 * poll `read-text` with a 1-byte cap (cheap metadata: revision + sha256) and
 * refresh only when the row changed. This is the documented fallback when a WS
 * fan-out is not available; the event contract is the same.
 */
import type { CanvasCommandClient } from './api.js';

export type CanvasWatchSnapshot = {
  revisionNo: number;
  sha256?: string;
};

export type CanvasWatcher = {
  start(): void;
  stop(): void;
  snapshot(): CanvasWatchSnapshot | null;
};

/**
 * Optional push transport (e.g. an `anx:canvas:<fileId>` WebSocket). When
 * supplied, the watcher does not poll; the transport calls `onChanged`.
 */
export type CanvasWatchTransport = (input: {
  fileId: string;
  /** Watch a whole folder (mini-app canvas); the channel is `folder:<folderId>`. */
  folderId?: string;
  onChanged: (snapshot: CanvasWatchSnapshot) => void;
  onError?: (error: unknown) => void;
}) => () => void;

function unwrap(result: unknown): Record<string, unknown> | null {
  const rec = result && typeof result === 'object' ? (result as Record<string, unknown>) : null;
  if (!rec) return null;
  if (rec.ok === false) return null;
  if (typeof rec.responseCode === 'number' && rec.responseCode >= 400) return null;
  return (rec.responseObject as Record<string, unknown>) ?? (rec.data as Record<string, unknown>) ?? rec;
}

export function createCanvasWatcher(
  command: CanvasCommandClient,
  input: {
    fileId: string;
    intervalMs?: number;
    /** Baseline from the loaded document; a change already on the server fires. */
    initial?: CanvasWatchSnapshot | null;
    /** Prefer a push transport; polling is the fallback when omitted. */
    transport?: CanvasWatchTransport;
    /** Watch a whole folder (mini-app canvas): polls the folder revision cursor. */
    folderId?: string;
  },
  onChanged: (snapshot: CanvasWatchSnapshot) => void,
): CanvasWatcher {
  const intervalMs = Math.max(1000, Number(input.intervalMs) || 3000);
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;
  let inFlight = false;
  let last: CanvasWatchSnapshot | null = input.initial ?? null;
  let unsubscribeTransport: (() => void) | null = null;

  async function poll(): Promise<void> {
    if (!running || inFlight) return;
    inFlight = true;
    try {
      // A mini-app canvas is a folder: poll the cheap folder cursor so a css/js
      // edit is seen even though the entry file did not change.
      const body = input.folderId
        ? unwrap(await command.send('anx.storage.folder.revision', { folderId: input.folderId }))
        : unwrap(
            await command.send('anx.storage.file.read-text', { fileId: input.fileId, maxBytes: 1 }),
          );
      if (!body) return;
      const revisionNo = Number(body.revisionNo ?? body.revision);
      if (!Number.isFinite(revisionNo)) return;
      const sha256 = typeof body.sha256 === 'string' ? body.sha256 : undefined;
      if (last && (last.revisionNo !== revisionNo || (sha256 && last.sha256 && sha256 !== last.sha256))) {
        last = { revisionNo, sha256 };
        onChanged({ revisionNo, sha256 });
        return;
      }
      last = { revisionNo, sha256 };
    } catch {
      // Polling is best-effort; the next tick retries.
    } finally {
      inFlight = false;
    }
  }

  return {
    start() {
      if (running) return;
      running = true;
      // A folder watch has no registration command; the folder cursor is polled.
      if (!input.folderId) {
        void command
          .send('anx.storage.file.watch', { fileId: input.fileId })
          .catch(() => undefined);
      }
      if (input.transport) {
        // Push rail: the host owns the socket; no polling while it is live.
        unsubscribeTransport = input.transport({
          fileId: input.fileId,
          ...(input.folderId ? { folderId: input.folderId } : {}),
          onChanged: (snapshot) => {
            last = snapshot;
            onChanged(snapshot);
          },
          onError: () => {
            // Push failed (mint/connect): fall back to polling while open.
            if (!running || timer) return;
            void poll();
            timer = setInterval(() => void poll(), intervalMs);
          },
        });
        return;
      }
      void poll();
      timer = setInterval(() => void poll(), intervalMs);
    },
    stop() {
      if (!running) return;
      running = false;
      unsubscribeTransport?.();
      unsubscribeTransport = null;
      if (timer) clearInterval(timer);
      timer = null;
      if (!input.folderId) {
        void command
          .send('anx.storage.file.unwatch', { fileId: input.fileId })
          .catch(() => undefined);
      }
    },
    snapshot() {
      return last;
    },
  };
}
