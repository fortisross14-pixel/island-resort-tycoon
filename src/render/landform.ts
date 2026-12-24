import * as THREE from 'three';
import { inRect, rectDistance, type Rect } from '../sim/geometry';
import { LEVEL_HEIGHT, LINK_DIRS, type Tile, type World } from '../sim/world';
import { groundMaterial, groundUniforms, seaUniforms } from './textures';

/**
 * The shape of the island (Pass 9). The sim keeps terrain per tile; here it becomes a smooth
 * height field with a natural coastline: a blurred land mask decides where the shore runs, levels
 * roll into each other, and the ground flattens itself under buildings and along paths.
 *
 * Paths, land ownership and the beach area are painted into one "splat" texture that the ground
 * shader reads, so curves are smooth and nothing floats or flickers over the terrain.
 */

export const WATER_Y = -0.38;
/** Height samples per tile. */
const R = 2;
/** The blurred land mask's value along the waterline (a touch under half, in favour of land). */
const SHORE = 0.46;
const DEEP_Y = -2.4;
const BED: Record<string, number> = { '-': -0.85, '*': -0.8, o: -1.15, '~': DEEP_Y };

export function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Smooth noise in -1…1. */
export function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const su = u * u * (3 - 2 * u);
  const sv = v * v * (3 - 2 * v);
  const at = (a: number, b: number) => (hash(a, b) % 2048) / 1024 - 1;
  const a = at(i, j) + (at(i + 1, j) - at(i, j)) * su;
  const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * su;
  return a + (b - a) * sv;
}

const isLandCode = (t: string) => t === 's' || t === 'g' || t === 'j' || t === 'k';

const forms = new WeakMap<World, Landform>();
/** The island's shape for a world (made on first use). */
export function landformOf(world: World): Landform {
  let f = forms.get(world);
  if (!f) forms.set(world, (f = new Landform(world)));
  return f;
}

/** Height of the ground (or a building's or path's levelled bit of it) at any point. */
export function walkHeight(world: World, x: number, z: number): number {
  return landformOf(world).height(x, z);
}

/** Base height of a tile's level: what buildings stand on. */
export function tileTop(world: World, x: number, y: number): number {
  return world.heightAt(x, y) * LEVEL_HEIGHT;
}

export class Landform {
  readonly mesh: THREE.Mesh;
  private size = 0;
  /** Vertices per side. */
  private n = 0;
  /** What each tile was when its corner of the field was last worked out. */
  private seen: string[] = [];
  /** Natural ground, before buildings and paths. */
  private base = new Float32Array(0);
  private pos = new Float32Array(0);
  private mix = new Float32Array(0);
  /** Darkening where walls meet the ground. */
  private ao = new Float32Array(0);
  private splat = document.createElement('canvas');
  private splatTex: THREE.CanvasTexture | null = null;
  private depthTex: THREE.DataTexture | null = null;
  private buildKey = '';
  private splatKey = '';

