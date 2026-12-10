export type {
  CommandResult,
  CommandSender,
  EdgeFetch,
  SocketLike,
  SocketFactory,
  RouteCandidate,
  RouteErrorKind,
  RoutingMode,
  CertChallenge,
  SessionPhase,
  ConnectStep,
  SessionSnapshot,
  AssetInstanceLike,
  ControlAction,
  OperationMode,
  ControlCatalog,
  ControlEvent,
  CameraEntry,
} from './types.js'

export {
  createAssetSession,
  collectEdgeUrls,
  type AssetSession,
  type AssetSessionOptions,
} from './session/asset-session.js'

export {
  createSessionCache,
  type SessionCache,
  type SessionRecord,
} from './reconnect/session-cache.js'

export {
  createKeyboardSource,
  DEFAULT_KEYBOARD_KEYS,
  type KeyboardSource,
  type KeyboardSourceOptions,
} from './input/keyboard-source.js'

export {
  createGamepadSource,
  type GamepadSource,
  type GamepadSourceOptions,
} from './input/gamepad-source.js'

export {
  VIRTUAL_CONTROLLER_DEFINITIONS,
  emptyPadState,
  padStateToEvents,
  type VirtualControllerDefinition,
  type VirtualPadMode,
  type VirtualPadState,
} from './virtual-controller/definitions.js'

export {
  createCameraStreamClient,
  type CameraStreamClient,
} from './camera/stream-client.js'

export {
  createAssetMetricsClient,
  type AssetMetricsClient,
} from './metrics/metrics-client.js'

export {
  categorizeMetric,
  groupMetricsByCategory,
  type MetricCategory,
} from './metrics/categorize.js'

export {
  deriveAssetBadge,
  type AssetBadge,
  type AssetBadgeInput,
} from './badge.js'

export {
  ASSET_EDGE_FRESH_MS,
  ASSET_REGISTRY_FRESH_MS,
  ASSET_REGISTRY_STALE_MS,
  deriveAssetSplitFace,
  deriveAssetSplitFaceFromInstance,
  deriveAssetStatusFromSummary,
  formatAssetAge,
  type AssetInstanceStatusLike,
  type AssetInstanceStatusOptions,
  type AssetOffReason,
  type AssetRegistryHealth,
  type AssetSplitFaceStatus,
  type AssetStatusFace,
  type AssetStatusSignals,
  type AssetStatusSummary,
  type AssetStatusTone,
} from './status.js'

export { createBrowserFetch, createBrowserSocket } from './transport/browser.js'

export {
  createAvatarResolver,
  type AvatarResolver,
  type AvatarResolverOptions,
  type AvatarSlot,
} from './avatars/resolver.js'
export { createAvatarCache, type AvatarCache } from './avatars/cache.js'

export * from './webui/index.js'
