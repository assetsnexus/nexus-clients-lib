/**
 * Plain-ESM runtime entry for asset webview bundles.
 *
 * The blueprint webview is served as dependency-free ES modules (edge kiosk +
 * portal webview), so it cannot import the TypeScript package directly. A small
 * build step (`asset-blueprints/<blueprint>/webui/build-sdk.mjs`) bundles this
 * entry with esbuild into `webui/sdk/index.js`. Keep this file to the generic,
 * DOM-light helpers only — no transport, host or auth code.
 */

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

export { formatMetric, metricDisplay, type MetricDisplay, type MetricDisplayState, type UnitFamily } from './format.js'

export {
  ASSET_WEBUI_LOCALES,
  createTranslator,
  resolveLocale,
  type AssetWebUiLocale,
  type TranslateFn,
} from './i18n.js'
