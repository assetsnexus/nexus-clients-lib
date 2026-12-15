import { applySdkHeaders, type SdkAppInfo } from './client-headers.js';
import { mapDataAccessApprovalError } from './data-access.js';
import { mapPermissionElevationError } from './permission-elevation.js';
import { DiscoveryNamespace } from './discovery/namespace.js';
import { mapHttpStatusToCode, NexusError } from './errors/nexus-error.js';
import { GrantNamespace } from './grant/namespace.js';
import { HealthPinger } from './health/health-pinger.js';
import type { AnxNodeHealthV1, DeprecationNotice } from './health/types.js';
import { IDEMPOTENCY_HEADER } from './idempotency.js';
import { LongRunningNamespace } from './long-running/namespace.js';
import { OrgAdminNamespace } from './org-admin/namespace.js';
import { PrivacyRequestsNamespace } from './privacy/namespace.js';
import { PermissionsNamespace } from './permissions/namespace.js';
import type { RegionRoutes } from './regions/region-routes.js';
import { SubscriptionsNamespace } from './subscriptions/namespace.js';
import { SubjectNamespace } from './subject/namespace.js';
import type { IdentityContext, TokenProvider } from './token-provider.js';
import { classifyCommandRequest } from './transports/command-classify.js';
import { fromUtf8, utf8 } from './crypto/encoding.js';
import { deriveAad, openSealed, sealSealed } from './crypto/sealed.js';
import { createCryptoKeyDirectory } from './crypto/key-directory.js';
import { CryptoError, type CryptoClientOptions, type CryptoKeyResolver } from './crypto/types.js';
import { RoutedTransport } from './transports/routed-transport.js';
import {
  type CommandResponse,
  type IdentityScope,
  type RateLimitInfo,
  type SendOptions,
  type SendResult,
  isLikelyReadCommand,
} from './types.js';
import {
  type Logger,
  createIdempotencyKey,
  createRequestId,
  noopLogger,
  redactForLog,
} from './utils.js';
import {
  computeRetryDelaysMs,
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_RETRY_WINDOW_MS,
  sleepMs as connectivitySleep,
} from './connectivity/retry-schedule.js';

export type Transport = {
  request(input: {
    method: string;
    path: string;
    headers: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    /** Read hint for failover classification (reads carry no idempotency key). */
    isRead?: boolean;
  }): Promise<{
    status: number;
    headers: Headers;
    text: string;
  }>;
};

export type NexusClientHealthOptions = {
  /** Reset after every successful request. Default 5 minutes. */
  idleIntervalMs?: number;
  onReport?: (health: AnxNodeHealthV1) => void;
  onDeprecation?: (notice: DeprecationNotice) => void;
};

type NexusClientCoreOptions = {
  tokenProvider?: TokenProvider;
  identity?: IdentityContext | (() => IdentityContext | null);
  fetchImpl?: typeof fetch;
  transport?: Transport;
  logger?: Logger;
  defaultTimeoutMs?: number;
  maxRetries?: number;
  docsBaseUrl?: string;
  /** Sent as `X-Anx-App: <name>/<version>` when both tokens match `[A-Za-z0-9._-]{1,64}`. */
  app?: SdkAppInfo;
  /** Opt-in idle `GET /health` on the current primary. */
  health?: NexusClientHealthOptions;
  /**
   * Region origins. When set and `transport` is omitted, the client builds a
   * {@link RoutedTransport}. `baseUrl` is then optional.
   */
  routes?: RegionRoutes;
  /** Caller's home region origin. Not used as a failover target unless it is also in `routes`. */
  homeBaseUrl?: string;
  /**
   * Default org context. `withContext({ orgId })` sets this and every command
   * carries `metadata.routing.targetOrgId` so the region forwards it to the
   * node that hosts the org.
   */
  context?: { orgId?: string; nodeSlug?: string };
  /**
   * Opt-in command-payload encryption. When set, `send` seals the payload to the
   * recipient resolved by `crypto.resolver` and unseals the response. A per-call
   * `send(..., { crypto: true })` overrides `enabled`.
   */
  crypto?: CryptoClientOptions;
};

