/**
 * Canvas manifest (`manifest.json`, version 1).
 *
 * Pure data. The SDK validates and sanitizes it; nothing in a manifest is
 * executed. Unknown fields are ignored so a newer canvas stays readable by an
 * older client, while malformed known fields produce a field-named error.
 */

export type CanvasCommandPermissions = {
  required?: string[];
  optional?: string[];
};

export type CanvasHttpPermission = {
  origin: string;
  methods?: string[];
  reason?: string;
};

export type CanvasClientEventPermission = {
  type: string;
  reason?: string;
};

export type CanvasLibrary = {
  name?: string;
  url: string;
  /** Subresource integrity (recommended). */
  integrity?: string;
  kind?: 'script' | 'style';
};

/** A Nexus OAuth app the canvas depends on (same vocabulary as the app manifest). */
export type CanvasAppDependency = {
  clientId: string;
  /** `all` or exact/prefix tool names the app exposes. */
  tools?: 'all' | string[];
  /** Optional app capabilities/object types the canvas needs. */
  capabilities?: string[];
  reason?: string;
};

export type CanvasAppPermissions = {
  required?: CanvasAppDependency[];
  optional?: CanvasAppDependency[];
};

/** Installed app as resolved by the host (grants + app manifest). */
export type InstalledCanvasApp = {
  clientId: string;
  name?: string;
  tools?: string[];
  capabilities?: string[];
  toolExposure?: 'none' | 'all' | 'allowlist' | 'blocklist';
};

export type CanvasAppDependencyGap = {
  clientId: string;
  kind: 'app' | 'tool' | 'capability';
  name?: string;
  message: string;
};

export type NexusCanvasManifest = {
  version: 1;
  name: string;
  description?: string;
  /** Relative entry file inside the canvas folder (default `index.html`). */
  entry?: string;
  ui?: {
    width?: number;
    height?: number;
    showDataDisclosure?: boolean;
  };
  permissions?: {
    commands?: CanvasCommandPermissions;
    http?: CanvasHttpPermission[];
    clientEvents?: CanvasClientEventPermission[];
    libs?: CanvasLibrary[];
    apps?: CanvasAppPermissions;
  };
};

export type CanvasManifestParseResult =
  | { ok: true; manifest: NexusCanvasManifest }
  | { ok: false; errors: string[] };

export type CanvasPermissionSummary = {
  requiredCommands: string[];
  optionalCommands: string[];
  http: CanvasHttpPermission[];
  clientEvents: string[];
  libs: CanvasLibrary[];
  apps: { required: CanvasAppDependency[]; optional: CanvasAppDependency[] };
};

const COMMAND_PATTERN = /^anx\.[a-z0-9][a-z0-9.*-]*$/i;
const METHOD_PATTERN = /^[A-Za-z]+$/;
const RELATIVE_PATH = /^(?!\/)(?!.*\.\.)[A-Za-z0-9._/-]+$/;
const MAX_COMMANDS = 64;
const MAX_HTTP = 16;
const MAX_EVENTS = 16;
const MAX_LIBS = 16;
const MAX_APPS = 16;
const TOOL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/;
const MAX_TEXT = 2000;

function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function stringList(
  value: unknown,
  field: string,
  errors: string[],
  opts: { pattern?: RegExp; max?: number; normalize?: (v: string) => string | null } = {},
): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push(`${field} must be an array`);
    return [];
  }
  const out: string[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = str(value[index]);
    if (!entry) {
      errors.push(`${field}[${index}] must be a non-empty string`);
      continue;
    }
    if (opts.pattern && !opts.pattern.test(entry)) {
      errors.push(`${field}[${index}] has an invalid format`);
      continue;
    }
    const normalized = opts.normalize ? opts.normalize(entry) : entry;
    if (!normalized) {
      errors.push(`${field}[${index}] is invalid`);
      continue;
    }
    if (!out.includes(normalized)) out.push(normalized);
  }
  if (opts.max && out.length > opts.max) {
    errors.push(`${field} must have at most ${opts.max} entries`);
  }
  return out;
}

