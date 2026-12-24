import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rectDistance } from '../sim/geometry';
import { LINK_DIRS, type World } from '../sim/world';
import { frond } from './frond';
import { hash, landformOf, noise } from './landform';
import { plantDepthMaterial, plantMaterial } from './textures';

/**
 * Everything that grows (Pass 9): palms, jungle trees, bushes, ferns, flowers, grass and rocks.
 * One geometry per species, instanced in square chunks so off-screen plants cost nothing, all
 * swaying together in the wind (textures.ts plantMaterial).
 */

type Species = 'palm' | 'palmTall' | 'tree' | 'treeWide' | 'bush' | 'flowers' | 'grass' | 'rock' | 'fern';

const CHUNK = 20;

/** Give a geometry one colour and a sway that grows with height. */
function part(geo: THREE.BufferGeometry, color: string, sway: (x: number, y: number, z: number) => number, shade = 0.18): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const sw = new Float32Array(p.count);
  const c = new THREE.Color(color);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  for (let i = 0; i < p.count; i++) {
    // Darker underneath: cheap depth in the canopy.
    const k = 1 - shade + (shade * 2 * (p.getY(i) - min.y)) / Math.max(0.01, max.y - min.y);
    col[i * 3] = c.r * k;
    col[i * 3 + 1] = c.g * k;
    col[i * 3 + 2] = c.b * k;
    sw[i] = sway(p.getX(i), p.getY(i), p.getZ(i));
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  return g;
}

/** A lumpy leafy ball with soft normals. */
function blob(r: number, x: number, y: number, z: number, squash = 0.85, detail = 1, seed = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const nor = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize();
    const k = 1 + noise(v.x * 2.1 + seed, v.y * 2.1 + v.z * 1.7 + seed * 3) * 0.2;
    nor.setXYZ(i, v.x, v.y, v.z);
    p.setXYZ(i, x + v.x * r * k, y + v.y * r * k * squash, z + v.z * r * k);
  }
  return g;
}

export function palmGeometry(height: number, lean: number, fronds = 9): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const segs = 6;
  const curve = (t: number) => ({ x: lean * height * t * t, y: height * t });
  const ring = 6;
  const pos: number[] = [];
  const at = (t: number, a: number) => {
    const c = curve(t);
    const r = 0.075 - 0.035 * t + (t < 0.05 ? 0.03 : 0);
    return [c.x + Math.cos(a) * r, c.y, Math.sin(a) * r];
  };
  for (let i = 0; i < segs; i++)
    for (let k = 0; k < ring; k++) {
      const a0 = (k / ring) * Math.PI * 2;
      const a1 = ((k + 1) / ring) * Math.PI * 2;
      const a = at(i / segs, a0), b = at(i / segs, a1), c = at((i + 1) / segs, a1), d = at((i + 1) / segs, a0);
      pos.push(...a, ...d, ...c, ...a, ...c, ...b);
    }
  const trunk = new THREE.BufferGeometry();
  trunk.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  trunk.computeVertexNormals();
  parts.push(part(trunk, '#a97f55', (_x, y) => (y / height) ** 2 * 0.8, 0.12));
  const top = curve(1);
  for (let i = 0; i < fronds; i++) {
    const yaw = (i / fronds) * Math.PI * 2 + (i % 2) * 0.2;
    const len = 0.78 + (i % 3) * 0.08;
    parts.push(part(frond(len, 0.55 + (i % 3) * 0.16, yaw, top.y, top.x, 0), ['#5fb04c', '#4c9c46', '#74bf55'][i % 3], (x, y, z) => 0.8 + Math.hypot(x - top.x, y - top.y, z) * 1.4, 0.14));
  }
  for (const a of [0, 2.1, 4.2]) parts.push(part(new THREE.IcosahedronGeometry(0.05, 0).translate(top.x + Math.cos(a) * 0.07, top.y - 0.05, Math.sin(a) * 0.07), '#7a5230', () => 0.8));
  return merge(parts);
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  return g;
}

