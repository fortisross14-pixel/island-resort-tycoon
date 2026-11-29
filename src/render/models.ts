import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingKind } from '../sim/buildings';

/**
 * Low-poly, flat-shaded models built from primitives (GDD art direction: warm tropical
 * palette, soft shadows). Each model is built for rotation 0, centred on the origin,
 * sitting on y = 0, with its front facing +z.
 */

export { mat, PALETTE } from './kit';
import { mat, PALETTE, palmModel } from './kit';
import { KIT_MODELS, ROOM_MODELS } from './buildings3d';
import { blenderModel } from './blenderModels';

function box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}





























// ---------- decor (Pass 4) ----------

function cyl(rt: number, rb: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 6): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  return m;
}

function palmTreeDecor(): THREE.Group {
  const g = palm(1.15, 0.18);
  g.add(cyl(0.16, 0.2, 0.08, PALETTE.woodDark));
  return g;
}

function bench(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.7, 0.05, 0.22, PALETTE.wood, 0, 0.2, 0));
  g.add(box(0.7, 0.18, 0.04, PALETTE.wood, 0, 0.27, -0.1));
  for (const x of [-0.3, 0.3]) g.add(box(0.05, 0.2, 0.2, PALETTE.woodDark, x, 0, 0));
  return g;
}

function lampPost(): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.035, 0.05, 0.9, '#3a4a52'));
  g.add(box(0.18, 0.16, 0.18, '#f6d98b', 0, 0.9, 0));
  g.add(box(0.22, 0.04, 0.22, '#3a4a52', 0, 1.06, 0));
  return g;
}

function beachChairs(): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.22, 0.22]) {
    const seat = box(0.26, 0.05, 0.5, x < 0 ? '#ff7a59' : '#4fc6e8', x, 0.1, 0.05);
    g.add(seat);
    const back = box(0.26, 0.05, 0.25, x < 0 ? '#ff7a59' : '#4fc6e8', x, 0.18, -0.25);
    back.rotation.x = -0.7;
    g.add(back);
  }
  g.add(cyl(0.02, 0.02, 0.9, PALETTE.white, 0, 0, -0.1));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.18, 8), mat('#fff4e2'));
  shade.position.set(0, 0.95, -0.1);
  shade.castShadow = true;
  g.add(shade);
  return g;
}

function flowerBed(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.7, 0.1, 0.7, '#8a5a3a'));
  const colours = ['#ff3f6c', '#ff8a3d', '#ffd23d', '#ff5fa2'];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const r = i === 0 ? 0 : 0.22;
    const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), mat(i % 2 ? PALETTE.palmLeaf : '#2f7d3a'));
    bush.position.set(Math.cos(a) * r, 0.16, Math.sin(a) * r);
    g.add(bush);
    const bloom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), mat(colours[i % colours.length]));
    bloom.position.set(Math.cos(a) * r, 0.26, Math.sin(a) * r);
    g.add(bloom);
  }
  return g;
}

function tikiTorch(): THREE.Group {
  const g = new THREE.Group();
  g.add(cyl(0.035, 0.045, 0.95, '#6b4a2a'));
  g.add(cyl(0.07, 0.05, 0.14, '#3d2a18', 0, 0.95, 0));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 5), new THREE.MeshBasicMaterial({ color: '#ffb02e' }));
  flame.position.set(0, 1.18, 0);
  g.add(flame);
  return g;
}

function surfboardRack(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.7, 0.06, 0.12, PALETTE.woodDark, 0, 0.55, -0.12));
  const colours = ['#ff7a59', '#ffd23d', '#4fc6e8'];
  colours.forEach((c, i) => {
    const board = box(0.14, 0.95, 0.04, c, -0.22 + i * 0.22, 0, 0);
    board.rotation.x = -0.18;
    g.add(board);
  });
  return g;
}

function tikiTotem(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.36, 0.5, 0.36, '#7a4f2a'));
  g.add(box(0.32, 0.45, 0.32, '#8e5d33', 0, 0.5, 0));
  g.add(box(0.36, 0.4, 0.36, '#6b4422', 0, 0.95, 0));
  // Faces: eyes and mouths on the front.
  for (const y of [0.25, 0.72, 1.15]) {
    for (const x of [-0.08, 0.08]) g.add(box(0.06, 0.06, 0.02, '#f2deaa', x, y, 0.19));
    g.add(box(0.16, 0.05, 0.02, '#c0392b', 0, y - 0.13, 0.19));
  }
  g.add(box(0.6, 0.06, 0.16, '#2e9e4f', 0, 1.35, 0));
  return g;
}

