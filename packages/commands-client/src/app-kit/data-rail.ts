/**
 * Data rail: one registry that derives the app manifest and maps native objects
 * to/from the Nexus generic format.
 *
 * The SDK is generic. It knows `generic:<slug>` (Nexus's own namespace) and the
 * app's own field names, never a specific app. The app registers its surface
 * here; `buildManifest()` derives the manifest; `toNexus`/`fromNexus` map rows.
 *
 * Every discard is explicit: `debugDrop` records a closed-set reason and, when
 * `NEXUS_SDK_DEBUG` is on, emits a structured debug line. Nothing is dropped
 * silently.
 */
import { catalogHash } from './seed-catalog.js';

export type FieldRef = { ref: string; field: string; many?: boolean };

export interface IngestionContext {
  actor: { userId?: string; orgId?: string; agentId?: string };
  billTo: { orgId?: string; userId?: string };
  source: { packageName: string; objectType: string; id: string };
  object: Record<string, unknown>;
  /** SDK inference client, pre-bound to `billTo` (optional). */
  inference?: unknown;
}

export type FieldAdapter = (ctx: IngestionContext, value: unknown) => unknown | Promise<unknown>;

/** A field is a native column name, a cross-ref, or a pass-through adapter. */
export type FieldSpec = string | FieldRef | FieldAdapter;

export interface ObjectTypeRegistration {
  slug: string;
  label: string;
  description?: string;
  direction: 'in' | 'out' | 'both';
  handling?: 'index' | 'store';
  fields?: Record<string, FieldSpec>;
  operations?: Record<string, string | { toolset: string; op: string }>;
  /** Per-object view/edit hint, relative to the app's public base URL. */
  view?: { path: string; editPath?: string };
}

export interface SignalRegistration {
  slug: string;
  title?: string;
  description?: string;
}

export interface DataRailConfig {
  packageName: string;
  objects: ObjectTypeRegistration[];
  signals?: { emits?: SignalRegistration[]; consumes?: SignalRegistration[] } | SignalRegistration[];
  /** Overrides `NEXUS_SDK_DEBUG`. */
  debug?: boolean;
}

export interface DataRailManifest {
  packageName: string;
  objectTypes: ObjectTypeRegistration[];
  signals: { emits: SignalRegistration[]; consumes: SignalRegistration[] };
}

/** Closed set: a new drop path must declare itself here. */
export type DropReason =
  | 'unmapped_field'
  | 'dropped_ref'
  | 'unsupported_object'
  | 'owner_not_installed'
  | 'no_get_operation'
  | 'fetch_failed'
  | 'stale_revision'
  | 'excluded_signal'
  | 'queue_capped'
  | 'merge_duplicate';

export interface DropEvent {
  rail: string;
  objectType?: string;
  id?: string;
  reason: DropReason;
  field?: string;
  value?: unknown;
}

export interface DataRailLogger {
  debug: (message: string, detail?: Record<string, unknown>) => void;
}

export interface ResolvedRef {
  object: Record<string, unknown> | null;
  origin: { kind: 'nexus' | 'app'; packageName?: string };
  resolved: boolean;
  reason?: DropReason;
}

/** Transport: one command call. The app supplies it (its own client). */
export type DataRailCall = (input: {
  command: string;
  payload?: Record<string, unknown>;
}) => Promise<unknown>;

export interface DataRail {
  packageName: string;
  buildManifest(): DataRailManifest;
  manifestHash(): Promise<string>;
  toNexus(
    slug: string,
    row: Record<string, unknown>,
    ctx?: Partial<IngestionContext>,
  ): Promise<Record<string, unknown>>;
  fromNexus(slug: string, item: Record<string, unknown>): Record<string, unknown>;
  resolveRefs(
    refs: Array<{ ref: string; id: string; providerId?: string }>,
    opts?: { call?: DataRailCall; ttlMs?: number },
  ): Promise<Record<string, ResolvedRef>>;
  pushChange(
    input: { type: string; id: string; action: 'create' | 'update' | 'delete'; revision?: number },
    opts?: { call?: DataRailCall },
  ): Promise<void>;
  query(
    input: { type: string; filters?: Record<string, unknown>; limit?: number },
    opts?: { call?: DataRailCall },
  ): Promise<{ items: Record<string, unknown>[]; gaps?: unknown[] }>;
  debugStats(): Record<DropReason, number>;
  debugEnabled(): boolean;
  /** True when the app cannot edit this type (no create/update operation). */
  isReadOnly(slug: string): boolean;
  /** The source app's page for one object, or null when it declares no view. */
  viewUrl(slug: string, id: string, baseUrl?: string): string | null;
}

