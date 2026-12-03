import { describe, it, expect } from 'vitest';
import {
  schematicRouteGroups,
  missingSchematicNetworks,
  autoRouteNetworks,
  networkLengthWarning,
} from './network-routing';

const routes = [
  { id: 'r1', mediumId: 'medium_electric_wire_1p', properties: { net: 'PV1+', lengthM: 2 } },
  { id: 'r2', mediumId: 'medium_electric_wire_1p', properties: { net: 'PV1+', lengthM: 1.5 } },
  { id: 'r3', mediumId: 'medium_electric_wire_1p', properties: { net: 'PV1-' } },
  { id: 'r4', mediumId: 'medium_rs485', properties: { net: 'RS485-A' } },
];

describe('schematicRouteGroups', () => {
  it('groups routes by net and sums fixed lengths', () => {
    const groups = schematicRouteGroups(routes);
    const pv = groups.find((g) => g.name === 'PV1+');
    expect(pv).toBeTruthy();
    expect(pv!.routeIds).toEqual(['r1', 'r2']);
    expect(pv!.lengthM).toBeCloseTo(3.5);
    expect(groups.find((g) => g.name === 'RS485-A')!.type).toBe('ethernet');
  });
});

describe('missingSchematicNetworks / autoRouteNetworks', () => {
  it('reports groups not in the 3D networks', () => {
    const existing = [{ id: 'sch:PV1+', name: 'PV1+', type: 'electric', kind: 'shared_multidrop', edges: [] }];
    const missing = missingSchematicNetworks(routes, existing as never);
    expect(missing.map((g) => g.name).sort()).toEqual(['PV1-', 'RS485-A']);
  });

  it('builds empty-edge networks for the missing groups', () => {
    const nets = autoRouteNetworks(routes, []);
    expect(nets.map((n) => n.id).sort()).toEqual(['sch:PV1+', 'sch:PV1-', 'sch:RS485-A']);
    expect(nets.every((n) => n.edges.length === 0)).toBe(true);
  });
});

describe('networkLengthWarning', () => {
  const group = { id: 'sch:PV1+', name: 'PV1+', type: 'electric', kind: 'shared_multidrop', routeIds: [], lengthM: 3.5 };

  it('is silent within tolerance', () => {
    expect(networkLengthWarning(group, 3.52)).toBeNull();
  });

  it('warns when the 3D length differs', () => {
    const warning = networkLengthWarning(group, 4.2);
    expect(warning).toBeTruthy();
    expect(warning!.deltaM).toBeCloseTo(0.7);
    expect(warning!.message).toMatch(/Schematic length/);
  });

  it('is silent when there is no fixed length', () => {
    expect(networkLengthWarning({ ...group, lengthM: undefined }, 4.2)).toBeNull();
  });
});