function tree(wide: boolean): THREE.BufferGeometry {
  const h = wide ? 0.75 : 1.05;
  const sway = (_x: number, y: number) => Math.max(0, y - 0.3) * 0.5;
  const trunk = part(new THREE.CylinderGeometry(0.05, 0.1, h, 6).translate(0, h / 2, 0), '#8a6242', sway, 0.1);
  const greens = wide ? ['#4f9a43', '#63ad4a', '#45893f'] : ['#3f8a45', '#4f9d4a', '#377a3e'];
  const parts = [trunk, part(blob(wide ? 0.52 : 0.42, 0, h + 0.18, 0, wide ? 0.62 : 0.95, 1, wide ? 4 : 1), greens[0], sway, 0.26)];
  const lobes: Array<[number, number, number, number]> = wide
    ? [[0.38, 0.02, 0.1, 0.33], [-0.34, 0.06, 0.2, 0.34], [0.05, 0.08, -0.38, 0.32], [0.02, 0.28, 0.05, 0.3]]
    : [[0.24, -0.06, 0.12, 0.27], [-0.22, 0.02, 0.1, 0.27], [0.02, 0.32, -0.06, 0.28]];
  lobes.forEach(([x, y, z, r], i) => parts.push(part(blob(r, x, h + 0.18 + y, z, 0.8, 1, i + 7), greens[(i + 1) % 3], sway, 0.24)));
  return merge(parts);
}

function bush(): THREE.BufferGeometry {
  const s = (_x: number, y: number) => y * 0.6;
  return merge([
    part(blob(0.2, 0, 0.13, 0, 0.8, 1, 3), '#569f48', s, 0.28),
    part(blob(0.15, 0.17, 0.1, 0.06, 0.8, 1, 5), '#6cb351', s, 0.28),
    part(blob(0.14, -0.14, 0.09, 0.1, 0.8, 1, 8), '#4a8f43', s, 0.28),
  ]);
}

function flowers(): THREE.BufferGeometry {
  const s = (_x: number, y: number) => y * 1.2;
  const parts = [part(blob(0.17, 0, 0.09, 0, 0.7, 1, 11), '#5aa54a', s, 0.28)];
  const cols = ['#ff5f8f', '#ff9ac0', '#ffffff', '#ffd23d'];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.05 + (i % 3) * 0.05;
    parts.push(part(new THREE.OctahedronGeometry(0.035, 0).translate(Math.cos(a) * r, 0.2 - r * 0.45, Math.sin(a) * r), cols[i % 4], s, 0.05));
  }
  return merge(parts);
}

function blades(count: number, height: number, color: string, spread: number, width: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (let i = 0; i < count; i++) {
    const a = i * 2.4;
    const r = spread * Math.sqrt((i + 0.5) / count);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = height * (0.7 + ((i * 37) % 10) / 18);
    const wx = Math.cos(a + 1.3) * width;
    const wz = Math.sin(a + 1.3) * width;
    pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + Math.cos(a) * h * 0.35, h, z + Math.sin(a) * h * 0.35);
    for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return part(g, color, (_x, y) => y * 3, 0.3);
}

function fern(): THREE.BufferGeometry {
  const parts = [];
  for (let i = 0; i < 6; i++) parts.push(part(frond(0.34, 0.7, (i / 6) * Math.PI * 2, 0.03, 0, 0), i % 2 ? '#5aa650' : '#468f46', (x, _y, z) => Math.hypot(x, z) * 1.5));
  return merge(parts);
}

function rock(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.34, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const k = 1 + noise(v.x * 5 + 3, v.y * 5 + v.z * 4) * 0.35;
    p.setXYZ(i, v.x * k, v.y * k * 0.72 + 0.08, v.z * k);
  }
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return part(flat, '#a39b8c', () => 0, 0.16);
}