  constructor(private world: World) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), groundMaterial());
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.sync();
  }

  /** Ground height at a point, between the samples. */
  height(x: number, z: number): number {
    const n = this.n;
    const fx = Math.max(0, Math.min(n - 1.001, x * R));
    const fz = Math.max(0, Math.min(n - 1.001, z * R));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const u = fx - i;
    const v = fz - j;
    const y = (a: number, b: number) => this.pos[(b * n + a) * 3 + 1];
    const top = y(i, j) + (y(i + 1, j) - y(i, j)) * u;
    const bot = y(i, j + 1) + (y(i + 1, j + 1) - y(i, j + 1)) * u;
    return top + (bot - top) * v;
  }

  /** Is this point dry land? */
  dry(x: number, z: number): boolean {
    return this.height(x, z) > WATER_Y + 0.1;
  }

  /** Steepness at a point (0 = level). */
  slope(x: number, z: number): number {
    const d = 0.4;
    return Math.hypot(this.height(x + d, z) - this.height(x - d, z), this.height(x, z + d) - this.height(x, z - d)) / (2 * d);
  }

  /** What to draw at a tile. On the prototype's square maps, land you don't own is sea. */
  private code(x: number, y: number): string {
    const w = this.world;
    if (!w.inBounds(x, y)) return '~';
    if (!w.layout.terrain) return w.isLand(x, y) ? 'g' : '-';
    return w.terrainAt(x, y);
  }

  /** Bring the ground in line with the world. Returns true if anything changed. */
  sync(): boolean {
    const w = this.world;
    const fresh = this.size !== w.size;
    if (fresh) this.allocate();
    const codes: string[] = new Array(w.size * w.size);
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = 0; y < w.size; y++)
      for (let x = 0; x < w.size; x++) {
        const c = this.code(x, y) + w.heightAt(x, y);
        const i = y * w.size + x;
        codes[i] = c;
        if (this.seen[i] === c) continue;
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    this.seen = codes;
    const natural = x1 >= 0;
    if (natural) this.shape(x0 - 3, y0 - 3, x1 + 3, y1 + 3);
    const buildKey = this.keyOf();
    const built = natural || buildKey !== this.buildKey;
    if (built) {
      this.buildKey = buildKey;
      this.settle();
      this.upload(natural);
    }
    const splat = this.paintSplat();
    return built || splat;
  }

  private keyOf(): string {
    const w = this.world;
    let k = '';
    for (const b of w.buildings) if (b.parentId === undefined) k += `${b.id}:${b.x},${b.y},${b.rot},${b.free ? `${b.free.x},${b.free.y},${b.free.a}` : ''},${b.modules?.length ?? 0};`;
    for (const t of w.pathTiles()) {
      const p = w.nodePos(t);
      k += `${p.x},${p.y},${w.linkBits(t.x, t.y)};`;
    }
    return k;
  }

  private allocate(): void {
    this.size = this.world.size;
    this.n = this.size * R + 1;
    const count = this.n * this.n;
    this.seen = [];
    this.buildKey = this.splatKey = '';
    this.base = new Float32Array(count);
    this.pos = new Float32Array(count * 3);
    this.mix = new Float32Array(count * 4);
    this.ao = new Float32Array(count);
    for (let j = 0; j < this.n; j++)
      for (let i = 0; i < this.n; i++) {
        const k = (j * this.n + i) * 3;
        this.pos[k] = i / R;
        this.pos[k + 2] = j / R;
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('aMix', new THREE.BufferAttribute(this.mix, 4));
    geo.setAttribute('aShade', new THREE.BufferAttribute(this.ao, 1));
    this.mesh.geometry.dispose();
    this.mesh.geometry = geo;
    this.depthTex?.dispose();
    this.depthTex = new THREE.DataTexture(new Uint8Array(count), this.n, this.n, THREE.RedFormat);
    this.depthTex.magFilter = this.depthTex.minFilter = THREE.LinearFilter;
    this.depthTex.unpackAlignment = 1;
    seaUniforms.tDepth.value = this.depthTex;
    seaUniforms.uSize.value = this.size;
  }

  /** Work out the natural ground over a block of tiles. */
  private shape(tx0: number, ty0: number, tx1: number, ty1: number): void {
    const w = this.world;
    const n = this.n;
    const i0 = Math.max(0, tx0 * R);
    const i1 = Math.min(n - 1, (tx1 + 1) * R);
    const j0 = Math.max(0, ty0 * R);
    const j1 = Math.min(n - 1, (ty1 + 1) * R);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        // Nudge where we look, so coasts and edges between grass and sand wander a little.
        const x = i / R + noise(i * 0.31, j * 0.31) * 0.35;
        const z = j / R + noise(i * 0.31 + 90, j * 0.31 + 40) * 0.35;
        const cx = Math.floor(x);
        const cz = Math.floor(z);
        let land = 0, all = 0, level = 0, lw = 0, bed = 0, bw = 0;
        const m = [0, 0, 0, 0];
        for (let dy = -2; dy <= 2; dy++)
          for (let dx = -2; dx <= 2; dx++) {
            const ax = cx + dx;
            const ay = cz + dy;
            const d2 = (ax + 0.5 - x) ** 2 + (ay + 0.5 - z) ** 2;
            const g = Math.exp(-d2 * 1.05);
            const c = this.code(ax, ay);
            all += g;
            if (isLandCode(c)) {
              land += g;
              const s = Math.exp(-d2 * 2.3);
              level += s * w.heightAt(ax, ay);
              lw += s;
              m[c === 's' ? 0 : c === 'g' ? 1 : c === 'k' ? 2 : 3] += Math.exp(-d2 * 1.6);
            } else {
              bed += g * BED[c];
              bw += g;
            }
          }
        const mask = land / all;
        let h: number;
        if (mask >= SHORE) {
          const top = (lw ? level / lw : 0) * LEVEL_HEIGHT + noise(i * 0.17, j * 0.17) * 0.03;
          h = WATER_Y + (top - WATER_Y) * smooth(SHORE, SHORE + 0.27, mask);
        } else h = WATER_Y + ((bw ? bed / bw : DEEP_Y) - WATER_Y) * smooth(SHORE, 0.04, mask);
        const k = j * n + i;
        this.base[k] = h;
        // Sand along the water and on the sea bed.
        const beach = 1 - smooth(SHORE + 0.05, SHORE + 0.2, mask);
        const sum = m[0] + m[1] + m[2] + m[3] || 1;
        for (let c = 0; c < 4; c++) this.mix[k * 4 + c] = (m[c] / sum) * (1 - beach) + (c === 0 ? beach : 0);
      }
  }

  /** Flatten the ground under buildings and along paths. */
  private settle(): void {
    const w = this.world;
    const n = this.n;
    for (let k = 0; k < n * n; k++) this.pos[k * 3 + 1] = this.base[k];
    this.ao.fill(0);
    // Paths first: a building beside one has the last word about its own ground.
    const near = new Map<number, { d: number; y: number }>();
    const brush = (a: { x: number; y: number }, ha: number, b: { x: number; y: number }, hb: number) => {
      const len2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const reach = 1.1;
      for (let j = Math.max(0, Math.ceil((Math.min(a.y, b.y) - reach) * R)); j <= Math.min(n - 1, (Math.max(a.y, b.y) + reach) * R); j++)
        for (let i = Math.max(0, Math.ceil((Math.min(a.x, b.x) - reach) * R)); i <= Math.min(n - 1, (Math.max(a.x, b.x) + reach) * R); i++) {
          const x = i / R;
          const z = j / R;
          const t = len2 ? Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (z - a.y) * (b.y - a.y)) / len2)) : 0;
          const d = Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - z);
          if (d > reach) continue;
          const k = j * n + i;
          const was = near.get(k);
          if (!was || d < was.d) near.set(k, { d, y: ha + (hb - ha) * t });
        }
    };
    const top = (t: Tile) => tileTop(w, t.x, t.y);
    for (const t of w.pathTiles()) {
      const a = w.nodePos(t);
      brush(a, top(t), a, top(t));
      const bits = w.linkBits(t.x, t.y);
      for (let d = 0; d < 8; d += 2) {
        if (!(bits & (1 << d))) continue;
        const o = { x: t.x + LINK_DIRS[d][0], y: t.y + LINK_DIRS[d][1] };
        brush(a, top(t), w.nodePos(o), top(o));
      }
    }
    for (const [k, v] of near) {
      const f = 1 - smooth(0.5, 1.1, v.d);
      this.pos[k * 3 + 1] += (v.y - this.pos[k * 3 + 1]) * f;
    }
    for (const b of w.buildings) {
      if (b.parentId !== undefined) continue;
      const y = b.free ? tileTop(w, Math.floor(b.free.x), Math.floor(b.free.y)) : tileTop(w, b.x, b.y);
      for (const r of w.rectsOf(b)) this.pad(r, y);
    }
  }

  private pad(r: Rect, y: number): void {
    const n = this.n;
    const reach = Math.hypot(r.w, r.h) / 2 + 1.1;
    for (let j = Math.max(0, Math.ceil((r.y - reach) * R)); j <= Math.min(n - 1, (r.y + reach) * R); j++)
      for (let i = Math.max(0, Math.ceil((r.x - reach) * R)); i <= Math.min(n - 1, (r.x + reach) * R); i++) {
        const x = i / R;
        const z = j / R;
        const d = inRect(r, x, z) ? 0 : rectDistance(r, x, z);
        if (d > 1) continue;
        const k = j * n + i;
        const f = 1 - smooth(0.36, 1, d);
        this.pos[k * 3 + 1] += (y - this.pos[k * 3 + 1]) * f;
        this.ao[k] = Math.max(this.ao[k], 1 - smooth(0, 0.7, d));
      }
  }

  /** Water depth for the sea's colour: true by the shore, melting softly into the deep further out. */
  private softDepth(): Float32Array {
    const n = this.n;
    const real = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) real[k] = Math.min(2, WATER_Y - this.pos[k * 3 + 1]);
    let a = Float32Array.from(real, (d) => Math.max(0, d));
    let b = new Float32Array(n * n);
    const r = 5;
    // Box blur, twice each way; beyond the map is open sea.
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j < n; j++) {
        let sum = 0;
        const at = (i: number) => (i < 0 || i >= n ? 2 : a[j * n + i]);
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < n; i++) {
          b[i * n + j] = sum / (2 * r + 1);
          sum += at(i + r + 1) - at(i - r);
        }
      }
      [a, b] = [b, a];
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        const rim = smooth(0, 6 * R, Math.min(i, j, n - 1 - i, n - 1 - j));
        const d = real[k] + (a[k] - real[k]) * smooth(0.2, 0.6, real[k]);
        real[k] = real[k] > 0 ? d * rim + 2 * (1 - rim) : real[k];
      }
    return real;
  }

  private upload(reindex: boolean): void {
    const n = this.n;
    const geo = this.mesh.geometry;
    const nor = geo.attributes.normal.array as Float32Array;
    const y = (i: number, j: number) => this.pos[(Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))) * 3 + 1];
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const dx = (y(i + 1, j) - y(i - 1, j)) * R * 0.5;
        const dz = (y(i, j + 1) - y(i, j - 1)) * R * 0.5;
        const l = 1 / Math.hypot(dx, 1, dz);
        const k = (j * n + i) * 3;
        nor[k] = -dx * l;
        nor[k + 1] = l;
        nor[k + 2] = -dz * l;
      }
    if (reindex) {
      // The deep sea floor is a plain plane (see scenery.ts); model only what's near land.
      const idx: number[] = [];
      const deep = DEEP_Y + 0.05;
      for (let j = 0; j < n - 1; j++)
        for (let i = 0; i < n - 1; i++) {
          const a = j * n + i;
          if (y(i, j) < deep && y(i + 1, j) < deep && y(i, j + 1) < deep && y(i + 1, j + 1) < deep) continue;
          // Split each square along its flatter diagonal, so slopes don't look sawn.
          if (Math.abs(y(i, j) - y(i + 1, j + 1)) <= Math.abs(y(i + 1, j) - y(i, j + 1))) idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
          else idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
        }
      geo.setIndex(idx);
      geo.attributes.aMix.needsUpdate = true;
    }
    for (const name of ['position', 'normal', 'aShade']) geo.attributes[name].needsUpdate = true;
    const depth = this.depthTex!.image.data as Uint8Array;
    const deep = this.softDepth();
    for (let k = 0; k < n * n; k++) depth[k] = Math.max(0, Math.min(255, Math.round(((deep[k] + 0.25) / 2.25) * 255)));
    this.depthTex!.needsUpdate = true;
  }

  // ---------- paint ----------

  /** Red: paths. Green: land you own. Blue: the beach area. */
  private paintSplat(): boolean {
    const w = this.world;
    let key = this.buildKey + '|' + w.plots.map((p) => (p.owned ? 1 : 0)).join('') + '|';
    for (const t of w.beachTiles()) key += `${t.x},${t.y};`;
    if (key === this.splatKey) return false;
    this.splatKey = key;
    const px = Math.max(8, Math.min(24, Math.floor(2048 / this.size)));
    const side = px * this.size;
    const c = this.splat;
    if (c.width !== side) c.width = c.height = side;
    const g = c.getContext('2d')!;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, side, side);
    g.globalCompositeOperation = 'lighter';
    const land = (blue: boolean, has: (x: number, y: number) => boolean) => {
      // One pixel per tile, scaled up smoothly: soft, rounded borders.
      const s = document.createElement('canvas');
      s.width = s.height = this.size;
      const sg = s.getContext('2d')!;
      const img = sg.createImageData(this.size, this.size);
      for (let y = 0; y < this.size; y++)
        for (let x = 0; x < this.size; x++) {
          const k = (y * this.size + x) * 4;
          img.data[k + (blue ? 2 : 1)] = has(x, y) ? 255 : 0;
          img.data[k + 3] = 255;
        }
      sg.putImageData(img, 0, 0);
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(s, 0, 0, side, side);
    };
    land(false, (x, y) => (w.plotIdAt(x, y) < 0 ? false : !!w.plotAt(x, y)?.owned));
    land(true, (x, y) => w.isBeach(x, y));
    // Paths: a wide faint line under a narrower strong one gives the shader a soft kerb.
    g.lineCap = g.lineJoin = 'round';
    g.globalCompositeOperation = 'lighten';
    const lines = pathLines(w);
    const walks = doorWalks(w);
    for (let pass = 0; pass < 5; pass++) {
      const v = Math.round(255 * [0.2, 0.4, 0.6, 0.8, 1][pass]);
      g.strokeStyle = g.fillStyle = `rgb(${v},0,0)`;
      for (const [set, half] of [
        [lines, 0.4],
        [walks, 0.24],
      ] as const) {
        g.lineWidth = (half + 0.1 - pass * 0.05) * 2 * px;
        for (const l of set) {
          g.beginPath();
          g.moveTo(l[0].x * px, l[0].y * px);
          for (let i = 1; i < l.length; i++) g.lineTo(l[i].x * px, l[i].y * px);
          if (l.length === 1) g.lineTo(l[0].x * px + 0.01, l[0].y * px);
          g.stroke();
        }
      }
    }
    if (!this.splatTex || this.splatTex.userData.side !== side) {
      this.splatTex?.dispose();
      this.splatTex = new THREE.CanvasTexture(c);
      this.splatTex.flipY = false;
      this.splatTex.colorSpace = THREE.NoColorSpace;
      this.splatTex.generateMipmaps = true;
      this.splatTex.minFilter = THREE.LinearMipmapLinearFilter;
      this.splatTex.anisotropy = 4;
      this.splatTex.userData.side = side;
      groundUniforms.tSplat.value = this.splatTex;
      groundUniforms.uSize.value = this.size;
    }
    this.splatTex.needsUpdate = true;
    return true;
  }
}

