import * as THREE from 'three';
import { withDetail, type Pattern } from './textures';

/**
 * The building kit (Pass 6): parts that every building is composed from, so the whole resort
 * shares one look. Footings, walls with corner trim, overhanging gable, hip and thatch roofs,
 * framed windows with shutters and sills, doors with steps, verandas with posts and railings,
 * striped awnings, stairs, signs and small props.
 *
 * Units are tiles (1 = one tile). A model is built for rotation 0, centred on the origin,
 * standing on y = 0, with its front facing +z. Everything is flat-shaded Lambert with one
 * cached material per colour; models are merged by material later (models.ts mergeByMaterial).
 */

const matCache = new Map<string, THREE.MeshLambertMaterial>();
/** The shared flat-shaded material for a colour, optionally with a surface pattern (Pass 6). */
export function mat(color: string, pattern: Pattern | null = null): THREE.MeshLambertMaterial {
  const key = pattern ? `${color}|${pattern}` : color;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    if (pattern) withDetail(m, pattern);
    matCache.set(key, m);
  }
  return m;
}

export const PALETTE = {
  sand: '#f2deaa',
  sandDark: '#e0c58a',
  grass: '#9fd36f',
  grassDark: '#86c25a',
  path: '#f6e7c1',
  pathEdge: '#dcc79a',
  wood: '#a8754a',
  woodDark: '#7d5534',
  woodLight: '#c9965f',
  wall: '#fff4e2',
  wallWarm: '#ffe2bd',
  roof: '#e0704f',
  roofTeal: '#3fa7a0',
  roofSun: '#f2b441',
  window: '#3b6e8f',
  lamp: '#f6d98b',
  palmLeaf: '#3f9a52',
  trunk: '#9b6b43',
  white: '#ffffff',
  stone: '#d8cdb8',
  stoneDark: '#b3a68c',
  thatch: '#d9b46a',
  thatchDark: '#b98f45',
  water: '#4fc6e8',
  metal: '#9aa3ab',
  dark: '#2a2d38',
};

/** Caribbean pastels for walls and shutters (Pass 6: the archipelago's colour scheme). */
export const PASTELS = ['#ffd6c9', '#cfeee6', '#fff0b8', '#d9e6ff', '#ffe2bd', '#f6d5ec'];
export const SHUTTERS = ['#3fa7a0', '#2e86c1', '#e0704f', '#5aa860', '#f2b441'];

export type Face = 'front' | 'back' | 'left' | 'right';
const FACE_ROT: Record<Face, number> = { front: 0, back: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 };

