import { HomeCommandError, asRecord, str } from './command.js';
import type { HomePermissionGap } from './contracts.js';

const PERMISSION_HINT =
  /(permission|forbidden|unauthori[sz]ed|not authorized|access denied|elevation|grant required|not installed|install the app|no .* access|insufficient (scope|role)|not allowed|command_not_allowed|app_command_forbidden|app_access_forbidden|no nexus grant|needs nexus login|org membership)/i;

/**
 * Codes that mean "the app's grant does not cover this yet".
 *
 * Kept explicit so a code is never mistaken for a generic failure just because
 * its wording does not match `PERMISSION_HINT`. `COMMAND_NOT_ALLOWED` is the
 * BFF's own allowlist rejection; `APP_COMMAND_FORBIDDEN` / `APP_ACCESS_FORBIDDEN`
 * are the region's grant gate; `NO_NEXUS_GRANT` / `NEEDS_NEXUS_LOGIN` mean the
 * person has not connected (or must reconnect) Nexus.
 */
const GRANT_CODES = new Set([
  'COMMAND_NOT_ALLOWED',
  'APP_COMMAND_FORBIDDEN',
  'APP_ACCESS_FORBIDDEN',
  'NO_NEXUS_GRANT',
  'NEEDS_NEXUS_LOGIN',
  'PERMISSION_ELEVATION_REQUIRED',
  'DATA_ACCESS_APPROVAL_REQUIRED',
  'SCA_REQUIRED',
]);

const ORG_CODES = new Set(['ORG_MEMBERSHIP_REQUIRED', 'ORG_ACCESS_REQUIRED', 'TENANT_REQUIRED']);

/**
 * Human copy for a grant gap. The raw region/BFF code is never shown above the
 * Grant-access button; the code stays on `error.code` for telemetry.
 */
const GRANT_MESSAGES: Record<string, string> = {
  COMMAND_NOT_ALLOWED: 'This app needs access to show this.',
  APP_COMMAND_FORBIDDEN: 'This app needs access to show this.',
  APP_ACCESS_FORBIDDEN: 'This app needs access to show this.',
  NO_NEXUS_GRANT: 'Sign in with Nexus to see this.',
  NEEDS_NEXUS_LOGIN: 'Sign in with Nexus to see this.',
};

function grantMessage(code: string, fallback: string): string {
  return GRANT_MESSAGES[code] ?? fallback;
}

/**
 * Capability set a command belongs to, matching the region's consent groups.
 * Lets a host build a targeted grant request ("this widget needs `work`")
 * instead of asking for every scope again. Unknown commands return `undefined`
 * and the host falls back to the app's full requested set.
 */
const COMMAND_SCOPE: ReadonlyArray<readonly [RegExp, string]> = [
  [/^anx\.(tasks|projects|notes|objects)\./, 'work'],
  [/^anx\.crm\./, 'crm'],
  [/^anx\.notification\./, 'notifications'],
  [/^anx\.(file|storage)\./, 'files'],
  [/^anx\.communicate\./, 'chat:conversations'],
  [/^anx\.(inference\.(stt|tts|realtime)|agents\.voice-channel)\./, 'voice'],
  [/^anx\.ai-agents\.(app-installs|app-agent)\./, 'app-agent'],
];

export function grantScopeForCommand(command?: string): string | undefined {
  if (!command) return undefined;
  for (const [pattern, scope] of COMMAND_SCOPE) {
    if (pattern.test(command)) return scope;
  }
  return undefined;
}

function installClientId(details: unknown): string | undefined {
  const rec = asRecord(details);
  const action = asRecord(rec.action);
  const fromAction = str(action.clientId) || str(action.appClientId);
  if (fromAction) return fromAction;
  return (
    str(rec.clientId) ||
    str(rec.appClientId) ||
    str(rec.oauthClientId) ||
    str(asRecord(rec.data).clientId)
  );
}

function codeOf(error: unknown): string {
  if (error instanceof HomeCommandError) return String(error.code ?? error.kind ?? '').toUpperCase();
  return String(str(asRecord(error).code) ?? '').toUpperCase();
}

/**
 * True when the failure is an access/permission problem rather than a real
 * error. Widgets then render a grant CTA (`status: 'permission'`) instead of an
 * "unavailable" error.
 */
export function isPermissionError(error: unknown): boolean {
  if (error instanceof HomeCommandError) {
    if (
      error.kind === 'permission_elevation_required' ||
      error.kind === 'data_access_approval_required' ||
      error.kind === 'sca_required'
    ) {
      return true;
    }
    if (error.status === 401 || error.status === 403) return true;
    if (GRANT_CODES.has(codeOf(error)) || ORG_CODES.has(codeOf(error))) return true;
    const haystack = `${error.code ?? ''} ${error.message}`;
    return PERMISSION_HINT.test(haystack);
  }
  if (GRANT_CODES.has(codeOf(error)) || ORG_CODES.has(codeOf(error))) return true;
  const message = error instanceof Error ? error.message : String(error ?? '');
  return PERMISSION_HINT.test(message);
}

/**
 * Normalize any command failure into a renderable gap. Returns `null` for
 * failures that are not about permissions (callers then use `status: 'error'`).
 */
export function normalizePermissionGap(
  error: unknown,
  command?: string,
): HomePermissionGap | null {
  if (!isPermissionError(error)) return null;

  const err =
    error instanceof HomeCommandError
      ? error
      : new HomeCommandError({
          message: error instanceof Error ? error.message : 'Access denied',
          details: error,
        });

  const code = codeOf(error);
  const clientId = installClientId(err.details);
  if (
    clientId &&
    /(install|not installed|no nexus grant)/i.test(`${err.code ?? ''} ${err.message}`)
  ) {
    return {
      kind: 'install_app',
      clientId,
      message: err.message,
      appName: str(asRecord(err.details).appName) || str(asRecord(err.details).name),
    };
  }

  // A grant gap is checked before the 401/403 → org_access fallback: the BFF
  // returns 403 for its own allowlist, and the region returns 403 for a missing
  // command scope. Both mean "expand the grant", not "you lack an org".
  if (
    GRANT_CODES.has(code) ||
    err.kind === 'permission_elevation_required' ||
    err.kind === 'data_access_approval_required' ||
    err.kind === 'sca_required'
  ) {
    return {
      kind: 'grant',
      message: grantMessage(code, err.message),
      command,
      elevation: err.elevation ?? err.dataAccessApproval,
    };
  }

  if (ORG_CODES.has(code)) {
    return { kind: 'org_access', message: err.message };
  }

  if (err.status === 401 || err.status === 403 || /org|tenant|membership/i.test(err.message)) {
    return { kind: 'org_access', message: err.message };
  }

  return { kind: 'grant', message: grantMessage(code, err.message), command, elevation: err.elevation };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  const rec = asRecord(error);
  return str(rec.message) || 'Something went wrong';
}

export function errorCode(error: unknown): string | undefined {
  if (error instanceof HomeCommandError) return error.code ?? error.kind;
  return str(asRecord(error).code);
}