type P = { x: number; y: number };

/** The footpaths as smooth lines: chains of nodes between junctions, rounded off. */
export function pathLines(w: World): P[][] {
  const degree = (t: Tile) => {
    let n = 0;
    for (let b = w.linkBits(t.x, t.y); b; b &= b - 1) n++;
    return n;
  };
  const used = new Set<string>();
  const key = (a: Tile, b: Tile) => (a.y < b.y || (a.y === b.y && a.x < b.x) ? `${a.x},${a.y}|${b.x},${b.y}` : `${b.x},${b.y}|${a.x},${a.y}`);
  const next = (t: Tile, from: Tile | null): Tile | null => {
    for (let d = 0; d < 8; d++) {
      if (!(w.linkBits(t.x, t.y) & (1 << d))) continue;
      const o = { x: t.x + LINK_DIRS[d][0], y: t.y + LINK_DIRS[d][1] };
      if (from && o.x === from.x && o.y === from.y) continue;
      if (!used.has(key(t, o))) return o;
    }
    return null;
  };
  const out: P[][] = [];
  const tiles = w.pathTiles();
  const walk = (start: Tile) => {
    let to: Tile | null;
    while ((to = next(start, null))) {
      const chain = [start];
      let prev = start;
      let cur: Tile = to;
      used.add(key(start, to));
      chain.push(cur);
      while (degree(cur) === 2) {
        const n = next(cur, prev);
        if (!n) break;
        used.add(key(cur, n));
        prev = cur;
        cur = n;
        chain.push(cur);
      }
      out.push(rounded(chain.map((t) => w.nodePos(t))));
    }
  };
  for (const t of tiles) {
    const d = degree(t);
    if (d === 0) out.push([w.nodePos(t)]);
    else if (d !== 2) walk(t);
  }
  for (const t of tiles) walk(t); // closed loops
  return out;
}

/** Catmull-Rom through the points. */
function rounded(p: P[]): P[] {
  if (p.length < 3) return p;
  const out: P[] = [p[0]];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)];
    const b = p[i];
    const c = p[i + 1];
    const d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 1; k <= 5; k++) {
      const t = k / 5;
      const f = (q: number, r: number, s: number, u: number) => 0.5 * (2 * r + (s - q) * t + (2 * q - 5 * r + 4 * s - u) * t * t + (3 * r - q - 3 * s + u) * t * t * t);
      out.push({ x: f(a.x, b.x, c.x, d.x), y: f(a.y, b.y, c.y, d.y) });
    }
  }
  return out;
}

/** A short walkway from each building to the path node nearest its walls. */
function doorWalks(w: World): P[][] {
  const out: P[][] = [];
  for (const b of w.buildings) {
    if (b.parentId !== undefined) continue;
    let best: { a: P; b: P; d: number } | null = null;
    for (const t of w.accessOf(b)) {
      const n = w.nodePos(t);
      const door = w.doorPoint(b, t);
      const d = Math.hypot(n.x - door.x, n.y - door.y);
      if (!best || d < best.d) best = { a: n, b: door, d };
    }
    if (best) out.push([best.a, best.b]);
  }
  return out;
}
