import type { CommandClient } from '@nexus/chat-core';

export type RegionIdentity = {
  userId?: string | null;
  orgId?: string | null;
  role?: string | null;
  deviceId?: string | null;
  token: string;
};

export type RegionCommandClientOptions = {
  apiBaseUrl: string;
  identity: RegionIdentity;
  fetchFn?: typeof fetch;
  /**
   * Host hook for JWT-gated audio results (TTS). Main fetches the region URL
   * with the session token and returns a playable `data:`/`blob:` URL.
   */
  fetchAudio?: (url: string) => Promise<string | null>;
  /**
   * Optional command-payload crypto adapter (off by default). When enabled it
   * seals the payload and unseals the response; the transport just carries the
   * `crypto` block. A ready adapter is exported by `@nexus/commands-client`.
   */
  crypto?: RegionCommandCryptoAdapter;
};

export type RegionCommandCryptoAdapter = {
  enabled: boolean;
  seal(
    command: string,
    payload: Record<string, unknown>,
    requestId: string,
  ): Promise<{ crypto: unknown; payload: Record<string, unknown> } | null>;
  unseal(response: unknown): Promise<unknown>;
};

/**
 * Browser/WebView CommandClient that posts the ANX command envelope to region-node.
 * Token is supplied by the native host bridge — never from the page URL.
 */
export function createRegionCommandClient(
  opts: RegionCommandClientOptions,
): CommandClient & { updateAuth: (next: { apiBaseUrl?: string; identity?: RegionIdentity }) => void } {
  const fetchFn = opts.fetchFn || fetch;
  let identity = { ...opts.identity };
  let apiBaseUrl = opts.apiBaseUrl.replace(/\/$/, '');

  return {
    async send(command: string, payload?: Record<string, unknown>) {
      const requestId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `req_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      let outboundPayload = payload || {};
      let cryptoBlock: unknown = null;
      if (opts.crypto?.enabled) {
        const sealed = await opts.crypto.seal(command, outboundPayload, requestId);
        if (sealed?.crypto) {
          outboundPayload = sealed.payload ?? {};
          cryptoBlock = sealed.crypto;
        }
      }
      const body = {
        command,
        requestId,
        payload: outboundPayload,
        ...(cryptoBlock ? { crypto: cryptoBlock } : {}),
        identity: {
          userId: identity.userId || undefined,
          orgId: identity.orgId || undefined,
          role: identity.role || undefined,
          deviceId: identity.deviceId || undefined,
          token: identity.token,
        },
        responseExpected: true,
        timestamp: new Date().toISOString(),
      };
      const json = nativeBridgeAvailable()
        ? await postCommandViaNative(body)
        : await postCommandViaFetch(fetchFn, apiBaseUrl, identity.token, body);
      const responseCode = Number(json.responseCode ?? json.status ?? 0);
      let data = json.responseObject ?? json.data ?? json;
      if (cryptoBlock && json.crypto && opts.crypto?.unseal) {
        try {
          data = (await opts.crypto.unseal(json)) as typeof data;
        } catch {
          // Leave the response sealed; the caller sees no plaintext.
        }
      }
      return {
        ok: responseCode >= 200 && responseCode < 300,
        data,
        responseCode,
        responseObject: data,
        message: typeof json.message === 'string' ? json.message : undefined,
        authorizationRequired: Boolean(json.authorizationRequired),
        authRequestId: json.authRequestId,
      };
    },
    updateAuth(next: { apiBaseUrl?: string; identity?: RegionIdentity }) {
      if (next.apiBaseUrl) apiBaseUrl = next.apiBaseUrl.replace(/\/$/, '');
      if (next.identity) identity = { ...identity, ...next.identity };
    },
    ...(opts.fetchAudio ? { fetchAudio: opts.fetchAudio } : {}),
  };
}

type NativeHost = Window & {
  ReactNativeWebView?: { postMessage: (payload: string) => void };
};

function nativeBridgeAvailable(): boolean {
  return typeof window !== 'undefined' && typeof (window as NativeHost).ReactNativeWebView?.postMessage === 'function';
}

async function postCommandViaFetch(
  fetchFn: typeof fetch,
  apiBaseUrl: string,
  token: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const res = await fetchFn(`${apiBaseUrl}/command`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (json.responseCode == null) json.responseCode = res.status;
  return json;
}

function postCommandViaNative(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const requestId = String(body.requestId || '');
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage);
      reject(new Error('Chat command timed out'));
    }, 20000);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; requestId?: string; error?: string; json?: Record<string, unknown> } | null;
      if (!data || data.type !== 'commandResult' || data.requestId !== requestId) return;
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      if (data.error) reject(new Error(data.error));
      else resolve(data.json || {});
    };
    window.addEventListener('message', onMessage);
    (window as NativeHost).ReactNativeWebView?.postMessage(
      JSON.stringify({
        type: 'regionCommand',
        requestId,
        command: body.command,
        payload: body.payload,
        identity: body.identity,
      }),
    );
  });
}
