/**
 * @nexus/inference-core — a thin, provider-generic AI client.
 *
 * One call site for chat + embeddings. Uses Nexus AI (`NEXUS_AI_*`) when
 * configured, and falls back to a local provider key (Mistral/OpenAI/DeepSeek/
 * Anthropic) when Nexus is down or billing fails. Apps can keep using
 * `MISTRAL_API_KEY` / `OPENAI_API_KEY`; this module just wraps them.
 *
 * Three rails, one engine:
 * - **Simple** — `ai.chat({...})` / `ai.embeddings({...})` (zero-change migration).
 * - **Preference lists** — `profiles: { completion: { 'chat-normal': {...} } }`;
 *   a call asks for a profile and the SDK tries each candidate in order.
 * - **Fluent builder** — `ai.chat().profile('chat-normal').billTo(...).run()`.
 *
 * Local sidecar models can be registered per instance and are tried first.
 */

import { callNexusE2E } from './edge-relay.js';

export type ChatRole = 'system' | 'user' | 'assistant';
export interface ChatMessage {
  role: ChatRole;
  content: string;
}

/**
 * One model type. The vocabulary is shared with the Nexus catalog so a
 * preference list, a profile and an `auto` resolution all speak the same
 * language.
 *
 * `completion` is the LLM/chat type (alias `llm`, `chat`); `i2t` is
 * image-to-text (alias `vision`); `i2v` is image-to-video. `timeseries` is
 * reserved for a future catalog type and is accepted today so an app can
 * declare it without a type error.
 */
export type Capability =
  | 'completion'
  | 'embeddings'
  | 'stt'
  | 'tts'
  | 'image'
  | 'i2t'
  | 'i2v'
  | 'ocr'
  | 'timeseries'
  | 'moderation'
  | 'realtime';

/**
 * Synonyms an app may use for a capability. Normalised by
 * {@link normalizeCapability} so `llm`, `chat` and `completion` are one type.
 */
export const CAPABILITY_ALIASES: Readonly<Record<string, Capability>> = {
  llm: 'completion',
  chat: 'completion',
  text: 'completion',
  embedding: 'embeddings',
  embed: 'embeddings',
  speech_to_text: 'stt',
  transcribe: 'stt',
  text_to_speech: 'tts',
  speak: 'tts',
  image_gen: 'image',
  t2i: 'image',
  image_to_text: 'i2t',
  vision: 'i2t',
  image_to_video: 'i2v',
  realtime_voice: 'realtime',
};

/** Normalise a capability synonym to its canonical {@link Capability}. */
export function normalizeCapability(value: string): Capability | null {
  const key = String(value ?? '').trim().toLowerCase();
  if (!key) return null;
  if ((CAPABILITY_ALIASES as Record<string, Capability>)[key]) {
    return (CAPABILITY_ALIASES as Record<string, Capability>)[key];
  }
  const known: Capability[] = [
    'completion',
    'embeddings',
    'stt',
    'tts',
    'image',
    'i2t',
    'i2v',
    'ocr',
    'timeseries',
    'moderation',
    'realtime',
  ];
  return known.includes(key as Capability) ? (key as Capability) : null;
}

/**
 * The sentinel candidate that asks Nexus to resolve a model from the caller's
 * own preferences and compliance policy. It is never sent to an env provider.
 */
export const AUTO_MODEL_ID = 'auto';

/** True for `auto` and `auto:<tier>`. */
export function isAutoModelId(model: string | undefined | null): boolean {
  return /^auto(?::(?:low|medium|high|xhigh|max))?$/i.test(String(model ?? '').trim());
}

/** Parse `auto` / `auto:<tier>` into its cost band (chat only). */
export function parseAutoModelRef(model: string): { isAuto: boolean; tier: string | null } {
  const raw = String(model ?? '').trim();
  const match = /^auto(?::(low|medium|high|xhigh|max))?$/i.exec(raw);
  if (!match) return { isAuto: false, tier: null };
  return { isAuto: true, tier: (match[1] ?? null)?.toLowerCase() ?? null };
}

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

/**
 * How a compliance/country filter is applied.
 *
 * - `enforced` — a hard filter; if no route satisfies it, the call fails.
 * - `preferred` — a soft filter; if no route satisfies it, the SDK/inference
 *   falls back to the normal full route set (never bypassing org global
 *   settings).
 */
export type Enforcement = 'preferred' | 'enforced';

/**
 * Confidential-computing requirements.
 *
 * Two independent properties:
 * - `network` — the payload is sealed end-to-end to the edge (our software; the
 *   client holds the key, so the relay cannot read it). This is what
 *   `e2eOnly` means; setting either is equivalent.
 * - `hardware` — the provider runs in attested hardware confidential computing
 *   (TEE / confidential GPU). Requires an attestation; a bare claim is not
 *   enough.
 */
export interface ConfidentialComputingConfig {
  network?: boolean;
  hardware?: boolean;
}

/** Country/compliance filters, forwarded to the Nexus route fence. */
export interface ComplianceConfig {
  countries?: string[];
  regionPacks?: ('EU' | 'EEA' | 'US')[];
  compliances?: string[];
  hosting?: ('public' | 'managed' | 'edge' | 'private')[];
  sla?: string;
  /** Confidential-computing requirements (network E2E and/or hardware TEE). */
  confidentialComputing?: ConfidentialComputingConfig;
  enforcement?: Enforcement;
}

export interface ChatRequest {
  model?: string;
  /** Named preference list (see `profiles.completion`). */
  profile?: string;
  /** Inline ordered model preference list; wins over `profile`. */
  models?: Array<string | ModelCandidate>;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
  /**
   * Reasoning effort for the turn (`none|minimal|low|medium|high|xhigh`). Sent as
   * `reasoning_effort`; when omitted, Nexus defaults to the highest effort the
   * selected model advertises (`xhigh`).
   */
  reasoningEffort?: 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  /** Extra model parameters (reasoning, voice, …), passed through. */
  parameters?: Record<string, unknown>;
  /** Minimum context window (tokens) the resolved model must have. */
  minContextWindow?: number;
  /** Preferred quantization(s) for an edge model (e.g. `q4_k_m`, `fp8`). */
  quantization?: string[];
  /** Prefer green-energy edge hosting. */
  greenEnergy?: boolean;
  /** Only resolve models that can serve an end-to-end sealed relay (edge-hosted). */
  e2eOnly?: boolean;
  billTo?: BillTo;
  compliance?: ComplianceConfig;
  /**
   * Append the `auto` sentinel as the last candidate (default: the instance
   * setting, which defaults to `true`). Set `false` for "listed only".
   */
  auto?: boolean;
  /** Per-call override for the platform-paid billing fallback. */
  onBillingFallback?: (event: BillingFallbackEvent) => void;
  signal?: AbortSignal;
}