function appDependency(
  raw: unknown,
  field: string,
  errors: string[],
): CanvasAppDependency | null {
  const rec = record(raw);
  if (!rec) {
    errors.push(`${field} must be an object`);
    return null;
  }
  const clientId = str(rec.clientId);
  if (!clientId) {
    errors.push(`${field}.clientId is required`);
    return null;
  }
  let tools: 'all' | string[] | undefined;
  if (rec.tools === 'all') tools = 'all';
  else if (rec.tools !== undefined) {
    const list = stringList(rec.tools, `${field}.tools`, errors, {
      pattern: TOOL_PATTERN,
      max: 128,
    });
    if (list.length) tools = list;
  }
  const capabilities = stringList(rec.capabilities, `${field}.capabilities`, errors, {
    max: 32,
  });
  return {
    clientId,
    ...(tools ? { tools } : {}),
    ...(capabilities.length ? { capabilities } : {}),
    ...(str(rec.reason) ? { reason: str(rec.reason) } : {}),
  };
}

function appList(
  raw: unknown,
  field: string,
  errors: string[],
): CanvasAppDependency[] | null {
  if (raw === undefined) return null;
  if (!Array.isArray(raw)) {
    errors.push(`${field} must be an array`);
    return null;
  }
  if (raw.length > MAX_APPS) errors.push(`${field} must have at most ${MAX_APPS} entries`);
  const out: CanvasAppDependency[] = [];
  raw.slice(0, MAX_APPS).forEach((entry, index) => {
    const dep = appDependency(entry, `${field}[${index}]`, errors);
    if (dep) out.push(dep);
  });
  return out.length ? out : null;
}

function parseApps(
  raw: unknown,
  errors: string[],
): CanvasAppPermissions | null {
  if (raw === undefined) return null;
  const rec = record(raw);
  if (!rec) {
    errors.push('permissions.apps must be an object');
    return null;
  }
  const required = appList(rec.required, 'permissions.apps.required', errors) ?? undefined;
  const optional = appList(rec.optional, 'permissions.apps.optional', errors) ?? undefined;
  if (!required && !optional) return null;
  return {
    ...(required ? { required } : {}),
    ...(optional ? { optional } : {}),
  };
}