const special = new Map<string, THREE.MeshLambertMaterial>();
/** A shared material with extra settings (glass, cloth, water), cached by its settings. */
export function cached(params: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial {
  const key = JSON.stringify(params);
  let m = special.get(key);
  if (!m) special.set(key, (m = new THREE.MeshLambertMaterial(params)));
  return m;
}

let waterMat: THREE.MeshLambertMaterial | null = null;
/** Pool and pond water: shared, a touch shiny-looking (lighter, no flat shading). */
export function water(): THREE.MeshLambertMaterial {
  return (waterMat ??= new THREE.MeshLambertMaterial({ color: PALETTE.water, emissive: '#0d4d63', emissiveIntensity: 0.25 }));
}

/**
 * A model under construction. Methods add parts to `g` and return the part, so a caller can
 * tweak it; positions are the part's bottom centre (boxes stand on `y`).
 */
export class Kit {
  readonly g = new THREE.Group();
  /** Surface pattern for the parts being added (set by walls, roofs, decks and footings). */
  private pat: Pattern | null = null;

  private using<T>(p: Pattern | null, f: () => T): T {
    const prev = this.pat;
    this.pat = p;
    try {
      return f();
    } finally {
      this.pat = prev;
    }
  }

  /** A box standing on y. */
  box(w: number, h: number, d: number, color: string | THREE.Material, x = 0, y = 0, z = 0, ry = 0): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'string' ? mat(color, this.pat) : color);
    m.position.set(x, y + h / 2, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    this.g.add(m);
    return m;
  }

  cyl(rt: number, rb: number, h: number, color: string, x = 0, y = 0, z = 0, seg = 8): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color, this.pat));
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.g.add(m);
    return m;
  }

  ball(r: number, color: string, x: number, y: number, z: number, detail = 0): THREE.Mesh {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat(color));
    m.position.set(x, y, z);
    m.castShadow = true;
    this.g.add(m);
    return m;
  }

  /** A stone or wooden footing a little bigger than the walls, with a step at the front. */
  footing(w: number, d: number, h = 0.12, color = PALETTE.stone, z = 0): void {
    // It reaches a little below ground, so it meets a sloping edge without a gap.
    this.using('stone', () => this.box(w, h + 0.12, d, color, 0, -0.12, z));
    this.box(w + 0.04, 0.025, d + 0.04, PALETTE.stoneDark, 0, h - 0.02, z);
  }

  /** Walls of a block, with darker corner trim and a band at the top. */
  walls(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, trim = PALETTE.white): void {
    this.using('plaster', () => this.box(w, h, d, color, x, y, z));
    const t = 0.05;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) this.box(t, h, t, trim, x + sx * (w / 2 - t / 2 + 0.01), y, z + sz * (d / 2 - t / 2 + 0.01));
    this.box(w + 0.03, 0.05, d + 0.03, trim, x, y + h - 0.05, z);
  }

  /**
   * Gable roof: a prism with its ridge along x (or z with `alongZ`), overhanging the walls,
   * with a fascia board under the eaves.
   */
  gable(w: number, d: number, h: number, color: string, x = 0, y = 0, z = 0, alongZ = false, fascia = PALETTE.white): void {
    const geo = new THREE.BufferGeometry();
    const hw = w / 2;
    const hd = d / 2;
    // Ridge along x: triangle ends at x = ±hw.
    const A = [-hw, 0, hd], B = [hw, 0, hd], C = [hw, 0, -hd], D = [-hw, 0, -hd], E = [-hw, h, 0], F = [hw, h, 0];
    const tris = [A, B, F, A, F, E, C, D, E, C, E, F, D, A, E, B, C, F, A, D, C, A, C, B];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat(color, 'tiles'));
    if (alongZ) m.rotation.y = Math.PI / 2;
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.g.add(m);
    const [fw, fd] = alongZ ? [d, w] : [w, d];
    this.box(fw + 0.02, 0.05, fd + 0.02, fascia, x, y - 0.05, z);
  }

  /** Four-sided hip roof over w×d, with a fascia board. */
  hip(w: number, d: number, h: number, color: string, x = 0, y = 0, z = 0, fascia: string | null = PALETTE.white, pattern: Pattern = 'tiles'): void {
    const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4);
    const m = new THREE.Mesh(geo, mat(color, pattern));
    m.scale.set(w, h, d);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    this.g.add(m);
    if (fascia) this.box(w * 0.98, 0.05, d * 0.98, fascia, x, y - 0.04, z);
  }

  /** A thatched roof: two stacked hips in straw tones with a ragged drip edge and a top knot. */
  thatch(w: number, d: number, h: number, x = 0, y = 0, z = 0, light = PALETTE.thatch, dark = PALETTE.thatchDark): void {
    this.hip(w, d, h * 0.62, dark, x, y, z, null, 'straw');
    this.hip(w * 0.72, d * 0.72, h * 0.62, light, x, y + h * 0.38, z, null, 'straw');
    // Drip edge: a thin skirt hanging below the eaves.
    this.using('straw', () => this.box(w * 0.9, 0.07, d * 0.9, dark, x, y - 0.06, z));
    this.cyl(0.03, 0.05, 0.12, PALETTE.woodDark, x, y + h - 0.02, z, 5);
  }

  /** A flat roof with a low parapet. */
  flatRoof(w: number, d: number, color: string, x = 0, y = 0, z = 0, parapet = PALETTE.white): void {
    this.using('grain', () => this.box(w, 0.06, d, color, x, y, z));
    const t = 0.05;
    this.box(w, 0.1, t, parapet, x, y, z + d / 2 - t / 2);
    this.box(w, 0.1, t, parapet, x, y, z - d / 2 + t / 2);
    this.box(t, 0.1, d, parapet, x + w / 2 - t / 2, y, z);
    this.box(t, 0.1, d, parapet, x - w / 2 + t / 2, y, z);
  }

  /** A shed roof sloping down to the front. */
  shed(w: number, d: number, rise: number, color: string, x = 0, y = 0, z = 0): void {
    const m = this.using('tiles', () => this.box(w, 0.06, Math.hypot(d, rise), color, x, y + rise / 2 - 0.03, z));
    m.rotation.x = Math.atan2(rise, d);
  }

  /**
   * A framed window on a wall face: frame, glass (it glows at night), sill and optional
   * shutters. (x, y, z) is the centre of the opening on the wall surface.
   */
  window(x: number, y: number, z: number, face: Face = 'front', w = 0.2, h = 0.22, shutters: string | null = null, frame = PALETTE.white): void {
    const p = new THREE.Group();
    const add = (m: THREE.Mesh) => {
      m.castShadow = false;
      p.add(m);
    };
    const part = (bw: number, bh: number, bd: number, color: string, px: number, py: number, pz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat(color));
      m.position.set(px, py, pz);
      add(m);
    };
    part(w + 0.06, h + 0.06, 0.03, frame, 0, 0, 0.005);
    part(w, h, 0.02, PALETTE.window, 0, 0, 0.02);
    part(0.02, h, 0.025, frame, 0, 0, 0.025); // mullion
    part(w + 0.1, 0.035, 0.07, frame, 0, -h / 2 - 0.035, 0.03); // sill
    if (shutters) for (const sx of [-1, 1]) part(w * 0.5, h + 0.04, 0.025, shutters, sx * (w * 0.75 + 0.04), 0, 0.02);
    p.rotation.y = FACE_ROT[face];
    p.position.set(x, y, z);
    this.g.add(p);
  }

  /** A row of windows across a wall of width `span`, centred at (cx, y, wall z or x). */
  windowRow(n: number, span: number, y: number, wall: number, face: Face, cx = 0, w = 0.2, h = 0.22, shutters: string | null = null): void {
    for (let i = 0; i < n; i++) {
      const t = -span / 2 + (i + 0.5) * (span / n);
      if (face === 'front' || face === 'back') this.window(cx + t, y, wall, face, w, h, shutters);
      else this.window(wall, y, cx + t, face, w, h, shutters);
    }
  }

  /** A door with a frame, a little canopy and a step, on a wall face. y is the floor level. */
  door(x: number, y: number, z: number, face: Face = 'front', color = PALETTE.woodDark, w = 0.22, h = 0.4, canopy: string | null = null): void {
    const p = new THREE.Group();
    const part = (bw: number, bh: number, bd: number, c: string, px: number, py: number, pz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat(c));
      m.position.set(px, py, pz);
      m.castShadow = true;
      p.add(m);
    };
    part(w + 0.07, h + 0.05, 0.03, PALETTE.white, 0, h / 2 + 0.02, 0.005);
    part(w, h, 0.03, color, 0, h / 2, 0.02);
    part(0.03, 0.03, 0.02, PALETTE.roofSun, w * 0.3, h * 0.48, 0.045); // handle
    part(w + 0.16, 0.04, 0.14, PALETTE.stoneDark, 0, -0.02, 0.08); // step
    if (canopy) part(w + 0.18, 0.04, 0.16, canopy, 0, h + 0.1, 0.08);
    p.rotation.y = FACE_ROT[face];
    p.position.set(x, y, z);
    this.g.add(p);
  }

  /** Posts at the corners of a rectangle (and every `every` tiles along it). */
  posts(w: number, d: number, h: number, color: string, x = 0, y = 0, z = 0, every = 0.7, r = 0.035): void {
    const nx = Math.max(1, Math.round(w / every));
    const nz = Math.max(1, Math.round(d / every));
    for (let i = 0; i <= nx; i++)
      for (const sz of [-1, 1]) this.cyl(r, r, h, color, x - w / 2 + (i * w) / nx, y, z + (sz * d) / 2, 6);
    for (let j = 1; j < nz; j++) for (const sx of [-1, 1]) this.cyl(r, r, h, color, x + (sx * w) / 2, y, z - d / 2 + (j * d) / nz, 6);
  }

  /** A railing from (x0, z0) to (x1, z1): balusters and a top rail. */
  railing(x0: number, z0: number, x1: number, z1: number, y: number, color = PALETTE.white, h = 0.16): void {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ang = Math.atan2(z1 - z0, x1 - x0);
    const n = Math.max(2, Math.round(len / 0.12));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.box(0.02, h, 0.02, color, x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t);
    }
    const rail = this.box(len + 0.02, 0.025, 0.04, color, (x0 + x1) / 2, y + h, (z0 + z1) / 2);
    rail.rotation.y = -ang;
  }

  /** A wooden deck of planks (stripes) at height y. */
  deck(w: number, d: number, y: number, x = 0, z = 0, color = PALETTE.wood, alongZ = false): void {
    this.using('planks', () => this.deckBoards(w, d, y, x, z, color, alongZ));
  }

  private deckBoards(w: number, d: number, y: number, x: number, z: number, color: string, alongZ: boolean): void {
    this.box(w, 0.05, d, PALETTE.woodDark, x, y - 0.05, z);
    const n = Math.max(2, Math.round((alongZ ? w : d) / 0.12));
    for (let i = 0; i < n; i++) {
      const c = i % 2 ? color : PALETTE.woodLight;
      if (alongZ) this.box(w / n - 0.008, 0.02, d, c, x - w / 2 + (i + 0.5) * (w / n), y, z);
      else this.box(w, 0.02, d / n - 0.008, c, x, y, z - d / 2 + (i + 0.5) * (d / n));
    }
  }

  /** A veranda across the front of a building: deck, posts, a roof slab and a railing. */
  veranda(w: number, depth: number, z: number, y: number, h: number, roof: string, rail = PALETTE.white, x = 0, open = 0.3): void {
    this.deck(w, depth, y, x, z + depth / 2);
    this.posts(w, depth, h, PALETTE.white, x, y, z + depth / 2, 0.6, 0.025);
    this.shed(w + 0.1, depth + 0.08, 0.08, roof, x, y + h, z + depth / 2);
    // Rails along the front either side of an opening for the steps.
    this.railing(x - w / 2, z + depth, x - open / 2, z + depth, y + 0.02, rail);
    this.railing(x + open / 2, z + depth, x + w / 2, z + depth, y + 0.02, rail);
    this.railing(x - w / 2, z, x - w / 2, z + depth, y + 0.02, rail);
    this.railing(x + w / 2, z, x + w / 2, z + depth, y + 0.02, rail);
  }

  /** Steps from the ground up to height h, going towards +z, centred at (x, z of the top). */
  stairs(x: number, z: number, h: number, w = 0.3, color = PALETTE.wood): void {
    const n = Math.max(1, Math.round(h / 0.06));
    for (let i = 0; i < n; i++) this.box(w, (h * (i + 1)) / n, 0.07, color, x, 0, z + (n - i) * 0.07 - 0.035);
  }

  /** A striped awning sloping out from a wall at height y. */
  awning(w: number, depth: number, y: number, z: number, colors: [string, string], x = 0, stripes = 6): void {
    for (let i = 0; i < stripes; i++) {
      const s = this.box(w / stripes, 0.03, depth, colors[i % 2], x - w / 2 + (i + 0.5) * (w / stripes), y, z + depth / 2);
      s.rotation.x = 0.35;
    }
    // Scalloped valance.
    for (let i = 0; i < stripes; i++) this.box(w / stripes - 0.01, 0.05, 0.02, colors[i % 2], x - w / 2 + (i + 0.5) * (w / stripes), y - 0.17, z + depth * 0.95);
  }

  /** A sign board with a coloured face and an accent stripe. */
  sign(w: number, h: number, x: number, y: number, z: number, color: string, accent = PALETTE.white, face: Face = 'front'): void {
    const p = new THREE.Group();
    const b = (bw: number, bh: number, bd: number, c: string, py: number, pz: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat(c));
      m.position.set(0, py, pz);
      p.add(m);
    };
    b(w + 0.05, h + 0.05, 0.03, PALETTE.woodDark, 0, 0);
    b(w, h, 0.03, color, 0, 0.012);
    b(w * 0.7, h * 0.22, 0.03, accent, 0, 0.022);
    p.rotation.y = FACE_ROT[face];
    p.position.set(x, y, z);
    this.g.add(p);
  }

  /** A freestanding sign on two posts. */
  postSign(x: number, z: number, color: string, accent = PALETTE.white, w = 0.36, h = 0.14): void {
    for (const sx of [-1, 1]) this.box(0.03, 0.4, 0.03, PALETTE.woodDark, x + sx * (w / 2 - 0.02), 0, z);
    this.sign(w, h, x, 0.36, z, color, accent);
  }

  /** A sun lounger, its back raised, facing +z. */
  lounger(x: number, z: number, y = 0, color = PALETTE.white, ry = 0): void {
    const p = new Kit();
    p.box(0.16, 0.04, 0.34, PALETTE.wood, 0, 0.05, 0.02);
    for (const sx of [-0.06, 0.06]) for (const sz of [-0.12, 0.14]) p.box(0.02, 0.05, 0.02, PALETTE.woodDark, sx, 0, sz);
    p.box(0.15, 0.025, 0.2, color, 0, 0.09, 0.08);
    const back = p.box(0.15, 0.025, 0.14, color, 0, 0.12, -0.1);
    back.rotation.x = 0.7;
    p.g.position.set(x, y, z);
    p.g.rotation.y = ry;
    this.g.add(p.g);
  }

  /** A parasol: pole and an eight-sided canopy with a contrasting trim. */
  parasol(x: number, z: number, y = 0, color = PALETTE.roofTeal, r = 0.26, h = 0.6, trim = PALETTE.white): void {
    this.cyl(0.015, 0.015, h, PALETTE.white, x, y, z, 5);
    const c = new THREE.Mesh(new THREE.ConeGeometry(r, 0.13, 8), mat(color));
    c.position.set(x, y + h + 0.03, z);
    c.castShadow = true;
    this.g.add(c);
    this.cyl(r * 0.98, r, 0.025, trim, x, y + h - 0.04, z, 8);
  }

  /** A small round table with two stools. */
  tableSet(x: number, z: number, y = 0, top = PALETTE.white): void {
    this.cyl(0.11, 0.11, 0.025, top, x, y + 0.15, z, 10);
    this.cyl(0.015, 0.015, 0.15, PALETTE.metal, x, y, z, 5);
    for (const sx of [-1, 1]) this.cyl(0.045, 0.04, 0.09, PALETTE.woodDark, x + sx * 0.17, y, z, 6);
  }

  /** A potted plant (a bush in a terracotta pot), or a flowering one. */
  plant(x: number, z: number, y = 0, bloom: string | null = null): void {
    this.cyl(0.06, 0.045, 0.09, '#c8734a', x, y, z, 6);
    this.ball(0.09, PALETTE.palmLeaf, x, y + 0.16, z);
    if (bloom) for (const a of [0, 2.1, 4.2]) this.ball(0.035, bloom, x + Math.cos(a) * 0.06, y + 0.21, z + Math.sin(a) * 0.06);
  }

  /** A low hedge with flowers along it. */
  hedge(w: number, x: number, z: number, bloom = '#ff5fa2', y = 0): void {
    this.box(w, 0.12, 0.12, '#4d9e3f', x, y, z);
    const n = Math.max(1, Math.round(w / 0.18));
    for (let i = 0; i < n; i++) this.ball(0.03, i % 2 ? bloom : PALETTE.white, x - w / 2 + (i + 0.5) * (w / n), y + 0.13, z + 0.04);
  }

  /** A hanging lantern that glows at night. */
  lantern(x: number, y: number, z: number): void {
    this.box(0.06, 0.08, 0.06, PALETTE.lamp, x, y, z);
    this.box(0.08, 0.02, 0.08, PALETTE.woodDark, x, y + 0.08, z);
  }

  /** A lamp post along a path. */
  lampPost(x: number, z: number, h = 0.55): void {
    this.cyl(0.02, 0.03, h, PALETTE.woodDark, x, 0, z, 6);
    this.lantern(x, h, z);
  }

  /** A small palm. */
  palm(x: number, z: number, height = 0.9, lean = 0.15, y = 0): void {
    const p = palmModel(height, lean);
    p.position.set(x, y, z);
    p.rotation.y = (x * 7 + z * 13) % 6;
    this.g.add(p);
  }

  /** A pennant flag on a pole. */
  flag(x: number, z: number, h: number, color: string, y = 0): void {
    this.cyl(0.015, 0.02, h, PALETTE.white, x, y, z, 5);
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 3), mat(color));
    f.rotation.z = -Math.PI / 2;
    f.position.set(x + 0.1, y + h - 0.06, z);
    f.castShadow = true;
    this.g.add(f);
  }

  /** Stilts under a raised floor: round posts from the ground (or sea bed) to y. */
  stilts(w: number, d: number, y: number, x = 0, z = 0, every = 0.5): void {
    this.using('planks', () => this.posts(w, d, y + 0.1, PALETTE.woodDark, x, -0.1, z, every, 0.04));
  }

  /** A pool basin: coping, a tiled rim and water, sunk a little into a deck at height y. */
  poolBasin(w: number, d: number, x: number, y: number, z: number): void {
    this.box(w + 0.12, 0.05, d + 0.12, PALETTE.white, x, y, z);
    this.box(w, 0.02, d, '#2a9fc4', x, y + 0.035, z);
    const wm = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.02, d - 0.04), water());
    wm.position.set(x, y + 0.06, z);
    wm.receiveShadow = true;
    this.g.add(wm);
    // Lane line and a ladder.
    this.box(w * 0.8, 0.005, 0.02, '#8fe3f5', x, y + 0.071, z);
    for (const sx of [-0.04, 0.04]) this.box(0.01, 0.1, 0.01, PALETTE.metal, x + w / 2 - 0.12 + sx, y + 0.05, z + d / 2 - 0.02);
  }
}