export interface EmbeddingsRequest {
  model?: string;
  profile?: string;
  models?: Array<string | ModelCandidate>;
  input: string | string[];
  dimensions?: number;
  parameters?: Record<string, unknown>;
  /** Minimum context window (tokens) the resolved model must have. */
  minContextWindow?: number;
  /** Preferred quantization(s) for an edge model. */
  quantization?: string[];
  /** Prefer green-energy edge hosting. */
  greenEnergy?: boolean;
  /** Only resolve models that can serve an end-to-end sealed relay (edge-hosted). */
  e2eOnly?: boolean;
  billTo?: BillTo;
  compliance?: ComplianceConfig;
  /** Append the `auto` sentinel as the last candidate (default: instance setting). */
  auto?: boolean;
  /** Per-call override for the platform-paid billing fallback. */
  onBillingFallback?: (event: BillingFallbackEvent) => void;
  signal?: AbortSignal;
}

/** One candidate in a preference list, with optional per-model overrides. */
export interface ModelCandidate {
  model: string;
  parameters?: Record<string, unknown>;
  compliance?: ComplianceConfig;
  enforcement?: Enforcement;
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
  /** Ordered candidates; the first that succeeds wins. */
  models: Array<string | ModelCandidate>;
  parameters?: Record<string, unknown>;
  compliance?: ComplianceConfig;
  billTo?: BillTo;
  enforcement?: Enforcement;
}

/** Profiles keyed by model type, then by profile id. */
export type ProfileMap = Partial<Record<Capability, Record<string, ProfileRegistration>>>;

/**
 * Ordered model preferences keyed by model type — the app's own chain.
 *
 * This is the provider-agnostic rail: the model id is the same whether it is
 * served by a local sidecar, Nexus, or an env provider. There is no per-provider
 * model map because Nexus is model-transparent.
 */
export type ModelPreferences = Partial<Record<Capability, Array<string | ModelCandidate>>>;

/** Legacy per-provider default model ids (used only when a candidate has none). */
export type ProviderModelDefaults = Partial<Record<ProviderName, string>>;

/** A simple alias: `profile: 'fast'` → `model: 'deepseek/deepseek-v4.1-flash'`. */
export interface AliasRegistration {
  id: string;
  target: string;
}

export type ProviderName =
  | 'nexus'
  | 'local'
  | 'mistral'
  | 'openai'
  | 'openrouter'
  | 'deepseek'
  | 'anthropic';

/**
 * Minimal command sender (a `NexusClient` from `@nexus/commands-client` is
 * structurally compatible). Web search and fetch are ANX commands, not
 * OpenAI-compatible endpoints, so they need this.
 */
export interface CommandSender {
  send<T = unknown>(
    command: string,
    payload: Record<string, unknown>,
    options?: unknown,
  ): Promise<
    | { ok: true; kind?: string; data?: T }
    | { ok: false; error?: { code?: string; message?: string } }
  >;
}

export interface WebSearchRequest {
  query: string;
  provider?: string;
  numResults?: number;
  intensity?: 'low' | 'medium' | 'high';
  recency?: 'any' | 'day' | 'week' | 'month';
  domains?: { include?: string[]; exclude?: string[] };
  billTo?: BillTo;
}

export interface WebSearchHit {
  title: string;
  link: string;
  snippet: string;
  provider?: string;
}

export interface WebSearchResult {
  results: WebSearchHit[];
  providersUsed: string[];
  provider?: string;
  searchSessionId?: string;
}

export interface WebFetchRequest {
  url: string;
  searchSessionId?: string;
  billTo?: BillTo;
}

export interface WebFetchResult {
  url: string;
  finalUrl?: string;
  httpStatus?: number;
  title?: string;
  markdown?: string;
  truncated?: boolean;
  blockedReason?: string;
}

export interface ResearchRequest {
  query: string;
  model?: string;
  profile?: string;
  numResults?: number;
  billTo?: BillTo;
  compliance?: ComplianceConfig;
}

export interface ResearchResult {
  search: WebSearchResult;
  answer: unknown;
}

export interface CircuitBreakerConfig {
  /** Consecutive Nexus failures before the circuit opens. Default 3. */
  failureThreshold?: number;
  /** How long the circuit stays open. Default 30 s. */
  cooldownMs?: number;
}

export interface NexusInferenceConfig {
  nexus?: { baseUrl?: string; apiKey?: string; filters?: string; enabled?: boolean };
  fallback?: {
    mistralApiKey?: string;
    /** Custom Mistral-compatible base URL (default `https://api.mistral.ai/v1`). */
    mistralBaseUrl?: string;
    openaiApiKey?: string;
    openaiBaseUrl?: string;
    /** OpenRouter (OpenAI-compatible); model ids are `vendor/model`. */
    openrouterApiKey?: string;
    openrouterBaseUrl?: string;
    deepseekApiKey?: string;
    deepseekBaseUrl?: string;
    anthropicApiKey?: string;
    anthropicBaseUrl?: string;
  };
  /**
   * Ordered model preferences keyed by model type — the app's own chain.
   *
   * This is the provider-agnostic rail: a model id is the same whether a local
   * sidecar, Nexus, or an env provider serves it. There is no per-provider map
   * because Nexus is model-transparent.
   *
   * ```ts
   * models: {
   *   completion: ['mistral-medium-latest', 'gpt-6', 'auto'],
   *   embeddings: ['qwen3-embedding-0.6b', 'mistral-embed', 'auto'],
   *   tts: ['gpt-audio-mini', 'auto'],
   *   stt: ['mistral-transcribe', 'gpt-stt', 'auto'],
   * }
   * ```
   *
   * The app developer controls the order and the envs: if `gpt-6` is first,
   * `OPENAI_API_KEY` must be set. A local sidecar id (registered in
   * `localModels`) is tried before any cloud provider, so an embeddings list
   * that names the sidecar uses it over the cloud when it is available.
   */
  models?: ModelPreferences;
  /**
   * Legacy per-provider default model ids (deprecated).
   *
   * Only used when a candidate carries no model id at all (the bare
   * `ai.chat({ messages })` rail). Prefer `models`, which is provider-agnostic.
   */
  providerDefaults?: ProviderModelDefaults;
  /** Alias for `models` (capability-keyed). */
  preferences?: ModelPreferences;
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
  /**
   * What to do when a `billTo` call hits a Nexus **billing** error for the
   * target user.
   *
   * - `fail` (default) — the request fails; the app must not silently pay.
   * - `platform-fallback` — fall back to the app's own env keys (platform-paid)
   *   and emit a `billing-fallback` event so the platform can track it.
   */
  billToBillingFailure?: 'fail' | 'platform-fallback';
  /** Called when a `billTo` call falls back to platform-paid. */
  onBillingFallback?: (event: BillingFallbackEvent) => void;
  /** Error codes that must never fall back (e.g. a tenant subscription error). */
  noFallbackCodes?: string[];
  circuitBreaker?: CircuitBreakerConfig;
  /** Local sidecar models, tried before Nexus. */
  localModels?: LocalModelRegistration[];
  /** Named ordered model preference lists, keyed by model type. */
  profiles?: ProfileMap;
  /** Simple aliases. */
  aliases?: AliasRegistration[];
  /**
   * Append the `auto` sentinel to every candidate chain (default `true`).
   * `auto` asks Nexus to resolve a model from the caller's own preferences and
   * compliance policy; when Nexus cannot resolve it, the SDK falls back to
   * `preferences[capability]`. Set `false` for "listed only" behaviour.
   */
  auto?: boolean;
  /**
   * Normalise every provider response to the OpenAI shape (default `false`).
   * When true, a consumer never branches on which provider served the call.
   */
  normalize?: boolean;
  /** Called for every request/response/error/fallback/usage event. */
  onEvent?: (event: InferenceEvent) => void;
  /** Command sender for web search/fetch (a `NexusClient` is compatible). */
  client?: CommandSender;
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
}

