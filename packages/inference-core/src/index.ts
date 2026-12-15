/**
 * @nexus/inference-core — a thin, provider-generic AI client.
 *
 * One call site for chat + embeddings. Uses Nexus AI (`NEXUS_AI_*`) when
 * configured, and falls back to a local provider key (Mistral/OpenAI/DeepSeek/
 * Anthropic) when Nexus is down or billing fails. Apps can keep using
 * `MISTRAL_API_KEY` / `OPENAI_API_KEY`; this module just wraps them.
 *
 * Two rails, one engine:
 * - **Simple** — `ai.chat({...})` / `ai.embeddings({...})` (zero-change migration).
 * - **Preference lists** — `ai.chat({ profile: 'chat-normal' })` tries an ordered
 *   list of models, each resolved local → Nexus → env.
 *
 * Local sidecar models can be registered per instance and are tried first.
 */

export type ChatRole = 'system' | 'user' | 'assistant';
export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export type Capability = 'chat' | 'embeddings' | 'tts' | 'stt';

/**
 * Who pays for a call.
 *
 * - absent → the app's own usage (Nexus billing errors fall back to env keys).
 * - present → a user/tenant subscription (Nexus billing errors are terminal).
 */
export type BillTo =
  | { subscriptionId: string }
  | { subscriptionIds: string[] }
  | { userId?: string; orgId?: string; assetId?: string }
  | { appInstallationId: string };

/** Country/compliance filters, forwarded to the Nexus route fence. */
export interface ComplianceConfig {
  countries?: string[];
  regionPacks?: ('EU' | 'EEA' | 'US')[];
  compliances?: string[];
  hosting?: ('public' | 'managed' | 'edge' | 'private')[];
  sla?: string;
}

export interface ChatRequest {
  model?: string;
  /** Named preference list (see `config.registerProfile`). */
  profile?: string;
  /** Inline ordered model preference list; wins over `profile`. */
  models?: string[];
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  billTo?: BillTo;
  compliance?: ComplianceConfig;
  signal?: AbortSignal;
}

export interface EmbeddingsRequest {
  model?: string;
  profile?: string;
  models?: string[];
  input: string | string[];
  dimensions?: number;
  billTo?: BillTo;
  compliance?: ComplianceConfig;
  signal?: AbortSignal;
}

/** A local (sidecar) model the SDK may call directly, before Nexus. */
export interface LocalModelRegistration {
  /** Caller-facing model id (what requests ask for). */
  id: string;
  capability: Capability;
  baseUrl: string;
  apiKey?: string;
  tls?: { ca?: string; rejectUnauthorized?: boolean };
  /** Upstream model ids this sidecar serves; defaults to `[id]`. */
  models?: string[];
  dimensions?: number;
  /** Lower runs earlier; local models default to first. */
  priority?: number;
}

/** A named ordered model preference list for one use case. */
export interface ProfileRegistration {
  id: string;
  capability: Capability;
  /** Ordered candidates; the first that succeeds wins. */
  models: string[];
  parameters?: Record<string, unknown>;
  billTo?: BillTo;
  compliance?: ComplianceConfig;
}

/** A simple alias: `profile: 'fast'` → `model: 'deepseek-4.1-flash'`. */
export interface AliasRegistration {
  id: string;
  target: string;
}

export type ProviderName = 'nexus' | 'local' | 'mistral' | 'openai' | 'deepseek' | 'anthropic';

