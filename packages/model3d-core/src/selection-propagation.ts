/**
 * Selection wiring propagation.
 *
 * Build a graph of placed modules (slot instances) joined by cables — both
 * 3D-routed `visualModel.networks` edges and blueprint schematic routes — then
 * walk it from a selected module. The viewer uses the result to glow the
 * connected modules and cables, dimming per hop and recolouring when the walk
 * crosses into another bus.
 *
 * Framework-free: no THREE, no Vue. The caller renders the hits.
 */

import { findShape, normalizeModel, type VisualModel } from './schema';
import { networkMedium } from './network-schema';

export interface SchematicSymbolLike {
  id?: string;
  slotInstanceId?: string | null;
  x?: number;
  y?: number;
}

export interface WiringSchematicRoute {
  id?: string;
  mediumId?: string;
  properties?: { net?: string; protocol?: string; [key: string]: unknown };
  segments?: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export interface SchematicLike {
  symbols?: SchematicSymbolLike[];
  routes?: WiringSchematicRoute[];
}

export interface WiringEdge {
  id: string;
  /** Slot instance id. */
  from: string;
  /** Slot instance id. */
  to: string;
  source: 'network' | 'schematic';
  busId: string | null;
  medium: string | null;
  networkId: string | null;
  routeIds: string[];
}

export interface WiringGraph {
  nodes: string[];
  edges: WiringEdge[];
  adjacency: Map<string, WiringEdge[]>;
}

export interface WiringGraphOptions {
  includeNetworks?: boolean;
  includeSchematic?: boolean;
}

export interface PropagationOptions {
  /** Hops past the selected module. Clamped to 0..10. Default 1. */
  maxHops?: number;
  /** Floor for the per-hop glow intensity. Default 0.15. */
  minIntensity?: number;
  /** Per-hop intensity multiplier. Default 0.6. */
  decay?: number;
}

export interface PropagationHit {
  slotInstanceId: string;
  hop: number;
  intensity: number;
  busId: string | null;
  medium: string | null;
  color: string;
  viaEdgeId: string;
}

export const MAX_PROPAGATION_HOPS = 10;
export const DEFAULT_PROPAGATION_HOPS = 1;
export const DEFAULT_PROPAGATION_MIN_INTENSITY = 0.15;
export const DEFAULT_PROPAGATION_DECAY = 0.6;

const BUS_PALETTE = [
  '#f59e0b',
  '#ef4444',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
  '#14b8a6',
  '#eab308',
  '#ec4899',
];

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

/** Stable colour for a bus; data media keep their family colour. */
export function busColor(busId: string | null, medium: string | null): string {
  if (medium === 'ethernet') return '#7c3aed';
  if (medium === 'wifi') return '#0ea5e9';
  if (medium === 'water') return '#1d7a9c';
  if (!busId) return '#f59e0b';
  return BUS_PALETTE[hashString(busId) % BUS_PALETTE.length];
}

function clampHops(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_PROPAGATION_HOPS;
  return Math.max(0, Math.min(MAX_PROPAGATION_HOPS, Math.round(n)));
}

function clamp01(value: unknown, fallback: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function nearestSymbolSlot(
  symbols: SchematicSymbolLike[],
  x: number,
  y: number,
  nodes: Set<string>,
): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const sym of symbols) {
    const slot = sym && sym.slotInstanceId;
    if (!slot || !nodes.has(slot)) continue;
    const d = Math.hypot((Number(sym.x) || 0) - x, (Number(sym.y) || 0) - y);
    if (d < bestD) {
      bestD = d;
      best = slot;
    }
  }
  return best;
}

/**
 * Build the module wiring graph from a composition and its schematic.
 * Nodes are `component_ref` slot instances; edges are 3D network edges and
 * schematic route segments (mapped to the nearest placed module).
 */