const cache = new Map<Species, THREE.BufferGeometry>();
function geometry(s: Species): THREE.BufferGeometry {
  let g = cache.get(s);
  if (!g) {
    g =
      s === 'palm' ? palmGeometry(1.35, 0.32)
      : s === 'palmTall' ? palmGeometry(1.95, 0.2, 10)
      : s === 'tree' ? tree(false)
      : s === 'treeWide' ? tree(true)
      : s === 'bush' ? bush()
      : s === 'flowers' ? flowers()
      : s === 'grass' ? blades(9, 0.17, '#7fbe4c', 0.16, 0.016)
      : s === 'fern' ? fern()
      : rock();
    cache.set(s, g);
  }
  return g;
}

let solid: THREE.MeshLambertMaterial | null = null;
let leafy: THREE.MeshLambertMaterial | null = null;
let depth: THREE.MeshDepthMaterial | null = null;
const TWO_SIDED = new Set<Species>(['palm', 'palmTall', 'grass', 'fern']);
const CASTS = new Set<Species>(['palm', 'palmTall', 'tree', 'treeWide', 'bush', 'rock']);

export function speciesMesh(s: Species, count: number): THREE.InstancedMesh {
  solid ??= plantMaterial(false);
  leafy ??= plantMaterial(true);
  depth ??= plantDepthMaterial();
  const m = new THREE.InstancedMesh(geometry(s), TWO_SIDED.has(s) ? leafy : solid, count);
  m.castShadow = CASTS.has(s);
  m.receiveShadow = s !== 'grass';
  m.customDepthMaterial = depth;
  return m;
}

/** Plant the island. Rebuild it when the terrain, paths or buildings change. */
export function buildFlora(world: World, dense: boolean): THREE.Group {
  const g = new THREE.Group();
  const form = landformOf(world);
  const n = world.size;
  const chunks = new Map<string, { s: Species; list: THREE.Matrix4[]; tints: THREE.Color[] }>();
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion();
  const clear = clearance(world);
  const plant = (s: Species, x: number, z: number, scale: number, h: number, room: number, tint = 0.1) => {
    if (!clear(x, z, room)) return;
    const y = form.height(x, z);
    if (y < -0.2) return;
    const key = `${s}|${Math.floor(x / CHUNK)}|${Math.floor(z / CHUNK)}`;
    let c = chunks.get(key);
    if (!c) chunks.set(key, (c = { s, list: [], tints: [] }));
    q.setFromAxisAngle(up, (h % 628) / 100);
    c.list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 0.02, z), q, new THREE.Vector3(scale, scale * (0.9 + ((h >> 7) % 20) / 100), scale)));
    const k = 1 - tint + (((h >> 5) % 100) / 100) * tint * 2;
    c.tints.push(new THREE.Color(k * (1 + (((h >> 9) % 10) - 5) * 0.008), k, k * 0.96));
  };
  const d = world.dock;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const t = world.layout.terrain ? world.terrainAt(x, y) : world.isLand(x, y) ? 'g' : '~';
      if (t === '~' || t === '-' || t === 'o' || t === '*') continue;
      const h = hash(x, y);
      const h2 = hash(x + 977, y - 331);
      const jx = x + 0.15 + ((h >> 3) % 70) / 100;
      const jz = y + 0.15 + ((h >> 11) % 70) / 100;
      const grove = noise(x * 0.16 + 7, y * 0.16);
      const steep = form.slope(x + 0.5, y + 0.5);
      if (t === 'j') {
        const s: Species = h % 5 === 0 ? 'palmTall' : h % 3 === 0 ? 'treeWide' : 'tree';
        plant(s, jx, jz, (s === 'palmTall' ? 0.95 : 0.85) + ((h >> 6) % 45) / 100, h, 0.45, 0.14);
        if (h2 % 3 === 0) plant(h2 % 2 ? 'fern' : 'bush', x + ((h2 >> 4) % 100) / 100, y + ((h2 >> 9) % 100) / 100, 1 + (h2 % 5) / 10, h2, 0.35);
      } else if (t === 'k') {
        plant('rock', jx, jz, 0.8 + (h % 90) / 100, h, 0.5, 0.12);
        if (h2 % 4 === 0) plant('bush', x + ((h2 >> 4) % 100) / 100, y + ((h2 >> 9) % 100) / 100, 0.8, h2, 0.4);
      } else if (t === 's') {
        if (x === d.x && y >= d.y - 2) continue;
        // Palms gather in groups along the shore, and thin out towards the water.
        const dry = form.height(jx, jz) > -0.1;
        if (dry && (grove > 0.1 ? h % 5 === 0 : h % 23 === 0)) plant(h2 % 3 ? 'palm' : 'palmTall', jx, jz, 0.85 + ((h >> 6) % 35) / 100, h, 0.6);
        else if (h2 % 29 === 0) plant('rock', jx, jz, 0.35 + (h2 % 30) / 100, h2, 0.45);
        else if (dry && h2 % 17 === 0) plant('grass', jx, jz, 1.2, h2, 0.4);
      } else {
        // Meadows with clumps of bushes and flowers, a tree here and there.
        if (steep > 0.35) {
          if (h % 3 === 0) plant(h2 % 2 ? 'rock' : 'bush', jx, jz, 0.7 + (h % 40) / 100, h, 0.45);
        } else if (grove > 0.28 && h % 3 === 0) plant(h2 % 3 === 0 ? 'treeWide' : h2 % 3 === 1 ? 'palmTall' : 'bush', jx, jz, 0.8 + ((h >> 6) % 35) / 100, h, 0.6);
        else if (h % 11 === 0) plant('flowers', jx, jz, 0.9 + (h2 % 40) / 100, h, 0.4, 0.05);
        else if (h % 13 === 0) plant('bush', jx, jz, 0.8 + (h2 % 40) / 100, h, 0.45);
        else if (h % 67 === 0) plant('palmTall', jx, jz, 0.9, h, 0.6);
        if (dense)
          for (let k = 0; k < 2; k++) {
            const hk = hash(x * 3 + k, y * 5 + 11);
            if (hk % 3) plant('grass', x + (hk % 100) / 100, y + ((hk >> 8) % 100) / 100, 0.8 + (hk % 50) / 100, hk, 0.3);
          }
      }
    }
  for (const c of chunks.values()) {
    const m = speciesMesh(c.s, c.list.length);
    c.list.forEach((mt, i) => {
      m.setMatrixAt(i, mt);
      m.setColorAt(i, c.tints[i]);
    });
    m.computeBoundingSphere();
    g.add(m);
  }
  return g;
}

