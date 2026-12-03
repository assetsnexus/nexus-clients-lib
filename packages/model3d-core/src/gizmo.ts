/**
 * Shared translate + rotate transform gizmo.
 *
 * Framework-free: the caller passes the THREE namespace it already loaded
 * (portal `three-play` 0.180, schematic `three`, etc.). Reusable by the asset
 * viewer, cluster editor, product 3D views and any future composition view.
 */

/** Minimal structural THREE surface the gizmo needs. */
export interface GizmoThreeLike {
  Group: new () => GizmoObject;
  Mesh: new (geo: unknown, mat: unknown) => GizmoObject;
  CylinderGeometry: new (rt: number, rb: number, h: number, seg: number) => unknown;
  ConeGeometry: new (r: number, h: number, seg: number) => unknown;
  TorusGeometry: new (r: number, tube: number, radial: number, tubular: number) => unknown;
  MeshBasicMaterial: new (params: Record<string, unknown>) => unknown;
  DoubleSide: number;
}

export interface GizmoObject {
  add: (child: GizmoObject) => void;
  position: { set: (x: number, y: number, z: number) => void; y: number };
  rotation: { set: (x: number, y: number, z: number) => void; x: number; y: number; z: number };
  visible: boolean;
  userData: Record<string, unknown>;
  name: string;
  renderOrder?: number;
  material?: { opacity: number } | Array<{ opacity: number }>;
  traverse: (fn: (obj: GizmoObject) => void) => void;
  parent?: { remove: (obj: GizmoObject) => void } | null;
  geometry?: { dispose?: () => void };
}

export type GizmoAxis = 'x' | 'y' | 'z';
export type GizmoMode = 'translate' | 'rotate';

const AXIS: Record<GizmoAxis, { color: number; dir: [number, number, number] }> = {
  x: { color: 0xe74c3c, dir: [1, 0, 0] },
  y: { color: 0x2ecc71, dir: [0, 1, 0] },
  z: { color: 0x3498db, dir: [0, 0, 1] },
};

export interface TransformGizmo {
  group: GizmoObject;
  pickables: GizmoObject[];
  setEmphasis: (mode: GizmoMode) => void;
  setPosition: (x: number, y: number, z: number) => void;
  setVisible: (visible: boolean) => void;
  dispose: () => void;
  readonly emphasis: GizmoMode;
}

/**
 * Build a translate (arrows) + rotate (rings) gizmo.
 * @param THREE the caller's THREE namespace
 * @param opts.size overall gizmo size in metres
 */
export function createTransformGizmo(THREE: GizmoThreeLike, opts: { size?: number } = {}): TransformGizmo {
  const size = Number.isFinite(opts.size) ? (opts.size as number) : 1.2;
  const group = new THREE.Group();
  group.name = 'anx-transform-gizmo';
  group.userData.isGizmo = true;

  const pickables: GizmoObject[] = [];
  const translateHandles: Record<string, GizmoObject> = {};
  const rotateHandles: Record<string, GizmoObject> = {};

  const tag = (mesh: GizmoObject, axis: GizmoAxis, mode: GizmoMode) => {
    mesh.userData.gizmoAxis = axis;
    mesh.userData.gizmoMode = mode;
    mesh.userData.isGizmo = true;
    pickables.push(mesh);
  };

  for (const axis of ['x', 'y', 'z'] as GizmoAxis[]) {
    const { color } = AXIS[axis];
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, size * 0.75, 8),
      new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }),
    );
    shaft.renderOrder = 10;
    const head = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, size * 0.22, 10),
      new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }),
    );
    head.renderOrder = 10;
    const handle = new THREE.Group();
    shaft.position.y = size * 0.375;
    head.position.y = size * 0.75 + size * 0.1;
    handle.add(shaft);
    handle.add(head);
    if (axis === 'x') handle.rotation.z = -Math.PI / 2;
    else if (axis === 'z') handle.rotation.x = Math.PI / 2;
    tag(shaft, axis, 'translate');
    tag(head, axis, 'translate');
    translateHandles[axis] = handle;
    group.add(handle);
  }

  for (const axis of ['x', 'y', 'z'] as GizmoAxis[]) {
    const { color } = AXIS[axis];
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(size * 0.85, 0.035, 8, 48),
      new THREE.MeshBasicMaterial({
        color,
        depthTest: false,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    ring.renderOrder = 11;
    if (axis === 'x') ring.rotation.y = Math.PI / 2;
    else ring.rotation.x = Math.PI / 2;
    tag(ring, axis, 'rotate');
    rotateHandles[axis] = ring;
    group.add(ring);
  }

  let emphasis: GizmoMode = 'translate';

  const setEmphasis = (mode: GizmoMode) => {
    emphasis = mode === 'rotate' ? 'rotate' : 'translate';
    for (const axis of ['x', 'y', 'z'] as GizmoAxis[]) {
      const t = translateHandles[axis];
      const r = rotateHandles[axis];
      if (t) {
        t.traverse((o) => {
          if (o.material && !Array.isArray(o.material)) o.material.opacity = emphasis === 'translate' ? 0.95 : 0.35;
        });
      }
      if (r && r.material && !Array.isArray(r.material)) {
        r.material.opacity = emphasis === 'rotate' ? 0.95 : 0.4;
      }
    }
  };

  const setPosition = (x: number, y: number, z: number) => {
    group.position.set(Number(x) || 0, Number(y) || 0, Number(z) || 0);
  };

  const setVisible = (v: boolean) => {
    group.visible = !!v;
  };

  const dispose = () => {
    group.traverse((obj) => {
      obj.geometry?.dispose?.();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => (m as { dispose?: () => void }).dispose?.());
      else (mat as { dispose?: () => void } | undefined)?.dispose?.();
    });
    if (group.parent) group.parent.remove(group);
    pickables.length = 0;
  };

  setEmphasis('translate');

  return {
    group,
    pickables,
    setEmphasis,
    setPosition,
    setVisible,
    dispose,
    get emphasis() {
      return emphasis;
    },
  };
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Project a drag delta onto a world axis for translate.
 */
export function gizmoTranslateDelta(
  camRight: Vec3Like,
  camUp: Vec3Like,
  dxPixels: number,
  dyPixels: number,
  axis: GizmoAxis,
  metersPerPixel = 0.01,
): Vec3Like {
  const scale = Number.isFinite(metersPerPixel) ? metersPerPixel : 0.01;
  const sx = (Number(dxPixels) || 0) * scale;
  const sy = -(Number(dyPixels) || 0) * scale;
  const world = {
    x: (camRight.x || 0) * sx + (camUp.x || 0) * sy,
    y: (camRight.y || 0) * sx + (camUp.y || 0) * sy,
    z: (camRight.z || 0) * sx + (camUp.z || 0) * sy,
  };
  if (axis === 'x') return { x: world.x, y: 0, z: 0 };
  if (axis === 'y') return { x: 0, y: world.y, z: 0 };
  return { x: 0, y: 0, z: world.z };
}

/** Rotation degrees from horizontal mouse drag. */
export function gizmoRotateDeltaDeg(dxPixels: number, sensitivity = 0.4): number {
  return (Number(dxPixels) || 0) * (Number.isFinite(sensitivity) ? sensitivity : 0.4);
}
