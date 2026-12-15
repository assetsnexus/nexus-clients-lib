import { describe, expect, it, vi } from 'vitest';
import { createInferenceClient, InferenceError } from './index';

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