export interface NexusInferenceConfig {
  nexus?: { baseUrl?: string; apiKey?: string; filters?: string; enabled?: boolean };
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
  prefer?: 'nexus' | 'local' | 'auto';
  /** Which errors trigger a fallback. Default `all`. */
  fallbackOn?: 'network' | 'billing' | 'all' | ((error: InferenceError) => boolean);
  /**
   * Fallback behaviour when `billTo` is set and **Nexus** fails. Default
   * `network-only`: a user's billing error is terminal, a network error still
   * falls back (degraded mode, the app pays).
   */
  fallbackWithBillTo?: 'network-only' | 'never' | 'all';
  /** Error codes that must never fall back (e.g. a tenant subscription error). */
  noFallbackCodes?: string[];
  /** Local sidecar models, tried before Nexus. */
  localModels?: LocalModelRegistration[];
  /** Named ordered model preference lists. */
  profiles?: ProfileRegistration[];
  /** Simple aliases. */
  aliases?: AliasRegistration[];
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
}

export interface ResolveEndpointRequest {
  capability: Capability;
  model?: string;
  profile?: string;
  models?: string[];
  billTo?: BillTo;
}

export interface ResolvedEndpoint {
  provider: ProviderName;
  baseUrl: string;
  apiKey: string;
  headers: Record<string, string>;
  model: string;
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
  /** Resolve the URL + key a manual `fetch` should use. */
  resolveEndpoint(req: ResolveEndpointRequest): Promise<ResolvedEndpoint>;
  readonly config: {
    registerModel(model: LocalModelRegistration): void;
    unregisterModel(id: string): void;
    listModels(): LocalModelRegistration[];
    registerProfile(profile: ProfileRegistration): void;
    listProfiles(): ProfileRegistration[];
    registerAlias(alias: AliasRegistration): void;
  };
}