/** `baseUrl` is required unless `routes.routes` is non-empty. */
export type NexusClientOptions = NexusClientCoreOptions &
  ({ baseUrl: string } | { baseUrl?: string; routes: RegionRoutes });

function parseRateLimit(headers: Headers): RateLimitInfo | undefined {
  const limit = headers.get('x-nexus-ratelimit-limit');
  const remaining = headers.get('x-nexus-ratelimit-remaining');
  const reset = headers.get('x-nexus-ratelimit-reset');
  const retryAfter = headers.get('retry-after');
  if (!limit && !remaining && !reset && !retryAfter) return undefined;
  return {
    limit: limit ? Number(limit) : undefined,
    remaining: remaining ? Number(remaining) : undefined,
    reset: reset ? Number(reset) : undefined,
    retryAfterSeconds: retryAfter ? Number(retryAfter) : undefined,
  };
}

async function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  try {
    await connectivitySleep(ms, signal);
  } catch {
    throw new NexusError('TIMEOUT', 'Aborted');
  }
}

export class NexusClient {
  readonly grant: GrantNamespace;
  readonly subscriptions: SubscriptionsNamespace;
  readonly discovery: DiscoveryNamespace;
  readonly longRunning: LongRunningNamespace;
  readonly subject: SubjectNamespace;
  readonly permissions: PermissionsNamespace;
  readonly orgAdmin: OrgAdminNamespace;
  readonly privacyRequests: PrivacyRequestsNamespace;

  private readonly baseUrl: string;
  private readonly homeBaseUrl?: string;
  private readonly configuredRoutes?: RegionRoutes;
  private readonly tokenProvider?: TokenProvider;
  private readonly identity?: IdentityContext | (() => IdentityContext | null);
  private readonly fetchImpl: typeof fetch;
  private readonly transport?: Transport;
  private readonly ownedTransport?: RoutedTransport;
  private readonly app?: SdkAppInfo;
  private readonly healthPinger?: HealthPinger;
  private readonly logger: Logger;
  private readonly defaultTimeoutMs: number;
  private readonly maxRetries: number;
  private readonly docsBaseUrl?: string;
  private circuitOpenUntil = 0;
  private consecutiveFailures = 0;
  private readonly opts: NexusClientOptions;
  private readonly context?: { orgId?: string; nodeSlug?: string };
  private readonly crypto?: CryptoClientOptions;
  private readonly cryptoResolver?: CryptoKeyResolver & {
    invalidate?: (keyId: string) => void;
  };
  /** Set once the identity's public key has been published this session. */
  private cryptoPublished = false;