const DROP_REASONS: readonly DropReason[] = [
  'unmapped_field',
  'dropped_ref',
  'unsupported_object',
  'owner_not_installed',
  'no_get_operation',
  'fetch_failed',
  'stale_revision',
  'excluded_signal',
  'queue_capped',
  'merge_duplicate',
];

function debugFromEnv(): boolean {
  const raw = String(process.env.NEXUS_SDK_DEBUG ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

function isRef(spec: FieldSpec): spec is FieldRef {
  return typeof spec === 'object' && spec !== null && typeof (spec as FieldRef).ref === 'string';
}

function isAdapter(spec: FieldSpec): spec is FieldAdapter {
  return typeof spec === 'function';
}

/** Build the rail. Pure: no transport is needed until a call method is used. */
export function createDataRail(config: DataRailConfig, logger?: DataRailLogger): DataRail {
  const debug = config.debug ?? debugFromEnv();
  const drops = Object.fromEntries(DROP_REASONS.map((reason) => [reason, 0])) as Record<DropReason, number>;

  const bySlug = new Map<string, ObjectTypeRegistration>();
  for (const o of config.objects) bySlug.set(o.slug, o);

  const signals = normalizeSignals(config.signals);

  function debugDrop(event: DropEvent): void {
    drops[event.reason] += 1;
    if (!debug) return;
    logger?.debug(`[nexus-sdk] drop ${event.reason}`, {
      rail: event.rail,
      objectType: event.objectType,
      id: event.id,
      reason: event.reason,
      field: event.field,
      value: event.value,
    });
  }

  function buildManifest(): DataRailManifest {
    return {
      packageName: config.packageName,
      objectTypes: config.objects.map((o) => ({
        slug: o.slug,
        label: o.label,
        ...(o.description ? { description: o.description } : {}),
        direction: o.direction,
        ...(o.handling ? { handling: o.handling } : {}),
        ...(o.fields ? { fields: o.fields } : {}),
        ...(o.operations ? { operations: o.operations } : {}),
      })),
      signals,
    };
  }

  async function manifestHash(): Promise<string> {
    return catalogHash({ manifest: buildManifest() });
  }

  async function toNexus(
    slug: string,
    row: Record<string, unknown>,
    ctx?: Partial<IngestionContext>,
  ): Promise<Record<string, unknown>> {
    const type = bySlug.get(slug);
    if (!type) {
      debugDrop({ rail: 'toNexus', objectType: slug, reason: 'unsupported_object' });
      return {};
    }
    const fields = type.fields ?? {};
    const out: Record<string, unknown> = {};
    const refs: Record<string, unknown> = {};
    const consumed = new Set<string>();

    for (const [nexusField, spec] of Object.entries(fields)) {
      if (isAdapter(spec)) {
        const native = typeof (spec as unknown as { field?: string }).field === 'string'
          ? (spec as unknown as { field: string }).field
          : nexusField;
        consumed.add(native);
        const context: IngestionContext = {
          actor: ctx?.actor ?? {},
          billTo: ctx?.billTo ?? {},
          source: ctx?.source ?? { packageName: config.packageName, objectType: slug, id: String(row.id ?? '') },
          object: row,
          inference: ctx?.inference,
        };
        out[nexusField] = await spec(context, row[native]);
        continue;
      }
      if (isRef(spec)) {
        consumed.add(spec.field);
        const value = row[spec.field];
        if (value === undefined || value === null) continue;
        const ids = spec.many ? (Array.isArray(value) ? value : [value]) : value;
        refs[nexusField] = spec.many
          ? (ids as unknown[]).map((id) => ({ ref: spec.ref, id }))
          : { ref: spec.ref, id: ids };
        continue;
      }
      consumed.add(spec);
      if (row[spec] !== undefined) out[nexusField] = row[spec];
    }

    if (row.id !== undefined) out.id = row.id;
    if (Object.keys(refs).length) out.refs = refs;

    // Anything the app holds but did not map is an explicit, visible drop.
    for (const key of Object.keys(row)) {
      if (!consumed.has(key) && key !== 'id' && key !== 'refs') {
        debugDrop({ rail: 'toNexus', objectType: slug, id: String(row.id ?? ''), reason: 'unmapped_field', field: key, value: row[key] });
      }
    }
    return out;
  }

  function fromNexus(slug: string, item: Record<string, unknown>): Record<string, unknown> {
    const type = bySlug.get(slug);
    if (!type) {
      debugDrop({ rail: 'fromNexus', objectType: slug, reason: 'unsupported_object' });
      return {};
    }
    const fields = type.fields ?? {};
    const out: Record<string, unknown> = {};
    const refs = (item.refs as Record<string, unknown>) ?? {};

    for (const [nexusField, spec] of Object.entries(fields)) {
      if (isAdapter(spec)) {
        const native = typeof (spec as unknown as { field?: string }).field === 'string'
          ? (spec as unknown as { field: string }).field
          : nexusField;
        out[native] = item[nexusField];
        continue;
      }
      if (isRef(spec)) {
        const value = refs[nexusField];
        if (value === undefined || value === null) continue;
        out[spec.field] = spec.many
          ? (Array.isArray(value) ? value : [value]).map((r: any) => r?.id)
          : (value as { id?: unknown })?.id;
        continue;
      }
      if (item[nexusField] !== undefined) out[spec] = item[nexusField];
    }
    if (item.id !== undefined) out.id = item.id;
    return out;
  }

  async function resolveRefs(
    refs: Array<{ ref: string; id: string; providerId?: string }>,
    opts?: { call?: DataRailCall; ttlMs?: number },
  ): Promise<Record<string, ResolvedRef>> {
    const call = opts?.call;
    const ttlMs = opts?.ttlMs ?? 60_000;
    const out: Record<string, ResolvedRef> = {};
    const now = Date.now();
    for (const ref of refs) {
      const key = `${ref.ref}:${ref.id}`;
      const cached = cache.get(key);
      if (cached && now - cached.at < ttlMs) {
        out[key] = cached.value;
        continue;
      }
      if (!call) {
        debugDrop({ rail: 'resolveRefs', objectType: ref.ref, id: ref.id, reason: 'no_get_operation' });
        out[key] = { object: null, origin: { kind: 'app' }, resolved: false, reason: 'no_get_operation' };
        continue;
      }
      try {
        const raw = await call({
          command: 'anx.objects.get',
          payload: { type: ref.ref, id: ref.id, ...(ref.providerId ? { providerId: ref.providerId } : {}) },
        });
        const object = (raw as { object?: Record<string, unknown> })?.object ?? (raw as Record<string, unknown>);
        const providerId = (object as { providerId?: string })?.providerId;
        const value: ResolvedRef = {
          object: object ?? null,
          origin: providerId ? { kind: 'app', packageName: providerId } : { kind: 'nexus' },
          resolved: Boolean(object),
          ...(object ? {} : { reason: 'owner_not_installed' as DropReason }),
        };
        if (!object) debugDrop({ rail: 'resolveRefs', objectType: ref.ref, id: ref.id, reason: 'owner_not_installed' });
        cache.set(key, { at: now, value });
        out[key] = value;
      } catch {
        debugDrop({ rail: 'resolveRefs', objectType: ref.ref, id: ref.id, reason: 'fetch_failed' });
        out[key] = { object: null, origin: { kind: 'app' }, resolved: false, reason: 'fetch_failed' };
      }
    }
    return out;
  }

  async function pushChange(
    input: { type: string; id: string; action: 'create' | 'update' | 'delete'; revision?: number },
    opts?: { call?: DataRailCall },
  ): Promise<void> {
    if (!opts?.call) {
      debugDrop({ rail: 'pushChange', objectType: input.type, id: input.id, reason: 'no_get_operation' });
      return;
    }
    await opts.call({ command: 'anx.objects.signal', payload: input });
  }

  async function query(
    input: { type: string; filters?: Record<string, unknown>; limit?: number },
    opts?: { call?: DataRailCall },
  ): Promise<{ items: Record<string, unknown>[]; gaps?: unknown[] }> {
    if (!opts?.call) return { items: [] };
    const raw = await opts.call({ command: 'anx.objects.list', payload: input });
    const items = (raw as { items?: Record<string, unknown>[] })?.items ?? [];
    return { items, gaps: (raw as { gaps?: unknown[] })?.gaps };
  }

  function isReadOnly(slug: string): boolean {
    const type = bySlug.get(slug);
    if (!type) return true;
    return !type.operations?.create && !type.operations?.update;
  }

  function viewUrl(slug: string, id: string, baseUrl?: string): string | null {
    const type = bySlug.get(slug);
    const path = type?.view?.path;
    if (!path) return null;
    const resolved = path.replace(/\{id\}/g, encodeURIComponent(id));
    if (!baseUrl) return resolved;
    const base = baseUrl.replace(/\/$/, '');
    return `${base}${resolved.startsWith('/') ? '' : '/'}${resolved}`;
  }

  const cache = new Map<string, { at: number; value: ResolvedRef }>();

  return {
    packageName: config.packageName,
    buildManifest,
    manifestHash,
    toNexus,
    fromNexus,
    resolveRefs,
    pushChange,
    query,
    debugStats: () => ({ ...drops }),
    debugEnabled: () => debug,
    isReadOnly,
    viewUrl,
  };
}

function normalizeSignals(
  input?: { emits?: SignalRegistration[]; consumes?: SignalRegistration[] } | SignalRegistration[],
): { emits: SignalRegistration[]; consumes: SignalRegistration[] } {
  if (!input) return { emits: [], consumes: [] };
  if (Array.isArray(input)) return { emits: input, consumes: [] };
  return { emits: input.emits ?? [], consumes: input.consumes ?? [] };
}


// ---------------------------------------------------------------------------
// Signal receiver (S2): verify the region's signed webhook and dedupe.
// ---------------------------------------------------------------------------

export interface SignalEvent {
  eventId: string;
  event: string;
  data: Record<string, unknown>;
}

export interface SignalReceiverConfig {
  /** Current secret first, then any previous secret still in rotation. */
  secrets: string[];
  handler: (event: SignalEvent) => Promise<void>;
  /** Dedupe window for a repeated `eventId` (default 5 min). */
  dedupeTtlMs?: number;
}

export interface SignalReceiver {
  receive(input: {
    headers: Record<string, string | undefined>;
    body: string;
  }): Promise<{ ok: boolean; reason?: string }>;
}

function header(headers: Record<string, string | undefined>, name: string): string | undefined {
  return headers[name] ?? headers[name.toLowerCase()] ?? headers[name.toUpperCase()];
}

function parseSignature(raw: string): { t: string; v1: string[] } | null {
  let t: string | null = null;
  const v1: string[] = [];
  for (const part of raw.split(',')) {
    const [k, v] = part.trim().split('=');
    if (k === 't' && v) t = v;
    else if (k === 'v1' && v) v1.push(v);
  }
  return t && v1.length ? { t, v1 } : null;
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Verify a Nexus webhook (`X-Nexus-Signature: t=<ts>,v1=<hmac>`, HMAC-SHA256
 * over `<ts>.<rawBody>`) and dedupe on `X-Nexus-Event-Id`. The handler runs
 * once per event; a repeated delivery is acknowledged but not re-run.
 */
export function createSignalReceiver(config: SignalReceiverConfig): SignalReceiver {
  const seen = new Map<string, number>();
  const ttl = config.dedupeTtlMs ?? 5 * 60_000;
  return {
    async receive({ headers, body }) {
      const signature = header(headers, 'X-Nexus-Signature');
      const eventId = header(headers, 'X-Nexus-Event-Id');
      const event = header(headers, 'X-Nexus-Event');
      if (!signature || !eventId || !event) return { ok: false, reason: 'missing_headers' };
      const parsed = parseSignature(signature);
      if (!parsed) return { ok: false, reason: 'bad_signature' };

      let valid = false;
      for (const secret of config.secrets) {
        const expected = await hmacHex(secret, `${parsed.t}.${body}`);
        if (parsed.v1.includes(expected)) {
          valid = true;
          break;
        }
      }
      if (!valid) return { ok: false, reason: 'invalid_signature' };

      const now = Date.now();
      const last = seen.get(eventId);
      if (last !== undefined && now - last < ttl) return { ok: true, reason: 'duplicate' };
      seen.set(eventId, now);

      const payload = JSON.parse(body) as { data?: Record<string, unknown> };
      await config.handler({ eventId, event, data: payload.data ?? {} });
      return { ok: true };
    },
  };
}
