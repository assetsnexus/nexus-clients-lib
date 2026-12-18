/**
 * Edge relay client (Nexus SDK).
 *
 * A client that selected a BYOK edge model calls the edge itself. Region issues
 * a short-lived session token and the edge's relay public key; the client seals
 * the request to the edge, so any relay hop (including region) cannot read it.
 *
 * The edge advertises its relay algorithm (`p256`, `x25519` or `ml-kem-768`).
 * P-256 is the portable default; ML-KEM-768 is the post-quantum option and is
 * handled by `@nexus/commands-client`'s sealed crypto.
 */

/**
 * `@nexus/commands-client` is imported lazily: it pulls the ESM
 * `@noble/post-quantum` package, which a consumer's Jest (the portal) cannot
 * resolve at module load. Only the ML-KEM path needs it, so a P-256 edge call
 * never loads it.
 */
type CommandCrypto = typeof import('@nexus/commands-client');
async function commandCrypto(): Promise<CommandCrypto> {
  return import('@nexus/commands-client');
}

export type EdgeRoute = { providerId: string; intranet: string[]; internet: string[] };

export type EdgeSession = {
  providerId: string;
  modelId: string;
  urls: { intranet: string[]; internet: string[] };
  /** SPKI DER, base64url. */
  edgePublicKey: string;
  edgeKeyAlg: string;
  sessionToken: string;
  expiresAt: string;
};

type SendClient = {
  send: (command: string, payload?: Record<string, unknown>) => Promise<unknown>;
};

const P256_ALG = 'p256-hkdf-sha256-aes256gcm';
const MLKEM_ALG = 'ml-kem-768-hkdf-sha256-aes256gcm';
const HKDF_INFO_SEALED = 'anx-crypto-v1 sealed';
const IV_LEN = 12;
const TAG_LEN = 16;

function unwrap(result: unknown): Record<string, unknown> {
  if (!result || typeof result !== 'object') return {};
  const r = result as Record<string, unknown>;
  if (r.data && typeof r.data === 'object') return r.data as Record<string, unknown>;
  if (r.responseObject && typeof r.responseObject === 'object') {
    return r.responseObject as Record<string, unknown>;
  }
  return r;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function utf8(s: string): Uint8Array<ArrayBuffer> {
  const encoded = new TextEncoder().encode(s);
  const out = new Uint8Array(encoded.length);
  out.set(encoded);
  return out;
}

/** A plain ArrayBuffer copy, so the value satisfies `BufferSource` under every lib. */
function ab(bytes: Uint8Array): ArrayBuffer {
  const out = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(out).set(bytes);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

async function hkdfKey(sharedSecret: Uint8Array, aad: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', ab(sharedSecret), 'HKDF', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: ab(utf8(`${HKDF_INFO_SEALED} ${P256_ALG} ${aad}`)),
    },
    base,
    256,
  );
  return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/** A per-session client key pair; the edge seals its response to the public half. */
export async function createEdgeClientKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]) as Promise<CryptoKeyPair>;
}

export async function exportEdgeClientPublicKey(pair: CryptoKeyPair): Promise<string> {
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  return toBase64Url(new Uint8Array(spki));
}

/** Seal `plaintext` to the edge's relay public key. */
export async function sealEdgeRequest(
  plaintext: string,
  edgePublicKeyB64: string,
  aad: string,
  alg: string = P256_ALG,
): Promise<string> {
  if (alg === MLKEM_ALG) {
    const { sealSealed } = await commandCrypto();
    return sealSealed(utf8(plaintext), edgePublicKeyB64, MLKEM_ALG, aad);
  }
  const edgeKey = await crypto.subtle.importKey(
    'spki',
    ab(fromBase64Url(edgePublicKeyB64)),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const ephemeral = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair;
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: edgeKey },
    ephemeral.privateKey,
    256,
  );
  const key = await hkdfKey(new Uint8Array(shared), aad);
  const iv = crypto.getRandomValues(new Uint8Array(IV_LEN));
  const sealed = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: ab(iv), additionalData: ab(utf8(aad)), tagLength: TAG_LEN * 8 },
      key,
      ab(utf8(plaintext)),
    ),
  );
  const ciphertext = sealed.slice(0, sealed.length - TAG_LEN);
  const tag = sealed.slice(sealed.length - TAG_LEN);
  const enc = new Uint8Array(await crypto.subtle.exportKey('spki', ephemeral.publicKey));
  return toBase64Url(concat(enc, iv, tag, ciphertext));
}

/** Open a response the edge sealed to the client's public key. */
export async function openEdgeResponse(
  sealed: string,
  pair: CryptoKeyPair,
  aad: string,
): Promise<string> {
  const buf = fromBase64Url(sealed);
  const encLen = 91; // P-256 SPKI DER
  if (buf.length < encLen + IV_LEN + TAG_LEN) throw new Error('sealed response is truncated');
  const iv = buf.slice(encLen, encLen + IV_LEN);
  const tag = buf.slice(encLen + IV_LEN, encLen + IV_LEN + TAG_LEN);
  const ciphertext = buf.slice(encLen + IV_LEN + TAG_LEN);
  const ephemeral = await crypto.subtle.importKey(
    'spki',
    ab(buf.slice(0, encLen)),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: ephemeral },
    pair.privateKey,
    256,
  );
  const key = await hkdfKey(new Uint8Array(shared), aad);
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ab(iv), additionalData: ab(utf8(aad)), tagLength: TAG_LEN * 8 },
    key,
    ab(concat(ciphertext, tag)),
  );
  return new TextDecoder().decode(plaintext);
}