export interface ResolveEndpointRequest {
  capability: Capability;
  model?: string;
  profile?: string;
  models?: Array<string | ModelCandidate>;
  billTo?: BillTo;
  /** Append the `auto` sentinel as the last candidate (default: instance setting). */
  auto?: boolean;
}

export interface ResolvedEndpoint {
  provider: ProviderName;
  baseUrl: string;
  apiKey: string;
  headers: Record<string, string>;
  model: string;
}

export interface UsageInfo {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  costUsd?: number | null;
}

/**
 * Emitted when a `billTo` call hits a Nexus billing error and the client is
 * configured to fall back to platform-paid (`billToBillingFailure:
 * 'platform-fallback'`). The platform uses this to track who it paid for.
 */
export interface BillingFallbackEvent {
  billTo: BillTo;
  model: string;
  capability: Capability;
  error: InferenceError;
  /** The provider that will pay instead (an env provider). */
  platformProvider: ProviderName;
}

export type InferenceEvent =
  | { type: 'request'; provider: ProviderName; model: string; capability: Capability; billTo?: BillTo }
  | ({ type: 'billing-fallback' } & BillingFallbackEvent)
  | {
      type: 'response';
      provider: ProviderName;
      model: string;
      capability: Capability;
      usage?: UsageInfo;
      latencyMs: number;
      billTo?: BillTo;
    }
  | { type: 'error'; provider: ProviderName; model: string; capability: Capability; error: InferenceError; billTo?: BillTo }
  | { type: 'fallback'; from: ProviderName; to: ProviderName; reason: string; error: InferenceError }
  | { type: 'usage'; provider: ProviderName; model: string; usage: UsageInfo; billTo?: BillTo };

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

export interface ChatBuilder {
  model(id: string): this;
  profile(id: string): this;
  models(list: Array<string | ModelCandidate>): this;
  messages(messages: ChatMessage[]): this;
  system(text: string): this;
  user(text: string): this;
  temperature(value: number): this;
  maxTokens(value: number): this;
  parameters(params: Record<string, unknown>): this;
  billTo(target: BillTo): this;
  compliance(config: ComplianceConfig): this;
  /** Append the `auto` sentinel as the last candidate (default: instance setting). */
  auto(enabled: boolean): this;
  timeout(ms: number): this;
  signal(signal: AbortSignal): this;
  onError(handler: (error: InferenceError) => void): this;
  onTimeout(handler: (error: InferenceError) => void): this;
  onUsage(handler: (usage: UsageInfo) => void): this;
  onBillingFallback(handler: (event: BillingFallbackEvent) => void): this;
  run(): Promise<unknown>;
}

export interface EmbeddingsBuilder {
  model(id: string): this;
  profile(id: string): this;
  models(list: Array<string | ModelCandidate>): this;
  input(value: string | string[]): this;
  dimensions(value: number): this;
  parameters(params: Record<string, unknown>): this;
  billTo(target: BillTo): this;
  compliance(config: ComplianceConfig): this;
  /** Append the `auto` sentinel as the last candidate (default: instance setting). */
  auto(enabled: boolean): this;
  timeout(ms: number): this;
  signal(signal: AbortSignal): this;
  onError(handler: (error: InferenceError) => void): this;
  onTimeout(handler: (error: InferenceError) => void): this;
  onUsage(handler: (usage: UsageInfo) => void): this;
  onBillingFallback(handler: (event: BillingFallbackEvent) => void): this;
  run(): Promise<unknown>;
}

export interface InferenceClient {
  /** The provider that served the last call. */
  readonly lastProvider: ProviderName | null;
  /** Circuit state for Nexus. */
  readonly circuit: { state: 'closed' | 'open'; retryAt?: number };
  chat(req: ChatRequest): Promise<unknown>;
  chat(): ChatBuilder;
  embeddings(req: EmbeddingsRequest): Promise<unknown>;
  embeddings(): EmbeddingsBuilder;
  /** Resolve the URL + key a manual `fetch` should use. */
  resolveEndpoint(req: ResolveEndpointRequest): Promise<ResolvedEndpoint>;
  /** Search the public web (Nexus `anx.ai-agents.web-search`). */
  webSearch(req: WebSearchRequest): Promise<WebSearchResult>;
  /** Fetch a page as markdown (Nexus `anx.ai-agents.web-search.fetch`). */
  webFetch(req: WebFetchRequest): Promise<WebFetchResult>;
  /** Search then answer with a chat completion over the results. */
  research(req: ResearchRequest): Promise<ResearchResult>;
  on<K extends InferenceEvent['type']>(
    type: K,
    handler: (event: Extract<InferenceEvent, { type: K }>) => void,
  ): () => void;
  onEvent(handler: (event: InferenceEvent) => void): () => void;
  readonly config: {
    registerModel(model: LocalModelRegistration): void;
    unregisterModel(id: string): void;
    listModels(): LocalModelRegistration[];
    registerProfile(capability: Capability, id: string, profile: ProfileRegistration): void;
    listProfiles(): ProfileMap;
    registerAlias(alias: AliasRegistration): void;
  };
}

/**
 * The latest model id per provider, for apps that want a sane default.
 *
 * The SDK never invents a model: an app that names no model gets `model: ''`
 * and the provider decides. Use this constant in `models` or `providerDefaults`
 * when you want the current generation. It is the ONE place to update the SDK's
 * idea of "latest" — no model id is hardcoded in the routing logic.
 *
 * `openai: 'gpt-6'` is the current general model; `gpt-6-astra` is the top tier.
 */