/** Parse and validate a manifest object. */
export function parseCanvasManifest(raw: unknown): CanvasManifestParseResult {
  const errors: string[] = [];
  const rec = record(raw);
  if (!rec) return { ok: false, errors: ['manifest must be an object'] };

  if (rec.version !== 1) errors.push('version must be 1');

  const name = str(rec.name);
  if (!name) errors.push('name is required');
  else if (name.length > 120) errors.push('name must be 120 characters or fewer');

  const description = str(rec.description);
  if (description && description.length > MAX_TEXT) {
    errors.push(`description must be ${MAX_TEXT} characters or fewer`);
  }

  const entry = str(rec.entry);
  if (entry && !RELATIVE_PATH.test(entry)) {
    errors.push('entry must be a relative path inside the canvas folder');
  }

  const ui = record(rec.ui);
  const width = ui && typeof ui.width === 'number' && Number.isFinite(ui.width) ? ui.width : undefined;
  const height =
    ui && typeof ui.height === 'number' && Number.isFinite(ui.height) ? ui.height : undefined;
  const showDataDisclosure =
    ui && typeof ui.showDataDisclosure === 'boolean' ? ui.showDataDisclosure : undefined;

  const permissions = record(rec.permissions) ?? {};
  const commandsRec = record(permissions.commands) ?? {};
  const requiredCommands = stringList(
    commandsRec.required,
    'permissions.commands.required',
    errors,
    { pattern: COMMAND_PATTERN, max: MAX_COMMANDS },
  );
  const optionalCommands = stringList(
    commandsRec.optional,
    'permissions.commands.optional',
    errors,
    { pattern: COMMAND_PATTERN, max: MAX_COMMANDS },
  );
  for (const command of optionalCommands) {
    if (requiredCommands.includes(command)) {
      errors.push(`permissions.commands.optional contains ${command} which is already required`);
    }
  }

  const http: CanvasHttpPermission[] = [];
  if (permissions.http !== undefined) {
    if (!Array.isArray(permissions.http)) {
      errors.push('permissions.http must be an array');
    } else {
      if (permissions.http.length > MAX_HTTP) {
        errors.push(`permissions.http must have at most ${MAX_HTTP} entries`);
      }
      permissions.http.slice(0, MAX_HTTP).forEach((entryRaw, index) => {
        const entryRec = record(entryRaw);
        const field = `permissions.http[${index}]`;
        const originRaw = str(entryRec?.origin);
        const origin = originRaw ? normalizeOrigin(originRaw) : null;
        if (!origin) {
          errors.push(`${field}.origin must be an absolute http(s) origin`);
          return;
        }
        const methods = stringList(entryRec?.methods, `${field}.methods`, errors, {
          pattern: METHOD_PATTERN,
          max: 8,
          normalize: (method) => method.toUpperCase(),
        });
        http.push({
          origin,
          methods: methods.length ? methods : ['GET'],
          ...(str(entryRec?.reason) ? { reason: str(entryRec?.reason) } : {}),
        });
      });
    }
  }

  const clientEvents: CanvasClientEventPermission[] = [];
  if (permissions.clientEvents !== undefined) {
    if (!Array.isArray(permissions.clientEvents)) {
      errors.push('permissions.clientEvents must be an array');
    } else {
      if (permissions.clientEvents.length > MAX_EVENTS) {
        errors.push(`permissions.clientEvents must have at most ${MAX_EVENTS} entries`);
      }
      permissions.clientEvents.slice(0, MAX_EVENTS).forEach((entryRaw, index) => {
        const entryRec = record(entryRaw);
        const type = str(entryRec?.type);
        if (!type) errors.push(`permissions.clientEvents[${index}].type is required`);
        else {
          clientEvents.push({
            type,
            ...(str(entryRec?.reason) ? { reason: str(entryRec?.reason) } : {}),
          });
        }
      });
    }
  }

  const libs: CanvasLibrary[] = [];
  if (permissions.libs !== undefined) {
    if (!Array.isArray(permissions.libs)) {
      errors.push('permissions.libs must be an array');
    } else {
      if (permissions.libs.length > MAX_LIBS) {
        errors.push(`permissions.libs must have at most ${MAX_LIBS} entries`);
      }
      permissions.libs.slice(0, MAX_LIBS).forEach((entryRaw, index) => {
        const entryRec = record(entryRaw);
        const field = `permissions.libs[${index}]`;
        const url = str(entryRec?.url);
        if (!url || !normalizeOrigin(url)) {
          errors.push(`${field}.url must be an absolute http(s) URL`);
          return;
        }
        const kindRaw = str(entryRec?.kind);
        libs.push({
          url,
          ...(str(entryRec?.name) ? { name: str(entryRec?.name) } : {}),
          ...(str(entryRec?.integrity) ? { integrity: str(entryRec?.integrity) } : {}),
          ...(kindRaw === 'script' || kindRaw === 'style' ? { kind: kindRaw } : {}),
        });
      });
    }
  }

  if (errors.length) return { ok: false, errors };

  const apps = parseApps(permissions.apps, errors);
  if (errors.length) return { ok: false, errors };

  const manifest: NexusCanvasManifest = {
    version: 1,
    name: name!,
    ...(description ? { description } : {}),
    ...(entry ? { entry } : {}),
    ...(width !== undefined || height !== undefined || showDataDisclosure !== undefined
      ? {
          ui: {
            ...(width !== undefined ? { width } : {}),
            ...(height !== undefined ? { height } : {}),
            ...(showDataDisclosure !== undefined ? { showDataDisclosure } : {}),
          },
        }
      : {}),
    ...(Object.keys(permissions).length
      ? {
          permissions: {
            ...(requiredCommands.length || optionalCommands.length
              ? {
                  commands: {
                    ...(requiredCommands.length ? { required: requiredCommands } : {}),
                    ...(optionalCommands.length ? { optional: optionalCommands } : {}),
                  },
                }
              : {}),
            ...(http.length ? { http } : {}),
            ...(clientEvents.length ? { clientEvents } : {}),
            ...(libs.length ? { libs } : {}),
            ...(apps ? { apps } : {}),
          },
        }
      : {}),
  };

  return { ok: true, manifest };
}

