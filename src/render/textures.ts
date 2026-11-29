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

let groundMat: THREE.MeshLambertMaterial | null = null;

/**
 * The island ground: vertex colours, and four patterns blended by the vertex attribute
 * `aMix` (sand, grass, rock, jungle floor). Repeats every 2.5 tiles.
 */
export function groundMaterial(): THREE.MeshLambertMaterial {
  if (groundMat) return groundMat;
  const tex = texture(['sand', 'grass', 'rock', 'jungle']);
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.tGround = { value: tex };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aMix;\nvarying vec4 vMix;\nvarying vec3 vDetailPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMix = aMix;\n' + DETAIL_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vMix;\nvarying vec3 vDetailPos;\nuniform sampler2D tGround;\n' + DETAIL_SAMPLE)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 fn = normalize(cross(dFdx(vDetailPos), dFdy(vDetailPos)));
          vec2 uv = detailUv(vDetailPos, fn);
          float wsum = max(0.001, vMix.x + vMix.y + vMix.z + vMix.w);
          // Three scales of the same patterns: fine grain, tufts, and big soft patches.
          float d = dot(texture2D(tGround, uv * 0.5), vMix) / wsum;
          float d2 = dot(texture2D(tGround, uv * 0.19 + 0.37), vMix) / wsum;
          float d3 = dot(texture2D(tGround, uv * 0.06 + 0.71), vMix) / wsum;
          diffuseColor.rgb *= 1.0 + (d - 0.5) * 0.75 + (d2 - 0.5) * 0.4 + (d3 - 0.5) * 0.2;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'ground';
  return (groundMat = m);
}

// ---------- the sea ----------

const waterUniforms = { uTime: { value: 0 }, tRipple: { value: null as THREE.Texture | null } };

/** Advance the ripples (call each frame; cheap). */
export function tickWater(dt: number): void {
  waterUniforms.uTime.value += dt;
}

let seaMat: THREE.MeshPhongMaterial | null = null;

/** The sea surface: see-through, with drifting ripple highlights and a glint of sun. */
export function seaMaterial(): THREE.MeshPhongMaterial {
  if (seaMat) return seaMat;
  waterUniforms.tRipple.value = texture(['ripples']);
  const m = new THREE.MeshPhongMaterial({ color: '#2fb6c9', transparent: true, opacity: 0.62, shininess: 60, specular: '#ffffff', depthWrite: false });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, waterUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + DETAIL_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPos;\nuniform sampler2D tRipple;\nuniform float uTime;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 p = vDetailPos.xz * 0.11;
          float a = texture2D(tRipple, p + vec2(uTime * 0.006, uTime * 0.004)).r;
          float b = texture2D(tRipple, p * 1.37 + vec2(-uTime * 0.005, uTime * 0.006)).r;
          // Glints only where two crest lines cross: sparkles, not patches.
          float c = smoothstep(0.6, 0.85, a * b);
          diffuseColor.rgb += vec3(c * 0.3);
          diffuseColor.a = min(1.0, diffuseColor.a + c * 0.1);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'sea';
  return (seaMat = m);
}
