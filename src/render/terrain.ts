import * as THREE from 'three';
import { LEVEL_HEIGHT, type World } from '../sim/world';
import { PALETTE, mat, mergeByMaterial, mergeLayer, palm } from './models';
import { groundMaterial } from './textures';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Island terrain (Pass 4): land columns at their height, water by type (shallows, reef,
 * lagoon), jungle trees, rocks and beach palms. Everything is instanced or merged, so a whole
 * island costs a handful of draw calls.
 */

/** Top of the ground at a tile. */
export function tileTop(world: World, x: number, y: number): number {
  return world.heightAt(x, y) * LEVEL_HEIGHT;
}

/**
 * Height a walker stands at, smoothed across stairs: within a quarter tile of an edge shared
 * with a path at another level, ease towards the midpoint so guests climb instead of popping.
 */
export function walkHeight(world: World, x: number, z: number): number {
  const tx = Math.floor(x);
  const tz = Math.floor(z);
  const h = world.heightAt(tx, tz);
  let y = h;
  const fx = x - tx;
  const fz = z - tz;
  const edge = (nx: number, nz: number, f: number) => {
    if (!world.isPath(nx, nz)) return;
    const d = world.heightAt(nx, nz) - h;
    if (d !== 0 && Math.abs(d) <= 1) y += (d / 2) * f;
  };
  if (fx > 0.75) edge(tx + 1, tz, (fx - 0.75) / 0.25);
  if (fx < 0.25) edge(tx - 1, tz, (0.25 - fx) / 0.25);
  if (fz > 0.75) edge(tx, tz + 1, (fz - 0.75) / 0.25);
  if (fz < 0.25) edge(tx, tz - 1, (0.25 - fz) / 0.25);
  return y * LEVEL_HEIGHT;
}

const COLORS: Record<string, string> = {
  s: PALETTE.sand,
  g: PALETTE.grass,
  j: '#6aa84f',
  k: '#a39e8f',
};
/** The sea bed under each kind of water (seen through the see-through sea). */
const BED: Record<string, { y: number; color: string }> = {
  '-': { y: -0.5, color: '#e9d7a3' },
  '*': { y: -0.5, color: '#cdb788' },
  o: { y: -0.5, color: '#dccb98' },
  '~': { y: -1.5, color: '#2a7f97' },
};
const CLIFF = '#b39b6c';
const GRASS_DARK = new THREE.Color(PALETTE.grassDark);
const UNOWNED = new THREE.Color('#9fb8a8');
export const WATER_Y = -0.38;
/** Width of the slope between two tiles of different height, from each side. */
const BEVEL = 0.15;
/** A beach slope: it starts this far in from the land tile's edge... */
const SHORE_LAND = 0.3;
/** ...and runs this far out under the water. */
const SHORE = 0.6;

export function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * What the renderer shows at a tile. Prototype maps have no terrain: there, land you don't own
 * is still shallow sea, as before Pass 4.
 */
function visual(world: World, x: number, y: number): string {
  if (!world.inBounds(x, y)) return '~';
  if (!world.layout.terrain) return world.isLand(x, y) ? 'g' : '-';
  return world.terrainAt(x, y);
}

const isLandCode = (t: string) => t === 's' || t === 'g' || t === 'j' || t === 'k';

/** Pattern channel of the ground material: sand, grass, rock, jungle floor. */
function mixOf(t: string): [number, number, number, number] {
  if (t === 'g') return [0, 1, 0, 0];
  if (t === 'k') return [0, 0, 1, 0];
  if (t === 'j') return [0, 0.35, 0, 0.65];
  return [1, 0, 0, 0];
}

/**
 * The island ground as one mesh (Pass 6 step 2): every tile has a flat top at its level, and
 * the gaps between tiles are slopes, so hills roll, cliffs lean and beaches run down under the
 * water to the sea bed. Path stairs (models.ts pathMesh) sit exactly on the slopes between
 * levels. Deep water far from land is a plain sea bed (see WorldView).
 */
