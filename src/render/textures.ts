import * as THREE from 'three';

/**
 * Surface detail (Pass 6 step 2). Every texture is painted on a canvas at start-up (no image
 * files to download) as a grey "detail" pattern around mid-grey, and multiplied into a
 * material's colour by world position, so it needs no UVs and survives the merging of models:
 *
 *  - flat faces (decks, floors, the ground) take the pattern from above (x, z);
 *  - sloped and upright faces (walls, roofs) take it along the face (across, up), so roof
 *    tiles and planks always run level whichever way a building is turned.
 *
 * The ground uses four patterns at once (sand, grass, rock, jungle floor), blended per vertex.
 */

export type Pattern = 'plaster' | 'tiles' | 'straw' | 'planks' | 'stone' | 'paving' | 'grain' | 'metal';
const SIZE = 256;

/** Small deterministic random generator for painting. */
function rng(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value noise on a `cells`-wide lattice, 0..1. */
function noiseField(cells: number, seed: number): (x: number, y: number) => number {
  const r = rng(seed);
  const g = Array.from({ length: cells * cells }, () => r());
  const at = (i: number, j: number) => g[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)];
  return (x, y) => {
    const fx = (x / SIZE) * cells;
    const fy = (y / SIZE) * cells;
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const su = u * u * (3 - 2 * u);
    const sv = v * v * (3 - 2 * v);
    const a = at(i, j);
    const b = at(i + 1, j);
    const c = at(i, j + 1);
    const d = at(i + 1, j + 1);
    return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv;
  };
}

function fbm(seed: number, octaves: Array<[number, number]>): (x: number, y: number) => number {
  const fields = octaves.map(([cells], i) => noiseField(cells, seed + i * 17));
  const total = octaves.reduce((s, [, w]) => s + w, 0);
  return (x, y) => fields.reduce((s, f, i) => s + f(x, y) * octaves[i][1], 0) / total;
}

type Painter = (x: number, y: number) => number;

/**
 * Voronoi-ish cells on a jittered grid (about `n` cells, tileable): distance to the nearest
 * and second-nearest point, and which cell. Only the 3×3 neighbouring grid cells are checked.
 */
function cells(n: number, seed: number): (x: number, y: number) => { d1: number; d2: number; id: number } {
  const r = rng(seed);
  const g = Math.max(2, Math.round(Math.sqrt(n)));
  const step = SIZE / g;
  const pts = Array.from({ length: g * g }, (_, i) => [((i % g) + 0.15 + r() * 0.7) * step, (Math.floor(i / g) + 0.15 + r() * 0.7) * step]);
  return (x, y) => {
    const ci = Math.floor(x / step);
    const cj = Math.floor(y / step);
    let d1 = 1e9;
    let d2 = 1e9;
    let id = 0;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        const i = ci + di;
        const j = cj + dj;
        const wi = ((i % g) + g) % g;
        const wj = ((j % g) + g) % g;
        const k = wj * g + wi;
        const px = pts[k][0] + (i - wi) * step;
        const py = pts[k][1] + (j - wj) * step;
        const dd = (x - px) ** 2 + (y - py) ** 2;
        if (dd < d1) {
          d2 = d1;
          d1 = dd;
          id = k;
        } else if (dd < d2) d2 = dd;
      }
    return { d1: Math.sqrt(d1), d2: Math.sqrt(d2), id };
  };
}