/** A test for "is there room here", away from paths and buildings. */
function clearance(world: World): (x: number, z: number, room: number) => boolean {
  const rects = world.buildings.filter((b) => b.parentId === undefined).flatMap((b) => world.rectsOf(b));
  const grid = new Map<number, typeof rects>();
  const cell = (x: number, z: number) => Math.floor(x / 6) * 1000 + Math.floor(z / 6);
  for (const r of rects) {
    const reach = Math.hypot(r.w, r.h) / 2 + 1;
    for (let x = Math.floor((r.x - reach) / 6); x <= Math.floor((r.x + reach) / 6); x++)
      for (let z = Math.floor((r.y - reach) / 6); z <= Math.floor((r.y + reach) / 6); z++) {
        const k = x * 1000 + z;
        const l = grid.get(k);
        if (l) l.push(r);
        else grid.set(k, [r]);
      }
  }
  return (x, z, room) => {
    if (grid.get(cell(x, z))?.some((r) => rectDistance(r, x, z) < room)) return false;
    const tx = Math.floor(x);
    const tz = Math.floor(z);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!world.isPath(tx + dx, tz + dy)) continue;
        const a = world.nodePos({ x: tx + dx, y: tz + dy });
        if (Math.hypot(a.x - x, a.y - z) < room + 0.3) return false;
        const bits = world.linkBits(tx + dx, tz + dy);
        for (let d = 0; d < 8; d++) {
          if (!(bits & (1 << d))) continue;
          const b = world.nodePos({ x: tx + dx + LINK_DIRS[d][0], y: tz + dy + LINK_DIRS[d][1] });
          if (Math.hypot((a.x + b.x) / 2 - x, (a.y + b.y) / 2 - z) < room + 0.3) return false;
        }
      }
    return true;
  };
}
