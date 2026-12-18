import { describe, expect, it, vi } from 'vitest';
import {
  createEdgeClientKeyPair,
  exportEdgeClientPublicKey,
  openEdgeResponse,
  sealEdgeRequest,
  tryEdgeModelCall,
} from './relay.js';

const ALG = 'p256-hkdf-sha256-aes256gcm';
const IV_LEN = 12;
const TAG_LEN = 16;

function b64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(value: string): Uint8Array {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}
function utf8(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}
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
async function hkdfKey(shared: Uint8Array, aad: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', ab(shared), 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: ab(utf8(`anx-crypto-v1 sealed ${ALG} ${aad}`)),
    },
    base,
    256,
  );
  return crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Mirror of the edge's `openSealed` for P-256, used to verify the SDK wire. */
async function openSealedP256(sealed: string, privateKey: CryptoKey, aad: string): Promise<string> {
  const buf = fromB64url(sealed);
  const encLen = 91;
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
    privateKey,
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

/** Mirror of the edge's `sealSealed` for P-256, used to build a response. */
async function sealP256(plaintext: string, publicKey: CryptoKey, aad: string): Promise<string> {
  const ephemeral = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair;
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: publicKey },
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
  return b64url(concat(enc, iv, tag, ciphertext));
}

describe('edge relay client', () => {
  it('seals a request the edge can open with its P-256 key', async () => {
    const edgePair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const edgePublicKey = b64url(
      new Uint8Array(await crypto.subtle.exportKey('spki', edgePair.publicKey)),
    );
    const aad = 'anx-crypto-v1:anx.inference.edge.relay:req-1';
    const sealed = await sealEdgeRequest('{"model":"assetsnexus/llama3"}', edgePublicKey, aad);
    const opened = await openSealedP256(sealed, edgePair.privateKey, aad);
    expect(opened).toBe('{"model":"assetsnexus/llama3"}');
  });

  it('opens a response the edge sealed to the client key', async () => {
    const clientPair = await createEdgeClientKeyPair();
    const clientPublicKey = await exportEdgeClientPublicKey(clientPair);
    const aad = 'anx-crypto-v1:anx.inference.edge.relay:req-2';
    const sealed = await sealP256('{"choices":[]}', clientPair.publicKey, aad);
    const opened = await openEdgeResponse(sealed, clientPair, aad);
    expect(opened).toBe('{"choices":[]}');
    expect(clientPublicKey.length).toBeGreaterThan(0);
  });

  it('rejects a response sealed with a different AAD', async () => {
    const clientPair = await createEdgeClientKeyPair();
    const sealed = await sealP256('{}', clientPair.publicKey, 'aad-a');
    await expect(openEdgeResponse(sealed, clientPair, 'aad-b')).rejects.toThrow();
  });

  it('tryEdgeModelCall returns null when the model has no edge route', async () => {
    const client = { send: vi.fn() };
    expect(await tryEdgeModelCall(client, { id: 'm1' }, {})).toBeNull();
    expect(client.send).not.toHaveBeenCalled();
  });

  it('tryEdgeModelCall issues a session for a model with an edge route', async () => {
    const edgePair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const edgePublicKey = b64url(
      new Uint8Array(await crypto.subtle.exportKey('spki', edgePair.publicKey)),
    );
    const client = {
      send: vi.fn(async () => ({
        responseObject: {
          sessionToken: 'session-token',
          edgePublicKey,
          edgeKeyAlg: ALG,
          urls: { intranet: ['http://10.0.0.5:3050'], internet: [] },
        },
      })),
    };
    const fetchImpl = vi.fn(async () => {
      throw new Error('stop after session');
    });
    await expect(
      tryEdgeModelCall(
        client,
        {
          id: 'm1',
          externalModelId: 'assetsnexus/llama3',
          edgeRoutes: [{ providerId: 'prov-edge', intranet: ['http://10.0.0.5:3050'], internet: [] }],
        },
        { messages: [] },
        { fetchImpl: fetchImpl as unknown as typeof fetch },
      ),
    ).rejects.toThrow('stop after session');
    expect(client.send).toHaveBeenCalledWith('anx.inference.edge.session.issue', {
      providerId: 'prov-edge',
      modelId: 'assetsnexus/llama3',
    });
  });
});
