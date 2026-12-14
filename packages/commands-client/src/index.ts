export {
  NexusClient,
  type NexusClientOptions,
  type NexusClientHealthOptions,
  type Transport,
} from './client.js';
export type { IdentityScope } from './types.js';
export { SDK_VERSION } from './version.js';
export { applySdkHeaders, sdkAppHeaderValue, sdkClientHeaderValue, type SdkAppInfo } from './client-headers.js';
export { IDEMPOTENCY_HEADER, IDEMPOTENCY_HEADER_ALT, hasIdempotencyHeader } from './idempotency.js';
export {
  mapDataAccessApprovalError,
  type DataAccessApprovalPrompt,
} from './data-access.js';
export {
  mapPermissionElevationError,
  type PermissionElevationPrompt,
} from './permission-elevation.js';
export {
  ElevationRequiredError,
  parsePermissionRequestReturn,
  type PermissionRequestSnapshot,
  type PermissionRequestStatus,
  type CommandSender,
} from './permissions/elevation-error.js';
export {
  PermissionsNamespace,
  type PermissionBatchResult,
} from './permissions/namespace.js';
export {
  PermissionBatchValidationError,
  normalizePermissionBatch,
  type PermissionBatchItem,
  type PermissionResourceRef,
} from './permissions/validate-batch.js';
export {
  SubjectNamespace,
  SubjectFieldsNamespace,
} from './subject/namespace.js';
export { verifyAttestation, type AttestationLogger, type JwksKeySource } from './subject/attestation.js';
export {
  FieldClaimValidationError,
  isCatalogField,
  normalizeFieldRequest,
} from './subject/field-catalog.js';
export type {
  AuthorizeRequirements,
  CatalogGroup,
  DataAccessMode,
  DefaultSubjectType,
  FieldOmittedReason,
  FieldRequestItem,
  FieldsGetResult,
  FieldsRequestResult,
  LoginRequirements,
  MinVerificationLevel,
  RegulatoryAttestationClaims,
  RegulatoryStatusKind,
  RegulatoryStatusResult,
  RegulatoryStatusRow,
  RegulatoryStatusTarget,
  RegulatoryStatusValue,
  RequirementAction,
  RequirementBundle,
  SubjectIdentitiesResult,
  SubjectIdentity,
} from './subject/types.js';
export {
  NexusError,
  NEXUS_ERROR_CATALOG,
  mapHttpStatusToCode,
  type NexusErrorCode,
  type NexusErrorCatalogEntry,
} from './errors/nexus-error.js';
export {
  StaticTokenProvider,
  BearerTokenProvider,
  type TokenProvider,
  type IdentityContext,
} from './token-provider.js';
export {
  StaticRegionIndex,
  CountryRegionResolver,
  GatewayRegionResolver,
  type RegionResolver,
  type RegionPublicEndpoints,
} from './regions/resolvers.js';
export {
  parseRegionRoutes,
  kindWeightFromPriority,
  canonicalRouteUrl,
  type RegionRoute,
  type RegionRouteKind,
  type RegionRoutes,
  type ParseRegionRoutesOptions,
} from './regions/region-routes.js';
export {
  generatePkce,
  generateOAuthState,
  buildAuthorizeUrl,
  exchangeAuthorizationCode,
  refreshAccessToken,
  introspectToken,
  fetchUserInfo,
  revokeToken,
  fetchDiscovery,
  JwksCache,
  ID_TOKEN_CLOCK_SKEW_SECONDS,
  type PkcePair,
  type AuthorizeUrlParams,
  type TokenResponse,
  type IntrospectionResponse,
} from './oauth/helpers.js';
// App kit: the pieces every Nexus app re-implements (inbound MCP server, the
// custom_http brain contract, a fallback chat, the seed-catalog hash, the
// browser command allowlist, a client-side config store).
export * from './app-kit/index.js';
export * from './crypto/index.js';