const PAINTERS: Record<string, () => Painter> = {
  grain: () => {
    const n = fbm(1, [[16, 1], [64, 0.6]]);
    return (x, y) => 0.5 + (n(x, y) - 0.5) * 0.5;
  },
  plaster: () => {
    const big = fbm(2, [[6, 1], [12, 0.5]]);
    const fine = noiseField(96, 3);
    return (x, y) => 0.5 + (big(x, y) - 0.5) * 0.35 + (fine(x, y) - 0.5) * 0.25;
  },
  // Roof tiles: rows of rounded tiles, staggered, shaded towards each row's lower edge.
  tiles: () => {
    const n = noiseField(32, 4);
    const rows = 8;
    const cols = 8;
    return (x, y) => {
      const rv = (y / SIZE) * rows;
      const row = Math.floor(rv);
      const fy = rv - row;
      const cu = (x / SIZE) * cols + (row % 2) * 0.5;
      const fx = cu - Math.floor(cu);
      const round = Math.sin(fx * Math.PI); // a curved tile across
      let v = 0.42 + round * 0.22 + fy * 0.18;
      if (fy > 0.86) v -= 0.3; // the shadow line under the next row
      if (fx < 0.05 || fx > 0.95) v -= 0.12;
      return v + (n(x, y) - 0.5) * 0.15;
    };
  },
  // Thatch: dense straw strokes in overlapping bands.
  straw: () => {
    const r = rng(5);
    const strokes = Float32Array.from({ length: SIZE }, () => r());
    const n = noiseField(24, 6);
    return (x, y) => {
      const band = Math.floor((y / SIZE) * 5);
      const fy = (y / SIZE) * 5 - band;
      const s = strokes[(Math.floor(x + band * 37) % SIZE + SIZE) % SIZE];
      let v = 0.35 + s * 0.35 + fy * 0.15;
      if (fy > 0.9) v -= 0.25;
      return v + (n(x, y) - 0.5) * 0.2;
    };
  },
  // Planks: boards running across, with seams, end joints and wood grain.
  planks: () => {
    const grain = noiseField(128, 7);
    const tone = rng(8);
    const boards = 6;
    const shades = Array.from({ length: boards * 3 }, () => tone());
    return (x, y) => {
      const bv = (y / SIZE) * boards;
      const b = Math.floor(bv);
      const fy = bv - b;
      const seg = Math.floor(((x + b * 91) % SIZE) / (SIZE / 3));
      let v = 0.42 + shades[b * 3 + seg] * 0.18;
      v += (grain(x * 0.25, y * 2) - 0.5) * 0.25;
      if (fy < 0.07) v -= 0.3;
      if (((x + b * 91) % (SIZE / 3)) < 2) v -= 0.25;
      return v;
    };
  },
  // Stone: irregular cut stones with mortar between.
  stone: () => {
    const c = cells(22, 9);
    const n = noiseField(48, 10);
    const tone = rng(11);
    const shades = Array.from({ length: 64 }, () => tone());
    return (x, y) => {
      const { d1, d2, id } = c(x, y);
      const edge = d2 - d1;
      let v = 0.45 + shades[id] * 0.2 + (n(x, y) - 0.5) * 0.2;
      if (edge < 5) v -= 0.3 * (1 - edge / 5);
      return v;
    };
  },
  // Paving for paths: rounded cobbles.
  paving: () => {
    const c = cells(40, 12);
    const n = noiseField(64, 13);
    const tone = rng(14);
    const shades = Array.from({ length: 64 }, () => tone());
    return (x, y) => {
      const { d1, d2, id } = c(x, y);
      const edge = d2 - d1;
      let v = 0.5 + shades[id] * 0.16 + (n(x, y) - 0.5) * 0.12 - Math.min(1, d1 / 30) * 0.1;
      if (edge < 4) v -= 0.32 * (1 - edge / 4);
      return v;
    };
  },
  metal: () => {
    const n = noiseField(8, 15);
    return (x, y) => 0.5 + (n(x, y) - 0.5) * 0.2 + ((y % 32) < 1 ? -0.1 : 0);
  },
  // Ground patterns.
  sand: () => {
    const fine = noiseField(128, 20);
    const ripple = fbm(21, [[5, 1], [9, 0.5]]);
    return (x, y) => 0.5 + (fine(x, y) - 0.5) * 0.35 + Math.sin((y + ripple(x, y) * 60) * 0.18) * 0.06;
  },
  grass: () => {
    const big = fbm(22, [[4, 1], [8, 0.6], [16, 0.3]]);
    const r = rng(23);
    const blades = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < 2600; i++) {
      const bx = Math.floor(r() * SIZE);
      const by = Math.floor(r() * SIZE);
      const len = 2 + Math.floor(r() * 4);
      const s = r() > 0.5 ? 1 : -1;
      for (let k = 0; k < len; k++) blades[((by - k + SIZE) % SIZE) * SIZE + ((bx + Math.round((k * s) / 2) + SIZE) % SIZE)] = r() > 0.5 ? 0.22 : -0.18;
    }
    return (x, y) => 0.5 + (big(x, y) - 0.5) * 0.5 + blades[y * SIZE + x];
  },
  rock: () => {
    const c = cells(14, 24);
    const n = fbm(25, [[16, 1], [48, 0.5]]);
    return (x, y) => {
      const { d1, d2 } = c(x, y);
      return 0.42 + (n(x, y) - 0.5) * 0.45 + Math.min(1, (d2 - d1) / 10) * 0.15;
    };
  },
  jungle: () => {
    const c = cells(60, 26);
    const n = fbm(27, [[8, 1], [32, 0.6]]);
    return (x, y) => {
      const { d1 } = c(x, y);
      return 0.4 + (n(x, y) - 0.5) * 0.4 + (d1 < 6 ? 0.18 : 0);
    };
  },
  // Ripples for the water surface (two of these drift across each other).
  ripples: () => {
    const n = fbm(30, [[6, 1], [12, 0.6], [24, 0.3]]);
    return (x, y) => {
      const v = n(x, y);
      // Bright crests where the noise crosses a band: caustic-like lines.
      return 0.35 + Math.max(0, 1 - Math.abs(v - 0.5) * 7) * 0.6;
    };
  },
};

