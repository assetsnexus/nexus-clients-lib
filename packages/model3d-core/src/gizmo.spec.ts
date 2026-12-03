import { describe, it, expect } from 'vitest';
import { createTransformGizmo, gizmoTranslateDelta, gizmoRotateDeltaDeg } from './gizmo';

function fakeThree() {
  class Obj {
    children: Obj[] = [];
    userData: Record<string, unknown> = {};
    name = '';
    visible = true;
    renderOrder = 0;
    material: { opacity: number } = { opacity: 1 };
    geometry = { dispose() {} };
    parent: { remove: (o: Obj) => void } | null = null;
    position = {
      x: 0,
      y: 0,
      z: 0,
      set: (x: number, y: number, z: number) => {
        this.position.x = x;
        this.position.y = y;
        this.position.z = z;
      },
    };
    rotation = {
      x: 0,
      y: 0,
      z: 0,
      set: (x: number, y: number, z: number) => {
        this.rotation.x = x;
        this.rotation.y = y;
        this.rotation.z = z;
      },
    };
    add(child: Obj) {
      child.parent = this;
      this.children.push(child);
    }
    traverse(fn: (o: Obj) => void) {
      fn(this);
      for (const child of this.children) child.traverse(fn);
    }
  }
  return {
    Group: Obj,
    Mesh: Obj,
    CylinderGeometry: class {},
    ConeGeometry: class {},
    TorusGeometry: class {},
    MeshBasicMaterial: class {
      opacity = 1;
      constructor(params: Record<string, unknown>) {
        Object.assign(this, params);
      }
    },
    DoubleSide: 2,
  };
}

describe('createTransformGizmo', () => {
  it('builds 3 translate + 3 rotate handles and tags them', () => {
    const THREE = fakeThree();
    const gizmo = createTransformGizmo(THREE as never, { size: 1 });
    expect(gizmo.pickables.length).toBe(9);
    const modes = new Set(gizmo.pickables.map((p) => p.userData.gizmoMode));
    expect(modes.has('translate')).toBe(true);
    expect(modes.has('rotate')).toBe(true);
    const axes = new Set(gizmo.pickables.map((p) => p.userData.gizmoAxis));
    expect(axes).toEqual(new Set(['x', 'y', 'z']));
  });

  it('positions, shows/hides and emphasises', () => {
    const THREE = fakeThree();
    const gizmo = createTransformGizmo(THREE as never);
    gizmo.setPosition(1, 2, 3);
    expect(gizmo.group.position.x).toBe(1);
    expect(gizmo.group.position.y).toBe(2);
    expect(gizmo.group.position.z).toBe(3);
    gizmo.setVisible(false);
    expect(gizmo.group.visible).toBe(false);
    gizmo.setEmphasis('rotate');
    expect(gizmo.emphasis).toBe('rotate');
  });
});

describe('gizmo deltas', () => {
  it('projects a drag onto one axis', () => {
    const right = { x: 1, y: 0, z: 0 };
    const up = { x: 0, y: 1, z: 0 };
    expect(gizmoTranslateDelta(right, up, 10, 0, 'x', 0.01)).toEqual({ x: 0.1, y: 0, z: 0 });
    expect(gizmoTranslateDelta(right, up, 0, 10, 'y', 0.01)).toEqual({ x: 0, y: -0.1, z: 0 });
    expect(gizmoTranslateDelta(right, up, 10, 10, 'z', 0.01)).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('converts horizontal drag to rotation degrees', () => {
    expect(gizmoRotateDeltaDeg(10, 0.4)).toBeCloseTo(4);
  });
});