/** A client key that can open the edge's sealed response for a given algorithm. */
export type EdgeClientKey = {
  alg: string;
  /** SPKI DER, base64url — sent as `clientPublicKey`. */
  publicKey: string;
  open: (sealed: string, aad: string) => Promise<string>;
};

export async function createEdgeClientKey(alg: string): Promise<EdgeClientKey> {
  if (alg === MLKEM_ALG) {
    const { generateMlKemIdentity, openSealed } = await commandCrypto();
    const identity = generateMlKemIdentity();
    return {
      alg,
      publicKey: identity.publicKey,
      open: async (sealed, aad) =>
        new TextDecoder().decode(await openSealed(sealed, identity.secretKey, MLKEM_ALG, aad)),
    };
  }
  const pair = await createEdgeClientKeyPair();
  return {
    alg: P256_ALG,
    publicKey: await exportEdgeClientPublicKey(pair),
    open: (sealed, aad) => openEdgeResponse(sealed, pair, aad),
  };
}

/** Ask region for the edge URL, relay public key and session token. */
export async function issueEdgeSession(
  client: SendClient,
  providerId: string,
  modelId: string,
): Promise<EdgeSession> {
  const result = await client.send('anx.inference.edge.session.issue', { providerId, modelId });
  const body = unwrap(result);
  if (!body.sessionToken || !body.edgePublicKey) {
    throw new Error('Edge session is unavailable for this model');
  }
  return body as unknown as EdgeSession;
}

export type EdgeCallOptions = {
  providerId: string;
  modelId: string;
  /** OpenAI chat-completion request body. */
  request: Record<string, unknown>;
  /** Prefer intranet URLs (default true). */
  preferIntranet?: boolean;
  fetchImpl?: typeof fetch;
};

/**
 * If the selected model has a direct edge route, call it through the sealed
 * relay; otherwise return null so the caller uses the normal transport.
 *
 * This is the SDK's single decision point for the edge rail, so every client
 * (portal, Nexus app, desktop) behaves the same.
 */
export async function tryEdgeModelCall(
  client: SendClient,
  model: { id: string; externalModelId?: string | null; edgeRoutes?: EdgeRoute[] },
  request: Record<string, unknown>,
  options: { preferIntranet?: boolean; fetchImpl?: typeof fetch } = {},
): Promise<Record<string, unknown> | null> {
  const route = model.edgeRoutes?.[0];
  if (!route) return null;
  return callEdgeModel(client, {
    providerId: route.providerId,
    modelId: model.externalModelId || model.id,
    request,
    preferIntranet: options.preferIntranet,
    fetchImpl: options.fetchImpl,
  });
}

/**
 * Call an edge model through the sealed relay.
 *
 * Issues the session, seals the request to the edge, posts it to the edge's
 * `/v1/edge/relay`, and opens the sealed response. Returns the parsed
 * chat-completion JSON.
 */
export async function callEdgeModel(
  client: SendClient,
  options: EdgeCallOptions,
): Promise<Record<string, unknown>> {
  const session = await issueEdgeSession(client, options.providerId, options.modelId);
  const alg = session.edgeKeyAlg || P256_ALG;
  if (alg !== P256_ALG && alg !== MLKEM_ALG) {
    throw new Error(`Edge relay algorithm ${alg} is not supported by this SDK`);
  }
  const urls = options.preferIntranet === false ? session.urls.internet : session.urls.intranet;
  const base = (urls[0] || session.urls.internet[0] || session.urls.intranet[0] || '').replace(
    /\/$/,
    '',
  );
  if (!base) throw new Error('Edge session has no reachable URL');

  const clientKey = await createEdgeClientKey(alg);
  const command = 'anx.inference.edge.relay';
  const requestId = `edge-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  const aad = `anx-crypto-v1:${command}:${requestId}`;
  const sealed = await sealEdgeRequest(
    JSON.stringify({ ...options.request, model: options.modelId }),
    session.edgePublicKey,
    aad,
    alg,
  );

  const doFetch = options.fetchImpl || fetch;
  const res = await doFetch(`${base}/v1/edge/relay`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${session.sessionToken}`,
    },
    body: JSON.stringify({ sealed, command, requestId, clientPublicKey: clientKey.publicKey }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Edge relay failed (${res.status}): ${text.slice(0, 300)}`);
  }
  const body = (await res.json()) as { sealed?: string };
  if (!body?.sealed) throw new Error('Edge relay returned no sealed response');
  const plaintext = await clientKey.open(body.sealed, aad);
  return JSON.parse(plaintext) as Record<string, unknown>;
}
