import * as THREE from 'three';

/**
 * Guest figures built in Blender (scripts/models/build_guests.py), Pass 6 step 3.
 * Each file holds the figure's vertices for every frame of its clips (idle, walk, lounge),
 * 8-bit in the figure's bounds, plus a colour and a colour slot per vertex. The frames go
 * into a float texture (x = vertex, y = frame); the shader reads each guest's two nearest
 * frames and blends them, so a whole crowd is one instanced draw per figure, every guest on
 * its own frame, with its own skin, top, bottom and hair colours (instance attributes).
 */

interface GuestFile {
  name: string;
  vertices: number;
  frames: number;
  clips: Array<{ name: string; start: number; frames: number }>;
  min: number[];
  max: number[];
  indices: string;
  slot: string;
  color: string;
  pos: string;
}

export type GuestClip = 'idle' | 'walk' | 'lounge';

export interface GuestFigure {
  name: string;
  clips: Record<string, { start: number; frames: number }>;
  geometry: THREE.BufferGeometry;
  texture: THREE.DataTexture;
  frames: number;
  vertices: number;
}

const FILES = import.meta.glob('../assets/models/guest*.json', { eager: true, import: 'default' }) as Record<string, GuestFile>;

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function parse(f: GuestFile): GuestFigure {
  const nv = f.vertices;
  const q = bytes(f.pos); // 8 bits per axis
  const data = new Float32Array(nv * f.frames * 4);
  for (let fr = 0; fr < f.frames; fr++)
    for (let v = 0; v < nv; v++) {
      const s = (fr * nv + v) * 3;
      const d = (fr * nv + v) * 4;
      for (let a = 0; a < 3; a++) data[d + a] = f.min[a] + (q[s + a] / 255) * (f.max[a] - f.min[a]);
      data[d + 3] = 1;
    }
  const tex = new THREE.DataTexture(data, nv, f.frames, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(nv * 3);
  for (let v = 0; v < nv; v++) for (let a = 0; a < 3; a++) pos[v * 3 + a] = data[v * 4 + a];
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rgb = bytes(f.color);
  const col = new Float32Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) col[i] = (rgb[i] / 255) ** 2.2; // sRGB → linear
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSlot', new THREE.BufferAttribute(new Float32Array(bytes(f.slot)), 1));
  const vid = new Float32Array(nv);
  for (let v = 0; v < nv; v++) vid[v] = v;
  g.setAttribute('aVid', new THREE.BufferAttribute(vid, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(f.indices).buffer), 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { name: f.name, clips: Object.fromEntries(f.clips.map((c) => [c.name, c])), geometry: g, texture: tex, frames: f.frames, vertices: nv };
}

let figures: GuestFigure[] | null = null;

/** The guest figures (parsed once). Empty if the files are missing. */
export function guestFigures(): GuestFigure[] {
  if (!figures) figures = Object.values(FILES).sort((a, b) => a.name.localeCompare(b.name)).map(parse);
  return figures;
}

const VAT_VERTEX = /* glsl */ `
  float fa = iAnim.x;
  float fb = iAnim.y;
  vec3 pa = texture2D(uVat, vec2((aVid + 0.5) / uVatSize.x, (fa + 0.5) / uVatSize.y)).xyz;
  vec3 pb = texture2D(uVat, vec2((aVid + 0.5) / uVatSize.x, (fb + 0.5) / uVatSize.y)).xyz;
  vec3 transformed = mix(pa, pb, iAnim.z);
`;

const VAT_PARS = /* glsl */ `
  uniform sampler2D uVat;
  uniform vec2 uVatSize;
  attribute float aVid;
  attribute float aSlot;
  attribute vec3 iAnim;
  attribute vec3 iSkin;
  attribute vec3 iTop;
  attribute vec3 iBottom;
  attribute vec3 iHair;
`;

function patch(m: THREE.Material, fig: GuestFigure, colours: boolean): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uVat = { value: fig.texture };
    sh.uniforms.uVatSize = { value: new THREE.Vector2(fig.vertices, fig.frames) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VAT_PARS).replace('#include <begin_vertex>', VAT_VERTEX);
    if (colours)
      sh.vertexShader = sh.vertexShader.replace(
        '#include <color_vertex>',
        `vColor = vec4(aSlot < 0.5 ? color : aSlot < 1.5 ? iSkin : aSlot < 2.5 ? iTop : aSlot < 3.5 ? iBottom : iHair, 1.0);`,
      );
  };
  m.customProgramCacheKey = () => `guest-${fig.name}-${colours}`;
}

/** An instanced crowd of one figure: set `iAnim` (frame a, frame b, blend) and the colours per guest. */
export function guestMesh(fig: GuestFigure, count: number): THREE.InstancedMesh {
  const geo = fig.geometry.clone();
  for (const [name, size] of [
    ['iAnim', 3],
    ['iSkin', 3],
    ['iTop', 3],
    ['iBottom', 3],
    ['iHair', 3],
  ] as const)
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  patch(mat, fig, true);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  patch(depth, fig, false);
  mesh.customDepthMaterial = depth;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

/** Frames to blend for a clip at a time (seconds) and rate (cycles per second). */
export function clipFrames(fig: GuestFigure, clip: GuestClip, t: number, rate: number): [number, number, number] {
  const c = fig.clips[clip] ?? fig.clips.idle;
  const p = (((t * rate) % 1) + 1) % 1;
  const f = p * c.frames;
  const a = Math.floor(f);
  return [c.start + a, c.start + ((a + 1) % c.frames), f - a];
}
