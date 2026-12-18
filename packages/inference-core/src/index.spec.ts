import { describe, expect, it, vi } from 'vitest';
import { createInference, createInferenceClient, InferenceError, LATEST_MODELS } from './index';
import { sealEdgeRequest } from './edge-crypto';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** The chat call, ignoring the E2E key probe the SDK makes first. */
function chatCall(fetchImpl: { mock: { calls: unknown[][] } }) {
  return fetchImpl.mock.calls.find((call) => String(call[0]).includes('/chat/completions'));
}

/** The embeddings call, ignoring the E2E key probe the SDK makes first. */
function embeddingsCall(fetchImpl: { mock: { calls: unknown[][] } }) {
  return fetchImpl.mock.calls.find((call) => String(call[0]).includes('/embeddings'));
}

/** Test-only edge side: open a P-256 sealed request with the edge private key. */
async function openP256(sealed: string, pair: CryptoKeyPair, aad: string): Promise<string> {
  const b64 = sealed.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const buf = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) buf[i] = binary.charCodeAt(i);
  const encLen = 91;
  const iv = buf.slice(encLen, encLen + 12);
  const tag = buf.slice(encLen + 12, encLen + 28);
  const ct = buf.slice(encLen + 28);
  const ephemeral = await crypto.subtle.importKey(
    'spki',
    buf.slice(0, encLen),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: ephemeral },
    pair.privateKey,
    256,
  );
  const base = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: new TextEncoder().encode(`anx-crypto-v1 sealed p256-hkdf-sha256-aes256gcm ${aad}`),
    },
    base,
    256,
  );
  const key = await crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['decrypt']);
  const body = new Uint8Array(ct.length + tag.length);
  body.set(ct, 0);
  body.set(tag, ct.length);
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: new TextEncoder().encode(aad),
      tagLength: 128,
    },
    key,
    body,
  );
  return new TextDecoder().decode(plaintext);
}

const env = {
  NEXUS_AI_API_URL: 'https://nexus.example/api/v1',
  NEXUS_AI_API_KEY: 'anx-pk_test',
  MISTRAL_API_KEY: 'mistral-key',
  OPENAI_API_KEY: 'openai-key',
};