function buildGround(world: World): THREE.Mesh {
  const n = world.size;
  // Only tiles near land are modelled; the open sea floor is one plane.
  const near = new Uint8Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const t = visual(world, x, y);
      // Every shallow, reef and lagoon tile has its sand bed; deep water only near land.
      if (t !== '~') near[y * n + x] = 1;
      if (!isLandCode(t)) continue;
      for (let dy = -3; dy <= 3; dy++)
        for (let dx = -3; dx <= 3; dx++) if (world.inBounds(x + dx, y + dy)) near[(y + dy) * n + x + dx] = 1;
    }
  const code = (x: number, y: number) => visual(world, x, y);
  const top = (x: number, y: number): number => {
    const t = code(x, y);
    return isLandCode(t) ? tileTop(world, x, y) : BED[t]?.y ?? BED['~'].y;
  };
  const c = new THREE.Color();
  const tileColor = (x: number, y: number): THREE.Color => {
    const t = code(x, y);
    if (!isLandCode(t)) return c.set(BED[t]?.color ?? BED['~'].color);
    c.set(COLORS[t]);
    if (t === 'g' && (x + y) % 2) c.lerp(GRASS_DARK, 0.45);
    if (t === 's') c.offsetHSL(0, 0, ((hash(x, y) % 7) - 3) * 0.006);
    if (world.isBeach(x, y)) c.set((x + y) % 2 ? '#fbeccb' : '#fff3d9');
    if (world.layout.terrain && !world.isLand(x, y)) c.lerp(UNOWNED, 0.28);
    return c;
  };
  /** Inset of tile A's top on its side towards B (see BEVEL and SHORE). */
  const inset = (ax: number, ay: number, bx: number, by: number): number => {
    const a = isLandCode(code(ax, ay));
    const b = isLandCode(code(bx, by));
    if (a && !b) return SHORE_LAND; // the sand starts sloping down a little inland
    if (!a && b) return SHORE; // the water side holds the beach slope
    // Shallows fall away gently to deep water.
    if (!a && !b && code(ax, ay) !== code(bx, by)) return 0.45;
    return BEVEL;
  };
  const pos: number[] = [];
  const col: number[] = [];
  const mix: number[] = [];
  type V = { x: number; z: number; tx: number; ty: number; low?: boolean };
  const tile = { x0: 0, x1: 0, z0: 0, z1: 0 };
  const rect = (x: number, y: number) => {
    tile.x0 = x + inset(x, y, x - 1, y);
    tile.x1 = x + 1 - inset(x, y, x + 1, y);
    tile.z0 = y + inset(x, y, x, y - 1);
    tile.z1 = y + 1 - inset(x, y, x, y + 1);
    return { ...tile };
  };
  const push = (v: V, cliff: boolean) => {
    pos.push(v.x, top(v.tx, v.ty), v.z);
    const cc = tileColor(v.tx, v.ty);
    const t = code(v.tx, v.ty);
    if (cliff && v.low && isLandCode(t)) {
      cc.lerp(new THREE.Color(CLIFF), 0.75);
      mix.push(0, 0.2, 0.8, 0);
    } else mix.push(...mixOf(t));
    col.push(cc.r, cc.g, cc.b);
  };
  /** A quad a-b-c-d (counter-clockwise from above), as two triangles. */
  const quad = (a: V, b: V, cc: V, d: V) => {
    const hs = [a, b, cc, d].map((v) => top(v.tx, v.ty));
    const cliff = Math.max(...hs) - Math.min(...hs) > 0.2;
    const lo = Math.min(...hs);
    for (const v of [a, b, cc, d]) v.low = top(v.tx, v.ty) - lo < 0.05 && cliff;
    // Split along the diagonal whose ends are closest in height, so a corner where three
    // high tiles meet one low one bends cleanly instead of folding into a flap.
    if (Math.abs(hs[0] - hs[2]) <= Math.abs(hs[1] - hs[3])) for (const v of [a, b, cc, a, cc, d]) push(v, cliff);
    else for (const v of [a, b, d, b, cc, d]) push(v, cliff);
  };
  const rects = new Map<number, ReturnType<typeof rect>>();
  const R = (x: number, y: number) => {
    const k = y * (n + 2) + x + 1 + (n + 2);
    let r = rects.get(k);
    if (!r) rects.set(k, (r = rect(x, y)));
    return r;
  };
  for (let y = -1; y < n; y++)
    for (let x = -1; x < n; x++) {
      const here = world.inBounds(x, y) && near[y * n + x];
      const right = world.inBounds(x + 1, y) && near[y * n + x + 1];
      const below = world.inBounds(x, y + 1) && near[(y + 1) * n + x];
      const diag = world.inBounds(x + 1, y + 1) && near[(y + 1) * n + x + 1];
      if (here) {
        const a = R(x, y);
        quad({ x: a.x0, z: a.z0, tx: x, ty: y }, { x: a.x0, z: a.z1, tx: x, ty: y }, { x: a.x1, z: a.z1, tx: x, ty: y }, { x: a.x1, z: a.z0, tx: x, ty: y });
      }
      if (here && right) {
        const a = R(x, y);
        const b = R(x + 1, y);
        quad({ x: a.x1, z: a.z0, tx: x, ty: y }, { x: a.x1, z: a.z1, tx: x, ty: y }, { x: b.x0, z: b.z1, tx: x + 1, ty: y }, { x: b.x0, z: b.z0, tx: x + 1, ty: y });
      }
      if (here && below) {
        const a = R(x, y);
        const b = R(x, y + 1);
        quad({ x: a.x0, z: a.z1, tx: x, ty: y }, { x: b.x0, z: b.z0, tx: x, ty: y + 1 }, { x: b.x1, z: b.z0, tx: x, ty: y + 1 }, { x: a.x1, z: a.z1, tx: x, ty: y });
      }
      if (here && right && below && diag) {
        const a = R(x, y);
        const b = R(x + 1, y);
        const cR = R(x, y + 1);
        const d = R(x + 1, y + 1);
        quad({ x: a.x1, z: a.z1, tx: x, ty: y }, { x: cR.x1, z: cR.z0, tx: x, ty: y + 1 }, { x: d.x0, z: d.z0, tx: x + 1, ty: y + 1 }, { x: b.x0, z: b.z1, tx: x + 1, ty: y });
      }
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('aMix', new THREE.Float32BufferAttribute(mix, 4));
  // Shared corners get one normal, so slopes and corners shade smoothly.
  const smooth = mergeVertices(geo, 1e-4);
  smooth.computeVertexNormals();
  geo.dispose();
  const mesh = new THREE.Mesh(smooth, groundMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * White surf where the beach meets the water: the ground mesh's own contour at the water
 * line, traced triangle by triangle, as a thin ribbon. It follows the real shore, corners and all.
 */
function buildSurf(ground: THREE.Mesh): THREE.Mesh | null {
  const flat = ground.geometry.index ? ground.geometry.toNonIndexed() : ground.geometry;
  const p = flat.attributes.position.array as Float32Array;
  const out: number[] = [];
  const w = 0.05;
  const y0 = WATER_Y + 0.012;
  const cut = (i: number, j: number): [number, number] => {
    const t = (WATER_Y - p[i + 1]) / (p[j + 1] - p[i + 1]);
    return [p[i] + (p[j] - p[i]) * t, p[i + 2] + (p[j + 2] - p[i + 2]) * t];
  };
  for (let i = 0; i < p.length; i += 9) {
    const vs = [i, i + 3, i + 6];
    const above = vs.filter((k) => p[k + 1] > WATER_Y);
    if (above.length === 0 || above.length === 3) continue;
    const below = vs.filter((k) => p[k + 1] <= WATER_Y);
    const [lone, pair] = above.length === 1 ? [above[0], below] : [below[0], above];
    const a = cut(lone, pair[0]);
    const b = cut(lone, pair[1]);
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    // Extend each piece a touch so neighbouring pieces overlap at the joints.
    const ex = (dx / len) * w;
    const ez = (dz / len) * w;
    const nx = (-dz / len) * w;
    const nz = (dx / len) * w;
    const A = [a[0] - ex, a[1] - ez];
    const B = [b[0] + ex, b[1] + ez];
    out.push(A[0] - nx, y0, A[1] - nz, B[0] - nx, y0, B[1] - nz, B[0] + nx, y0, B[1] + nz, A[0] - nx, y0, A[1] - nz, B[0] + nx, y0, B[1] + nz, A[0] + nx, y0, A[1] + nz);
  }
  if (flat !== ground.geometry) flat.dispose();
  if (!out.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  const m = new THREE.Mesh(geo, surfMat());
  m.renderOrder = 2;
  return m;
}

let surf: THREE.MeshBasicMaterial | null = null;
function surfMat(): THREE.MeshBasicMaterial {
  return (surf ??= new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
}

/** The whole island: ground, surf, trees and rocks. Rebuild it when terrain or ownership changes. */
export function buildTerrain(world: World): THREE.Group {
  const g = new THREE.Group();
  const n = world.size;
  const land: Array<{ x: number; y: number; t: string }> = [];
  const water: Array<{ x: number; y: number; t: string }> = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const t = visual(world, x, y);
      if (isLandCode(t)) land.push({ x, y, t });
      else if (t !== '~') water.push({ x, y, t });
    }
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  const ground = buildGround(world);
  g.add(ground);
  const s = buildSurf(ground);
  if (s) g.add(s);

  // Coral on the reef: little coloured lumps under the surface.
  const reef = water.filter((t) => t.t === '*');
  if (reef.length) {
    const coral = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), reef.length * 3);
    const tints = ['#ff8a7a', '#ffb067', '#c88cff', '#ffd166'];
    let k = 0;
    for (const t of reef)
      for (let j = 0; j < 3; j++) {
        const h = hash(t.x * 3 + j, t.y * 7 + j);
        const s = 0.8 + (h % 7) / 8;
        // On the reef bed, seen through the water.
        m.makeScale(s, s * 0.8, s).setPosition(t.x + 0.2 + ((h >> 3) % 60) / 100, BED['*'].y + 0.06, t.y + 0.2 + ((h >> 9) % 60) / 100);
        coral.setMatrixAt(k, m);
        coral.setColorAt(k++, c.set(tints[h % tints.length]));
      }
    g.add(coral);
  }

  // Jungle: one or two broadleaf trees per tile (trunk + two-tone canopy).
  const jungle = land.filter((t) => t.t === 'j');
  if (jungle.length) {
    const count = jungle.length * 2;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.08, 1, 5).translate(0, 0.5, 0), mat(PALETTE.trunk), count);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 0), new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), count);
    const greens = ['#2f7d3a', '#3f9a52', '#2a6b33', '#4d9e3f'];
    let k = 0;
    for (const t of jungle) {
      const top = tileTop(world, t.x, t.y);
      for (let j = 0; j < 2; j++) {
        const h = hash(t.x * 5 + j * 11, t.y * 3 + j);
        if (j === 1 && h % 3 === 0) continue;
        const px = t.x + 0.25 + ((h >> 4) % 50) / 100;
        const pz = t.y + 0.25 + ((h >> 10) % 50) / 100;
        const th = 0.5 + ((h >> 6) % 40) / 100;
        m.makeScale(1, th, 1).setPosition(px, top, pz);
        trunks.setMatrixAt(k, m);
        const s = 0.8 + ((h >> 12) % 40) / 100;
        m.makeScale(s, s * 0.85, s).setPosition(px, top + th + 0.12, pz);
        crowns.setMatrixAt(k, m);
        crowns.setColorAt(k, c.set(greens[h % greens.length]));
        k++;
      }
    }
    trunks.count = crowns.count = k;
    trunks.castShadow = crowns.castShadow = true;
    g.add(trunks, crowns);
  }

  // Rocks: grey boulders.
  const rocks = land.filter((t) => t.t === 'k');
  if (rocks.length) {
    const boulders = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.3, 0), mat('#8d897c'), rocks.length * 2);
    let k = 0;
    for (const t of rocks)
      for (let j = 0; j < 2; j++) {
        const h = hash(t.x + j * 17, t.y * 5 - j);
        const s = 0.6 + (h % 50) / 100;
        m.makeRotationY(h % 6)
          .scale(new THREE.Vector3(s, s * 0.7, s))
          .setPosition(t.x + 0.3 + ((h >> 5) % 40) / 100, tileTop(world, t.x, t.y) + 0.08, t.y + 0.3 + ((h >> 11) % 40) / 100);
        boulders.setMatrixAt(k++, m);
      }
    boulders.count = k;
    boulders.castShadow = true;
    g.add(boulders);
  }
  return g;
}

