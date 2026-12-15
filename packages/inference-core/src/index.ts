/**
 * @nexus/inference-core — a thin, provider-generic AI client.
 *
 * One call site for chat + embeddings. Uses Nexus AI (`NEXUS_AI_*`) when
 * configured, and falls back to a local provider key (Mistral/OpenAI/DeepSeek/
 * Anthropic) when Nexus is down or billing fails. Apps can keep using
 * `MISTRAL_API_KEY` / `OPENAI_API_KEY`; this module just wraps them.
 */

export type ChatRole = 'system' | 'user' | 'assistant';
export interface ChatMessage {
  role: ChatRole;
  content: string;
}
export interface ChatRequest {
  model?: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}
export interface EmbeddingsRequest {
  model?: string;
  input: string | string[];
  dimensions?: number;
  signal?: AbortSignal;
}

export type ProviderName = 'nexus' | 'mistral' | 'openai' | 'deepseek' | 'anthropic';

export interface NexusInferenceConfig {
  nexus?: { baseUrl?: string; apiKey?: string; filters?: string };
  fallback?: {
    mistralApiKey?: string;
    openaiApiKey?: string;
    openaiBaseUrl?: string;
    deepseekApiKey?: string;
    deepseekBaseUrl?: string;
    anthropicApiKey?: string;
    anthropicBaseUrl?: string;
  };
  /** Default chat model per provider. */
  models?: Partial<Record<ProviderName, string>>;
  /** Default embedding model per provider. */
  embeddingModels?: Partial<Record<ProviderName, string>>;
  /** `nexus` (default) tries Nexus first; `local` skips Nexus. */
  prefer?: 'nexus' | 'local';
  /** Which errors trigger a fallback. Default `all`. */
  fallbackOn?: 'network' | 'billing' | 'all' | ((error: InferenceError) => boolean);
  /** Error codes that must never fall back (e.g. a tenant subscription error). */
  noFallbackCodes?: string[];
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
}

export class InferenceError extends Error {
  readonly provider: ProviderName;
  readonly status?: number;
  readonly code?: string;
  readonly body?: unknown;

  constructor(
    message: string,
    opts: { provider: ProviderName; status?: number; code?: string; body?: unknown; cause?: unknown },
  ) {
    super(message);
    this.name = 'InferenceError';
    this.provider = opts.provider;
    this.status = opts.status;
    this.code = opts.code;
    this.body = opts.body;
    if (opts.cause !== undefined) (this as { cause?: unknown }).cause = opts.cause;
  }
}

export interface InferenceClient {
  /** The provider that served the last call. */
  readonly lastProvider: ProviderName | null;
  chat(req: ChatRequest): Promise<unknown>;
  embeddings(req: EmbeddingsRequest): Promise<unknown>;
}

const DEFAULT_MODELS: Record<ProviderName, string> = {
  nexus: '',
  mistral: 'mistral-small-latest',
  openai: 'gpt-4o-mini',
  deepseek: 'deepseek-chat',
  anthropic: 'claude-3-5-sonnet-latest',
};

const DEFAULT_EMBEDDING_MODELS: Partial<Record<ProviderName, string>> = {
  mistral: 'mistral-embed',
  openai: 'text-embedding-3-small',
  deepseek: 'text-embedding-3-small',
};

function currentEnv(): Record<string, string | undefined> {
  return typeof process !== 'undefined' && process.env ? process.env : {};
}

function resolveConfig(config: NexusInferenceConfig): NexusInferenceConfig {
  const env = config.env ?? currentEnv();
  const nexus = config.nexus ?? {
    baseUrl: env.NEXUS_AI_API_URL,
    apiKey: env.NEXUS_AI_API_KEY,
    filters: env.NEXUS_AI_API_FILTERS,
  };
  const fallback = config.fallback ?? {
    mistralApiKey: env.MISTRAL_API_KEY,
    openaiApiKey: env.OPENAI_API_KEY,
    openaiBaseUrl: env.OPENAI_BASE_URL,
    deepseekApiKey: env.DEEPSEEK_API_KEY,
    deepseekBaseUrl: env.DEEPSEEK_BASE_URL,
    anthropicApiKey: env.ANTHROPIC_API_KEY,
    anthropicBaseUrl: env.ANTHROPIC_BASE_URL,
  };
  return { ...config, nexus, fallback };
}

function providerOrder(config: NexusInferenceConfig): ProviderName[] {
  const f = config.fallback ?? {};
  const local: ProviderName[] = [];
  if (f.mistralApiKey) local.push('mistral');
  if (f.openaiApiKey) local.push('openai');
  if (f.deepseekApiKey) local.push('deepseek');
  if (f.anthropicApiKey) local.push('anthropic');
  const nexusConfigured = !!config.nexus?.baseUrl && !!config.nexus?.apiKey;
  if (config.prefer === 'local') return local;
  return nexusConfigured ? ['nexus', ...local] : local;
}

function shouldFallback(error: InferenceError, config: NexusInferenceConfig): boolean {
  if (config.noFallbackCodes?.includes(error.code ?? '')) return false;
  const on = config.fallbackOn ?? 'all';
  if (typeof on === 'function') return on(error);
  const network = error.status == null || error.status >= 500;
  const billing = error.status === 401 || error.status === 402 || error.status === 403;
  if (on === 'network') return network;
  if (on === 'billing') return billing;
  return network || billing;
}