function hammocks(): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.38, 0.38]) g.add(cyl(0.04, 0.05, 0.75, PALETTE.trunk, x, 0, 0));
  const cloth = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.66, 8, 1, true, Math.PI, Math.PI), mat('#e64a8a'));
  cloth.rotation.z = Math.PI / 2;
  cloth.position.set(0, 0.48, 0);
  g.add(cloth);
  g.add(box(0.66, 0.02, 0.06, '#ffd23d', 0, 0.4, 0));
  return g;
}

function bunting(): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.4, 0.4]) g.add(cyl(0.025, 0.03, 1.0, PALETTE.white, x, 0, 0));
  const colours = ['#ff3f6c', '#ffd23d', '#2ec4b6', '#7a5cff', '#ff8a3d'];
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    const flag = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.14, 3), mat(colours[i]));
    flag.rotation.x = Math.PI;
    flag.position.set(-0.4 + t * 0.8, 0.9 - Math.sin(t * Math.PI) * 0.12, 0);
    g.add(flag);
  }
  return g;
}

function welcomeArch(): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.42, 0.42]) g.add(box(0.12, 1.2, 0.12, '#2ec4b6', x, 0, 0));
  g.add(box(1.04, 0.22, 0.14, '#ff7a59', 0, 1.2, 0));
  g.add(box(0.8, 0.1, 0.16, '#ffd23d', 0, 1.24, 0));
  for (const x of [-0.42, 0.42]) {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0), mat(PALETTE.palmLeaf));
    leaf.position.set(x, 1.44, 0);
    g.add(leaf);
  }
  return g;
}

// ---------- activity hubs (Pass 4 step 3) ----------





/** The boat for a tour, and the kayaks: drawn moving along their route during a trip. */
export function tourBoat(kayak: boolean): THREE.Group {
  const g = new THREE.Group();
  if (kayak) {
    for (const [i, c] of ['#ff7a59', '#ffd23d', '#2ec4b6'].entries()) {
      const k = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.5, 2, 6), mat(c));
      k.rotation.x = Math.PI / 2;
      k.position.set(-0.22 + i * 0.22, 0, (i % 2) * 0.2);
      g.add(k);
    }
    return g;
  }
  g.add(box(0.5, 0.18, 1.0, PALETTE.white, 0, -0.08));
  g.add(box(0.52, 0.05, 1.02, '#2e86c1', 0, 0.02));
  g.add(box(0.36, 0.22, 0.4, '#fff4e2', 0, 0.1, 0.1));
  g.add(box(0.44, 0.04, 0.5, '#2e86c1', 0, 0.32, 0.1));
  return g;
}

// ---------- welcome center and beach (Pass 5) ----------








function umbrella(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.03, 0.85, 0.03, PALETTE.white, 0, 0));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.18, 8), mat(['#ff7a59', '#2ec4b6', '#ffd23d'][Math.floor(Math.random() * 3)]));
  shade.position.y = 0.9;
  shade.castShadow = true;
  g.add(shade);
  g.add(box(0.5, 0.03, 0.25, PALETTE.white, 0.15, 0.08, 0.25));
  return g;
}

/** Decor: small props, still built here. Buildings come from the kit (buildings3d.ts). */
const DECOR: Partial<Record<BuildingKind, () => THREE.Group>> = {
  umbrella,
  palmTree: palmTreeDecor,
  bench,
  lampPost,
  beachChairs,
  flowerBed,
  tikiTorch,
  surfboardRack,
  tikiTotem,
  hammocks,
  bunting,
  welcomeArch,
};

/** A building's model at ground level (one floor). `level`: the Welcome Center's upgrade. */
export function buildingModel(kind: BuildingKind, level = 1): THREE.Group {
  return stackedModel(kind, 1, false, level);
}