describe('@nexus/inference-core', () => {
  it('uses Nexus when it is healthy', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: 'nexus' }));
    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    await expect(ai.chat({ messages: [{ role: 'user', content: 'hi' }] })).resolves.toEqual({ ok: 'nexus' });
    expect(ai.lastProvider).toBe('nexus');
    expect(chatCall(fetchImpl)).toBeTruthy();
  });

  it('falls back to Mistral when Nexus is down (network)', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('nexus.example')) throw new Error('ECONNREFUSED');
      return jsonResponse(200, { ok: 'mistral' });
    });
    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    await expect(ai.chat({ messages: [{ role: 'user', content: 'hi' }] })).resolves.toEqual({ ok: 'mistral' });
    expect(ai.lastProvider).toBe('mistral');
    expect(
      fetchImpl.mock.calls.some((call) => String(call[0]).includes('api.mistral.ai')),
    ).toBe(true);
  });

  it('falls back to OpenAI when Nexus returns 402 billing', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('nexus.example')) return jsonResponse(402, { code: 'BILLING_UNAVAILABLE' });
      return jsonResponse(200, { ok: 'openai' });
    });
    const ai = createInferenceClient({
      env: {
        NEXUS_AI_API_URL: env.NEXUS_AI_API_URL,
        NEXUS_AI_API_KEY: env.NEXUS_AI_API_KEY,
        OPENAI_API_KEY: env.OPENAI_API_KEY,
      },
      fetchImpl: fetchImpl as never,
    });
    await expect(ai.chat({ messages: [{ role: 'user', content: 'hi' }] })).resolves.toEqual({ ok: 'openai' });
    expect(ai.lastProvider).toBe('openai');
  });

  it('does not fall back for a tenant subscription error code', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(402, { code: 'SUBSCRIPTION_REQUIRED' }));
    const ai = createInferenceClient({
      env,
      fetchImpl: fetchImpl as never,
      noFallbackCodes: ['SUBSCRIPTION_REQUIRED'],
    });
    await expect(ai.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toBeInstanceOf(InferenceError);
    expect(chatCall(fetchImpl)).toBeTruthy();
  });

  it('uses the local provider when Nexus is not configured', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: 'mistral' }));
    const ai = createInferenceClient({
      env: { MISTRAL_API_KEY: 'mistral-key' },
      fetchImpl: fetchImpl as never,
    });
    await expect(ai.chat({ messages: [{ role: 'user', content: 'hi' }] })).resolves.toEqual({ ok: 'mistral' });
    expect(ai.lastProvider).toBe('mistral');
  });

  it('forwards dimensions on embeddings', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => jsonResponse(200, { data: [] }));
    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    await ai.embeddings({ input: ['hello'], dimensions: 1024 });
    const body = JSON.parse(String((embeddingsCall(fetchImpl)?.[1] as RequestInit).body));
    expect(body).toMatchObject({ input: ['hello'], dimensions: 1024 });
  });

  it('forwards reasoning effort on chat', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      jsonResponse(200, { choices: [{ message: { content: 'ok' } }] }),
    );
    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }], reasoningEffort: 'xhigh' });
    const body = JSON.parse(String((chatCall(fetchImpl)?.[1] as RequestInit).body));
    expect(body).toMatchObject({ reasoning_effort: 'xhigh' });
  });

  it('calls an edge model through the sealed E2E endpoint', async () => {
    const edgePair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', edgePair.publicKey));
    let binary = '';
    for (const b of spki) binary += String.fromCharCode(b);
    const edgePublicKey = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('/v1/e2e/key')) {
        return jsonResponse(200, {
          recipient: 'edge',
          keyId: 'p1',
          publicKey: edgePublicKey,
          alg: 'p256-hkdf-sha256-aes256gcm',
          e2e: true,
        });
      }
      if (href.includes('/v1/e2e/chat/completions')) {
        const body = JSON.parse(String(init?.body)) as {
          sealed: string;
          command: string;
          requestId: string;
          clientPublicKey: string;
        };
        const aad = `anx-crypto-v1:${body.command}:${body.requestId}`;
        const inner = JSON.parse(await openP256(body.sealed, edgePair, aad));
        expect(inner).toMatchObject({ model: 'edge-1' });
        const response = { choices: [{ message: { content: 'edge reply' } }] };
        const sealed = await sealEdgeRequest(
          JSON.stringify(response),
          body.clientPublicKey,
          'p256-hkdf-sha256-aes256gcm',
          aad,
        );
        return jsonResponse(200, { sealed });
      }
      return jsonResponse(404, {});
    });

    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    const result = (await ai.chat({
      model: 'edge-1',
      messages: [{ role: 'user', content: 'hi' }],
    })) as { choices: Array<{ message: { content: string } }> };
    expect(result.choices[0].message.content).toBe('edge reply');
  });

  it('calls an edge embedding model through the sealed E2E endpoint', async () => {
    const edgePair = (await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      true,
      ['deriveBits'],
    )) as CryptoKeyPair;
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', edgePair.publicKey));
    let binary = '';
    for (const b of spki) binary += String.fromCharCode(b);
    const edgePublicKey = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const href = String(url);
      if (href.includes('/v1/e2e/key')) {
        return jsonResponse(200, {
          recipient: 'edge',
          keyId: 'p1',
          publicKey: edgePublicKey,
          alg: 'p256-hkdf-sha256-aes256gcm',
          e2e: true,
        });
      }
      if (href.includes('/v1/e2e/embeddings')) {
        const body = JSON.parse(String(init?.body)) as {
          sealed: string;
          command: string;
          requestId: string;
          clientPublicKey: string;
        };
        const aad = `anx-crypto-v1:${body.command}:${body.requestId}`;
        const inner = JSON.parse(await openP256(body.sealed, edgePair, aad));
        expect(inner).toMatchObject({ model: 'edge-embed', input: ['hello'] });
        const response = { object: 'list', data: [{ object: 'embedding', index: 0, embedding: [0.1] }] };
        const sealed = await sealEdgeRequest(
          JSON.stringify(response),
          body.clientPublicKey,
          'p256-hkdf-sha256-aes256gcm',
          aad,
        );
        return jsonResponse(200, { sealed });
      }
      return jsonResponse(404, {});
    });

    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    const result = (await ai.embeddings({
      model: 'edge-embed',
      input: ['hello'],
    })) as { data: Array<{ embedding: number[] }> };
    expect(result.data[0].embedding).toEqual([0.1]);
  });

  it('sends model-parameter filters for auto resolution', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      jsonResponse(200, { data: [] }),
    );
    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    await ai.embeddings({ input: ['hello'], dimensions: 1024, minContextWindow: 32000 });
    const headers = (embeddingsCall(fetchImpl)?.[1] as RequestInit).headers as Record<string, string>;
    expect(JSON.parse(headers['x-anx-filters'])).toMatchObject({
      embeddingDimensions: 1024,
      minContextWindow: 32000,
    });
  });

  it('throws when no provider is configured', async () => {
    const ai = createInferenceClient({ env: {}, fetchImpl: vi.fn() as never });
    await expect(ai.chat({ messages: [{ role: 'user', content: 'hi' }] })).rejects.toThrow(/no provider configured/);
  });
});

