import { HomeCommandError, asRecord, str } from './command.js';
import type { HomePermissionGap } from './contracts.js';

const PERMISSION_HINT =
  /(permission|forbidden|unauthori[sz]ed|not authorized|access denied|elevation|grant required|not installed|install the app|no .* access|insufficient (scope|role))/i;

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
    const haystack = `${error.code ?? ''} ${error.message}`;
    return PERMISSION_HINT.test(haystack);
  }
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

  if (err.kind === 'permission_elevation_required') {
    return {
      kind: 'grant',
      message: err.message,
      command,
      elevation: err.elevation,
    };
  }

  if (err.kind === 'data_access_approval_required' || err.kind === 'sca_required') {
    return {
      kind: 'grant',
      message: err.message,
      command,
      elevation: err.dataAccessApproval ?? err.elevation,
    };
  }

  if (err.status === 401 || err.status === 403 || /org|tenant|membership/i.test(err.message)) {
    return { kind: 'org_access', message: err.message };
  }

  return { kind: 'grant', message: err.message, command, elevation: err.elevation };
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