function errorCode(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as { code?: unknown; error?: { code?: unknown } };
  if (typeof d.code === 'string') return d.code;
  if (d.error && typeof d.error.code === 'string') return d.error.code;
  return undefined;
}

async function postJson(
  fetchImpl: typeof fetch,
  provider: ProviderName,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    throw new InferenceError(`Network error calling ${url}`, { provider, cause: err });
  }
  const text = await res.text();
  let data: unknown = text;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // keep the raw text
  }
  if (!res.ok) {
    throw new InferenceError(`HTTP ${res.status} from ${url}`, {
      provider,
      status: res.status,
      code: errorCode(data),
      body: data,
    });
  }
  return data;
}

function trimBase(url: string): string {
  return url.replace(/\/+$/, '');
}

function openAiCompatible(
  provider: ProviderName,
  baseUrl: string,
  apiKey: string,
  extraHeaders: Record<string, string> = {},
) {
  const base = trimBase(baseUrl);
  const headers = { Authorization: `Bearer ${apiKey}`, ...extraHeaders };
  return {
    chat: (req: ChatRequest, model: string, fetchImpl: typeof fetch) =>
      postJson(fetchImpl, provider, `${base}/chat/completions`, headers, {
        model,
        messages: req.messages,
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
      }, req.signal),
    embeddings: (req: EmbeddingsRequest, model: string, fetchImpl: typeof fetch) =>
      postJson(fetchImpl, provider, `${base}/embeddings`, headers, {
        model,
        input: req.input,
        ...(req.dimensions !== undefined ? { dimensions: req.dimensions } : {}),
      }, req.signal),
  };
}

function anthropicChat(
  baseUrl: string,
  apiKey: string,
  req: ChatRequest,
  model: string,
  fetchImpl: typeof fetch,
): Promise<unknown> {
  const base = trimBase(baseUrl);
  const system = req.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
  const messages = req.messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role, content: m.content }));
  return postJson(
    fetchImpl,
    'anthropic',
    `${base}/messages`,
    { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    {
      model,
      max_tokens: req.maxTokens ?? 1024,
      ...(system ? { system } : {}),
      messages,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
    },
    req.signal,
  );
}

export function createInferenceClient(input: NexusInferenceConfig = {}): InferenceClient {
  const config = resolveConfig(input);
  const fetchImpl = config.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchImpl) throw new Error('@nexus/inference-core: no fetch implementation available');
  const order = providerOrder(config);
  let lastProvider: ProviderName | null = null;

  function providerFor(name: ProviderName) {
    const f = config.fallback ?? {};
    switch (name) {
      case 'nexus':
        return openAiCompatible(
          'nexus',
          config.nexus?.baseUrl ?? '',
          config.nexus?.apiKey ?? '',
          config.nexus?.filters ? { 'x-anx-filters': config.nexus.filters } : {},
        );
      case 'mistral':
        return openAiCompatible('mistral', 'https://api.mistral.ai/v1', f.mistralApiKey ?? '');
      case 'openai':
        return openAiCompatible('openai', f.openaiBaseUrl ?? 'https://api.openai.com/v1', f.openaiApiKey ?? '');
      case 'deepseek':
        return openAiCompatible('deepseek', f.deepseekBaseUrl ?? 'https://api.deepseek.com/v1', f.deepseekApiKey ?? '');
      case 'anthropic':
        return null;
    }
  }

  async function run<T>(call: (name: ProviderName) => Promise<T>): Promise<T> {
    if (!order.length) {
      throw new Error(
        '@nexus/inference-core: no provider configured (set NEXUS_AI_* or a local provider key)',
      );
    }
    let lastError: InferenceError | null = null;
    for (const name of order) {
      try {
        const result = await call(name);
        lastProvider = name;
        return result;
      } catch (err) {
        const error =
          err instanceof InferenceError
            ? err
            : new InferenceError(String(err), { provider: name, cause: err });
        lastError = error;
        if (!shouldFallback(error, config)) throw error;
      }
    }
    throw lastError ?? new Error('@nexus/inference-core: no provider could serve the request');
  }

  return {
    get lastProvider() {
      return lastProvider;
    },
    chat(req: ChatRequest): Promise<unknown> {
      return run((name) => {
        if (name === 'anthropic') {
          const f = config.fallback ?? {};
          return anthropicChat(
            f.anthropicBaseUrl ?? 'https://api.anthropic.com/v1',
            f.anthropicApiKey ?? '',
            req,
            req.model ?? config.models?.anthropic ?? DEFAULT_MODELS.anthropic,
            fetchImpl,
          );
        }
        const provider = providerFor(name);
        if (!provider) throw new InferenceError(`Provider ${name} is not configured`, { provider: name });
        const model = req.model ?? config.models?.[name] ?? DEFAULT_MODELS[name];
        return provider.chat(req, model, fetchImpl);
      });
    },
    embeddings(req: EmbeddingsRequest): Promise<unknown> {
      return run((name) => {
        if (name === 'anthropic') {
          throw new InferenceError('Anthropic does not serve embeddings', { provider: name });
        }
        const provider = providerFor(name);
        if (!provider) throw new InferenceError(`Provider ${name} is not configured`, { provider: name });
        const model =
          req.model ?? config.embeddingModels?.[name] ?? DEFAULT_EMBEDDING_MODELS[name] ?? '';
        return provider.embeddings(req, model, fetchImpl);
      });
    },
  };
}