describe('preference lists, aliases, local models, billTo', () => {
  const nexusEnv = {
    NEXUS_AI_API_URL: 'https://nexus.example/api/v1',
    NEXUS_AI_API_KEY: 'anx-pk_test',
    OPENAI_API_KEY: 'openai-key',
  };

  it('resolves a profile to its ordered model list', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      seen.push(body.model);
      if (body.model === 'gpt-5') return jsonResponse(404, { error: { code: 'model_not_found' } });
      return jsonResponse(200, { ok: body.model });
    });
    const ai = createInference({
      // Nexus only, so each candidate is tried once (no env provider to repeat it).
      env: { NEXUS_AI_API_URL: nexusEnv.NEXUS_AI_API_URL, NEXUS_AI_API_KEY: nexusEnv.NEXUS_AI_API_KEY },
      profiles: { completion: { 'chat-normal': { models: ['gpt-5', 'sonnet'] } } },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ profile: 'chat-normal', messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'sonnet' });
    expect(seen).toEqual(['gpt-5', 'sonnet']);
  });

  it('resolves an alias to its target model', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body)).model);
      return jsonResponse(200, { ok: true });
    });
    const ai = createInference({
      env: nexusEnv,
      aliases: [{ id: 'fast', target: 'deepseek-4.1-flash' }],
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ profile: 'fast', messages: [{ role: 'user', content: 'hi' }] });
    expect(seen).toEqual(['deepseek-4.1-flash']);
  });

  it('tries a registered local model before Nexus', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return jsonResponse(200, { ok: 'local' });
    });
    const ai = createInference({
      env: nexusEnv,
      localModels: [{ id: 'local-embed', capability: 'embeddings', baseUrl: 'http://localhost:8080/v1' }],
      fetchImpl: fetchImpl as never,
    });
    await ai.embeddings({ model: 'local-embed', input: ['hi'] });
    expect(ai.lastProvider).toBe('local');
    expect(calls[0]).toContain('localhost:8080');
  });

  it('falls through a down local model to Nexus', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('localhost')) throw new Error('ECONNREFUSED');
      return jsonResponse(200, { ok: 'nexus' });
    });
    const ai = createInference({
      env: nexusEnv,
      localModels: [{ id: 'local-embed', capability: 'embeddings', baseUrl: 'http://localhost:8080/v1' }],
      fetchImpl: fetchImpl as never,
    });
    await ai.embeddings({ model: 'local-embed', input: ['hi'] });
    expect(ai.lastProvider).toBe('nexus');
  });

  it('does not fall back when a billTo call hits a Nexus billing error', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(402, { code: 'SUBSCRIPTION_REQUIRED' }));
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }], billTo: { subscriptionId: 'sub_1' } }),
    ).rejects.toBeInstanceOf(InferenceError);
    expect(chatCall(fetchImpl)).toBeTruthy();
  });

  it('falls back when a billTo call hits a Nexus network error', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('nexus.example')) throw new Error('ECONNREFUSED');
      return jsonResponse(200, { ok: 'openai' });
    });
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }], billTo: { subscriptionId: 'sub_1' } }),
    ).resolves.toEqual({ ok: 'openai' });
    expect(ai.lastProvider).toBe('openai');
  });

  it('resolveEndpoint prefers Nexus when billTo is set', async () => {
    const ai = createInference({ env: nexusEnv, fetchImpl: vi.fn() as never });
    const ep = await ai.resolveEndpoint({
      capability: 'embeddings',
      model: 'mistral-embed',
      billTo: { subscriptionId: 'sub_1' },
    });
    expect(ep.provider).toBe('nexus');
    expect(ep.baseUrl).toBe('https://nexus.example/api/v1');
    expect(ep.headers['x-anx-bill-to']).toContain('sub_1');
  });

  it('resolveEndpoint uses the env provider when Nexus is not configured', async () => {
    const ai = createInference({ env: { MISTRAL_API_KEY: 'm' }, fetchImpl: vi.fn() as never });
    const ep = await ai.resolveEndpoint({ capability: 'embeddings', model: 'mistral-embed' });
    expect(ep.provider).toBe('mistral');
    expect(ep.baseUrl).toContain('api.mistral.ai');
  });

  it('skips Nexus when NEXUS_AI_API_ENABLED=false', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: 'mistral' }));
    const ai = createInference({
      env: { ...nexusEnv, NEXUS_AI_API_ENABLED: 'false', MISTRAL_API_KEY: 'm' },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(ai.lastProvider).toBe('mistral');
  });

  it('registers a profile at runtime', () => {
    const ai = createInference({ env: nexusEnv, fetchImpl: vi.fn() as never });
    ai.config.registerProfile('completion', 'p', { models: ['m1'] });
    expect(Object.keys(ai.config.listProfiles().completion ?? {})).toContain('p');
  });
});

