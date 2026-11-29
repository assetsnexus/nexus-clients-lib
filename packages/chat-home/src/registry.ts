import type { HomeLayoutConfig, HomeWidgetDefinition } from './contracts.js';

const registry = new Map<string, HomeWidgetDefinition>();

/** Typed factory so host apps get inference on their own widget definitions. */
export function defineHomeWidget<D = unknown>(
  def: HomeWidgetDefinition<D>,
): HomeWidgetDefinition<D> {
  if (!def?.id) throw new Error('A home widget needs a stable id');
  if (typeof def.load !== 'function') {
    throw new Error(`Home widget "${def.id}" needs a load() function`);
  }
  return def;
}

/** Register (or replace) a single widget. Later registrations win. */
export function registerHomeWidget(def: HomeWidgetDefinition): void {
  registry.set(def.id, defineHomeWidget(def));
}

/** Register a batch — the native set or a Nexus app's own widgets. */
export function registerHomeWidgets(defs: HomeWidgetDefinition[]): void {
  for (const def of defs) registerHomeWidget(def);
}

export function getHomeWidgets(): HomeWidgetDefinition[] {
  return Array.from(registry.values());
}

/** Test/shell helper: drop registrations (e.g. on identity switch). */
export function resetHomeWidgets(): void {
  registry.clear();
}

function orderOf(
  def: HomeWidgetDefinition,
  config: HomeLayoutConfig,
): number {
  const explicit = config.order?.[def.id];
  if (typeof explicit === 'number' && Number.isFinite(explicit)) return explicit;
  return typeof def.order === 'number' && Number.isFinite(def.order) ? def.order : 100;
}

/**
 * Apply a user layout to the registered widgets.
 *
 * - `config.widgets` is the explicit order. Listed ids come first, in that
 *   order, even when `defaultVisible` is false (an explicit opt-in).
 * - Everything else keeps definition order (or `config.order` overrides) and is
 *   filtered by `defaultVisible`.
 * - `hidden` always wins, including over an explicit listing.
 */
export function resolveHomeLayout(
  config: HomeLayoutConfig = {},
  defs: HomeWidgetDefinition[] = getHomeWidgets(),
): HomeWidgetDefinition[] {
  const byId = new Map<string, HomeWidgetDefinition>();
  for (const def of defs) if (!byId.has(def.id)) byId.set(def.id, def);

  const hidden = new Set(config.hidden ?? []);
  const explicitIds = (config.widgets ?? []).filter((id) => byId.has(id));
  const explicitSet = new Set(explicitIds);

  const explicit = explicitIds.map((id) => byId.get(id)!);

  const rest = Array.from(byId.values()).filter(
    (def) =>
      !explicitSet.has(def.id) &&
      !hidden.has(def.id) &&
      def.defaultVisible !== false,
  );
  rest.sort(
    (a, b) => orderOf(a, config) - orderOf(b, config) || a.id.localeCompare(b.id),
  );

  return [...explicit, ...rest].filter((def) => !hidden.has(def.id));
}
