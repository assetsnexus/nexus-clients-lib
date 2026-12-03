/**
 * Network edge editing helpers for a composition.
 *
 * Pure functions over the `VisualModel` network schema (interface endpoints,
 * not shape ids). Reusable by the asset viewer, cluster editor, product 3D
 * views and any future composition view. New cables are still authored in the
 * schematic/blueprint editor; this module moves/removes/adds existing edges.
 */

import type { CompositionEdge, CompositionNetwork } from './network-schema';
import { type VisualModel } from './schema';
import { applyAddEdge, rejectEdge } from './networks';

export type EdgeEndpoint = 'from' | 'to';

function findNetwork(model: VisualModel, networkId: string): CompositionNetwork | null {
  return (model.networks || []).find((row) => row && row.id === networkId) || null;
}

/** Add an edge between two interfaces (validated by the existing rules). */
export function addEdge(
  model: VisualModel,
  networkId: string,
  fromInterfaceId: string,
  toInterfaceId: string,
  id?: string,
): string | null {
  return applyAddEdge(model, { networkId, fromInterfaceId, toInterfaceId, id });
}

/** Remove an edge from a network. */
export function removeEdge(model: VisualModel, networkId: string, edgeId: string): string | null {
  const network = findNetwork(model, networkId);
  if (!network) return `unknown network "${networkId}"`;
  const index = network.edges.findIndex((edge) => edge.id === edgeId);
  if (index < 0) return `unknown edge "${edgeId}"`;
  network.edges.splice(index, 1);
  return null;
}

/**
 * Move one endpoint of an edge to another interface. The edge is temporarily
 * removed so the duplicate/cycle checks see the new topology, then restored on
 * failure.
 */
export function moveEdgeEndpoint(
  model: VisualModel,
  networkId: string,
  edgeId: string,
  endpoint: EdgeEndpoint,
  interfaceId: string,
): string | null {
  const network = findNetwork(model, networkId);
  if (!network) return `unknown network "${networkId}"`;
  const edge = network.edges.find((row) => row.id === edgeId);
  if (!edge) return `unknown edge "${edgeId}"`;
  const from = endpoint === 'from' ? interfaceId : edge.fromInterfaceId;
  const to = endpoint === 'to' ? interfaceId : edge.toInterfaceId;
  return replaceEdge(model, network, edge, from, to);
}

/** Move both endpoints of an edge. */
export function moveEdge(
  model: VisualModel,
  networkId: string,
  edgeId: string,
  fromInterfaceId: string,
  toInterfaceId: string,
): string | null {
  const network = findNetwork(model, networkId);
  if (!network) return `unknown network "${networkId}"`;
  const edge = network.edges.find((row) => row.id === edgeId);
  if (!edge) return `unknown edge "${edgeId}"`;
  return replaceEdge(model, network, edge, fromInterfaceId, toInterfaceId);
}

function replaceEdge(
  model: VisualModel,
  network: CompositionNetwork,
  edge: CompositionEdge,
  fromInterfaceId: string,
  toInterfaceId: string,
): string | null {
  const index = network.edges.indexOf(edge);
  if (index < 0) return `unknown edge "${edge.id}"`;
  network.edges.splice(index, 1);
  const reason = rejectEdge(model, network, fromInterfaceId, toInterfaceId);
  if (reason) {
    network.edges.splice(index, 0, edge);
    return reason;
  }
  network.edges.splice(index, 0, { ...edge, fromInterfaceId, toInterfaceId });
  return null;
}