describe('fluent builder, events, circuit breaker, compliance', () => {
  const nexusEnv = { NEXUS_AI_API_URL: 'https://nexus.example/api/v1', NEXUS_AI_API_KEY: 'anx-pk_test' };

  it('builds a chat request fluently', async () => {
    const seen: any[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body)));
      return jsonResponse(200, { ok: true });
    });
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await ai.chat().model('m1').user('hi').temperature(0.1).run();
    expect(seen[0]).toMatchObject({
      model: 'm1',
      messages: [{ role: 'user', content: 'hi' }],
      temperature: 0.1,
    });
  });

  it('emits request, response and usage events', async () => {
    const events: string[] = [];
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, { usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 } }),
    );
    const ai = createInference({
      env: nexusEnv,
      fetchImpl: fetchImpl as never,
      onEvent: (e) => events.push(e.type),
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(events).toContain('request');
    expect(events).toContain('response');
    expect(events).toContain('usage');
  });

  it('opens the circuit after repeated Nexus failures', async () => {
    let nexusCalls = 0;
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('nexus.example')) {
        nexusCalls += 1;
        throw new Error('ECONNREFUSED');
      }
      return jsonResponse(200, { ok: 'mistral' });
    });
    const ai = createInference({
      env: { ...nexusEnv, MISTRAL_API_KEY: 'm' },
      circuitBreaker: { failureThreshold: 2, cooldownMs: 60_000 },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    const before = nexusCalls;
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(nexusCalls).toBe(before);
    expect(ai.circuit.state).toBe('open');
  });

  it('sends compliance headers to Nexus', async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      jsonResponse(200, { ok: true }),
    );
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await ai.chat({
      messages: [{ role: 'user', content: 'hi' }],
      compliance: { countries: ['DE'], enforcement: 'enforced' },
    });
    const headers = (chatCall(fetchImpl)?.[1] as RequestInit).headers as Record<string, string>;
    expect(headers['x-anx-compliance-mode']).toBe('enforced');
    expect(headers['x-anx-compliance']).toContain('DE');
  });

  it('resolves a completion profile from the keyed map', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body)).model);
      return jsonResponse(200, { ok: true });
    });
    const ai = createInference({
      env: nexusEnv,
      profiles: { completion: { 'chat-normal': { models: ['m1'] } } },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ profile: 'chat-normal', messages: [{ role: 'user', content: 'hi' }] });
    expect(seen).toEqual(['m1']);
  });
});