const DEFAULT_MODELS: Record<ProviderName, string> = {
  nexus: '',
  local: '',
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
    enabled: env.NEXUS_AI_API_ENABLED !== 'false' && env.NEXUS_AI_FORCE_DOWN !== 'true',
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

function nexusConfigured(config: NexusInferenceConfig): boolean {
  return !!config.nexus?.baseUrl && !!config.nexus?.apiKey && config.nexus?.enabled !== false;
}

function envProviders(config: NexusInferenceConfig): ProviderName[] {
  const f = config.fallback ?? {};
  const out: ProviderName[] = [];
  if (f.mistralApiKey) out.push('mistral');
  if (f.openaiApiKey) out.push('openai');
  if (f.deepseekApiKey) out.push('deepseek');
  if (f.anthropicApiKey) out.push('anthropic');
  return out;
}

function localFor(
  model: string,
  capability: Capability,
  localModels: readonly LocalModelRegistration[],
): LocalModelRegistration | null {
  if (!model) return null;
  return (
    localModels.find(
      (m) => m.capability === capability && (m.id === model || (m.models ?? []).includes(model)),
    ) ?? null
  );
}

/**
 * Provider order for one candidate model.
 *
 * Local sidecar (when the model is registered) → Nexus → env providers. A
 * `prefer: 'local'` client skips Nexus but keeps local + env.
 */
function providerOrderFor(
  model: string,
  capability: Capability,
  config: NexusInferenceConfig,
  localModels: readonly LocalModelRegistration[],
): ProviderName[] {
  const local = localFor(model, capability, localModels);
  const env = envProviders(config);
  if (config.prefer === 'local') return local ? ['local', ...env] : env;
  const head: ProviderName[] = [];
  if (local) head.push('local');
  if (nexusConfigured(config)) head.push('nexus');
  return [...head, ...env];
}

function providerDefault(
  name: ProviderName,
  capability: Capability,
  config: NexusInferenceConfig,
): string {
  if (capability === 'embeddings') {
    return config.embeddingModels?.[name] ?? DEFAULT_EMBEDDING_MODELS[name] ?? '';
  }
  return config.models?.[name] ?? DEFAULT_MODELS[name] ?? '';
}

function shouldFallback(
  error: InferenceError,
  config: NexusInferenceConfig,
  billToPresent: boolean,
): boolean {
  if (config.noFallbackCodes?.includes(error.code ?? '')) return false;
  const on = config.fallbackOn ?? 'all';
  if (typeof on === 'function') return on(error);
  const network = error.status == null || error.status >= 500;
  const billing = error.status === 401 || error.status === 402 || error.status === 403;
  // A model the provider does not serve is a preference-list miss, not a
  // terminal failure: try the next candidate.
  const notFound = error.status === 404;
  // A user's billing error on Nexus is terminal; the app must not silently pay.
  if (billToPresent && error.provider === 'nexus') {
    const mode = config.fallbackWithBillTo ?? 'network-only';
    if (mode === 'never') return false;
    if (mode === 'network-only') return network || notFound;
    return network || billing || notFound;
  }
  if (on === 'network') return network;
  if (on === 'billing') return billing;
  return network || billing || notFound;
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

export function createInference(input: NexusInferenceConfig = {}): InferenceClient {
  const config = resolveConfig(input);
  const resolvedFetch = config.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!resolvedFetch) throw new Error('@nexus/inference-core: no fetch implementation available');
  const fetchImpl: typeof fetch = resolvedFetch;

  const localModels: LocalModelRegistration[] = [...(config.localModels ?? [])];
  const profiles = new Map<string, ProfileRegistration>(
    (config.profiles ?? []).map((p) => [p.id, p]),
  );
  const aliases = new Map<string, AliasRegistration>(
    (config.aliases ?? []).map((a) => [a.id, a]),
  );
  let lastProvider: ProviderName | null = null;

  /** Ordered candidate models for a request (inline list > profile > alias > model). */
  function candidateModels(req: {
    model?: string;
    profile?: string;
    models?: string[];
  }): string[] {
    if (req.models?.length) return req.models;
    if (req.profile) {
      const profile = profiles.get(req.profile);
      if (profile) return profile.models;
      const alias = aliases.get(req.profile);
      if (alias) return [alias.target];
    }
    return [req.model ?? ''];
  }

  function endpointFor(
    name: ProviderName,
    model: string,
    capability: Capability,
  ): { baseUrl: string; apiKey: string; headers: Record<string, string>; model: string } | null {
    const f = config.fallback ?? {};
    switch (name) {
      case 'nexus':
        return {
          baseUrl: trimBase(config.nexus?.baseUrl ?? ''),
          apiKey: config.nexus?.apiKey ?? '',
          headers: config.nexus?.filters ? { 'x-anx-filters': config.nexus.filters } : {},
          model: model || providerDefault('nexus', capability, config),
        };
      case 'local': {
        const local = localFor(model, capability, localModels);
        if (!local) return null;
        return {
          baseUrl: trimBase(local.baseUrl),
          apiKey: local.apiKey ?? '',
          headers: {},
          model: local.models?.[0] ?? model,
        };
      }
      case 'mistral':
        return {
          baseUrl: 'https://api.mistral.ai/v1',
          apiKey: f.mistralApiKey ?? '',
          headers: {},
          model: model || providerDefault('mistral', capability, config),
        };
      case 'openai':
        return {
          baseUrl: trimBase(f.openaiBaseUrl ?? 'https://api.openai.com/v1'),
          apiKey: f.openaiApiKey ?? '',
          headers: {},
          model: model || providerDefault('openai', capability, config),
        };
      case 'deepseek':
        return {
          baseUrl: trimBase(f.deepseekBaseUrl ?? 'https://api.deepseek.com/v1'),
          apiKey: f.deepseekApiKey ?? '',
          headers: {},
          model: model || providerDefault('deepseek', capability, config),
        };
      case 'anthropic':
        return {
          baseUrl: trimBase(f.anthropicBaseUrl ?? 'https://api.anthropic.com/v1'),
          apiKey: f.anthropicApiKey ?? '',
          headers: {},
          model: model || providerDefault('anthropic', capability, config),
        };
      default:
        return null;
    }
  }

  async function callProvider(
    name: ProviderName,
    capability: Capability,
    req: ChatRequest | EmbeddingsRequest,
    model: string,
  ): Promise<unknown> {
    const ep = endpointFor(name, model, capability);
    if (!ep) throw new InferenceError(`Provider ${name} is not configured`, { provider: name });
    if (name === 'anthropic') {
      if (capability !== 'chat') {
        throw new InferenceError('Anthropic does not serve this capability', { provider: name });
      }
      return anthropicChat(ep.baseUrl, ep.apiKey, req as ChatRequest, ep.model, fetchImpl);
    }
    const adapter = openAiCompatible(name, ep.baseUrl, ep.apiKey, ep.headers);
    if (capability === 'embeddings') {
      return adapter.embeddings(req as EmbeddingsRequest, ep.model, fetchImpl);
    }
    return adapter.chat(req as ChatRequest, ep.model, fetchImpl);
  }

  async function run<T>(
    capability: Capability,
    req: ChatRequest | EmbeddingsRequest,
    models: string[],
  ): Promise<T> {
    const billToPresent = !!req.billTo;
    let lastError: InferenceError | null = null;
    let attempted = false;
    for (const model of models) {
      const order = providerOrderFor(model, capability, config, localModels);
      for (const name of order) {
        attempted = true;
        try {
          const result = await callProvider(name, capability, req, model);
          lastProvider = name;
          return result as T;
        } catch (err) {
          const error =
            err instanceof InferenceError
              ? err
              : new InferenceError(String(err), { provider: name, cause: err });
          lastError = error;
          if (!shouldFallback(error, config, billToPresent)) throw error;
        }
      }
    }
    if (!attempted) {
      throw new Error(
        '@nexus/inference-core: no provider configured (set NEXUS_AI_* or a local provider key)',
      );
    }
    throw lastError ?? new Error('@nexus/inference-core: no provider could serve the request');
  }

  return {
    get lastProvider() {
      return lastProvider;
    },
    chat(req: ChatRequest): Promise<unknown> {
      return run('chat', req, candidateModels(req));
    },
    embeddings(req: EmbeddingsRequest): Promise<unknown> {
      return run('embeddings', req, candidateModels(req));
    },
    async resolveEndpoint(req: ResolveEndpointRequest): Promise<ResolvedEndpoint> {
      const models = candidateModels(req);
      const model = models[0] ?? '';
      // With `billTo`, prefer Nexus (the user's proxy key); otherwise the normal
      // order (local → Nexus → env).
      const order = req.billTo && nexusConfigured(config)
        ? (['nexus', ...providerOrderFor(model, req.capability, config, localModels)] as ProviderName[])
        : providerOrderFor(model, req.capability, config, localModels);
      const name = order[0];
      if (!name) throw new Error('@nexus/inference-core: no provider configured');
      const ep = endpointFor(name, model, req.capability);
      if (!ep) throw new Error(`@nexus/inference-core: provider ${name} is not configured`);
      const headers = { ...ep.headers };
      if (req.billTo) headers['x-anx-bill-to'] = JSON.stringify(req.billTo);
      return { provider: name, baseUrl: ep.baseUrl, apiKey: ep.apiKey, headers, model: ep.model };
    },
    config: {
      registerModel(model: LocalModelRegistration): void {
        const index = localModels.findIndex((m) => m.id === model.id);
        if (index >= 0) localModels[index] = model;
        else localModels.push(model);
      },
      unregisterModel(id: string): void {
        const index = localModels.findIndex((m) => m.id === id);
        if (index >= 0) localModels.splice(index, 1);
      },
      listModels(): LocalModelRegistration[] {
        return [...localModels];
      },
      registerProfile(profile: ProfileRegistration): void {
        profiles.set(profile.id, profile);
      },
      listProfiles(): ProfileRegistration[] {
        return [...profiles.values()];
      },
      registerAlias(alias: AliasRegistration): void {
        aliases.set(alias.id, alias);
      },
    },
  };
}

/** Backwards-compatible alias for {@link createInference}. */
export const createInferenceClient = createInference;