/** A building with its floors (room buildings grow upwards) and elevator. */
export function stackedModel(kind: BuildingKind, floors: number, elevator: boolean, level = 1): THREE.Group {
  // Signature buildings built in Blender (Pass 6 step 3); room buildings only at one floor.
  if (floors <= 1 && !elevator) {
    const b = blenderModel(kind);
    if (b) return b;
  }
  const room = ROOM_MODELS[kind];
  if (room) return room(Math.max(1, floors), elevator);
  const built = KIT_MODELS[kind];
  if (built) return built(level);
  const decor = DECOR[kind];
  if (!decor) throw new Error(`No model for ${kind}`);
  return decor();
}

export function palm(height = 1.2, lean = 0.2): THREE.Group {
  return palmModel(height, lean);
}

/**
 * Bake a model into one mesh per material (Pass 3: a building was 20–40 draw calls).
 * Transforms are applied to the vertices, so the result can be placed and scaled as one piece.
 * The source geometries are disposed.
 */
export function mergeByMaterial(model: THREE.Object3D): THREE.Group {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }>();
  const m = new THREE.Matrix4();
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || Array.isArray(o.material)) return;
    let geo = (o.geometry as THREE.BufferGeometry).clone();
    if (geo.index) geo = geo.toNonIndexed();
    for (const name of Object.keys(geo.attributes)) if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld));
    const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [] }));
    b.geos.push(geo);
    (o.geometry as THREE.BufferGeometry).dispose();
  });
  const out = new THREE.Group();
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    out.add(mesh);
  }
  return out;
}

/**
 * Bake already-merged models (from mergeByMaterial) into one group with a mesh per material.
 * The models keep their own geometry, so one can be re-baked or animated on its own.
 */
export function mergeLayer(models: THREE.Object3D[]): THREE.Group | null {
  if (!models.length) return null;
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; geos: THREE.BufferGeometry[] }>();
  for (const model of models) {
    model.updateMatrixWorld(true);
    for (const o of model.children) {
      if (!(o instanceof THREE.Mesh) || Array.isArray(o.material)) continue;
      const geo = (o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
      const key = `${o.material.uuid}|${o.castShadow ? 1 : 0}${o.receiveShadow ? 1 : 0}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, geos: [] }));
      b.geos.push(geo);
    }
  }
  const out = new THREE.Group();
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = b.receive;
    out.add(mesh);
  }
  return out;
}

/**
 * Every footpath as one mesh: a pad per tile plus a strip for each link between neighbours.
 * A link between two levels is a ramp (the stairs), so the walkway reads as one piece.
 * Pieces abut exactly so coplanar tops can't z-fight.
 */
export function pathMesh(
  pads: Array<{ x: number; y: number; top: number }>,
  links: Array<{ x: number; y: number; top: number; dir: 'e' | 's'; to: number }>,
): THREE.Mesh | null {
  if (!pads.length) return null;
  const pos: number[] = [];
  const lift = 0.02;
  // Corners in order a, b, c, d around the quad (counter-clockwise seen from above).
  const quad = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, dx: number, dy: number, dz: number) =>
    pos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
  for (const p of pads) {
    const y = p.top + lift;
    const x0 = p.x + 0.15;
    const x1 = p.x + 0.85;
    const z0 = p.y + 0.15;
    const z1 = p.y + 0.85;
    quad(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0);
  }
  for (const l of links) {
    const a = l.top + lift;
    const b = l.to + lift;
    if (l.dir === 'e') {
      // From this pad's east edge to the next pad's west edge.
      const x0 = l.x + 0.85;
      const x1 = l.x + 1.15;
      quad(x0, a, l.y + 0.15, x0, a, l.y + 0.85, x1, b, l.y + 0.85, x1, b, l.y + 0.15);
    } else {
      const z0 = l.y + 0.85;
      const z1 = l.y + 1.15;
      quad(l.x + 0.15, a, z0, l.x + 0.15, b, z1, l.x + 0.85, b, z1, l.x + 0.85, a, z0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat(PALETTE.path, 'paving'));
  mesh.receiveShadow = true;
  return mesh;
}

/** Light the windows from 0 (day) to 1 (night). Window materials are shared, so this is cheap. */
export function setWindowGlow(k: number): void {
  const glow = new THREE.Color('#ffc66b').multiplyScalar(0.9 * k);
  for (const c of [PALETTE.window, '#f6d98b']) mat(c).emissive.copy(glow);
}