/** A compact description for the canvas permission/disclosure panel. */
export function describeCanvasPermissions(
  manifest: NexusCanvasManifest,
): CanvasPermissionSummary {
  return {
    requiredCommands: [...(manifest.permissions?.commands?.required ?? [])],
    optionalCommands: [...(manifest.permissions?.commands?.optional ?? [])],
    http: (manifest.permissions?.http ?? []).map((row) => ({
      origin: row.origin,
      methods: row.methods ?? ['GET'],
      ...(row.reason ? { reason: row.reason } : {}),
    })),
    clientEvents: (manifest.permissions?.clientEvents ?? []).map((row) => row.type),
    libs: [...(manifest.permissions?.libs ?? [])],
    apps: {
      required: [...(manifest.permissions?.apps?.required ?? [])],
      optional: [...(manifest.permissions?.apps?.optional ?? [])],
    },
  };
}

function matchesTool(patterns: string[], tool: string): boolean {
  return patterns.some((pattern) => {
    if (pattern === tool) return true;
    return pattern.endsWith('*') && tool.startsWith(pattern.slice(0, -1));
  });
}

/**
 * Validate the canvas' Nexus app dependencies against the apps installed for the
 * caller. Never throws and never blocks the canvas: the viewer shows the gaps and
 * logs them; only the affected calls fail.
 */
export function validateCanvasAppDependencies(
  manifest: NexusCanvasManifest,
  installed: InstalledCanvasApp[],
): { ok: boolean; gaps: CanvasAppDependencyGap[] } {
  const byId = new Map(installed.map((app) => [app.clientId, app]));
  const dependencies = [
    ...(manifest.permissions?.apps?.required ?? []),
    ...(manifest.permissions?.apps?.optional ?? []),
  ];
  const gaps: CanvasAppDependencyGap[] = [];

  for (const dep of dependencies) {
    const app = byId.get(dep.clientId);
    const name = app?.name || dep.clientId;
    if (!app) {
      gaps.push({
        clientId: dep.clientId,
        kind: 'app',
        message: `Nexus app ${name} is not installed for this identity`,
      });
      continue;
    }
    if (dep.tools && dep.tools !== 'all' && app.toolExposure !== 'all') {
      for (const tool of dep.tools) {
        if (!matchesTool(app.tools ?? [], tool)) {
          gaps.push({
            clientId: dep.clientId,
            kind: 'tool',
            name: app.name,
            message: `${name} does not expose ${tool}`,
          });
        }
      }
    }
    for (const capability of dep.capabilities ?? []) {
      if (!(app.capabilities ?? []).includes(capability)) {
        gaps.push({
          clientId: dep.clientId,
          kind: 'capability',
          name: app.name,
          message: `${name} does not declare the ${capability} capability`,
        });
      }
    }
  }

  return { ok: gaps.length === 0, gaps };
}

function matchesPattern(pattern: string, command: string): boolean {
  if (pattern === command) return true;
  if (!pattern.endsWith('*')) return false;
  return command.startsWith(pattern.slice(0, -1));
}

/**
 * Whether a command may run. Required commands are always allowed after the
 * disclosure; optional ones only when the viewer granted that exact pattern.
 */
export function isCommandAllowed(
  manifest: NexusCanvasManifest,
  command: string,
  grantedOptional: Iterable<string> = [],
): boolean {
  const required = manifest.permissions?.commands?.required ?? [];
  if (required.some((pattern) => matchesPattern(pattern, command))) return true;
  const optional = manifest.permissions?.commands?.optional ?? [];
  const granted = new Set(grantedOptional);
  return optional.some(
    (pattern) => granted.has(pattern) && matchesPattern(pattern, command),
  );
}

/** Whether an outbound HTTP request matches the manifest origin/method list. */
export function isHttpAllowed(
  manifest: NexusCanvasManifest,
  url: string,
  method = 'GET',
): boolean {
  let origin: string | null = null;
  try {
    origin = new URL(url).origin;
  } catch {
    return false;
  }
  const upper = String(method ?? 'GET').toUpperCase();
  return (manifest.permissions?.http ?? []).some(
    (row) =>
      row.origin === origin &&
      (row.methods ?? ['GET']).map((m) => m.toUpperCase()).includes(upper),
  );
}

/** Whether the canvas may ask the host to perform a client action. */
export function isClientEventAllowed(
  manifest: NexusCanvasManifest,
  type: string,
): boolean {
  return (manifest.permissions?.clientEvents ?? []).some((row) => row.type === type);
}
