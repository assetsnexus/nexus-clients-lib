export {
  WEBUI_PROTOCOL,
  isWebUiInbound,
  normalizeCommandResult,
  reduceInbound,
  type WebUiAuth,
  type WebUiAuthHandlers,
  type WebUiAuthMessage,
  type WebUiAuthMode,
  type WebUiCommandResult,
  type WebUiCommandSender,
  type WebUiContext,
  type WebUiHostEffect,
  type WebUiInboundMessage,
  type WebUiInitMessage,
  type WebUiLoginMessage,
  type WebUiLogoutMessage,
  type WebUiMode,
  type WebUiOutboundMessage,
  type WebUiPresence,
  type WebUiQrMessage,
  type WebUiQrRenderer,
  type WebUiQrResultMessage,
  type WebUiReadyMessage,
  type WebUiRequestMessage,
  type WebUiResponseMessage,
  type WebUiTransport,
  type WebUiVerifyMessage,
} from './protocol.js'

export {
  createAssetWebUiTransport,
  createEdgeTransport,
  createRegionTransport,
  isMetricsStateCommand,
  resolveTransport,
  type EdgeDisplaySdk,
} from './transport.js'

export { createAssetWebUiAuth, type AssetWebUiAuth } from './auth.js'

export {
  ASSET_WEBUI_LOCALES,
  createTranslator,
  resolveLocale,
  type AssetWebUiLocale,
  type TranslateFn,
} from './i18n.js'

export {
  mountAssetWebUi,
  type MountAssetWebUiOptions,
  type MountedAssetWebUi,
} from './host.js'

export {
  formatMetric,
  metricDisplay,
  type MetricDisplay,
  type MetricDisplayState,
  type UnitFamily,
} from './format.js'

export {
  parseMetricKey,
  numericValue,
  normalizeLatest,
  seriesFor,
  seriesForTarget,
  labelOf,
  firstSeries,
  firstValue,
  sumFirst,
  queryOrSeries,
  sumMeters,
  seriesForIndex,
  valueForIndex,
  seriesForMeter,
  valueForMeter,
  valueForMeterPhase,
  valueForMeterTotal,
  unitForMetric,
  type MetricLabels,
  type MetricRow,
  type MetricSnapshot,
  type MetricQueries,
} from './metrics.js'

export {
  escapeHtml,
  flowStyle,
  flowColor,
  flowWire,
  flowArrowDef,
  svgText,
  svgBox,
  svgPack,
  seriesElementState,
  type SvgFormat,
  type SvgPack,
  type ElementState,
  type FlowColorMode,
  type FlowColorOptions,
  type FlowWireOptions,
} from './topology.js'

export {
  batteryBankSummary,
  type BatteryBankMetricIds,
  type BatteryBankSummary,
} from './battery.js'

export {
  buildEnergyStats,
  buildDailySeries,
  buildPrognosis,
  estimateMonth,
  estimateYear,
  supplyMix,
  percentChange,
  isoWeekDay,
  dayOfYear,
  daysInMonth,
  daysInYear,
  type EnergyBuckets,
  type EnergyStats,
  type EnergyStatsInput,
  type DailyBar,
  type DailyBarKind,
  type SupplyMix,
  type SupplyMixEntry,
  type MonthEstimate,
  type YearEstimate,
} from './stats.js'

export { createLivePoller, type LivePoller, type LivePollerOptions } from './live.js'

export {
  INTERFACE_COMMANDS,
  interfaceHealth,
  networkCandidates,
  activateNetworkPayload,
  type PeripheralKind,
  type ConnectorDevice,
  type ConnectorPort,
  type NetworkRoute,
  type NetworkCandidate,
  type InterfaceHealth,
} from './interfaces.js'