describe('billTo billing-failure policy', () => {
  const nexusEnv = {
    NEXUS_AI_API_URL: 'https://nexus.example/api/v1',
    NEXUS_AI_API_KEY: 'anx-pk_test',
    OPENAI_API_KEY: 'openai-key',
  };

  it('fails by default when the user subscription cannot pay', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(402, { code: 'SUBSCRIPTION_REQUIRED' }));
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }], billTo: { subscriptionId: 'sub_1' } }),
    ).rejects.toBeInstanceOf(InferenceError);
    expect(chatCall(fetchImpl)).toBeTruthy();
  });

  it('falls back to platform-paid and emits billing-fallback when configured', async () => {
    const events: any[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('nexus.example')) return jsonResponse(402, { code: 'SUBSCRIPTION_REQUIRED' });
      return jsonResponse(200, { ok: 'openai' });
    });
    const ai = createInference({
      env: nexusEnv,
      billToBillingFailure: 'platform-fallback',
      fetchImpl: fetchImpl as never,
      onEvent: (e) => events.push(e),
    });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }], billTo: { subscriptionId: 'sub_1' } }),
    ).resolves.toEqual({ ok: 'openai' });
    expect(ai.lastProvider).toBe('openai');
    const fallback = events.find((e) => e.type === 'billing-fallback');
    expect(fallback).toBeTruthy();
    expect(fallback.billTo).toEqual({ subscriptionId: 'sub_1' });
    expect(fallback.platformProvider).toBe('openai');
  });

  it('calls a per-call onBillingFallback handler', async () => {
    const seen: any[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('nexus.example')) return jsonResponse(402, { code: 'SUBSCRIPTION_REQUIRED' });
      return jsonResponse(200, { ok: 'openai' });
    });
    const ai = createInference({
      env: nexusEnv,
      billToBillingFailure: 'platform-fallback',
      fetchImpl: fetchImpl as never,
    });
    await ai
      .chat()
      .billTo({ subscriptionId: 'sub_1' })
      .user('hi')
      .onBillingFallback((e) => seen.push(e))
      .run();
    expect(seen).toHaveLength(1);
    expect(seen[0].billTo).toEqual({ subscriptionId: 'sub_1' });
  });
});

describe('web search, fetch, research', () => {
  const nexusEnv = { NEXUS_AI_API_URL: 'https://nexus.example/api/v1', NEXUS_AI_API_KEY: 'anx-pk_test' };

  it('sends a web search command with the billTo funding', async () => {
    const send = vi.fn().mockResolvedValue({
      ok: true,
      data: { results: [{ title: 't', link: 'l', snippet: 's' }], providersUsed: ['brave'] },
    });
    const ai = createInference({ env: nexusEnv, client: { send } as never, fetchImpl: vi.fn() as never });
    const res = await ai.webSearch({ query: 'nexus', billTo: { subscriptionId: 'sub_1' } });
    expect(res.providersUsed).toEqual(['brave']);
    expect(send).toHaveBeenCalledWith(
      'anx.ai-agents.web-search',
      expect.objectContaining({ query: 'nexus', funding: { subscriptionIds: ['sub_1'] } }),
    );
  });

  it('throws when no command client is configured', async () => {
    const ai = createInference({ env: nexusEnv, fetchImpl: vi.fn() as never });
    await expect(ai.webSearch({ query: 'x' })).rejects.toThrow(/requires a command client/);
  });

  it('fetches a page', async () => {
    const send = vi.fn().mockResolvedValue({ ok: true, data: { url: 'https://x', markdown: '# hi' } });
    const ai = createInference({ env: nexusEnv, client: { send } as never, fetchImpl: vi.fn() as never });
    const res = await ai.webFetch({ url: 'https://x' });
    expect(res.markdown).toBe('# hi');
  });

  it('research searches then answers', async () => {
    const send = vi.fn().mockResolvedValue({
      ok: true,
      data: { results: [{ title: 't', link: 'l', snippet: 's' }], providersUsed: ['brave'] },
    });
    const fetchImpl = vi.fn(async () => jsonResponse(200, { ok: 'answer' }));
    const ai = createInference({ env: nexusEnv, client: { send } as never, fetchImpl: fetchImpl as never });
    const res = await ai.research({ query: 'q' });
    expect(res.search.providersUsed).toEqual(['brave']);
    expect(res.answer).toEqual({ ok: 'answer' });
  });
});