  constructor(opts: NexusClientOptions) {
    const baseUrl = opts.baseUrl?.replace(/\/$/, '') ?? '';
    const routeCount = opts.routes?.routes.length ?? 0;
    if (!baseUrl && routeCount === 0) {
      throw new NexusError('TRANSPORT_ERROR', 'NexusClient requires baseUrl or routes');
    }
    this.baseUrl = baseUrl;
    this.homeBaseUrl = opts.homeBaseUrl?.replace(/\/$/, '');
    this.configuredRoutes = opts.routes;
    this.opts = opts;
    this.context = opts.context;
    this.crypto = opts.crypto;
    if (opts.crypto) {
      this.cryptoResolver =
        opts.crypto.resolver ??
        createCryptoKeyDirectory({
          // The key lookup itself must stay plaintext (no recursion).
          send: (command, payload) => this.send(command, payload, { crypto: false }),
          recipientKeyId: opts.crypto.recipientKeyId ?? opts.routes?.publicKeyId,
          trustStore: opts.crypto.trustStore,
        });
    }
    this.tokenProvider = opts.tokenProvider;
    this.identity = opts.identity;
    this.fetchImpl = opts.fetchImpl || fetch;
    this.logger = opts.logger || noopLogger;
    this.app = opts.app;
    this.defaultTimeoutMs = opts.defaultTimeoutMs ?? 30_000;
    // maxRetries = extra attempts after the first → total attempts = maxRetries + 1 (default 3).
    this.maxRetries = opts.maxRetries ?? DEFAULT_MAX_ATTEMPTS - 1;
    this.docsBaseUrl = opts.docsBaseUrl;
    if (!opts.transport && opts.routes && routeCount > 0) {
      this.ownedTransport = new RoutedTransport({
        routes: opts.routes,
        fetchImpl: this.fetchImpl,
        logger: this.logger,
        classify: classifyCommandRequest,
      });
      this.transport = this.ownedTransport;
    } else {
      this.transport = opts.transport;
    }
    if (opts.health) {
      const health = opts.health;
      this.healthPinger = new HealthPinger({
        getBaseUrl: () => this.getBaseUrl(),
        idleIntervalMs: health.idleIntervalMs,
        onReport: health.onReport,
        onDeprecation: health.onDeprecation,
        logger: this.logger,
        fetchImpl: this.fetchImpl,
        getHeaders: () => this.healthHeaders(),
      });
      this.healthPinger.start();
    }
    this.grant = new GrantNamespace(this);
    this.subscriptions = new SubscriptionsNamespace(this);
    this.discovery = new DiscoveryNamespace(this);
    this.longRunning = new LongRunningNamespace(this);
    this.subject = new SubjectNamespace(this);
    this.permissions = new PermissionsNamespace(this);
    this.orgAdmin = new OrgAdminNamespace(this);
    this.privacyRequests = new PrivacyRequestsNamespace(this);
  }

  /**
   * Return a client scoped to an org (a Sphere or any org). Every command then
   * carries `identity.orgId` and `metadata.routing.targetOrgId`, so the region
   * forwards it to the node that hosts the org. The base client is unchanged.
   */
  withContext(context: { orgId?: string; nodeSlug?: string }): NexusClient {
    return new NexusClient({
      ...this.opts,
      context: { ...(this.context || {}), ...context },
    });
  }

  /** Current primary origin, without a trailing slash. */
  getBaseUrl(): string {
    const routed = this.ownedTransport?.getPrimaryOrigin().replace(/\/$/, '');
    if (routed) return routed;
    if (this.baseUrl) return this.baseUrl;
    const fallback = [...(this.configuredRoutes?.routes ?? [])].sort((a, b) => a.priority - b.priority)[0];
    return fallback?.url.replace(/\/$/, '') ?? '';
  }

  getHomeBaseUrl(): string | undefined {
    return this.homeBaseUrl;
  }

  /** Stop the health pinger and owned route probes. */
  dispose(): void {
    this.healthPinger?.stop();
    this.ownedTransport?.stop();
  }

