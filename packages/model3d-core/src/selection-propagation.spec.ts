import { describe, it, expect } from 'vitest';
import {
  MAX_PROPAGATION_HOPS,
  buildWiringGraph,
  busColor,
  propagateSelection,
} from './selection-propagation';

function shape(id: string, slotInstanceId: string, x = 0, y = 0) {
  return {
    id,
    type: 'component_ref',
    slotInstanceId,
    position: { x, y, z: 0 },
    dimensionsMm: { widthMm: 100, heightMm: 100, depthMm: 100 },
  };
}

const visualModel = {
  shapes: [shape('s-a', 'a'), shape('s-b', 'b'), shape('s-c', 'c')],
};

const schematic = {
  symbols: [
    { id: 'sym-a', slotInstanceId: 'a', x: 0, y: 0 },
    { id: 'sym-b', slotInstanceId: 'b', x: 100, y: 0 },
    { id: 'sym-c', slotInstanceId: 'c', x: 200, y: 0 },
  ],
  routes: [
    {
      id: 'r-l1',
      mediumId: 'medium_electric_wire_1p',
      properties: { net: 'L1' },
      segments: [{ x1: 0, y1: 0, x2: 100, y2: 0 }],
    },
    {
      id: 'r-rs485',
      mediumId: 'medium_rs485',
      properties: { net: 'RS485' },
      segments: [{ x1: 100, y1: 0, x2: 200, y2: 0 }],
    },
  ],
};

describe('buildWiringGraph', () => {
  it('joins modules through 3D network edges', () => {
    const vm = {
      shapes: [shape('s1', 'a'), shape('s2', 'b')],
      interfaceMarkers: [
        { interfaceId: 'i1', shapeId: 's1', side: 'terminal', medium: 'electric' },
        { interfaceId: 'i2', shapeId: 's2', side: 'terminal', medium: 'electric' },
      ],
      networks: [
        {
          id: 'bus-a',
          name: 'Bus A',
          type: 'electric',
          kind: 'shared_multidrop',
          edges: [{ id: 'e1', fromInterfaceId: 'i1', toInterfaceId: 'i2' }],
        },
      ],
    };
    const graph = buildWiringGraph(vm, null);
    expect(graph.nodes.sort()).toEqual(['a', 'b']);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]).toMatchObject({
      from: 'a',
      to: 'b',
      source: 'network',
      busId: 'bus-a',
      medium: 'electric',
    });
  });

  it('joins modules through schematic routes (not 3D routed)', () => {
    const graph = buildWiringGraph(visualModel, schematic);
    expect(graph.edges.map((e) => [e.from, e.to, e.busId])).toEqual([
      ['a', 'b', 'L1'],
      ['b', 'c', 'RS485'],
    ]);
    expect(graph.edges[1].medium).toBe('ethernet');
  });

  it('ignores schematic endpoints that are not placed modules', () => {
    const graph = buildWiringGraph(
      { shapes: [shape('s-a', 'a')] },
      schematic,
    );
    expect(graph.edges).toHaveLength(0);
  });
});

describe('propagateSelection', () => {
  const graph = buildWiringGraph(visualModel, schematic);

  it('returns the directly connected modules at one hop', () => {
    const hits = propagateSelection(graph, 'a', { maxHops: 1 });
    expect(hits.map((h) => h.slotInstanceId)).toEqual(['b']);
    expect(hits[0].hop).toBe(1);
    expect(hits[0].busId).toBe('L1');
  });

  it('propagates further and dims each hop', () => {
    const hits = propagateSelection(graph, 'a', { maxHops: 2, decay: 0.5, minIntensity: 0.1 });
    const bySlot = new Map(hits.map((h) => [h.slotInstanceId, h]));
    expect(bySlot.get('b')!.hop).toBe(1);
    expect(bySlot.get('b')!.intensity).toBeCloseTo(0.5);
    expect(bySlot.get('c')!.hop).toBe(2);
    expect(bySlot.get('c')!.intensity).toBeCloseTo(0.25);
  });

  it('floors the intensity at the minimum', () => {
    const hits = propagateSelection(graph, 'a', { maxHops: 10, decay: 0.1, minIntensity: 0.2 });
    expect(hits.every((h) => h.intensity >= 0.2)).toBe(true);
  });

  it('clamps hops to the 10-hop ceiling', () => {
    expect(MAX_PROPAGATION_HOPS).toBe(10);
    const hits = propagateSelection(graph, 'a', { maxHops: 99 });
    // Only two neighbours exist in this graph.
    expect(hits.map((h) => h.slotInstanceId).sort()).toEqual(['b', 'c']);
  });

  it('changes colour when the walk crosses into another bus', () => {
    const hits = propagateSelection(graph, 'a', { maxHops: 2 });
    const b = hits.find((h) => h.slotInstanceId === 'b')!;
    const c = hits.find((h) => h.slotInstanceId === 'c')!;
    expect(b.color).toBe(busColor('L1', 'electric'));
    expect(c.color).toBe('#7c3aed');
    expect(b.color).not.toBe(c.color);
  });

  it('returns nothing for an unknown start module', () => {
    expect(propagateSelection(graph, 'nope')).toEqual([]);
  });
});