/**
 * Palms along the beach, skipping tiles with paths or buildings. Merged into one layer; rebuild
 * when the map changes.
 */
export function buildPalms(world: World): THREE.Group | null {
  if (!world.layout.terrain) return null;
  const palms: THREE.Object3D[] = [];
  const d = world.dock;
  for (let y = 0; y < world.size; y++)
    for (let x = 0; x < world.size; x++) {
      if (world.terrainAt(x, y) !== 's' || world.isPath(x, y) || world.buildingAt(x, y)) continue;
      if (x === d.x && y >= d.y - 1) continue;
      const shore = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([dx, dy]) => world.isWater(x + dx, y + dy));
      const h = hash(x, y);
      if (h % (shore ? 4 : 9) !== 0) continue;
      const lean = ((h % 13) / 13 - 0.5) * 0.6;
      const p = mergeByMaterial(palm(1.0 + Math.abs(lean), lean));
      p.position.set(x + 0.3 + ((h >> 5) % 40) / 100, tileTop(world, x, y), y + 0.3 + ((h >> 9) % 40) / 100);
      p.rotation.y = h % 7;
      palms.push(p);
    }
  return mergeLayer(palms);
}

/** The pier from the dock tile out over the water (the ferry is FerryView). */
export function buildPier(world: World): THREE.Group {
  const d = world.dock;
  const pier = new THREE.Group();
  const planks = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 3.2), mat(PALETTE.wood));
  planks.position.set(0, 0, 1.6);
  planks.castShadow = planks.receiveShadow = true;
  pier.add(planks);
  for (const px of [-0.36, 0.36])
    for (const pz of [0.9, 2.0, 3.1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 5), mat(PALETTE.woodDark));
      post.position.set(px, -0.2, pz);
      pier.add(post);
    }
  pier.position.set(d.x + 0.5, tileTop(world, d.x, d.y) - 0.02, d.y + 1);
  return pier;
}