describe('provider URLs and OpenRouter/Anthropic', () => {
  it('uses a custom Mistral base URL', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return jsonResponse(200, { ok: true });
    });
    const ai = createInference({
      env: {},
      fallback: { mistralApiKey: 'k', mistralBaseUrl: 'https://mistral.example/v1' },
      providerDefaults: { mistral: 'm' },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(calls[0]).toContain('mistral.example');
  });

  it('routes to OpenRouter when configured', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return jsonResponse(200, { ok: true });
    });
    const ai = createInference({
      env: {},
      fallback: { openrouterApiKey: 'k' },
      providerDefaults: { openrouter: 'openai/gpt-4o-mini' },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(ai.lastProvider).toBe('openrouter');
    expect(calls[0]).toContain('openrouter.ai');
  });

  it('routes to Anthropic when configured', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return jsonResponse(200, { ok: true });
    });
    const ai = createInference({
      env: {},
      fallback: { anthropicApiKey: 'k' },
      providerDefaults: { anthropic: 'claude-3-5-sonnet-latest' },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(ai.lastProvider).toBe('anthropic');
    expect(calls[0]).toContain('anthropic.com');
  });
});

describe('auto sentinel, capability aliases, normalisation', () => {
  const nexusEnv = {
    NEXUS_AI_API_URL: 'https://nexus.example/api/v1',
    NEXUS_AI_API_KEY: 'anx-pk_test',
  };

  it('appends auto as the last candidate and resolves it when the list fails', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      if (model === 'sonnet') return jsonResponse(404, { error: { code: 'model_not_found' } });
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ models: ['sonnet'], messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'auto' });
    expect(seen).toEqual(['sonnet', 'auto']);
  });

  it('does not append auto when disabled globally', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      return jsonResponse(404, { error: { code: 'model_not_found' } });
    });
    const ai = createInference({ env: nexusEnv, auto: false, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ models: ['sonnet'], messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toBeInstanceOf(InferenceError);
    expect(seen).toEqual(['sonnet']);
  });

  it('does not append auto when disabled per request', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      return jsonResponse(404, { error: { code: 'model_not_found' } });
    });
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ models: ['sonnet'], auto: false, messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toBeInstanceOf(InferenceError);
    expect(seen).toEqual(['sonnet']);
  });

  it('skips auto when Nexus is not configured', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: { MISTRAL_API_KEY: 'mistral-key' },
      providerDefaults: { mistral: 'mistral-small-latest' },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'mistral-small-latest' });
    // `auto` is Nexus-only, so no second call is made to an env provider.
    expect(seen).toEqual(['mistral-small-latest']);
  });

  it('does not append a duplicate auto when the chain already names a tier', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      if (model === 'sonnet') return jsonResponse(404, { error: { code: 'model_not_found' } });
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({ env: nexusEnv, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ models: ['sonnet', 'auto:medium'], messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'auto:medium' });
    expect(seen).toEqual(['sonnet', 'auto:medium']);
  });

  it('uses a capability-keyed models map as the default chain', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: { MISTRAL_API_KEY: 'mistral-key' },
      models: { completion: ['mistral-medium-latest', 'gpt-4o'] },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'mistral-medium-latest' });
    expect(seen).toEqual(['mistral-medium-latest']);
  });

  it('uses providerDefaults only when a candidate has no model id', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: { MISTRAL_API_KEY: 'mistral-key' },
      providerDefaults: { mistral: 'mistral-small-latest' },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(seen).toEqual(['mistral-small-latest']);
  });

  it('falls back to the exported latest-model constant, never an old id', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      seen.push(JSON.parse(String(init?.body)).model);
      return jsonResponse(200, { ok: true });
    });
    const ai = createInference({ env: { OPENAI_API_KEY: 'k' }, fetchImpl: fetchImpl as never });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(seen).toEqual([LATEST_MODELS.openai]);
    expect(LATEST_MODELS.openai).toBe('gpt-6');
  });

  it('resolves an auto endpoint to Nexus', async () => {
    const ai = createInference({ env: nexusEnv, fetchImpl: vi.fn() as never });
    const ep = await ai.resolveEndpoint({ capability: 'embeddings', model: 'auto' });
    expect(ep.provider).toBe('nexus');
    expect(ep.model).toBe('auto');
  });

  it('resolves auto locally from preferences when Nexus is not configured', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      if (model === 'sonnet' || model === 'mistral-medium-latest') {
        return jsonResponse(404, { error: { code: 'model_not_found' } });
      }
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: { OPENAI_API_KEY: 'openai-key' },
      preferences: { completion: ['mistral-medium-latest', 'gpt-4o'] },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ models: ['sonnet'], messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'gpt-4o' });
    // `sonnet` fails on the env provider, then `auto` resolves to the preference list.
    expect(seen).toEqual(['sonnet', 'mistral-medium-latest', 'gpt-4o']);
  });

  it('uses preferences as the default chain when no model is given', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: { MISTRAL_API_KEY: 'mistral-key' },
      preferences: { completion: ['mistral-medium-latest', 'gpt-4o'] },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'mistral-medium-latest' });
    expect(seen).toEqual(['mistral-medium-latest']);
  });

  it('tries a local embeddings sidecar named in preferences before the cloud', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      return jsonResponse(200, { data: [] });
    });
    const ai = createInference({
      env: { MISTRAL_API_KEY: 'mistral-key' },
      localModels: [
        { id: 'qwen3-embedding-0.6b', capability: 'embeddings', baseUrl: 'http://localhost:8080/v1' },
      ],
      preferences: { embeddings: ['qwen3-embedding-0.6b', 'mistral-embed'] },
      fetchImpl: fetchImpl as never,
    });
    await ai.embeddings({ input: ['hello'] });
    expect(calls[0]).toContain('localhost:8080');
  });

  it('falls back to preferences when the Nexus auto call fails non-terminally', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      if (model === 'sonnet') return jsonResponse(404, { error: { code: 'model_not_found' } });
      if (model === 'auto' && String(url).includes('nexus.example')) {
        return jsonResponse(400, { error: { code: 'auto_model_unresolved' } });
      }
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: nexusEnv,
      fallback: { openaiApiKey: 'openai-key' },
      preferences: { completion: ['gpt-4o'] },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ models: ['sonnet'], messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'gpt-4o' });
    // `sonnet` fails on Nexus and OpenAI, then `auto` fails on Nexus and the
    // SDK resolves it locally from `preferences`.
    expect(seen).toEqual(['sonnet', 'sonnet', 'auto', 'gpt-4o']);
  });

  it('normalises a capability synonym', async () => {
    const ai = createInference({ env: nexusEnv, fetchImpl: vi.fn() as never });
    ai.config.registerProfile('completion', 'chat-normal', { models: ['gpt-5'] });
    expect(ai.config.listProfiles().completion?.['chat-normal']).toEqual({ models: ['gpt-5'] });
  });

  it('normalises an Anthropic response to the OpenAI shape when enabled', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(200, {
        id: 'msg_1',
        model: 'claude-3-5-sonnet-latest',
        content: [{ type: 'text', text: 'hello' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 3, output_tokens: 2 },
      }),
    );
    const ai = createInference({
      env: {},
      fallback: { anthropicApiKey: 'k' },
      providerDefaults: { anthropic: 'claude-3-5-sonnet-latest' },
      normalize: true,
      fetchImpl: fetchImpl as never,
    });
    const res = await ai.chat({ messages: [{ role: 'user', content: 'hi' }] }) as {
      choices: Array<{ message: { content: string } }>;
      usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
    };
    expect(res.choices[0].message.content).toBe('hello');
    expect(res.usage).toEqual({ prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 });
  });
});