/** A palm tree: curved trunk rings and drooping fronds. Exported for the beach palms. */
export function palmModel(height = 1.2, lean = 0.2): THREE.Group {
  const g = new THREE.Group();
  const segs = 4;
  let px = 0;
  let py = 0;
  for (let i = 0; i < segs; i++) {
    const a = lean * (0.4 + (i / segs) * 0.9);
    const h = height / segs;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.045 - i * 0.004, 0.06 - i * 0.004, h * 1.05, 6), mat(i % 2 ? PALETTE.trunk : '#8a5c38'));
    s.position.set(px - Math.sin(a) * h * 0.5, py + Math.cos(a) * h * 0.5, 0);
    s.rotation.z = a;
    s.castShadow = true;
    g.add(s);
    px -= Math.sin(a) * h;
    py += Math.cos(a) * h;
  }
  const top = new THREE.Vector3(px, py, 0);
  for (let i = 0; i < 7; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.75, 3), mat(i % 2 ? PALETTE.palmLeaf : '#4fae5f'));
    leaf.geometry.translate(0, 0.37, 0);
    leaf.position.copy(top);
    leaf.rotation.set(0, (i / 7) * Math.PI * 2, 1.85 + (i % 3) * 0.12);
    leaf.rotation.order = 'YXZ';
    leaf.castShadow = true;
    g.add(leaf);
  }
  for (const a of [0, 2.1, 4.2]) {
    const nut = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 0), mat('#6b4a2e'));
    nut.position.set(top.x + Math.cos(a) * 0.05, top.y - 0.05, Math.sin(a) * 0.05);
    g.add(nut);
  }
  return g;
}