export const LATEST_MODELS: Readonly<Record<ProviderName, string>> = {
  nexus: '',
  local: '',
  mistral: 'mistral-medium-latest',
  openai: 'gpt-6',
  openrouter: '',
  deepseek: 'deepseek-chat',
  anthropic: 'claude-sonnet-latest',
};

export const LATEST_EMBEDDING_MODELS: Readonly<Partial<Record<ProviderName, string>>> = {
  mistral: 'mistral-embed',
  openai: 'text-embedding-3-large',
  openrouter: 'openai/text-embedding-3-large',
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
    mistralBaseUrl: env.MISTRAL_API_URL,
    openaiApiKey: env.OPENAI_API_KEY,
    openaiBaseUrl: env.OPENAI_BASE_URL,
    openrouterApiKey: env.OPENROUTER_API_KEY,
    openrouterBaseUrl: env.OPENROUTER_BASE_URL,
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
  if (f.openrouterApiKey) out.push('openrouter');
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

function providerOrderFor(
  model: string,
  capability: Capability,
  config: NexusInferenceConfig,
  localModels: readonly LocalModelRegistration[],
): ProviderName[] {
  // `auto` is a Nexus-side resolution: no env provider can serve it.
  if (isAutoModelId(model)) return nexusConfigured(config) ? ['nexus'] : [];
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
  providerDefaults: ProviderModelDefaults,
): string {
  if (capability === 'embeddings') {
    return providerDefaults[name] ?? LATEST_EMBEDDING_MODELS[name] ?? '';
  }
  return providerDefaults[name] ?? LATEST_MODELS[name] ?? '';
}

/**
 * Split the `models` config into its two accepted shapes.
 *
 * A capability key with an array is the new provider-agnostic preference rail;
 * a provider key with a string is the legacy per-provider default. Both may be
 * present, so an app can migrate one capability at a time.
 */
function splitModels(models?: ModelPreferences | ProviderModelDefaults): {
  capabilityModels: ModelPreferences;
  providerModels: ProviderModelDefaults;
} {
  const capabilityModels: ModelPreferences = {};
  const providerModels: ProviderModelDefaults = {};
  for (const [key, value] of Object.entries(models ?? {})) {
    if (Array.isArray(value)) {
      const capability = normalizeCapability(key);
      if (capability) capabilityModels[capability] = value as Array<string | ModelCandidate>;
    } else if (typeof value === 'string') {
      providerModels[key as ProviderName] = value;
    }
  }
  return { capabilityModels, providerModels };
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
  const notFound = error.status === 404;
  if (billToPresent && error.provider === 'nexus') {
    // Explicit opt-in: the platform pays for a user whose subscription failed.
    if (billing && config.billToBillingFailure === 'platform-fallback') return true;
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

function usageOf(data: unknown): UsageInfo | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const u = (data as { usage?: Record<string, unknown> }).usage;
  if (!u || typeof u !== 'object') return undefined;
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
  return {
    promptTokens: num(u.prompt_tokens ?? u.promptTokens),
    completionTokens: num(u.completion_tokens ?? u.completionTokens),
    totalTokens: num(u.total_tokens ?? u.totalTokens),
    costUsd: num(u.cost_usd ?? u.costUsd) ?? null,
  };
}

/**
 * Map a provider chat response to the OpenAI `chat.completion` shape.
 *
 * OpenAI-compatible providers already return it; Anthropic returns
 * `content: [{ type: 'text', text }]` and is folded here. The point is that a
 * consumer with `normalize: true` never branches on which provider served the
 * call — including when `auto` resolved to a different one than expected.
 */
function normalizeChatResult(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const d = data as Record<string, unknown>;
  if (Array.isArray(d.choices)) return data;
  const content = d.content;
  if (Array.isArray(content)) {
    const text = content
      .map((part) =>
        part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string'
          ? (part as { text: string }).text
          : '',
      )
      .join('');
    const usage = d.usage as { input_tokens?: number; output_tokens?: number } | undefined;
    return {
      id: (d.id as string) ?? null,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: (d.model as string) ?? null,
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: text },
          finish_reason: (d.stop_reason as string) ?? null,
        },
      ],
      ...(usage
        ? {
            usage: {
              prompt_tokens: usage.input_tokens ?? 0,
              completion_tokens: usage.output_tokens ?? 0,
              total_tokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
            },
          }
        : {}),
    };
  }
  return data;
}

/** Map a provider embeddings response to the OpenAI shape (already the case). */
function normalizeEmbeddingsResult(data: unknown): unknown {
  if (!data || typeof data !== 'object') return data;
  const d = data as Record<string, unknown>;
  if (Array.isArray(d.data)) return data;
  const embedding = d.embedding;
  if (Array.isArray(embedding)) {
    return {
      object: 'list',
      model: (d.model as string) ?? null,
      data: [{ object: 'embedding', index: 0, embedding }],
    };
  }
  return data;
}

