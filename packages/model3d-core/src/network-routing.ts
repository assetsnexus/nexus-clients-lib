/**
 * Schematic → 3D network auto-routing.
 *
 * The blueprint schematic is a 2D wiring graph (`routes` with a `net` /
 * `mediumId`). The 3D composition stores interface-based `networks`. This module
 * groups the schematic routes into candidate networks and reports which ones are
 * not yet in the 3D model, so a viewer can preview/auto-add them.
 *
 * Length verification is advisory: a fixed schematic length that does not match
 * the measured 3D edge length is a warning, never a blocker (the 3D model is
 * optional).
 */

import type { CompositionNetwork, NetworkKind, NetworkMedium } from './network-schema';
import { networkMedium } from './network-schema';

export interface SchematicRouteLike {
  id?: string;
  mediumId?: string;
  label?: string;
  properties?: {
    net?: string;
    conductor?: string;
    crossSectionMm2?: number;
    /** Fixed length from the schematic (metres). Optional. */
    lengthM?: number;
  };
  segments?: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export interface SchematicNetworkGroup {
  id: string;
  name: string;
  type: NetworkMedium;
  kind: NetworkKind;
  routeIds: string[];
  /** Sum of fixed route lengths, when the schematic provides them. */
  lengthM?: number;
}

/** Group schematic routes by their `net` (fallback: medium / route id). */
export function schematicRouteGroups(routes: SchematicRouteLike[]): SchematicNetworkGroup[] {
  const byNet = new Map<string, SchematicNetworkGroup>();
  for (const route of routes || []) {
    const net = String(route?.properties?.net || route?.mediumId || route?.id || '').trim();
    if (!net) continue;
    const id = `sch:${net}`;
    if (!byNet.has(id)) {
      byNet.set(id, {
        id,
        name: net,
        type: networkMedium(route.mediumId || 'electric'),
        kind: 'shared_multidrop',
        routeIds: [],
      });
    }
    const group = byNet.get(id)!;
    group.routeIds.push(String(route.id || ''));
    const len = Number(route?.properties?.lengthM);
    if (Number.isFinite(len) && len > 0) group.lengthM = (group.lengthM || 0) + len;
  }
  return Array.from(byNet.values());
}

/** Schematic groups that have no matching 3D network yet. */
export function missingSchematicNetworks(
  routes: SchematicRouteLike[],
  existingNetworks: CompositionNetwork[],
): SchematicNetworkGroup[] {
  const existing = new Set((existingNetworks || []).map((n) => n && n.id).filter(Boolean));
  return schematicRouteGroups(routes).filter((group) => !existing.has(group.id));
}

/** Build the 3D networks for the missing schematic groups (no edges yet). */
export function autoRouteNetworks(
  routes: SchematicRouteLike[],
  existingNetworks: CompositionNetwork[],
): CompositionNetwork[] {
  return missingSchematicNetworks(routes, existingNetworks).map((group) => ({
    id: group.id,
    name: group.name,
    type: group.type,
    kind: group.kind,
    edges: [],
  }));
}

export interface LengthWarning {
  groupId: string;
  name: string;
  fixedLengthM: number;
  measuredLengthM: number;
  deltaM: number;
  message: string;
}

/**
 * Compare a fixed schematic length with the measured 3D length.
 * Returns null when there is no fixed length or the delta is within tolerance.
 */
export function networkLengthWarning(
  group: SchematicNetworkGroup,
  measuredLengthM: number,
  toleranceM = 0.05,
): LengthWarning | null {
  const fixed = Number(group?.lengthM);
  const measured = Number(measuredLengthM);
  if (!Number.isFinite(fixed) || fixed <= 0) return null;
  if (!Number.isFinite(measured) || measured < 0) return null;
  const delta = measured - fixed;
  if (Math.abs(delta) <= toleranceM) return null;
  return {
    groupId: group.id,
    name: group.name,
    fixedLengthM: fixed,
    measuredLengthM: measured,
    deltaM: delta,
    message: `Schematic length ${fixed.toFixed(2)} m vs 3D ${measured.toFixed(2)} m (${delta >= 0 ? '+' : ''}${delta.toFixed(2)} m)`,
  };
}
