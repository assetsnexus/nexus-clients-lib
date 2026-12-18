/**
 * E2E sealed relay for the Nexus inference SDK.
 *
 * When a model is edge-hosted (`anx.edge.supported`), the SDK seals the request
 * to the edge's relay public key and posts it to `/v1/e2e/chat/completions`.
 * The inference endpoint forwards the sealed envelope to the edge without
 * unsealing, so neither region nor inference can read the payload.
 *
 * The edge advertises its relay algorithm (`p256`, `x25519` or `ml-kem-768`);
 * the SDK dispatches on it. P-256 is the portable default; ML-KEM-768 is the
 * post-quantum option.
 */

import {
  createEdgeClientKey,
  isSupportedEdgeAlg,
  sealEdgeRequest,
  type EdgeAlg,
} from './edge-crypto.js';

export type EdgeKey = {
  recipient: 'edge' | 'inference';
  keyId: string;
  publicKey: string;
  alg: string;
  e2e: boolean;
};

const keyCache = new Map<string, { at: number; key: EdgeKey }>();
const KEY_TTL_MS = 60_000;

/** Fetch the E2E recipient key for a model (cached for a minute). */
export async function fetchEdgeKey(
  baseUrl: string,
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch,
): Promise<EdgeKey | null> {
  const cacheKey = `${baseUrl}::${model}`;
  const cached = keyCache.get(cacheKey);
  if (cached && Date.now() - cached.at < KEY_TTL_MS) return cached.key;
  try {
    const res = await fetchImpl(
      `${baseUrl.replace(/\/$/, '')}/v1/e2e/key?model=${encodeURIComponent(model)}`,
      { headers: { Authorization: `Bearer ${apiKey}` } },
    );
    if (!res.ok) return null;
    const body = (await res.json()) as EdgeKey;
    if (!body?.publicKey || !body?.recipient) return null;
    keyCache.set(cacheKey, { at: Date.now(), key: body });
    return body;
  } catch {
    return null;
  }
}

/** Drop a cached key so the next call re-fetches (used after a seal/open failure). */
export function invalidateEdgeKey(baseUrl: string, model: string): void {
  keyCache.delete(`${baseUrl}::${model}`);
}

/**
 * Call a model through the sealed E2E endpoint.
 *
 * Returns the parsed response, or `null` when the model is not edge-hosted (the
 * caller then uses the normal endpoint). A non-edge model still executes on the
 * E2E endpoint when the caller explicitly asks; the response carries `e2e:false`.
 */
export async function callNexusE2E(
  baseUrl: string,
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch,
  options: { requireE2E?: boolean; endpoint?: 'chat' | 'embeddings' } = {},
): Promise<Record<string, unknown> | null> {
  const key = await fetchEdgeKey(baseUrl, apiKey, model, fetchImpl);
  if (!key) return null;
  // A non-edge model uses the normal endpoint; `e2eOnly` refuses it instead of
  // silently downgrading to a plaintext upstream call.
  if (!key.e2e) {
    if (options.requireE2E) {
      throw new Error(`Model ${model} is not edge-hosted; e2eOnly was requested`);
    }
    return null;
  }
  if (!isSupportedEdgeAlg(key.alg)) {
    if (options.requireE2E) {
      throw new Error(`Edge relay algorithm ${key.alg} is not supported by this SDK`);
    }
    return null;
  }

  const endpoint = options.endpoint ?? 'chat';
  try {
    return await relayOnce(baseUrl, apiKey, model, body, fetchImpl, key.alg, key.publicKey, endpoint);
  } catch (error) {
    // A rotated edge key makes the first seal/open fail; re-fetch once.
    invalidateEdgeKey(baseUrl, model);
    const fresh = await fetchEdgeKey(baseUrl, apiKey, model, fetchImpl);
    if (!fresh?.e2e || !isSupportedEdgeAlg(fresh.alg)) throw error;
    return relayOnce(baseUrl, apiKey, model, body, fetchImpl, fresh.alg, fresh.publicKey, endpoint);
  }
}

async function relayOnce(
  baseUrl: string,
  apiKey: string,
  model: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch,
  alg: EdgeAlg,
  recipientPublicKey: string,
  endpoint: 'chat' | 'embeddings',
): Promise<Record<string, unknown>> {
  const clientKey = await createEdgeClientKey(alg);
  const command = 'anx.inference.e2e.chat';
  const requestId = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const aad = `anx-crypto-v1:${command}:${requestId}`;
  const sealed = await sealEdgeRequest(
    JSON.stringify({ ...body, model }),
    recipientPublicKey,
    alg,
    aad,
  );

  const path = endpoint === 'embeddings' ? '/v1/e2e/embeddings' : '/v1/e2e/chat/completions';
  const res = await fetchImpl(`${baseUrl.replace(/\/$/, '')}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      recipient: 'edge',
      sealed,
      command,
      requestId,
      clientPublicKey: clientKey.publicKey,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`E2E relay failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const data = (await res.json()) as {
    sealed?: string;
    response?: Record<string, unknown>;
    e2e?: boolean;
  };
  if (data.sealed) {
    const plaintext = await clientKey.open(data.sealed, aad);
    return JSON.parse(plaintext) as Record<string, unknown>;
  }
  return data.response ?? (data as Record<string, unknown>);
}