function paint(names: string[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(SIZE, SIZE);
  const ps = names.map((n) => PAINTERS[n]());
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 4;
      for (let ch = 0; ch < 4; ch++) {
        const p = ps[Math.min(ch, ps.length - 1)];
        img.data[i + ch] = ch === 3 && ps.length < 4 ? 255 : Math.max(0, Math.min(255, Math.round(p(x, y) * 255)));
      }
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

const texCache = new Map<string, THREE.Texture>();
function texture(names: string[]): THREE.Texture {
  const key = names.join('+');
  let t = texCache.get(key);
  if (!t) {
    t = new THREE.CanvasTexture(paint(names));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    texCache.set(key, t);
  }
  return t;
}

/** How big one repeat of a pattern is (world units) and how strongly it shows. */
const LOOK: Record<Pattern, { size: number; strength: number }> = {
  plaster: { size: 1.4, strength: 0.35 },
  tiles: { size: 0.7, strength: 0.75 },
  straw: { size: 0.8, strength: 0.75 },
  planks: { size: 0.9, strength: 0.6 },
  stone: { size: 0.8, strength: 0.7 },
  paving: { size: 1.1, strength: 0.7 },
  grain: { size: 1.2, strength: 0.3 },
  metal: { size: 1.0, strength: 0.4 },
};

const DETAIL_VERTEX = /* glsl */ `
  vec4 dtw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    dtw = instanceMatrix * dtw;
  #endif
  vDetailPos = (modelMatrix * dtw).xyz;
`;

/** Shared GLSL: sample a detail texture along the face (see the file comment). */
const DETAIL_SAMPLE = /* glsl */ `
  vec2 detailUv(vec3 p, vec3 n) {
    if (abs(n.y) > 0.92) return p.xz;
    vec2 h = normalize(n.xz + vec2(1e-4));
    return vec2(dot(p.xz, vec2(-h.y, h.x)), p.y);
  }
`;

/**
 * Give a material a detail pattern. Safe to call once per material; the shader variant is
 * shared between materials with the same pattern.
 */
export function withDetail<T extends THREE.Material>(m: T, pattern: Pattern): T {
  const look = LOOK[pattern];
  const tex = texture([pattern]);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tDetail = { value: tex };
    shader.uniforms.uDetail = { value: new THREE.Vector2(1 / look.size, look.strength) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + DETAIL_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPos;\nuniform sampler2D tDetail;\nuniform vec2 uDetail;\n' + DETAIL_SAMPLE)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 fn = normalize(cross(dFdx(vDetailPos), dFdy(vDetailPos)));
          float d = texture2D(tDetail, detailUv(vDetailPos, fn) * uDetail.x).r;
          diffuseColor.rgb *= 1.0 + (d - 0.5) * uDetail.y;
        }`,
      );
  };
  m.customProgramCacheKey = () => `detail-${pattern}`;
  return m;
}

// ---------- the ground ----------

/** Fed by landform.ts and the tools: see the splat channels there. */
export const groundUniforms = {
  tSplat: { value: null as THREE.Texture | null },
  uSize: { value: 1 },
  /** 1 while building: your land stands out from the rest. */
  uOwned: { value: 0 },
  /** 1 while the beach area matters. */
  uBeach: { value: 0 },
  /** 0 dry … 1 soaked. */
  uWet: { value: 0 },
};

let groundMat: THREE.MeshLambertMaterial | null = null;

/**
 * The island ground: sand, grass, rock and jungle floor blended by `aMix`, rock wherever it is
 * steep, wet sand by the water, and paths, borders and the beach area from the splat texture.
 */
export function groundMaterial(): THREE.MeshLambertMaterial {
  if (groundMat) return groundMat;
  const tex = texture(['sand', 'grass', 'rock', 'jungle']);
  const pave = texture(['paving']);
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, groundUniforms, { tGround: { value: tex }, tPave: { value: pave } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMix;\nattribute float aShade;\nvarying vec4 vMix;\nvarying float vShade;\nvarying vec3 vUp;\nvarying vec3 vDetailPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMix = aMix;\nvShade = aShade;\nvUp = normal;\nvDetailPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vMix; varying float vShade; varying vec3 vUp; varying vec3 vDetailPos;
        uniform sampler2D tGround; uniform sampler2D tPave; uniform sampler2D tSplat;
        uniform float uSize; uniform float uOwned; uniform float uBeach; uniform float uWet;
        vec3 srgb(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 uv = vDetailPos.xz;
          vec4 fine = texture2D(tGround, uv * 0.5);
          vec4 mid = texture2D(tGround, uv * 0.17 + 0.37);
          vec4 big = texture2D(tGround, uv * 0.045 + 0.71);
          // Sharpen the blend with the patterns, so grass creeps into sand in tufts.
          vec4 mx = max(vMix, 0.0);
          mx *= 0.65 + 0.7 * vec4(mid.r, fine.g, mid.b, fine.a);
          mx = pow(mx, vec4(2.2));
          float steep = smoothstep(0.86, 0.70, normalize(vUp).y);
          mx = mix(mx, vec4(0.0, 0.0, 1.0, 0.0), steep * smoothstep(-0.3, 0.05, vDetailPos.y));
          mx /= max(0.0001, mx.x + mx.y + mx.z + mx.w);
          vec3 sand = mix(srgb(250.0, 240.0, 216.0), srgb(240.0, 224.0, 192.0), mid.r);
          vec3 grass = mix(srgb(142.0, 204.0, 98.0), srgb(88.0, 168.0, 78.0), smoothstep(0.3, 0.7, big.g * 0.6 + mid.g * 0.4));
          vec3 rock = mix(srgb(176.0, 164.0, 143.0), srgb(136.0, 126.0, 112.0), mid.b);
          vec3 wild = mix(srgb(88.0, 142.0, 62.0), srgb(58.0, 108.0, 50.0), mid.a);
          vec3 col = sand * mx.x + grass * mx.y + rock * mx.z + wild * mx.w;
          float d = dot(fine, mx);
          col *= 1.0 + (d - 0.5) * 0.55 + (dot(big, mx) - 0.5) * 0.25;
          vec4 sp = texture2D(tSplat, uv / uSize);
          // Raked, paler sand on the beach area.
          col = mix(col, col * 1.12 + 0.02 * sin(uv.y * 26.0), sp.b * mx.x * 0.8);
          // Wet sand at the waterline, and rain everywhere.
          float wet = max(smoothstep(-0.2, -0.36, vDetailPos.y) * step(vDetailPos.y, 0.0), uWet * 0.55);
          col *= mix(vec3(1.0), vec3(0.72, 0.70, 0.68), wet);
          // Paths: pale paving inside a darker kerb.
          float edge = sp.r + (fine.r - 0.5) * 0.1;
          float kerb = smoothstep(0.28, 0.42, edge);
          float inner = smoothstep(0.62, 0.74, edge);
          float pv = texture2D(tPave, uv * 0.95).r;
          vec3 stone = mix(srgb(236.0, 214.0, 172.0), srgb(214.0, 188.0, 146.0), smoothstep(0.35, 0.65, big.r)) * (0.62 + pv * 0.72);
          col = mix(col, srgb(176.0, 146.0, 104.0) * (0.8 + pv * 0.4), kerb);
          col = mix(col, stone, inner);
          // Soft shade where walls meet the ground.
          col *= 1.0 - vShade * vShade * 0.38;
          // Land you don't own: a little hazy, more so while you build.
          float land = smoothstep(-0.34, -0.2, vDetailPos.y);
          float mine = smoothstep(0.42, 0.58, sp.g);
          float grey = dot(col, vec3(0.3, 0.59, 0.11));
          col = mix(col, mix(vec3(grey), col, 0.45) * mix(1.0, 0.66, uOwned), (1.0 - mine) * land * mix(0.22, 1.0, uOwned));
          float line = (1.0 - smoothstep(0.0, 0.09, abs(sp.g - 0.5))) * land;
          col = mix(col, vec3(1.0, 0.98, 0.9), line * uOwned * 0.85);
          float bline = 1.0 - smoothstep(0.0, 0.12, abs(sp.b - 0.5));
          col = mix(col, srgb(255.0, 196.0, 60.0), uBeach * land * max(sp.b * 0.35, bline * 0.9));
          diffuseColor.rgb = col;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'ground-9';
  return (groundMat = m);
}

// ---------- the sea ----------

export const seaUniforms = {
  uTime: { value: 0 },
  tRipple: { value: null as THREE.Texture | null },
  /** Water depth over the map: 0 = dry by 0.25, 1 = 2 deep. */
  tDepth: { value: null as THREE.Texture | null },
  uSize: { value: 1 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunColor: { value: new THREE.Color('#ffffff') },
};
/** Time for everything that sways or drifts. */
export const windUniform = seaUniforms.uTime;

/** Advance ripples, foam and wind (call each frame; cheap). */
export function tickWater(dt: number): void {
  seaUniforms.uTime.value += dt;
}

let seaMat: THREE.MeshLambertMaterial | null = null;

/** The sea: clear turquoise over sand, deep blue further out, foam rolling onto the shore. */
export function seaMaterial(): THREE.MeshLambertMaterial {
  if (seaMat) return seaMat;
  seaUniforms.tRipple.value = texture(['ripples', 'grain', 'grass']);
  const m = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, depthWrite: false });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, seaUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + DETAIL_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vDetailPos;
        uniform sampler2D tRipple; uniform sampler2D tDepth;
        uniform float uTime; uniform float uSize; uniform vec3 uSunDir; uniform vec3 uSunColor;
        float seaGlint = 0.0;
        vec3 sc(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 w = vDetailPos.xz;
          vec2 uv = w / uSize;
          vec2 off = max(vec2(0.0), max(-uv, uv - 1.0)) * uSize;
          float depth = texture2D(tDepth, clamp(uv, 0.0, 1.0)).r * 2.25 - 0.25;
          depth = max(depth, 2.0 * smoothstep(0.0, 6.0, max(off.x, off.y)));
          float r1 = texture2D(tRipple, w * 0.055 + vec2(uTime * 0.008, uTime * 0.005)).g;
          float r2 = texture2D(tRipple, w * 0.083 + vec2(-uTime * 0.007, uTime * 0.009)).g;
          float swell = texture2D(tRipple, w * 0.012 + vec2(uTime * 0.002, 0.0)).b;
          vec3 shoal = sc(172.0, 244.0, 226.0);
          vec3 lagoon = sc(78.0, 222.0, 220.0);
          vec3 blue = sc(38.0, 176.0, 212.0);
          vec3 deep = sc(36.0, 150.0, 212.0);
          vec3 col = mix(shoal, lagoon, smoothstep(0.02, 0.45, depth));
          col = mix(col, blue, smoothstep(0.45, 1.2, depth));
          col = mix(col, deep, smoothstep(1.2, 2.0, depth));
          col *= 0.93 + swell * 0.16;
          // Light dancing on the sand in the shallows.
          float net = texture2D(tRipple, w * 0.2 + vec2(uTime * 0.012, -uTime * 0.01)).r * texture2D(tRipple, w * 0.27 - vec2(uTime * 0.011, uTime * 0.008)).r;
          col += vec3(smoothstep(0.4, 0.85, net) * 0.12 * smoothstep(1.3, 0.2, depth));
          float a = mix(0.4, 0.97, smoothstep(0.0, 0.8, depth));
          // Foam: a lacy edge at the waterline and two waves rolling in.
          float jag = (texture2D(tRipple, w * 0.13 + uTime * 0.004).b - 0.5) * 0.16 + (texture2D(tRipple, w * 0.5).b - 0.5) * 0.07;
          float edge = 1.0 - smoothstep(0.02, 0.07 + 0.03 * sin(uTime * 0.7 + w.x * 0.4 + w.y * 0.3), depth + jag * 0.5);
          float roll = fract(uTime * 0.085 + (texture2D(tRipple, w * 0.02).b - 0.5) * 1.4);
          float at = mix(0.3, 0.03, roll);
          float wave = (1.0 - smoothstep(0.0, 0.035, abs(depth + jag * 0.6 - at))) * smoothstep(0.0, 0.25, roll) * smoothstep(1.0, 0.8, roll);
          float foam = clamp(max(edge, wave * 0.6), 0.0, 1.0) * step(depth, 0.42);
          col = mix(col, vec3(1.0), foam * 0.92);
          a = max(a, foam * 0.95);
          // Sun glitter.
          vec3 n = normalize(vec3((r1 - 0.5) * 0.9 + (r2 - 0.5) * 0.5, 1.0, (r2 - 0.5) * 0.9 - (r1 - 0.5) * 0.5));
          vec3 v = normalize(cameraPosition - vDetailPos);
          float spec = pow(max(0.0, dot(reflect(-uSunDir, n), v)), 90.0);
          float fres = pow(1.0 - max(0.0, v.y), 3.0);
          seaGlint = spec * 0.7;
          col = mix(col, sc(190.0, 232.0, 245.0), fres * 0.35);
          diffuseColor.rgb = col;
          diffuseColor.a = a * smoothstep(-0.03, 0.03, depth);
        }`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight += uSunColor * seaGlint;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'sea-9';
  return (seaMat = m);
}

// ---------- plants ----------

/**
 * A vertex-coloured plant material whose instances sway in the wind; `aSway` says how much each
 * vertex moves.
 */
export function plantMaterial(double = false): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: double ? THREE.DoubleSide : THREE.FrontSide });
  swaying(m);
  m.customProgramCacheKey = () => `plant-${double}`;
  return m;
}

/** Shadows sway with the plants. */
export function plantDepthMaterial(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  swaying(m);
  m.customProgramCacheKey = () => 'plant-depth';
  return m;
}

function swaying(m: THREE.Material): void {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniform;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uTime;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 at = vec3(0.0);
        #ifdef USE_INSTANCING
          at = instanceMatrix[3].xyz;
        #endif
        float t = uTime * 1.3 + at.x * 0.35 + at.z * 0.22;
        transformed.x += (sin(t) + 0.4 * sin(t * 2.7 + position.y * 3.0)) * aSway * 0.055;
        transformed.z += cos(t * 0.8) * aSway * 0.04;
      }`,
    );
  };
}