// Server-side session + identity surface. A host app should not re-implement
// PKCE, refresh/revoke, the command send with a refresh retry, the availability
// probe, or the identity level.
export {
  createNexusSessionManager,
  createNexusEventBus,
  accessExpiresAtFromClaims,
  buildSessionView,
  decodeAppTokenClaims,
  deriveIdentityLevel,
  safeReturnTo,
  classifyNexusProbe,
  classifyTokenError,
  fallbackSelected,
  nexusErrorMessage,
  nexusGrantRequired,
  nexusOfflineCode,
  probeNexusAvailability,
  tokenError,
} from './session/index.js';
export type {
  NexusAppTokenClaims,
  NexusAppEvent,
  NexusEvent,
  NexusEventBus,
  NexusEventListener,
  NexusEventFilter,
  NexusSessionEvent,
  NexusAccessProbe,
  NexusCommandOutcome,
  NexusIdentityLevel,
  NexusLoginIntent,
  NexusSessionLogger,
  NexusSessionManager,
  NexusSessionManagerOptions,
  NexusSessionRecord,
  NexusSessionStore,
  NexusSessionView,
  NexusSubjectType,
  NexusTokenError,
  NexusTokenErrorCode,
  NexusTokenResult,
  NexusProbeClient,
} from './session/index.js';
export {
  NexusBrowserSession,
  NEXUS_SESSION_EXPIRY_SKEW_MS,
  accessTokenNeedsRefresh,
  accessTokenStillValid,
  readNexusBrowserSessionMetrics,
  resetNexusBrowserSessionMetrics,
  type NexusBrowserSessionPort,
  type NexusSessionLogFields,
  type NexusSessionMetricOutcome,
  type NexusSessionRead,
  type NexusSessionRefreshResult,
  type NexusSessionRestoreResult,
} from './oauth/browser-session.js';
export {
  NEXUS_OAUTH_STATE_TTL_MS,
  takeOAuthState,
  writeOAuthState,
} from './oauth/state-store.js';
export { GrantNamespace, type GrantView, type EffectiveCapability } from './grant/namespace.js';
export {
  PrivacyCommandError,
  PrivacyRequestsNamespace,
  type PrivacyCompleteInput,
  type PrivacyExportUpload,
  type PrivacyRequestType,
  type PrivacyRequestView,
} from './privacy/namespace.js';
export {
  OrgAdminNamespace,
  type EnforcementMode,
  type MembershipLoginPassword,
  type OrgComplianceOverview,
  type OrgSecurityPolicyView,
  type SecurityPolicySelfStatus,
} from './org-admin/namespace.js';
export { SubscriptionsNamespace, type AppStoreListResult, type AppStoreListingSummary, type AppSubscriptionSnapshot } from './subscriptions/namespace.js';
export {
  DiscoveryNamespace,
  type CatalogMeta,
  type CommandDescriptor,
} from './discovery/namespace.js';
export {
  type SendResult,
  type SendAccepted,
  type SendPermissionElevationRequired,
  type SendOptions,
  type CommandResponse,
  type RateLimitInfo,
  type ScaUiMetadata,
  type LongRunningTaskView,
  type LongRunningMode,
  type WaitForTaskOptions,
  isLikelyReadCommand,
} from './types.js';
export { LongRunningNamespace, isAcceptedResult } from './long-running/namespace.js';
export {
  createRequestId,
  createIdempotencyKey,
  redactForLog,
  type Logger,
} from './utils.js';
export {
  isTransportDisconnect,
  isTransportDisconnectFromAxios,
  SHORT_TIMEOUT_DISCONNECT_MS,
  computeRetryDelaysMs,
  sleepMs,
  DEFAULT_MAX_ATTEMPTS,
  DEFAULT_RETRY_WINDOW_MS,
  CommandConnectivityController,
  formatConnectivityTooltip,
  type TransportDisconnectInput,
  type RetryScheduleOptions,
  type CommandConnectivityOptions,
  type ConnectivitySnapshot,
  type ConnectivityState,
  type WrapOptions,
} from './connectivity/index.js';
export {
  scoreRoute,
  defaultKindWeight,
  normalizeCandidate,
  resolveRoutes,
  pickBestRoute,
  mdnsEndpointToLanCandidate,
  mergeLanMdnsCandidates,
  RouteMonitor,
  pickRedundantRoutes,
  DEFAULT_COMMAND_REDUNDANCY,
  RoutedTransport,
  readCachedRoutes,
  writeCachedRoutes,
  clearCachedRoutes,
  bestCachedRoute,
  classifyCommandRequest,
  type RouteKind,
  type RouteCandidateInput,
  type ResolvedRoute,
  type RouteRole,
  type ProbeResult,
  type RouteProbeFn,
  type RouteMonitorInput,
  type RouteQosSnapshot,
  type CommandRedundancyConfig,
  type RouteMonitorClock,
  type RouteMonitorOptions,
  type CachedRoute,
  type RouteCacheOptions,
  type RouteCacheStorage,
  type RoutedTransportOptions,
  type RoutedTransportRequest,
  type RoutedRouteSnapshot,
  type RouteSwitchHandler,
  type RegionRedirectHandler,
  type RegionRedirectEvent,
} from './transports/index.js';
export {
  HealthPinger,
  type HealthPingerOptions,
} from './health/health-pinger.js';
export { parseAnxNodeHealth } from './health/parse-health.js';
export {
  type AnxNodeHealthV1,
  type DeprecationNotice,
  type DeprecationCommandNotice,
} from './health/types.js';