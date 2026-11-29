import * as THREE from 'three';
import type { BuildingKind } from '../sim/buildings';
import { Kit, PALETTE as P, mat, water } from './kit';
import type { Pattern } from './textures';

/**
 * Signature buildings built in Blender (scripts/models/build_buildings.py), Pass 6 step 3:
 * round thatch, flared roofs, freeform pools and arched cabanas. Each file holds one part per
 * colour and pattern, so the parts use the same shared materials and textures as the kit and
 * merge with the rest of the resort. Small props (loungers, parasols, palms) are added from
 * the kit on top.
 */

interface Part {
  color: string;
  pattern: string | null;
  /** Bounds the 16-bit positions are scaled into. */
  min: number[];
  max: number[];
  pos: string;
  idx: string;
}

interface BuildingFile {
  name: string;
  kind: BuildingKind;
  w: number;
  h: number;
  parts: Part[];
}

const FILES = import.meta.glob('../assets/buildings/*.json', { eager: true, import: 'default' }) as Record<string, BuildingFile>;
const BY_KIND = new Map<BuildingKind, BuildingFile>(Object.values(FILES).map((f) => [f.kind, f]));

function bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function partGeometry(file: string, i: number, p: Part): THREE.BufferGeometry {
  const key = `${file}:${i}`;
  let g = geoCache.get(key);
  if (!g) {
    g = new THREE.BufferGeometry();
    const q = new Uint16Array(bytes(p.pos).buffer);
    const pos = new Float32Array(q.length);
    for (let i = 0; i < q.length; i++) pos[i] = p.min[i % 3] + (q[i] / 65535) * (p.max[i % 3] - p.min[i % 3]);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(bytes(p.idx).buffer), 1));
    g.computeVertexNormals();
    geoCache.set(key, g);
  }
  return g;
}

/** Props from the kit that dress each Blender model (front faces +z, as everywhere). */
const PROPS: Partial<Record<BuildingKind, (k: Kit) => void>> = {
  pool: (k) => {
    for (let i = 0; i < 5; i++) k.lounger(-1.6 + i * 0.5, 1.12, 0.07, i % 2 ? '#ffd6c9' : P.white);
    k.parasol(-1.35, 1.15, 0.07, '#ff7aa8', 0.24, 0.6);
    k.parasol(-0.35, 1.15, 0.07, P.roofSun, 0.24, 0.6);
    k.parasol(0.65, 1.15, 0.07, P.roofTeal, 0.24, 0.6);
    k.lounger(1.45, 0.1, 0.07, P.white, -Math.PI / 2);
    k.lounger(1.45, 0.55, 0.07, P.white, -Math.PI / 2);
    k.palm(1.75, -1.2, 1.05, -0.2, 0.07);
    k.palm(1.75, 1.2, 0.9, 0.25, 0.07);
    k.palm(-1.8, 1.2, 0.95, -0.25, 0.07);
    k.plant(1.8, -0.6, 0.07, '#ff5fa2');
  },
  beachClub: (k) => {
    for (const x of [-1.35, 1.35]) {
      k.cyl(0.02, 0.025, 0.55, P.woodDark, x, 0.06, 0.82, 5);
      k.box(0.06, 0.08, 0.06, P.lamp, x, 0.6, 0.82);
    }
    k.palm(-1.3, -0.75, 1.0, 0.2, 0.06);
    k.sign(0.7, 0.14, -0.65, 0.5, 0.15, '#ff5fa2', '#ffd23d');
  },
  waterVillas: (k) => {
    k.lounger(-0.12, 0.42, 0.22, P.white);
    k.lounger(0.78, 0.42, 0.22, P.white);
    k.lantern(-0.88, 0.42, 0.9);
    k.lantern(0.88, 0.42, 0.9);
  },
  spa: (k) => {
    for (let i = 0; i < 6; i++) k.cyl(0.02, 0.02, 0.6 + (i % 2) * 0.25, '#8fbf5a', 1.2 + (i % 2) * 0.1, 0.04, -0.2 + i * 0.18, 5);
    k.palm(-1.2, -1.2, 0.9, 0.2, 0.04);
    k.plant(0.9, 0.95, 0.04, '#ff9ccc');
  },
  beachBar: (k) => {
    k.sign(0.5, 0.12, 0, 0.66, -0.38, '#2ec4b6', '#ffd23d');
    k.palm(0.82, -0.25, 0.9, 0.3, 0.06);
    k.lantern(-0.55, 0.5, 0.28);
    k.lantern(0.55, 0.5, 0.28);
  },
};

/** The Blender model for a kind, with its props; null when there is none. */
export function blenderModel(kind: BuildingKind): THREE.Group | null {
  const f = BY_KIND.get(kind);
  if (!f) return null;
  const k = new Kit();
  f.parts.forEach((p, i) => {
    const m = new THREE.Mesh(partGeometry(f.name, i, p).clone(), p.pattern === 'water' ? water() : mat(p.color, (p.pattern as Pattern | null) ?? null));
    m.castShadow = p.pattern !== 'water';
    m.receiveShadow = true;
    k.g.add(m);
  });
  PROPS[kind]?.(k);
  return k.g;
}

export function hasBlenderModel(kind: BuildingKind): boolean {
  return BY_KIND.has(kind);
}