describe('single-provider apps (no Nexus)', () => {
  const cases: Array<{ name: string; env: Record<string, string>; model: string; url: string }> = [
    { name: 'OpenAI', env: { OPENAI_API_KEY: 'k' }, model: 'gpt-4o', url: 'api.openai.com' },
    { name: 'Anthropic', env: { ANTHROPIC_API_KEY: 'k' }, model: 'claude-3-5-sonnet-latest', url: 'api.anthropic.com' },
    { name: 'Mistral', env: { MISTRAL_API_KEY: 'k' }, model: 'mistral-medium-latest', url: 'api.mistral.ai' },
    { name: 'OpenRouter', env: { OPENROUTER_API_KEY: 'k' }, model: 'openai/gpt-4o-mini', url: 'openrouter.ai' },
  ];

  for (const provider of cases) {
    it(`resolves auto locally with only ${provider.name} configured`, async () => {
      const calls: string[] = [];
      const fetchImpl = vi.fn(async (url: string | URL | Request) => {
        calls.push(String(url));
        return jsonResponse(200, { ok: true });
      });
      const ai = createInference({
        env: provider.env,
        models: { completion: [provider.model, 'auto'] },
        fetchImpl: fetchImpl as never,
      });
      await expect(
        ai.chat({ messages: [{ role: 'user', content: 'hi' }] }),
      ).resolves.toEqual({ ok: true });
      expect(calls[0]).toContain(provider.url);
      expect(ai.lastProvider).not.toBe('nexus');
    });
  }

  it('skips auto when no Nexus and no models list are configured', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse(404, { error: { code: 'model_not_found' } }),
    );
    const ai = createInference({ env: { OPENAI_API_KEY: 'k' }, fetchImpl: fetchImpl as never });
    await expect(
      ai.chat({ models: ['gpt-4o'], messages: [{ role: 'user', content: 'hi' }] }),
    ).rejects.toBeInstanceOf(InferenceError);
    // `auto` was skipped (no Nexus, no `models`), so only `gpt-4o` was tried.
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('resolves auto locally to the next model when the first fails', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      if (model === 'gpt-4o') return jsonResponse(404, { error: { code: 'model_not_found' } });
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: { OPENAI_API_KEY: 'k' },
      models: { completion: ['gpt-4o', 'gpt-4o-mini'] },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'gpt-4o-mini' });
    expect(seen).toEqual(['gpt-4o', 'gpt-4o-mini']);
  });

  it('does not repeat an already-tried model when auto resolves locally', async () => {
    const seen: string[] = [];
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const model = JSON.parse(String(init?.body)).model;
      seen.push(model);
      if (model === 'gpt-4o') return jsonResponse(404, { error: { code: 'model_not_found' } });
      return jsonResponse(200, { ok: model });
    });
    const ai = createInference({
      env: { OPENAI_API_KEY: 'k' },
      models: { completion: ['gpt-4o', 'gpt-4o-mini'] },
      fetchImpl: fetchImpl as never,
    });
    await expect(
      ai.chat({ models: ['gpt-4o'], messages: [{ role: 'user', content: 'hi' }] }),
    ).resolves.toEqual({ ok: 'gpt-4o-mini' });
    // `gpt-4o` is tried once by the caller's chain; `auto` skips it.
    expect(seen).toEqual(['gpt-4o', 'gpt-4o-mini']);
  });
});