export function buildWiringGraph(
  visualModel: VisualModel | null | undefined,
  schematic: SchematicLike | null | undefined,
  options: WiringGraphOptions = {},
): WiringGraph {
  const includeNetworks = options.includeNetworks !== false;
  const includeSchematic = options.includeSchematic !== false;
  const model = normalizeModel(visualModel || {});

  const nodes: string[] = [];
  const nodeSet = new Set<string>();
  for (const shape of model.shapes) {
    if (shape.type !== 'component_ref') continue;
    const slot = shape.slotInstanceId;
    if (!slot || nodeSet.has(slot)) continue;
    nodeSet.add(slot);
    nodes.push(slot);
  }

  const edges: WiringEdge[] = [];
  const seen = new Set<string>();
  const addEdge = (edge: WiringEdge): void => {
    if (!edge.from || !edge.to || edge.from === edge.to) return;
    if (!nodeSet.has(edge.from) || !nodeSet.has(edge.to)) return;
    const key = `${edge.from}|${edge.to}|${edge.busId || ''}`;
    if (seen.has(key)) return;
    seen.add(key);
    edges.push(edge);
  };

  if (includeNetworks) {
    const shapeByInterface = new Map<string, string>();
    for (const marker of model.interfaceMarkers || []) {
      if (marker && marker.interfaceId && marker.shapeId) {
        shapeByInterface.set(marker.interfaceId, marker.shapeId);
      }
    }
    for (const network of model.networks || []) {
      for (const edge of network.edges || []) {
        const fromShapeId = shapeByInterface.get(edge.fromInterfaceId);
        const toShapeId = shapeByInterface.get(edge.toInterfaceId);
        const fromShape = fromShapeId ? findShape(model, fromShapeId) : null;
        const toShape = toShapeId ? findShape(model, toShapeId) : null;
        const from = fromShape && fromShape.slotInstanceId;
        const to = toShape && toShape.slotInstanceId;
        if (!from || !to) continue;
        addEdge({
          id: `net:${network.id}:${edge.id}`,
          from,
          to,
          source: 'network',
          busId: network.id,
          medium: network.type,
          networkId: network.id,
          routeIds: [],
        });
      }
    }
  }

  if (includeSchematic && schematic) {
    const symbols = Array.isArray(schematic.symbols) ? schematic.symbols : [];
    for (const route of schematic.routes || []) {
      if (!route) continue;
      const busId = String(route.properties?.net || route.mediumId || route.id || '').trim() || null;
      const medium = route.mediumId ? networkMedium(route.mediumId) : null;
      for (const seg of route.segments || []) {
        const from = nearestSymbolSlot(symbols, Number(seg.x1) || 0, Number(seg.y1) || 0, nodeSet);
        const to = nearestSymbolSlot(symbols, Number(seg.x2) || 0, Number(seg.y2) || 0, nodeSet);
        if (!from || !to) continue;
        addEdge({
          id: `sch:${route.id || busId}:${from}:${to}`,
          from,
          to,
          source: 'schematic',
          busId,
          medium,
          networkId: null,
          routeIds: route.id ? [String(route.id)] : [],
        });
      }
    }
  }

  const adjacency = new Map<string, WiringEdge[]>();
  for (const node of nodes) adjacency.set(node, []);
  for (const edge of edges) {
    adjacency.get(edge.from)?.push(edge);
    adjacency.get(edge.to)?.push(edge);
  }
  return { nodes, edges, adjacency };
}

/**
 * Breadth-first walk from a selected module. Returns the connected modules
 * (hop ≥ 1) with their per-hop intensity, bus, and colour. The selected module
 * itself is not included — the caller already highlights it.
 */
export function propagateSelection(
  graph: WiringGraph,
  startSlotInstanceId: string,
  options: PropagationOptions = {},
): PropagationHit[] {
  const start = String(startSlotInstanceId || '');
  if (!start || !graph || !graph.adjacency.has(start)) return [];
  const maxHops = clampHops(options.maxHops ?? DEFAULT_PROPAGATION_HOPS);
  const minIntensity = clamp01(
    options.minIntensity ?? DEFAULT_PROPAGATION_MIN_INTENSITY,
    DEFAULT_PROPAGATION_MIN_INTENSITY,
  );
  const decay = clamp01(options.decay ?? DEFAULT_PROPAGATION_DECAY, DEFAULT_PROPAGATION_DECAY);
  if (maxHops < 1) return [];

  const hits: PropagationHit[] = [];
  const visited = new Set<string>([start]);
  let frontier: Array<{ slot: string; hop: number }> = [{ slot: start, hop: 0 }];
  while (frontier.length) {
    const next: Array<{ slot: string; hop: number }> = [];
    for (const { slot, hop } of frontier) {
      if (hop >= maxHops) continue;
      for (const edge of graph.adjacency.get(slot) || []) {
        const other = edge.from === slot ? edge.to : edge.from;
        if (!other || visited.has(other)) continue;
        visited.add(other);
        const nextHop = hop + 1;
        const intensity = Math.max(minIntensity, Math.pow(decay, nextHop));
        hits.push({
          slotInstanceId: other,
          hop: nextHop,
          intensity,
          busId: edge.busId,
          medium: edge.medium,
          color: busColor(edge.busId, edge.medium),
          viaEdgeId: edge.id,
        });
        next.push({ slot: other, hop: nextHop });
      }
    }
    frontier = next;
  }
  return hits;
}
