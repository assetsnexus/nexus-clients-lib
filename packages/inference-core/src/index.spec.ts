import { describe, expect, it, vi } from 'vitest';
import { createInference, createInferenceClient, InferenceError } from './index';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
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
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('falls back to Mistral when Nexus is down (network)', async () => {
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes('nexus.example')) throw new Error('ECONNREFUSED');
      return jsonResponse(200, { ok: 'mistral' });
    });
    const ai = createInferenceClient({ env, fetchImpl: fetchImpl as never });
    await expect(ai.chat({ messages: [{ role: 'user', content: 'hi' }] })).resolves.toEqual({ ok: 'mistral' });
    expect(ai.lastProvider).toBe('mistral');
    expect(String(fetchImpl.mock.calls[1][0])).toContain('api.mistral.ai');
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
    expect(fetchImpl).toHaveBeenCalledTimes(1);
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
    const body = JSON.parse(String((fetchImpl.mock.calls[0][1] as RequestInit).body));
    expect(body).toMatchObject({ input: ['hello'], dimensions: 1024 });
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
    expect(fetchImpl).toHaveBeenCalledTimes(1);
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
    const headers = (fetchImpl.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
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
    expect(fetchImpl).toHaveBeenCalledTimes(1);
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
      models: { mistral: 'm' },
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
      models: { openrouter: 'openai/gpt-4o-mini' },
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
      models: { anthropic: 'claude-3-5-sonnet-latest' },
      fetchImpl: fetchImpl as never,
    });
    await ai.chat({ messages: [{ role: 'user', content: 'hi' }] });
    expect(ai.lastProvider).toBe('anthropic');
    expect(calls[0]).toContain('anthropic.com');
  });
});
