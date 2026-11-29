/**
 * Command envelope helpers.
 *
 * Hosts differ: chat-react's `CommandClient.send` may resolve to a chat-core
 * `SendResult` (`{ok,data}`), a region envelope (`{responseCode,responseObject}`)
 * or a raw payload. Normalize all three here so widget loaders stay simple and
 * a failed command is never mistaken for an empty list.
 */

export class HomeCommandError extends Error {
  readonly kind?: string;
  readonly code?: string;
  readonly status?: number;
  readonly elevation?: unknown;
  readonly dataAccessApproval?: unknown;
  readonly details?: unknown;

  constructor(input: {
    message: string;
    kind?: string;
    code?: string;
    status?: number;
    elevation?: unknown;
    dataAccessApproval?: unknown;
    details?: unknown;
  }) {
    super(input.message);
    this.name = 'HomeCommandError';
    this.kind = input.kind;
    this.code = input.code;
    this.status = input.status;
    this.elevation = input.elevation;
    this.dataAccessApproval = input.dataAccessApproval;
    this.details = input.details;
  }
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

/**
 * Returns the useful payload. Throws `HomeCommandError` for chat-core soft
 * failures and region error envelopes.
 */
export function unwrapCommandResult(result: unknown): unknown {
  const rec = record(result);
  if (!rec) return result;

  if (rec.ok === false) {
    const kind = typeof rec.kind === 'string' ? rec.kind : undefined;
    const message =
      typeof rec.message === 'string' && rec.message.trim()
        ? rec.message
        : 'The command failed';
    throw new HomeCommandError({
      message,
      kind,
      code: typeof rec.code === 'string' ? rec.code : undefined,
      elevation: rec.permissionElevation,
      dataAccessApproval: rec.dataAccessApproval,
      details: rec.error ?? rec,
    });
  }

  if (typeof rec.responseCode === 'number' && rec.responseCode >= 400) {
    const errors = Array.isArray(rec.errorObjects) ? rec.errorObjects : [];
    const first = record(errors[0]);
    throw new HomeCommandError({
      message:
        typeof first?.message === 'string' && first.message.trim()
          ? first.message
          : `The command returned ${rec.responseCode}`,
      status: rec.responseCode,
      code: typeof first?.code === 'string' ? first.code : undefined,
      details: rec,
    });
  }

  return rec.data ?? rec.responseObject ?? result;
}

/** Array coercion for the several list shapes region commands return. */
export function asArray(value: unknown): unknown[] {
  return listFrom(value);
}

/**
 * Array coercion with command-specific container keys first (e.g.
 * `{notifications:[…]}`, `{installs:[…]}`), then the generic shapes.
 */
export function listFrom(value: unknown, ...keys: string[]): unknown[] {
  if (Array.isArray(value)) return value;
  const rec = record(value);
  if (!rec) return [];
  for (const key of [...keys, 'items', 'rows', 'results', 'objects', 'options']) {
    if (Array.isArray(rec[key])) return rec[key] as unknown[];
  }
  return [];
}

export function asRecord(value: unknown): Record<string, unknown> {
  return record(value) ?? {};
}

export function str(value: unknown): string | undefined {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return undefined;
}

export function num(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

export function bool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

/** First defined non-empty string among the candidates. */
export function firstStr(...values: unknown[]): string | undefined {
  for (const value of values) {
    const hit = str(value);
    if (hit) return hit;
  }
  return undefined;
}

/** ISO string for a date-ish value, preserving strings the server formatted. */
export function iso(value: unknown): string | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  const s = str(value);
  if (!s) return undefined;
  const at = Date.parse(s);
  return Number.isNaN(at) ? s : new Date(at).toISOString();
}
