import { describe, it, expect } from 'vitest';
import { addEdge, removeEdge, moveEdgeEndpoint, moveEdge } from './network-edit';
import type { VisualModel } from './schema';

function shape(id: string, interfaceId: string) {
  return {
    id,
    name: id,
    type: 'box',
    position: { x: 0, y: 0, z: 0 },
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    dimensionsMm: { x: 10, y: 10, z: 10 },
    color: '#fff',
    opacity: 1,
    colorMetricKey: null,
    colorMetricConfig: null,
    modelAsset: null,
    modelNativeSize: null,
    modelParts: [],
    linkedInterfaceIds: [interfaceId],
  };
}

function marker(interfaceId: string, shapeId: string, side: 'male' | 'female') {
  return {
    interfaceId,
    shapeId,
    partId: null,
    position: { x: 0, y: 0, z: 0 },
    label: interfaceId,
    side,
    medium: 'electric',
  };
}

function model(): VisualModel {
  return {
    shapes: [shape('s1', 'i1'), shape('s2', 'i2'), shape('s3', 'i3'), shape('s4', 'i4')],
    interfaceMarkers: [
      marker('i1', 's1', 'male'),
      marker('i2', 's2', 'female'),
      marker('i3', 's3', 'male'),
      marker('i4', 's4', 'female'),
    ],
    networks: [
      { id: 'n1', name: 'n1', type: 'electric', kind: 'shared_multidrop', edges: [{ id: 'e1', fromInterfaceId: 'i1', toInterfaceId: 'i2' }] },
    ],
  } as unknown as VisualModel;
}

describe('network edge editing', () => {
  it('adds an edge', () => {
    const m = model();
    expect(addEdge(m, 'n1', 'i1', 'i4', 'e2')).toBeNull();
    expect(m.networks[0].edges.map((e) => e.id)).toEqual(['e1', 'e2']);
  });

  it('rejects an illegal edge', () => {
    const m = model();
    expect(addEdge(m, 'n1', 'i1', 'i1')).toMatch(/itself/);
  });

  it('removes an edge', () => {
    const m = model();
    expect(removeEdge(m, 'n1', 'e1')).toBeNull();
    expect(m.networks[0].edges).toEqual([]);
    expect(removeEdge(m, 'n1', 'missing')).toMatch(/unknown edge/);
  });

  it('moves one endpoint', () => {
    const m = model();
    expect(moveEdgeEndpoint(m, 'n1', 'e1', 'to', 'i4')).toBeNull();
    expect(m.networks[0].edges[0]).toMatchObject({ fromInterfaceId: 'i1', toInterfaceId: 'i4' });
  });

  it('moves both endpoints', () => {
    const m = model();
    expect(moveEdge(m, 'n1', 'e1', 'i3', 'i4')).toBeNull();
    expect(m.networks[0].edges[0]).toMatchObject({ fromInterfaceId: 'i3', toInterfaceId: 'i4' });
  });

  it('restores the edge when the move is rejected', () => {
    const m = model();
    expect(moveEdgeEndpoint(m, 'n1', 'e1', 'to', 'i1')).toMatch(/itself/);
    expect(m.networks[0].edges[0]).toMatchObject({ fromInterfaceId: 'i1', toInterfaceId: 'i2' });
  });
});
