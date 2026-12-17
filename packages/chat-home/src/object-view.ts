/**
 * Portable "open this object in my app" rail.
 *
 * The Work applet reads tasks, notes and projects through the Nexus object rail
 * (`anx.objects.list`). A row can come from Nexus itself or from an installed
 * app that declared the object type in its manifest. The manifest can declare a
 * relative view path (`objectTypes[].view.path`, e.g. `/notes?open={id}`), but
 * the client still needs to know how to open its own page for the row.
 *
 * A host registers a resolver for the objects it owns. The SDK asks the
 * resolvers in priority order and falls back to the row's `deepLink` when none
 * answers. This keeps the app route and the Nexus object declaration in one
 * place: the app can build both from the same manifest object types.
 */
import type { HomeWorkItem } from './widgets/work.js';

export type HomeObjectKind = 'task' | 'note' | 'project' | 'crm' | (string & {});

/** The object a Work row points at, with enough context for a host resolver. */
export type HomeObjectViewRef = {
  id: string;
  /** Object type slug, e.g. `generic:task`. */
  type?: string;
  kind?: HomeObjectKind;
  /** Nexus app/integration that owns the row. */
  appId?: string;
  providerId?: string;
  source?: string;
  label?: string;
  /** True when the caller wants the app's edit surface rather than the view. */
  edit?: boolean;
  /** The mapped row, so a resolver can use fields it needs (never a token/body). */
  row?: HomeWorkItem | Record<string, unknown>;
};

export type HomeObjectViewResolver = {
  id: string;
  /** Lower numbers run first; default 100. */
  priority?: number;
  canResolve?: (ref: HomeObjectViewRef) => boolean;
  /** Return an absolute URL (or an app-relative path) to open, or null. */
  resolve: (
    ref: HomeObjectViewRef,
  ) => string | null | undefined | Promise<string | null | undefined>;
};

const resolvers = new Map<string, HomeObjectViewResolver>();

function priorityOf(resolver: HomeObjectViewResolver): number {
  return typeof resolver.priority === 'number' && Number.isFinite(resolver.priority)
    ? resolver.priority
    : 100;
}

/** Register a host resolver. Returns an unsubscribe function. */
export function registerHomeObjectViewResolver(resolver: HomeObjectViewResolver): () => void {
  if (!resolver?.id) throw new Error('A home object view resolver needs a stable id');
  if (typeof resolver.resolve !== 'function') {
    throw new Error(`Home object view resolver "${resolver.id}" needs a resolve() function`);
  }
  resolvers.set(resolver.id, { ...resolver });
  return () => unregisterHomeObjectViewResolver(resolver.id);
}

export function unregisterHomeObjectViewResolver(id: string): void {
  resolvers.delete(id);
}

/** Registered resolvers in run order (priority, then id). */
export function getHomeObjectViewResolvers(): HomeObjectViewResolver[] {
  return Array.from(resolvers.values()).sort(
    (a, b) => priorityOf(a) - priorityOf(b) || a.id.localeCompare(b.id),
  );
}

/** Test/shell helper: drop every resolver. */
export function resetHomeObjectViewResolvers(): void {
  resolvers.clear();
}

/**
 * Ask the registered resolvers for a URL. A resolver that throws or returns
 * null is skipped; the first non-empty answer wins. Never throws.
 */
export async function resolveHomeObjectView(ref: HomeObjectViewRef): Promise<string | null> {
  for (const resolver of getHomeObjectViewResolvers()) {
    try {
      if (resolver.canResolve && !resolver.canResolve(ref)) continue;
      const url = await resolver.resolve(ref);
      if (typeof url === 'string' && url.trim()) return url.trim();
    } catch {
      // A broken resolver must not hide the next one or the deepLink fallback.
    }
  }
  return null;
}

/**
 * Fill a manifest `view.path` / `editPath` template. The only placeholder is
 * `{id}`; the id is encoded so a UUID or an app id cannot change the path.
 */
export function fillObjectViewPath(template: string, id: string): string {
  return String(template).replace(/\{id\}/g, encodeURIComponent(id));
}
