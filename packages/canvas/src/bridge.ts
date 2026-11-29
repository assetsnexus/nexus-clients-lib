import {
  isClientEventAllowed,
  isCommandAllowed,
  isHttpAllowed,
  type NexusCanvasManifest,
} from './manifest.js';
import type { CanvasErrorCollector } from './errors.js';

export type CanvasHttpRequest = {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
};

export type CanvasHttpResponse = {
  status: number;
  headers?: Record<string, string>;
  body?: string;
};

export type CanvasHostHandlers = {
  /** The parent client's command rail (same auth/identity as the applet). */
  command: (command: string, payload: Record<string, unknown>) => Promise<unknown>;
  /** Parent-mediated HTTP (the iframe itself has `connect-src 'none'`). */
  http?: (request: CanvasHttpRequest) => Promise<CanvasHttpResponse>;
  /** Allowlisted host actions (`navigate`, `openFile`, …). */
  clientEvents?: Record<string, (payload: Record<string, unknown>) => void | Promise<void>>;
};

export type CanvasHostBridgeOptions = {
  manifest: NexusCanvasManifest;
  host: CanvasHostHandlers;
  /** The iframe content window (null before mount). */
  target: { postMessage(message: unknown, targetOrigin?: string): void } | null;
  /** Optional command patterns the user enabled in the disclosure panel. */
  grantedOptionalCommands?: Iterable<string>;
  /** Scoped error log (iframe errors + failed calls). */
  errors?: CanvasErrorCollector;
  onReady?: () => void;
};

export type CanvasHostBridge = {
  /** Handle one `message` event from the iframe. Never throws. */
  handleMessage(event: { data?: unknown; source?: unknown }): Promise<void>;
  /** Ask the iframe to reload after a file revision change. */
  reload(revisionNo: number): void;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  const rec = record(value);
  if (!rec) return undefined;
  const out: Record<string, string> = {};
  for (const [key, entry] of Object.entries(rec)) {
    if (typeof entry === 'string') out[key] = entry;
  }
  return out;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error ?? 'Canvas request failed');
}

/**
 * Parent half of the canvas bridge. Enforces the manifest allowlists and runs
 * commands/HTTP/client events on the host's normal rails. The iframe is never
 * trusted: every message is shape-checked and permission-checked here.
 */
export function createCanvasHostBridge(options: CanvasHostBridgeOptions): CanvasHostBridge {
  const { manifest, host, target } = options;
  const granted = new Set(options.grantedOptionalCommands ?? []);

  const post = (message: Record<string, unknown>) => {
    target?.postMessage({ source: 'nexus-canvas-host', ...message }, '*');
  };

  const reply = (requestId: unknown, ok: boolean, dataOrError: unknown) => {
    if (ok) post({ type: 'command-result', requestId, ok: true, data: dataOrError });
    else post({ type: 'command-result', requestId, ok: false, error: errorText(dataOrError) });
  };

  const httpReply = (requestId: unknown, ok: boolean, dataOrError: unknown) => {
    if (ok) post({ type: 'http-result', requestId, ok: true, data: dataOrError });
    else post({ type: 'http-result', requestId, ok: false, error: errorText(dataOrError) });
  };

  return {
    async handleMessage(event) {
      if (!target || event.source !== target) return;
      const data = record(event.data);
      if (!data || data.source !== 'nexus-canvas') return;
      const type = typeof data.type === 'string' ? data.type : '';
      const requestId = data.requestId;

      if (type === 'ready') {
        options.onReady?.();
        return;
      }

      if (type === 'error') {
        options.errors?.push({
          kind: 'error',
          message: typeof data.message === 'string' ? data.message : 'Canvas error',
          stack: typeof data.stack === 'string' ? data.stack : null,
          source: typeof data.source === 'string' ? data.source : null,
        });
        return;
      }

      if (type === 'command') {
        const command = typeof data.command === 'string' ? data.command.trim() : '';
        if (!command) {
          reply(requestId, false, 'command is required');
          return;
        }
        if (!isCommandAllowed(manifest, command, granted)) {
          const message = `Command not allowed by the canvas manifest: ${command}`;
          options.errors?.push({ kind: 'command', message, requestId: String(requestId ?? '') });
          reply(requestId, false, message);
          return;
        }
        const payload = record(data.payload) ?? {};
        try {
          reply(requestId, true, await host.command(command, payload));
        } catch (error) {
          options.errors?.push({
            kind: 'command',
            message: errorText(error),
            requestId: String(requestId ?? ''),
            context: command,
          });
          reply(requestId, false, error);
        }
        return;
      }

      if (type === 'http') {
        const url = typeof data.url === 'string' ? data.url.trim() : '';
        const method = (typeof data.method === 'string' ? data.method : 'GET').toUpperCase();
        if (!url) {
          httpReply(requestId, false, 'url is required');
          return;
        }
        if (!isHttpAllowed(manifest, url, method)) {
          const message = `HTTP request not allowed by the canvas manifest: ${method} ${url}`;
          options.errors?.push({ kind: 'http', message, requestId: String(requestId ?? '') });
          httpReply(requestId, false, message);
          return;
        }
        if (!host.http) {
          httpReply(requestId, false, 'This client does not support canvas HTTP requests');
          return;
        }
        try {
          const body = typeof data.body === 'string' ? data.body : undefined;
          const result = await host.http({
            url,
            method,
            headers: stringRecord(data.headers),
            body,
          });
          httpReply(requestId, true, result);
        } catch (error) {
          options.errors?.push({
            kind: 'http',
            message: errorText(error),
            requestId: String(requestId ?? ''),
            context: `${method} ${url}`,
          });
          httpReply(requestId, false, error);
        }
        return;
      }

      if (type === 'event') {
        const eventType = typeof data.eventType === 'string' ? data.eventType.trim() : '';
        if (!eventType) return;
        if (!isClientEventAllowed(manifest, eventType)) return;
        const handler = host.clientEvents?.[eventType];
        if (!handler) return;
        try {
          await handler(record(data.payload) ?? {});
        } catch (error) {
          options.errors?.push({
            kind: 'error',
            message: errorText(error),
            context: `client event ${eventType}`,
          });
        }
      }
    },
    reload(revisionNo: number) {
      post({ type: 'reload', revisionNo });
    },
  };
}