function normalizeResult(capability: Capability, data: unknown): unknown {
  if (capability === 'embeddings') return normalizeEmbeddingsResult(data);
  if (capability === 'completion') return normalizeChatResult(data);
  return data;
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

function complianceHeaders(compliance?: ComplianceConfig): Record<string, string> {
  if (!compliance) return {};
  const headers: Record<string, string> = {};
  headers['x-anx-compliance'] = JSON.stringify({
    ...(compliance.countries?.length ? { countries: compliance.countries } : {}),
    ...(compliance.regionPacks?.length ? { regionPacks: compliance.regionPacks } : {}),
    ...(compliance.compliances?.length ? { compliances: compliance.compliances } : {}),
    ...(compliance.hosting?.length ? { hosting: compliance.hosting } : {}),
    ...(compliance.sla ? { sla: compliance.sla } : {}),
    ...(compliance.confidentialComputing
      ? { confidentialComputing: compliance.confidentialComputing }
      : {}),
  });
  headers['x-anx-compliance-mode'] = compliance.enforcement ?? 'preferred';
  return headers;
}

/**
 * Per-request model-parameter filters for `auto` resolution.
 *
 * Merged with the instance-level `nexus.filters` so a caller's `dimensions` /
 * `minContextWindow` / `quantization` / `greenEnergy` narrow the auto pick.
 */
function filtersHeader(req: ChatRequest | EmbeddingsRequest): Record<string, string> {
  const filters: Record<string, unknown> = {};
  if (req.minContextWindow != null) filters.minContextWindow = req.minContextWindow;
  if ('dimensions' in req && req.dimensions != null) {
    filters.embeddingDimensions = req.dimensions;
  }
  if (req.quantization?.length) filters.quantization = req.quantization;
  if (req.greenEnergy === true) filters.greenEnergy = true;
  if (req.e2eOnly === true) filters.e2eOnly = true;
  if (req.compliance?.confidentialComputing) {
    filters.confidentialComputing = req.compliance.confidentialComputing;
  }
  return Object.keys(filters).length ? { 'x-anx-filters': JSON.stringify(filters) } : {};
}

function mergeFilterHeaders(
  base: Record<string, string>,
  req: ChatRequest | EmbeddingsRequest,
): Record<string, string> {
  const perRequest = filtersHeader(req);
  const baseFilters = base['x-anx-filters'];
  const requestFilters = perRequest['x-anx-filters'];
  if (!baseFilters || !requestFilters) return { ...base, ...perRequest };
  try {
    const merged = { ...JSON.parse(baseFilters), ...JSON.parse(requestFilters) };
    return { ...base, ...perRequest, 'x-anx-filters': JSON.stringify(merged) };
  } catch {
    return { ...base, ...perRequest };
  }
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
    chat: (req: ChatRequest, model: string, fetchImpl: typeof fetch, params?: Record<string, unknown>) =>
      postJson(fetchImpl, provider, `${base}/chat/completions`, headers, {
        model,
        messages: req.messages,
        ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
        ...(req.maxTokens !== undefined ? { max_tokens: req.maxTokens } : {}),
        ...(req.reasoningEffort ? { reasoning_effort: req.reasoningEffort } : {}),
        ...(params ?? {}),
      }, req.signal),
    embeddings: (req: EmbeddingsRequest, model: string, fetchImpl: typeof fetch, params?: Record<string, unknown>) =>
      postJson(fetchImpl, provider, `${base}/embeddings`, headers, {
        model,
        input: req.input,
        ...(req.dimensions !== undefined ? { dimensions: req.dimensions } : {}),
        ...(params ?? {}),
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

interface Candidate {
  model: string;
  parameters?: Record<string, unknown>;
  compliance?: ComplianceConfig;
}

function billToToFunding(billTo: BillTo): Record<string, unknown> {
  if ('subscriptionId' in billTo) return { subscriptionIds: [billTo.subscriptionId] };
  if ('subscriptionIds' in billTo) return { subscriptionIds: billTo.subscriptionIds };
  if ('userId' in billTo || 'orgId' in billTo || 'assetId' in billTo) {
    return {
      subject: {
        ...(billTo.userId ? { userId: billTo.userId } : {}),
        ...(billTo.orgId ? { orgId: billTo.orgId } : {}),
        ...(billTo.assetId ? { assetId: billTo.assetId } : {}),
      },
    };
  }
  return {};
}

export function createInference(input: NexusInferenceConfig = {}): InferenceClient {
  const config = resolveConfig(input);
  const resolvedFetch = config.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!resolvedFetch) throw new Error('@nexus/inference-core: no fetch implementation available');
  const fetchImpl: typeof fetch = resolvedFetch;

  const localModels: LocalModelRegistration[] = [...(config.localModels ?? [])];
  // `models` is the capability-keyed preference rail. A legacy per-provider
  // string value is tolerated at runtime and folded into `providerDefaults`.
  const { capabilityModels, providerModels } = splitModels(config.models);
  const providerDefaults: ProviderModelDefaults = {
    ...providerModels,
    ...(config.providerDefaults ?? {}),
  };
  const preferences: ModelPreferences = { ...capabilityModels, ...(config.preferences ?? {}) };
  const profiles: ProfileMap = {};
  for (const [capability, map] of Object.entries(config.profiles ?? {})) {
    profiles[capability as Capability] = { ...(map as Record<string, ProfileRegistration>) };
  }
  const aliases = new Map<string, AliasRegistration>(
    (config.aliases ?? []).map((a) => [a.id, a]),
  );
  const listeners = new Map<string, Set<(event: InferenceEvent) => void>>();
  let lastProvider: ProviderName | null = null;

  // Circuit breaker for Nexus.
  const breaker = {
    failures: 0,
    openUntil: 0,
    threshold: config.circuitBreaker?.failureThreshold ?? 3,
    cooldownMs: config.circuitBreaker?.cooldownMs ?? 30_000,
  };

  function emit(event: InferenceEvent): void {
    config.onEvent?.(event);
    const typed = listeners.get(event.type);
    if (typed) for (const handler of typed) handler(event);
    const all = listeners.get('*');
    if (all) for (const handler of all) handler(event);
  }

  function nexusAvailable(): boolean {
    if (!nexusConfigured(config)) return false;
    if (breaker.openUntil && Date.now() < breaker.openUntil) return false;
    return true;
  }

  function recordNexusFailure(): void {
    breaker.failures += 1;
    if (breaker.failures >= breaker.threshold) {
      breaker.openUntil = Date.now() + breaker.cooldownMs;
      breaker.failures = 0;
    }
  }

  function recordNexusSuccess(): void {
    breaker.failures = 0;
    breaker.openUntil = 0;
  }

  /** Ordered candidates for a request (inline list > profile > alias > model). */
  function candidatesFor(
    capability: Capability,
    req: { model?: string; profile?: string; models?: Array<string | ModelCandidate>; auto?: boolean },
  ): Candidate[] {
    const base = resolveCandidates(capability, req);
    return withAutoCandidate(base, req.auto);
  }

  /** The caller's own chain, before the `auto` sentinel is appended. */
  function resolveCandidates(
    capability: Capability,
    req: { model?: string; profile?: string; models?: Array<string | ModelCandidate> },
  ): Candidate[] {
    if (req.models?.length) return req.models.map(normalizeCandidate);
    if (req.profile) {
      const profile = profiles[capability]?.[req.profile];
      if (profile) {
        return profile.models.map((entry) => {
          const candidate = normalizeCandidate(entry);
          return {
            model: candidate.model,
            parameters: { ...(profile.parameters ?? {}), ...(candidate.parameters ?? {}) },
            compliance: candidate.compliance ?? profile.compliance,
          };
        });
      }
      const alias = aliases.get(req.profile);
      if (alias) return [{ model: alias.target }];
    }
    if (req.model) return [{ model: req.model }];
    // No explicit model: the app's global preference list is the default chain.
    const preferred = preferences[capability];
    if (preferred?.length) return preferred.map(normalizeCandidate);
    return [{ model: '' }];
  }

  /**
   * The app's global preference list for a capability, as candidates.
   *
   * This is how `auto` resolves locally: when Nexus cannot resolve it, the SDK
   * walks this list through the normal local → Nexus → env order. A local
   * sidecar id in the list is matched by `localFor`, so it is tried first.
   */
  function localAutoCandidates(capability: Capability): Candidate[] {
    const list = preferences[capability];
    if (!list?.length) return [];
    return list.map(normalizeCandidate);
  }

  /**
   * Append the `auto` sentinel unless the caller disabled it or the chain
   * already names it. `auto` is the last resort: the SDK has already tried
   * every listed model by the time it is reached.
   */
  function withAutoCandidate(candidates: Candidate[], requestAuto?: boolean): Candidate[] {
    const enabled = requestAuto ?? config.auto ?? true;
    if (!enabled) return candidates;
    if (candidates.some((c) => isAutoModelId(c.model))) return candidates;
    return [...candidates, { model: AUTO_MODEL_ID }];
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
          model: model || providerDefault('nexus', capability, providerDefaults),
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
          baseUrl: trimBase(f.mistralBaseUrl ?? 'https://api.mistral.ai/v1'),
          apiKey: f.mistralApiKey ?? '',
          headers: {},
          model: model || providerDefault('mistral', capability, providerDefaults),
        };
      case 'openai':
        return {
          baseUrl: trimBase(f.openaiBaseUrl ?? 'https://api.openai.com/v1'),
          apiKey: f.openaiApiKey ?? '',
          headers: {},
          model: model || providerDefault('openai', capability, providerDefaults),
        };
      case 'openrouter':
        return {
          baseUrl: trimBase(f.openrouterBaseUrl ?? 'https://openrouter.ai/api/v1'),
          apiKey: f.openrouterApiKey ?? '',
          headers: {},
          model: model || providerDefault('openrouter', capability, providerDefaults),
        };
      case 'deepseek':
        return {
          baseUrl: trimBase(f.deepseekBaseUrl ?? 'https://api.deepseek.com/v1'),
          apiKey: f.deepseekApiKey ?? '',
          headers: {},
          model: model || providerDefault('deepseek', capability, providerDefaults),
        };
      case 'anthropic':
        return {
          baseUrl: trimBase(f.anthropicBaseUrl ?? 'https://api.anthropic.com/v1'),
          apiKey: f.anthropicApiKey ?? '',
          headers: {},
          model: model || providerDefault('anthropic', capability, providerDefaults),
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
    params?: Record<string, unknown>,
  ): Promise<unknown> {
    const ep = endpointFor(name, model, capability);
    if (!ep) throw new InferenceError(`Provider ${name} is not configured`, { provider: name });
    if (name === 'anthropic') {
      if (capability !== 'completion') {
        throw new InferenceError('Anthropic does not serve this capability', { provider: name });
      }
      return anthropicChat(ep.baseUrl, ep.apiKey, req as ChatRequest, ep.model, fetchImpl);
    }
    // Only Nexus understands the compliance headers; env providers ignore them.
    const headers =
      name === 'nexus'
        ? { ...mergeFilterHeaders(ep.headers, req), ...complianceHeaders(req.compliance) }
        : ep.headers;
    // Edge-hosted models go through the sealed E2E endpoint; a non-edge model
    // returns null here and falls through to the normal endpoint.
    if (name === 'nexus' && capability === 'completion') {
      const e2e = await callNexusE2E(
        ep.baseUrl,
        ep.apiKey,
        ep.model,
        {
          messages: (req as ChatRequest).messages,
          ...((req as ChatRequest).temperature !== undefined
            ? { temperature: (req as ChatRequest).temperature }
            : {}),
          ...((req as ChatRequest).maxTokens !== undefined
            ? { max_tokens: (req as ChatRequest).maxTokens }
            : {}),
          ...((req as ChatRequest).reasoningEffort
            ? { reasoning_effort: (req as ChatRequest).reasoningEffort }
            : {}),
          ...(params ?? {}),
        },
        fetchImpl,
        {
          requireE2E:
            (req as ChatRequest).e2eOnly === true ||
            (req as ChatRequest).compliance?.confidentialComputing?.network === true,
        },
      );
      if (e2e) return e2e;
    }
    if (name === 'nexus' && capability === 'embeddings') {
      const emb = req as EmbeddingsRequest;
      const e2e = await callNexusE2E(
        ep.baseUrl,
        ep.apiKey,
        ep.model,
        {
          input: emb.input,
          ...(emb.dimensions !== undefined ? { dimensions: emb.dimensions } : {}),
          ...(params ?? {}),
        },
        fetchImpl,
        {
          requireE2E:
            emb.e2eOnly === true || emb.compliance?.confidentialComputing?.network === true,
          endpoint: 'embeddings',
        },
      );
      if (e2e) return e2e;
    }
    const adapter = openAiCompatible(name, ep.baseUrl, ep.apiKey, headers);
    if (capability === 'embeddings') {
      return adapter.embeddings(req as EmbeddingsRequest, ep.model, fetchImpl, params);
    }
    return adapter.chat(req as ChatRequest, ep.model, fetchImpl, params);
  }

  async function run<T>(
    capability: Capability,
    req: ChatRequest | EmbeddingsRequest,
    candidates: Candidate[],
  ): Promise<T> {
    const billToPresent = !!req.billTo;
    let lastError: InferenceError | null = null;
    let attempted = false;
    let autoSkipped = false;
    /** Models already tried, so a local `auto` does not repeat a failed candidate. */
    const attemptedModels = new Set<string>();

    /** Try one candidate through its provider order; `null` when none served. */
    const attempt = async (candidate: Candidate): Promise<T | null> => {
      const order = providerOrderFor(candidate.model, capability, config, localModels);
      for (const name of order) {
        if (name === 'nexus' && !nexusAvailable()) continue;
        attempted = true;
        attemptedModels.add(candidate.model);
        const started = Date.now();
        emit({ type: 'request', provider: name, model: candidate.model, capability, ...(req.billTo ? { billTo: req.billTo } : {}) });
        try {
          const result = await callProvider(name, capability, req, candidate.model, candidate.parameters);
          if (name === 'nexus') recordNexusSuccess();
          lastProvider = name;
          const usage = usageOf(result);
          emit({
            type: 'response',
            provider: name,
            model: candidate.model,
            capability,
            latencyMs: Date.now() - started,
            ...(usage ? { usage } : {}),
            ...(req.billTo ? { billTo: req.billTo } : {}),
          });
          if (usage) emit({ type: 'usage', provider: name, model: candidate.model, usage, ...(req.billTo ? { billTo: req.billTo } : {}) });
          return (config.normalize ? normalizeResult(capability, result) : result) as T;
        } catch (err) {
          const error =
            err instanceof InferenceError
              ? err
              : new InferenceError(String(err), { provider: name, cause: err });
          if (name === 'nexus' && (error.status == null || error.status >= 500)) recordNexusFailure();
          lastError = error;
          emit({ type: 'error', provider: name, model: candidate.model, capability, error, ...(req.billTo ? { billTo: req.billTo } : {}) });
          const billing = error.status === 401 || error.status === 402 || error.status === 403;
          const platformFallback =
            billToPresent &&
            name === 'nexus' &&
            billing &&
            config.billToBillingFailure === 'platform-fallback';
          if (platformFallback && req.billTo) {
            const platformProvider = order[order.indexOf(name) + 1] ?? name;
            const event: BillingFallbackEvent = {
              billTo: req.billTo,
              model: candidate.model,
              capability,
              error,
              platformProvider,
            };
            emit({ type: 'billing-fallback', ...event });
            config.onBillingFallback?.(event);
            req.onBillingFallback?.(event);
          }
          if (!shouldFallback(error, config, billToPresent)) {
            // `auto` that Nexus could not resolve is the one error the SDK is
            // meant to recover from locally; everything else is terminal.
            if (isAutoModelId(candidate.model) && error.code === 'auto_model_unresolved') {
              return null;
            }
            throw error;
          }
          const next = order[order.indexOf(name) + 1];
          if (next) emit({ type: 'fallback', from: name, to: next, reason: error.code ?? String(error.status ?? 'network'), error });
        }
      }
      return null;
    };

    for (const candidate of candidates) {
      if (isAutoModelId(candidate.model)) {
        // 1. Nexus resolves it server-side from the caller's own policy.
        if (nexusConfigured(config) && nexusAvailable()) {
          const resolved = await attempt(candidate);
          if (resolved !== null) return resolved;
          // A terminal error (e.g. a user's billing failure on a `billTo` call)
          // must not be papered over by a local fallback. `auto_model_unresolved`
          // is the one error the SDK is meant to recover from locally.
          const terminal = lastError as InferenceError | null;
          if (
            terminal &&
            !shouldFallback(terminal, config, billToPresent) &&
            terminal.code !== 'auto_model_unresolved'
          ) {
            throw terminal;
          }
        }
        // 2. Local resolution from the app's global preference list, skipping
        // models the caller's own chain already tried.
        const local = localAutoCandidates(capability).filter(
          (sub) => !attemptedModels.has(sub.model),
        );
        if (local.length === 0) {
          if (nexusConfigured(config)) autoSkipped = true;
          continue;
        }
        for (const sub of local) {
          const resolved = await attempt(sub);
          if (resolved !== null) return resolved;
        }
        continue;
      }
      const resolved = await attempt(candidate);
      if (resolved !== null) return resolved;
    }

    if (!attempted) {
      if (autoSkipped) {
        throw new Error(
          '@nexus/inference-core: `auto` needs Nexus or a `preferences` list (set NEXUS_AI_* or preferences)',
        );
      }
      throw new Error(
        '@nexus/inference-core: no provider configured (set NEXUS_AI_* or a local provider key)',
      );
    }
    throw lastError ?? new Error('@nexus/inference-core: no provider could serve the request');
  }

  function normalizeCandidate(entry: string | ModelCandidate): Candidate {
    if (typeof entry === 'string') return { model: entry };
    return {
      model: entry.model,
      ...(entry.parameters ? { parameters: entry.parameters } : {}),
      ...(entry.compliance
        ? { compliance: { ...entry.compliance, ...(entry.enforcement ? { enforcement: entry.enforcement } : {}) } }
        : entry.enforcement
          ? { compliance: { enforcement: entry.enforcement } }
          : {}),
    };
  }

  function withTimeout<T>(
    promise: Promise<T>,
    ms: number | undefined,
    onTimeout: ((error: InferenceError) => void) | undefined,
  ): Promise<T> {
    if (!ms) return promise;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        const error = new InferenceError(`Timed out after ${ms}ms`, { provider: 'nexus', code: 'TIMEOUT' });
        onTimeout?.(error);
        reject(error);
      }, ms);
    });
    return Promise.race([promise, timeout]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  }

  function chatBuilder(): ChatBuilder {
    const state: ChatRequest = { messages: [] };
    let timeoutMs: number | undefined;
    let onTimeout: ((error: InferenceError) => void) | undefined;
    let onUsage: ((usage: UsageInfo) => void) | undefined;
    const builder: ChatBuilder = {
      model(id) { state.model = id; return builder; },
      profile(id) { state.profile = id; return builder; },
      models(list) { state.models = list; return builder; },
      messages(messages) { state.messages = messages; return builder; },
      system(text) { state.messages.push({ role: 'system', content: text }); return builder; },
      user(text) { state.messages.push({ role: 'user', content: text }); return builder; },
      temperature(value) { state.temperature = value; return builder; },
      maxTokens(value) { state.maxTokens = value; return builder; },
      parameters(params) { state.parameters = { ...(state.parameters ?? {}), ...params }; return builder; },
      billTo(target) { state.billTo = target; return builder; },
      compliance(cfg) { state.compliance = cfg; return builder; },
      auto(enabled) { state.auto = enabled; return builder; },
      timeout(ms) { timeoutMs = ms; return builder; },
      signal(signal) { state.signal = signal; return builder; },
      onError() { return builder; },
      onTimeout(handler) { onTimeout = handler; return builder; },
      onUsage(handler) { onUsage = handler; return builder; },
      onBillingFallback(handler) { state.onBillingFallback = handler; return builder; },
      run() {
        const candidates = candidatesFor('completion', state);
        const merged = { ...state, ...(state.parameters ? { parameters: state.parameters } : {}) };
        const promise = run('completion', merged, candidates);
        const usageHandler = onUsage;
        if (usageHandler) {
          const set = listeners.get('usage') ?? new Set();
          const handler = (event: InferenceEvent) => {
            if (event.type === 'usage') usageHandler(event.usage);
          };
          set.add(handler);
          listeners.set('usage', set);
          promise.finally(() => set.delete(handler));
        }
        return withTimeout(promise, timeoutMs, onTimeout);
      },
    };
    return builder;
  }

  function embeddingsBuilder(): EmbeddingsBuilder {
    const state: EmbeddingsRequest = { input: [] };
    let timeoutMs: number | undefined;
    let onTimeout: ((error: InferenceError) => void) | undefined;
    let onUsage: ((usage: UsageInfo) => void) | undefined;
    const builder: EmbeddingsBuilder = {
      model(id) { state.model = id; return builder; },
      profile(id) { state.profile = id; return builder; },
      models(list) { state.models = list; return builder; },
      input(value) { state.input = value; return builder; },
      dimensions(value) { state.dimensions = value; return builder; },
      parameters(params) { state.parameters = { ...(state.parameters ?? {}), ...params }; return builder; },
      billTo(target) { state.billTo = target; return builder; },
      compliance(cfg) { state.compliance = cfg; return builder; },
      auto(enabled) { state.auto = enabled; return builder; },
      timeout(ms) { timeoutMs = ms; return builder; },
      signal(signal) { state.signal = signal; return builder; },
      onError() { return builder; },
      onTimeout(handler) { onTimeout = handler; return builder; },
      onUsage(handler) { onUsage = handler; return builder; },
      onBillingFallback(handler) { state.onBillingFallback = handler; return builder; },
      run() {
        const candidates = candidatesFor('embeddings', state);
        const promise = run('embeddings', state, candidates);
        const usageHandler = onUsage;
        if (usageHandler) {
          const set = listeners.get('usage') ?? new Set();
          const handler = (event: InferenceEvent) => {
            if (event.type === 'usage') usageHandler(event.usage);
          };
          set.add(handler);
          listeners.set('usage', set);
          promise.finally(() => set.delete(handler));
        }
        return withTimeout(promise, timeoutMs, onTimeout);
      },
    };
    return builder;
  }

  function chat(req: ChatRequest): Promise<unknown>;
  function chat(): ChatBuilder;
  function chat(req?: ChatRequest): Promise<unknown> | ChatBuilder {
    if (!req) return chatBuilder();
    return run('completion', req, candidatesFor('completion', req));
  }

  function embeddings(req: EmbeddingsRequest): Promise<unknown>;
  function embeddings(): EmbeddingsBuilder;
  function embeddings(req?: EmbeddingsRequest): Promise<unknown> | EmbeddingsBuilder {
    if (!req) return embeddingsBuilder();
    return run('embeddings', req, candidatesFor('embeddings', req));
  }

  async function webSearchImpl(req: WebSearchRequest): Promise<WebSearchResult> {
    const sender = config.client;
    if (!sender) throw new Error('@nexus/inference-core: webSearch requires a command client');
    const res = await sender.send<WebSearchResult>('anx.ai-agents.web-search', {
      query: req.query,
      ...(req.provider ? { provider: req.provider } : {}),
      ...(req.numResults !== undefined ? { numResults: req.numResults } : {}),
      ...(req.intensity ? { intensity: req.intensity } : {}),
      ...(req.recency ? { recency: req.recency } : {}),
      ...(req.domains ? { domains: req.domains } : {}),
      ...(req.billTo ? { funding: billToToFunding(req.billTo) } : {}),
    });
    if (!res.ok) {
      throw new InferenceError(res.error?.message ?? 'web search failed', {
        provider: 'nexus',
        ...(res.error?.code ? { code: res.error.code } : {}),
      });
    }
    return (res.data ?? { results: [], providersUsed: [] }) as WebSearchResult;
  }

  async function webFetchImpl(req: WebFetchRequest): Promise<WebFetchResult> {
    const sender = config.client;
    if (!sender) throw new Error('@nexus/inference-core: webFetch requires a command client');
    const res = await sender.send<WebFetchResult>('anx.ai-agents.web-search.fetch', {
      url: req.url,
      ...(req.searchSessionId ? { searchSessionId: req.searchSessionId } : {}),
      ...(req.billTo ? { funding: billToToFunding(req.billTo) } : {}),
    });
    if (!res.ok) {
      throw new InferenceError(res.error?.message ?? 'web fetch failed', {
        provider: 'nexus',
        ...(res.error?.code ? { code: res.error.code } : {}),
      });
    }
    return (res.data ?? { url: req.url }) as WebFetchResult;
  }

  async function researchImpl(req: ResearchRequest): Promise<ResearchResult> {
    const search = await webSearchImpl(req);
    const context = search.results
      .map((r) => `- ${r.title}: ${r.snippet} (${r.link})`)
      .join('\n');
    const answer = await run(
      'completion',
      {
        ...(req.model ? { model: req.model } : {}),
        ...(req.profile ? { profile: req.profile } : {}),
        messages: [
          { role: 'system', content: 'Answer using the web results below. Cite the links.' },
          { role: 'user', content: `Question: ${req.query}\n\nWeb results:\n${context}` },
        ],
        ...(req.billTo ? { billTo: req.billTo } : {}),
        ...(req.compliance ? { compliance: req.compliance } : {}),
      },
      candidatesFor('completion', { model: req.model, profile: req.profile }),
    );
    return { search, answer };
  }

  const client: InferenceClient = {
    get lastProvider() {
      return lastProvider;
    },
    get circuit() {
      return breaker.openUntil && Date.now() < breaker.openUntil
        ? { state: 'open' as const, retryAt: breaker.openUntil }
        : { state: 'closed' as const };
    },
    chat,
    embeddings,
    async resolveEndpoint(req: ResolveEndpointRequest): Promise<ResolvedEndpoint> {
      const candidates = candidatesFor(req.capability, req);
      let model = candidates[0]?.model ?? '';
      // `auto` resolves to Nexus when it is configured; otherwise to the first
      // entry of the app's global preference list.
      if (isAutoModelId(model) && !nexusConfigured(config)) {
        model = localAutoCandidates(req.capability)[0]?.model ?? '';
      }
      const order = req.billTo && nexusConfigured(config)
        ? (['nexus', ...providerOrderFor(model, req.capability, config, localModels)] as ProviderName[])
        : providerOrderFor(model, req.capability, config, localModels);
      const name = order[0];
      if (!name) {
        throw new Error(
          isAutoModelId(model)
            ? '@nexus/inference-core: `auto` needs Nexus or a `preferences` list (set NEXUS_AI_* or preferences)'
            : '@nexus/inference-core: no provider configured',
        );
      }
      const ep = endpointFor(name, model, req.capability);
      if (!ep) throw new Error(`@nexus/inference-core: provider ${name} is not configured`);
      const headers = { ...ep.headers };
      if (req.billTo) headers['x-anx-bill-to'] = JSON.stringify(req.billTo);
      return { provider: name, baseUrl: ep.baseUrl, apiKey: ep.apiKey, headers, model: ep.model };
    },
    webSearch: webSearchImpl,
    webFetch: webFetchImpl,
    research: researchImpl,
    on(type, handler) {
      const set = listeners.get(type) ?? new Set();
      set.add(handler as (event: InferenceEvent) => void);
      listeners.set(type, set);
      return () => {
        set.delete(handler as (event: InferenceEvent) => void);
      };
    },
    onEvent(handler) {
      const set = listeners.get('*') ?? new Set();
      set.add(handler);
      listeners.set('*', set);
      return () => {
        set.delete(handler);
      };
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
      registerProfile(capability: Capability, id: string, profile: ProfileRegistration): void {
        const key = normalizeCapability(String(capability)) ?? capability;
        profiles[key] = { ...(profiles[key] ?? {}), [id]: profile };
      },
      listProfiles(): ProfileMap {
        return profiles;
      },
      registerAlias(alias: AliasRegistration): void {
        aliases.set(alias.id, alias);
      },
    },
  };

  return client;
}

/** Backwards-compatible alias for {@link createInference}. */
export const createInferenceClient = createInference;
