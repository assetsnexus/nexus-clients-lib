/**
 * Canvas stream transport (Phase 4 push rail).
 *
 * Mints a purpose=canvas stream token through region
 * (`anx.storage.file.stream-token`, ACL-checked) and connects to the inference
 * `anx:canvas:<fileId>` stream. Reconnects with backoff; on mint/connect failure
 * it reports `onError` so the watcher can fall back to polling.
 */
import type { CanvasCommandClient } from './api.js';
import type { CanvasWatchSnapshot, CanvasWatchTransport } from './watch.js';

export type CanvasWebSocketLike = {
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: ((error: unknown) => void) | null;
  close(): void;
};

export type CanvasStreamTransportOptions = {
  fileId: string;
  /** Watch a whole folder (mini-app canvas); the channel is `folder:<folderId>`. */
  folderId?: string;
  /** Injectable socket factory (tests / non-browser hosts). */
  connect?: (url: string) => CanvasWebSocketLike;
  reconnectMs?: number;
  maxReconnectMs?: number;
};

function unwrap(result: unknown): Record<string, unknown> | null {
  const rec = result && typeof result === 'object' ? (result as Record<string, unknown>) : null;
  if (!rec) return null;
  if (rec.ok === false) return null;
  if (typeof rec.responseCode === 'number' && rec.responseCode >= 400) return null;
  return (rec.responseObject as Record<string, unknown>) ?? (rec.data as Record<string, unknown>) ?? rec;
}

function defaultConnect(url: string): CanvasWebSocketLike {
  if (typeof WebSocket === 'undefined') throw new Error('WebSocket is not available');
  return new WebSocket(url) as unknown as CanvasWebSocketLike;
}

export function createCanvasStreamTransport(
  command: CanvasCommandClient,
  options: CanvasStreamTransportOptions,
): CanvasWatchTransport {
  return ({ fileId, folderId, onChanged, onError }) => {
    const target = fileId || options.fileId;
    const folder = folderId || options.folderId;
    const connect = options.connect ?? defaultConnect;
    const baseDelay = Math.max(250, Number(options.reconnectMs) || 1000);
    const maxDelay = Math.max(baseDelay, Number(options.maxReconnectMs) || 30_000);
    let stopped = false;
    let socket: CanvasWebSocketLike | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const schedule = () => {
      if (stopped) return;
      const delay = Math.min(maxDelay, baseDelay * 2 ** attempt);
      attempt += 1;
      timer = setTimeout(() => {
        timer = null;
        void open();
      }, delay);
    };

    const open = async (): Promise<void> => {
      if (stopped) return;
      try {
        const body = unwrap(
          await command.send('anx.storage.file.stream-token', {
            ...(folder ? { folderId: folder } : { fileId: target }),
          }),
        );
        const endpoints = Array.isArray(body?.endpoints)
          ? (body!.endpoints as unknown[]).filter((row): row is string => typeof row === 'string')
          : [];
        const token = typeof body?.token === 'string' ? body.token : '';
        const resourceId = typeof body?.resourceId === 'string' ? body.resourceId : target;
        if (!token || !endpoints.length) throw new Error('No canvas stream endpoint is available');
        const url = `${endpoints[0]}?token=${encodeURIComponent(token)}&purpose=canvas&resourceId=${encodeURIComponent(resourceId)}`;
        const ws = connect(url);
        socket = ws;
        ws.onmessage = (event) => {
          try {
            const message =
              typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
            const rec = message && typeof message === 'object' ? (message as Record<string, unknown>) : null;
            if (rec?.type !== 'file.changed') return;
            const data = (rec.data ?? {}) as Record<string, unknown>;
            const revisionNo = Number(data.revisionNo);
            if (!Number.isFinite(revisionNo)) return;
            const snapshot: CanvasWatchSnapshot = {
              revisionNo,
              ...(typeof data.sha256 === 'string' ? { sha256: data.sha256 } : {}),
            };
            onChanged(snapshot);
          } catch {
            // Ignore malformed frames; the poll fallback still converges.
          }
        };
        ws.onerror = () => {
          /* a close event follows; reconnect there */
        };
        ws.onclose = () => {
          socket = null;
          schedule();
        };
        attempt = 0;
      } catch (err) {
        onError?.(err);
        schedule();
      }
    };

    void open();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
      try {
        socket?.close();
      } catch {
        /* ignore */
      }
      socket = null;
    };
  };
}
