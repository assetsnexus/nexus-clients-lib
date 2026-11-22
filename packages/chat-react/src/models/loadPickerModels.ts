import type { CommandClient } from '@nexus/chat-core';
import { mergeEntitledModelsForPicker } from './mergeEntitledModels.js';
import { mapCatalogRow, mergePickerModels } from './picker-map.js';
import type { PickerModel } from './picker-types.js';

export { mapCatalogRow, mergePickerModels };

function unwrap(result: unknown): Record<string, unknown> {
  if (!result || typeof result !== 'object') return {};
  const r = result as Record<string, unknown>;
  if (r.data && typeof r.data === 'object') return r.data as Record<string, unknown>;
  if (r.responseObject && typeof r.responseObject === 'object') {
    return r.responseObject as Record<string, unknown>;
  }
  if (r.response && typeof r.response === 'object') {
    const response = r.response as Record<string, unknown>;
    if (response.responseObject && typeof response.responseObject === 'object') {
      return response.responseObject as Record<string, unknown>;
    }
    return response;
  }
  return r;
}

function isCommandOk(result: unknown): boolean {
  if (!result || typeof result !== 'object') return false;
  if ('ok' in result && (result as { ok?: boolean }).ok === false) return false;
  return true;
}

function entitlementsFailed(result: unknown): boolean {
  if (!result || typeof result !== 'object') return true;
  return (result as { ok?: boolean }).ok !== true;
}

function entitlementsErrorMessage(result: unknown): string {
  if (result && typeof result === 'object') {
    const row = result as { message?: unknown; error?: unknown };
    if (typeof row.message === 'string' && row.message.trim()) return row.message;
    if (typeof row.error === 'string' && row.error.trim()) return row.error;
  }
  return 'entitlements.list failed';
}

function rowsFrom(payload: Record<string, unknown>): Record<string, unknown>[] {
  if (Array.isArray(payload.models)) return payload.models as Record<string, unknown>[];
  if (Array.isArray(payload.items)) return payload.items as Record<string, unknown>[];
  return [];
}

/** True when the entitlements payload actually seeds at least one model. */
function hasEntitlementRows(payload: Record<string, unknown>): boolean {
  if (Array.isArray(payload.models) && payload.models.length) return true;
  const bySource = payload.bySource;
  if (bySource && typeof bySource === 'object') {
    return Object.values(bySource).some((rows) => Array.isArray(rows) && rows.length > 0);
  }
  return false;
}

/**
 * Same three commands as portal `loadEntitledModelsForPicker`:
 * entitlements seed the picker; available + models.list enrich.
 * `models.available` stays unscoped. An agentId there fail-closes the catalog.
 * `employeeId` is the virtual employee, so an app-bound agent uses the owner catalog.
 */
export async function loadPickerModels(
  client: CommandClient,
  opts?: { employeeId?: string | null },
): Promise<PickerModel[]> {
  const employeeId = typeof opts?.employeeId === 'string' ? opts.employeeId.trim() : '';
  const [availableResult, catalogResult] = await Promise.all([
    client.send('anx.inference.models.available', {}),
    client.send('anx.inference.models.list', { publishedOnly: false }),
  ]);
  let entitlementsResult = await client.send(
    'anx.ai-agents.entitlements.list',
    employeeId ? { employeeId } : {},
  );
  if (employeeId) {
    const payload = unwrap(entitlementsResult);
    if (entitlementsFailed(entitlementsResult) || !hasEntitlementRows(payload)) {
      // An app-bound agent can be owned by an app/org with no AI subscription.
      // Fall back to the caller's own subscriptions so the picker is not empty.
      entitlementsResult = await client.send('anx.ai-agents.entitlements.list', {});
    }
  }
  if (entitlementsFailed(entitlementsResult)) {
    throw new Error(entitlementsErrorMessage(entitlementsResult));
  }
  const availableRows = isCommandOk(availableResult) ? rowsFrom(unwrap(availableResult)) : [];
  const catalogRows = isCommandOk(catalogResult) ? rowsFrom(unwrap(catalogResult)) : [];
  const entitlementsPayload = unwrap(entitlementsResult);
  const models = mergeEntitledModelsForPicker({
    availableRows,
    catalogRows,
    entitlementsPayload,
  });
  const rawDefault = entitlementsPayload.defaultModel ?? entitlementsPayload.defaultModelId;
  const defaultModelId = typeof rawDefault === 'string' && rawDefault.trim() ? rawDefault.trim() : null;
  return Object.assign(models, { defaultModelId });
}

export function buildModelOverride(
  selectedId: string | null | undefined,
  models: PickerModel[],
): import('@nexus/chat-core').ChatModelOverride | null {
  const id = selectedId == null ? '' : String(selectedId).trim();
  if (!id || id === '__agent_default__') return null;
  const hit = models.find((m) => m.id === id || m.modelRef === id);
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const catalogId = hit?.modelRef || hit?.id || id;
  const raw = String(catalogId).replace(/^static:/i, '');
  let modelId: string;
  if (uuidRe.test(raw)) modelId = raw;
  else if (String(catalogId).startsWith('static:')) modelId = String(catalogId);
  else modelId = `static:${raw}`;
  const override: import('@nexus/chat-core').ChatModelOverride = { modelId };
  if (hit?.externalModelId) override.externalModelId = hit.externalModelId;
  if (hit?.preferredHostingType) override.preferredHostingType = hit.preferredHostingType;
  if (typeof hit?.visionSupported === 'boolean') override.visionSupported = hit.visionSupported;
  return override;
}