  async getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = await this.tokenProvider?.getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const { status, text, headers: responseHeaders } = await this.rawRequest({
      method: 'GET',
      path,
      headers,
      signal,
    });
    this.observeResponse(responseHeaders, undefined, status < 400);
    if (status >= 400) {
      throw new NexusError(mapHttpStatusToCode(status), `GET ${path} failed: ${status}`, {
        docsBaseUrl: this.docsBaseUrl,
        meta: { body: text.slice(0, 500) },
      });
    }
    return JSON.parse(text) as T;
  }

  async send<T = unknown>(
    command: string,
    payload: Record<string, unknown> = {},
    options: SendOptions = {},
  ): Promise<SendResult<T>> {
    const requestId = options.requestId || createRequestId();
    const traceId = options.traceId || requestId;
    const isRead =
      options.isRead !== undefined ? options.isRead : isLikelyReadCommand(command);
    const idempotencyKey =
      options.idempotencyKey ||
      (options.autoIdempotency !== false && !isRead ? createIdempotencyKey() : undefined);

    let identity = this.resolveIdentity(options.identity);
    if (this.context?.orgId && !identity?.orgId) {
      identity = { ...(identity || {}), orgId: this.context.orgId };
    }
    const effectivePayload = options.identityScope
      ? { ...payload, identityScope: options.identityScope }
      : payload;
    const metadata = this.buildMetadata(options.metadata);
    const envelope: Record<string, unknown> = {
      command,
      payload: effectivePayload,
      requestId,
      traceId,
      idempotencyKey,
      identity,
      responseExpected: options.responseExpected !== false,
    };
    if (metadata) envelope.metadata = metadata;
    if (typeof options.commandVersion === 'number' && Number.isFinite(options.commandVersion)) {
      envelope.commandVersion = options.commandVersion;
    }

    const cryptoEnabled = options.crypto ?? this.crypto?.enabled ?? false;
    if (cryptoEnabled && this.cryptoResolver) {
      // Publish the identity's public key once so the region can seal the
      // response to it. The publish itself is plaintext (no recursion).
      await this.ensureCryptoPublished();
      const recipient = await this.cryptoResolver.resolveForCommand(command);
      if (!recipient) {
        throw new CryptoError(
          'CRYPTO_KEY_UNKNOWN',
          `No public key for the recipient of '${command}'`,
        );
      }
      const sealed = await sealSealed(
        utf8(JSON.stringify(effectivePayload)),
        recipient.publicKey,
        recipient.alg,
        deriveAad(command, requestId),
      );
      envelope.payload = {};
      envelope.crypto = { v: 1, mode: 'sealed', keyId: recipient.keyId, sealed };
    }

    this.logger.debug?.('send', redactForLog({ command, requestId, traceId }) as Record<string, unknown>);

    try {
      const { status, headers, body } = await this.postCommand(
        command,
        envelope,
        options,
        isRead,
      );
      const rateLimit = parseRateLimit(headers);

      if (status === 429) {
        return {
          ok: false,
          kind: 'rate_limited',
          requestId,
          error: { code: 'RATE_LIMITED', message: 'Rate limited' },
          rateLimit,
        };
      }

      let response: CommandResponse;
      try {
        response = typeof body === 'string' ? JSON.parse(body) : body;
      } catch {
        return {
          ok: false,
          kind: 'error',
          requestId,
          error: { code: 'INVALID_RESPONSE', message: 'Unparseable response' },
          rateLimit,
        };
      }

      if (response.crypto && this.crypto) {
        if (response.crypto.mode !== 'sealed' || !response.crypto.sealed) {
          throw new CryptoError(
            'CRYPTO_UNSUPPORTED',
            'Only sealed responses are supported by the SDK',
          );
        }
        try {
          const opened = await openSealed(
            response.crypto.sealed,
            this.crypto.identity.privateKey,
            this.crypto.identity.alg,
            deriveAad(command, requestId),
          );
          response.responseObject = JSON.parse(fromUtf8(opened));
          delete response.crypto;
        } catch (err) {
          throw new CryptoError(
            'CRYPTO_INVALID',
            err instanceof Error ? err.message : 'Failed to open the encrypted response',
          );
        }
      }

      const mapped = this.mapResponse<T>(response, requestId, rateLimit);
      if (
        cryptoEnabled &&
        this.cryptoResolver &&
        !options._cryptoRetried &&
        mapped.ok === false &&
        mapped.kind === 'error' &&
        mapped.error?.code === 'CRYPTO_KEY_UNKNOWN'
      ) {
        // The recipient key rotated: refresh the directory and retry once.
        const recipient = await this.cryptoResolver.resolveForCommand(command);
        if (recipient) this.cryptoResolver.invalidate?.(recipient.keyId);
        return this.send(command, payload, {
          ...options,
          requestId,
          _cryptoRetried: true,
        } as SendOptions);
      }
      return mapped;
    } catch (err) {
      if (err instanceof NexusError && err.code === 'UNAUTHORIZED' && options._authRetried !== true) {
        const refreshed = await this.tokenProvider?.refresh?.();
        if (refreshed) {
          return this.send(command, payload, {
            ...options,
            requestId,
            idempotencyKey,
            traceId,
            _authRetried: true,
          } as SendOptions & { _authRetried?: boolean });
        }
      }
      this.logger.error?.('command_exception', {
        command,
        requestId,
        message: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  }

  /**
   * Send a command with a multi-identity scope (`'all'` or `{ orgIds }`).
   * The region fans out one request over the caller's active memberships and
   * merges the results; the client never sends other identities' tokens.
   */
  async sendScoped<T = unknown>(
    command: string,
    payload: Record<string, unknown> = {},
    identityScope: IdentityScope,
    options: SendOptions = {},
  ): Promise<SendResult<T>> {
    return this.send<T>(command, payload, { ...options, identityScope });
  }

  /**
   * Complete SCA via anx.security.auth.verify-2fa then retry the original command
   * with the **same** requestId (required for dynamic-linking / SCA correlation).
   */
  async sendWithSca<T = unknown>(
    command: string,
    payload: Record<string, unknown>,
    verify: {
      authRequestId: string;
      code: string;
      deviceId?: string;
    },
    options: SendOptions = {},
  ): Promise<SendResult<T>> {
    const requestId = options.requestId || createRequestId();
    const verifyResult = await this.verifyTwoFactor(verify);
    if (!verifyResult.ok) return verifyResult as SendResult<T>;
    return this.send<T>(command, payload, {
      ...options,
      requestId,
    });
  }

  async verifyTwoFactor(params: {
    authRequestId: string;
    code: string;
    deviceId?: string;
  }): Promise<SendResult> {
    return this.send('anx.security.auth.verify-2fa', {
      authRequestId: params.authRequestId,
      code: params.code,
      ...(params.deviceId ? { identity: { deviceId: params.deviceId } } : {}),
    });
  }

  private mapResponse<T>(
    response: CommandResponse,
    requestId: string,
    rateLimit?: RateLimitInfo,
  ): SendResult<T> {
    if (response.responseCode === 102 || response.responseCode === 202) {
      const ro = response.responseObject || {};
      const authRequestId = ro.authRequestId || response.authRequestId || null;
      const isSca =
        response.responseCode === 202 &&
        Boolean(ro.authorizationRequired || authRequestId || ro.authMethod);
      if (isSca) {
        return {
          ok: false,
          kind: 'sca_required',
          requestId,
          authRequestId,
          authorizationText: ro.authorizationText,
          dynamicFields: ro.dynamicFields,
          dynamicFieldsHash: ro.dynamicFieldsHash,
          sentTo: ro.sentTo,
          channelType: ro.channelType,
          authMethod: ro.authMethod,
          uiMetadata: ro.uiMetadata,
          error: response.errorObjects?.[0] || { code: 'SCA_REQUIRED' },
          response,
          rateLimit,
        };
      }
      return {
        ok: true,
        kind: 'accepted',
        requestId,
        data: ro as T,
        taskId: typeof ro.taskId === 'string' ? ro.taskId : undefined,
        jobId: typeof ro.jobId === 'string' ? ro.jobId : undefined,
        sessionId: typeof ro.sessionId === 'string' ? ro.sessionId : undefined,
        status: typeof ro.status === 'string' ? ro.status : undefined,
        mode: ro.mode === 'poll' || ro.mode === 'push' || ro.mode === 'poll_push' ? ro.mode : undefined,
        statusCommand: typeof ro.statusCommand === 'string' ? ro.statusCommand : undefined,
        cancelCommand: typeof ro.cancelCommand === 'string' ? ro.cancelCommand : undefined,
        pollAfterMs: typeof ro.pollAfterMs === 'number' ? ro.pollAfterMs : undefined,
        expiresAt: typeof ro.expiresAt === 'string' ? ro.expiresAt : undefined,
        channels: Array.isArray(ro.channels) ? ro.channels : undefined,
        progress: ro.progress && typeof ro.progress === 'object' ? ro.progress : undefined,
        response,
        rateLimit,
      };
    }

    if (response.responseCode === 403) {
      const primary = response.errorObjects?.[0];
      const dataAccess = mapDataAccessApprovalError(primary);
      if (dataAccess) {
        return {
          ok: false,
          kind: 'data_access_approval_required',
          requestId,
          dataAccessApproval: dataAccess,
          error: primary || { code: 'DATA_ACCESS_APPROVAL_REQUIRED' },
          response,
          rateLimit,
        };
      }
      const permissionElevation = mapPermissionElevationError(primary);
      if (permissionElevation) {
        return {
          ok: false,
          kind: 'permission_elevation_required',
          requestId,
          permissionElevation,
          error: primary || { code: 'PERMISSION_ELEVATION_REQUIRED' },
          response,
          rateLimit,
        };
      }
    }

    if (response.responseCode >= 400) {
      return {
        ok: false,
        kind: 'error',
        requestId,
        error:
          response.errorObjects?.[0] || {
            message: response.message || 'Command failed',
          },
        response,
        rateLimit,
      };
    }

    return {
      ok: true,
      kind: 'ok',
      data: (response.responseObject ?? response) as T,
      response,
      requestId,
      rateLimit,
    };
  }

  /**
   * Merge the client context into `metadata.routing` so the region forwards the
   * command to the node that hosts the org. Explicit `options.metadata.routing`
   * wins over the context.
   */
  private buildMetadata(extra?: Record<string, unknown>): Record<string, unknown> | undefined {
    const extraRouting = (extra?.routing as Record<string, unknown> | undefined) || {};
    const routing: Record<string, unknown> = {
      ...(this.context?.orgId ? { targetOrgId: this.context.orgId } : {}),
      ...(this.context?.nodeSlug ? { nodeSlug: this.context.nodeSlug } : {}),
      ...extraRouting,
    };
    const metadata: Record<string, unknown> = { ...(extra || {}) };
    if (Object.keys(routing).length) metadata.routing = routing;
    return Object.keys(metadata).length ? metadata : undefined;
  }

  private async ensureCryptoPublished(): Promise<void> {
    if (this.cryptoPublished || !this.crypto) return;
    this.cryptoPublished = true;
    try {
      await this.send(
        'anx.crypto.keys.publish',
        {
          keyId: this.crypto.identity.keyId,
          alg: this.crypto.identity.alg,
          publicKey: this.crypto.identity.publicKey,
        },
        { crypto: false },
      );
    } catch {
      // Retry on the next sealed send.
      this.cryptoPublished = false;
    }
  }

  private resolveIdentity(
    override?: Record<string, unknown>,
  ): Record<string, unknown> | undefined {
    if (override) return override;
    if (!this.identity) return undefined;
    const value = typeof this.identity === 'function' ? this.identity() : this.identity;
    return value || undefined;
  }

  private async postCommand(
    command: string,
    envelope: Record<string, unknown>,
    options: SendOptions,
    isRead: boolean,
  ): Promise<{ status: number; headers: Headers; body: string }> {
    if (Date.now() < this.circuitOpenUntil) {
      throw new NexusError('TRANSPORT_ERROR', 'Circuit breaker open', {
        docsBaseUrl: this.docsBaseUrl,
      });
    }

    let attempt = 0;
    let lastErr: unknown;
    // Spread retries over ~10s (3 attempts → ~3.3s gaps), not 200ms bursts.
    const retryDelays = computeRetryDelaysMs({
      maxAttempts: this.maxRetries + 1,
      windowMs: DEFAULT_RETRY_WINDOW_MS,
      jitterFactor: 0.1,
    });
    while (attempt <= this.maxRetries) {
      attempt += 1;
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        options.timeoutMs ?? this.defaultTimeoutMs,
      );
      const signal = options.signal
        ? anySignal([options.signal, controller.signal])
        : controller.signal;

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Request-Id': String(envelope.requestId),
          'X-Trace-Id': String(envelope.traceId || envelope.requestId),
        };
        if (envelope.idempotencyKey) {
          headers[IDEMPOTENCY_HEADER] = String(envelope.idempotencyKey);
        }
        const token = await this.tokenProvider?.getAccessToken();
        if (token) headers.Authorization = `Bearer ${token}`;

        const result = await this.rawRequest({
          method: 'POST',
          path: `/command/${encodeURIComponent(command)}`,
          headers,
          body: JSON.stringify(envelope),
          signal,
          isRead,
        });
        clearTimeout(timeout);

        if (result.status === 401) {
          this.observeResponse(result.headers, command, false);
          throw new NexusError('UNAUTHORIZED', 'Unauthorized', {
            docsBaseUrl: this.docsBaseUrl,
          });
        }

        if (result.status === 429 && attempt <= this.maxRetries) {
          const retryAfter = Number(result.headers.get('retry-after') || '1');
          await sleep(Math.max(1, retryAfter) * 1000, signal);
          continue;
        }

        if (result.status >= 500 && attempt <= this.maxRetries) {
          const delay = retryDelays[attempt - 1] ?? retryDelays[retryDelays.length - 1] ?? 3_333;
          await sleep(delay, signal);
          continue;
        }

        this.consecutiveFailures = 0;
        this.observeResponse(result.headers, command, result.status < 400);
        return { status: result.status, headers: result.headers, body: result.text };
      } catch (err) {
        clearTimeout(timeout);
        lastErr = err;
        if (err instanceof NexusError && !err.retryable) throw err;
        if (attempt > this.maxRetries) break;
        const delay = retryDelays[attempt - 1] ?? retryDelays[retryDelays.length - 1] ?? 3_333;
        await sleep(delay, options.signal);
      }
    }

    this.consecutiveFailures += 1;
    // Soft circuit: brief pause after repeated total failures (does not block overlay UX).
    if (this.consecutiveFailures >= 5) {
      this.circuitOpenUntil = Date.now() + 5_000;
    }
    if (lastErr instanceof NexusError) throw lastErr;
    throw new NexusError(
      'TRANSPORT_ERROR',
      lastErr instanceof Error ? lastErr.message : 'Transport failed',
      { cause: lastErr, docsBaseUrl: this.docsBaseUrl },
    );
  }

  private async healthHeaders(): Promise<Record<string, string>> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    applySdkHeaders(headers, this.app);
    try {
      const token = await this.tokenProvider?.getAccessToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    } catch (err) {
      this.logger.warn?.('health_token_unavailable', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return headers;
  }

  private observeResponse(headers: Headers, command: string | undefined, ok: boolean): void {
    if (!this.healthPinger) return;
    try {
      this.healthPinger.noteResponseHeaders(headers, command);
      if (ok) this.healthPinger.touch();
    } catch (err) {
      this.logger.warn?.('health_observe_failed', {
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async rawRequest(input: {
    method: string;
    path: string;
    headers: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
    isRead?: boolean;
  }): Promise<{ status: number; headers: Headers; text: string }> {
    const headers = { ...input.headers };
    applySdkHeaders(headers, this.app);
    const next = { ...input, headers };
    if (this.transport) {
      return this.transport.request(next);
    }
    const res = await this.fetchImpl(`${this.baseUrl}${next.path}`, {
      method: next.method,
      headers: next.headers,
      body: next.body,
      signal: next.signal,
    });
    return {
      status: res.status,
      headers: res.headers,
      text: await res.text(),
    };
  }
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort();
      return controller.signal;
    }
    s.addEventListener('abort', () => controller.abort(), { once: true });
  }
  return controller.signal;
}
