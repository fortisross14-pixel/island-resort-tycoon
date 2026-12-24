import * as THREE from 'three';
import type { BuildingKind } from '../sim/buildings';
import type { Rect } from '../sim/geometry';
import type { ModuleKind, Side } from '../sim/modules';
import { STOREY } from './buildings3d';
import { Kit, PALETTE as P, cached, water } from './kit';

/** How high a building's roof is, for what stands on it. */
function roofHeight(kind: BuildingKind, floors: number): number {
  const base: Partial<Record<BuildingKind, number>> = {
    snackBar: 0.95, buffet: 1.05, beachBar: 1.0, giftShop: 1.05, frontDesk: 1.05, gym: 0.86, researchOffice: 1.05,
  };
  return (base[kind] ?? 1.05) + (floors - 1) * STOREY;
}

/** A water slide's half-pipe, swept along a curve from the deck at `x0` down to the splash pool at `x1`. */
function flumeGeometry(x0: number, x1: number): THREE.BufferGeometry {
  const ALONG = 26;
  const ACROSS = 8;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= ALONG; i++) {
    const t = i / ALONG;
    const x = x0 + (x1 - x0) * t;
    const y = 1.17 * (1 - t) ** 1.45 + 0.16;
    const z = Math.sin(t * Math.PI * 1.6) * 0.17;
    for (let k = 0; k <= ACROSS; k++) {
      const a = Math.PI * (k / ACROSS);
      pos.push(x, y + 0.15 - Math.sin(a) * 0.15, z - Math.cos(a) * 0.19);
    }
  }
  for (let i = 0; i < ALONG; i++)
    for (let k = 0; k < ACROSS; k++) {
      const p = i * (ACROSS + 1) + k;
      const q = p + ACROSS + 1;
      idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // Merging with the other parts expects a uv, as the built-in shapes have.
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * The visible part of a module (Pass 9). Ground modules are built round their own centre (`spot`
 * gives their size) with their open side away from the wall; roof and front ones round the
 * building's centre.
 */
export function moduleModel(kind: ModuleKind, on: BuildingKind, w: number, h: number, floors: number, spot: Rect | null, side?: Side): THREE.Group {
  const k = new Kit();
  const W = spot?.w ?? w;
  const D = spot?.h ?? h;
  const top = roofHeight(on, floors);
  switch (kind) {
    case 'balconies':
      // Planted window boxes and a striped awning on every floor.
      for (let f = 0; f < floors; f++) {
        const y = 0.34 + f * STOREY;
        const z = h / 2 - 0.12;
        k.deck(w * 0.8, 0.22, y, 0, z);
        k.railing(-w * 0.4, z + 0.11, w * 0.4, z + 0.11, y + 0.02, P.white, 0.13);
        for (let i = 0; i < 4; i++) k.ball(0.05, i % 2 ? '#ff5f8f' : '#6cb351', -w * 0.3 + i * w * 0.2, y + 0.14, z + 0.13);
      }
      break;
    case 'garden': {
      k.box(W, 0.05, D, '#7cc24e');
      const n = Math.max(2, Math.round(D / 0.45));
      const out = side === 'left' ? -1 : 1;
      const long = side === 'back';
      if (long) k.hedge(W * 0.96, 0, -D / 2 + 0.08, '#ff5fa2', 0.05);
      else {
        const hedge = new Kit();
        hedge.hedge(D * 0.96, 0, 0, '#ff5fa2', 0.05);
        hedge.g.rotation.y = Math.PI / 2;
        hedge.g.position.x = out * (W / 2 - 0.08);
        k.g.add(hedge.g);
      }
      for (let i = 0; i < n; i++) k.plant(long ? -W / 2 + ((i + 0.5) * W) / n : -out * 0.2, long ? 0.15 : -D / 2 + ((i + 0.5) * D) / n, 0.05, ['#ff9ac0', '#ffd23d', '#ffffff'][i % 3]);
      k.lounger(long ? 0 : out * 0.12, long ? 0.05 : 0, 0.05, '#ffe2bd');
      break;
    }
    case 'roofPool': {
      const pw = Math.min(w * 0.72, 1.8);
      const pd = Math.min(h * 0.55, 1.1);
      k.box(w * 0.94, 0.07, h * 0.94, '#f3e6cc', 0, top - 0.1, 0);
      k.poolBasin(pw, pd, 0, top - 0.03, -h * 0.08);
      k.railing(-w * 0.45, h * 0.45, w * 0.45, h * 0.45, top - 0.03);
      k.parasol(w * 0.36, h * 0.32, top - 0.03, '#ff7aa8', 0.2, 0.42);
      break;
    }
    case 'solar': {
      const cols = Math.max(2, Math.round(w / 0.55));
      const glass = cached({ color: '#23406e', emissive: '#0d2142', emissiveIntensity: 0.4 });
      for (let i = 0; i < cols; i++)
        for (const z of [-0.18, 0.2]) {
          const p = k.box((w * 0.8) / cols - 0.05, 0.025, 0.32, glass, -w * 0.4 + ((i + 0.5) * w * 0.8) / cols, top, z);
          p.rotation.x = 0.38;
          k.box(0.03, 0.12, 0.03, P.metal, p.position.x, top - 0.1, z - 0.08);
        }
      break;
    }
    case 'terrace': {
      k.deck(W, D, 0.07);
      const nx = Math.max(1, Math.round(W / 0.7));
      const nz = Math.max(1, Math.round(D / 0.7));
      const cloth = ['#ff7a59', '#2ec4b6', '#ffd23d'];
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const x = -W / 2 + ((i + 0.5) * W) / nx;
          const z = -D / 2 + ((j + 0.5) * D) / nz;
          k.tableSet(x, z, 0.08);
          k.parasol(x, z, 0.08, cloth[(i + j) % 3], 0.27, 0.6);
        }
      break;
    }
    case 'stage':
      k.deck(W, D, 0.14, 0, 0, P.woodLight);
      k.posts(W * 0.88, D * 0.88, 0.85, P.woodDark, 0, 0.14, 0, 2, 0.03);
      for (let i = 0; i < 6; i++) k.lantern(-W * 0.4 + (i * W * 0.8) / 5, 0.86, D * 0.44);
      k.box(W * 0.94, 0.04, D * 0.94, '#e64a8a', 0, 0.99, 0);
      k.box(0.2, 0.26, 0.16, P.dark, -W * 0.3, 0.15, -D * 0.2);
      k.box(0.2, 0.26, 0.16, P.dark, W * 0.3, 0.15, -D * 0.2);
      k.cyl(0.12, 0.12, 0.14, '#ffd23d', 0, 0.15, -0.05, 10);
      k.cyl(0.012, 0.012, 0.36, P.metal, 0.02, 0.15, D * 0.2, 5);
      k.ball(0.03, P.dark, 0.02, 0.53, D * 0.2);
      break;
    case 'cocktailBar':
      k.deck(W, D, 0.06, 0, 0, P.woodLight);
      k.box(W * 0.7, 0.28, 0.18, '#c9965f', 0, 0.07, 0);
      k.box(W * 0.78, 0.035, 0.26, P.woodDark, 0, 0.35, 0);
      for (let i = 0; i < 4; i++) k.cyl(0.018, 0.022, 0.1, ['#ff5fa2', '#2ecc71', '#ffd23d', '#ff7a59'][i], -W * 0.25 + i * W * 0.16, 0.385, 0, 6);
      k.thatch(W * 0.98, Math.min(D, 0.9), 0.32, 0, 0.72, 0);
      k.posts(W * 0.72, 0.5, 0.66, P.woodDark, 0, 0.07, 0, 2, 0.025);
      break;
    case 'waterSlide': {
      const along = side === 'back' ? 0 : Math.PI / 2;
      const s = new Kit();
      const len = Math.min(3, Math.max(W, D)) * 0.85;
      s.posts(0.5, 0.5, 1.15, P.white, -len / 2 + 0.3, 0, 0, 1, 0.035);
      s.deck(0.62, 0.62, 1.16, -len / 2 + 0.3, 0);
      s.railing(-len / 2, -0.3, -len / 2 + 0.6, -0.3, 1.18, '#ffd23d');
      s.railing(-len / 2, 0.3, -len / 2 + 0.6, 0.3, 1.18, '#ffd23d');
      s.g.add(new THREE.Mesh(flumeGeometry(-len / 2 + 0.55, len / 2 - 0.12), cached({ color: '#ff7a59', side: THREE.DoubleSide })));
      const splash = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.05, 16), water());
      splash.position.set(len / 2 - 0.1, 0.08, 0);
      s.g.add(splash);
      s.cyl(0.39, 0.39, 0.07, P.white, len / 2 - 0.1, 0, 0, 16);
      s.g.rotation.y = along;
      k.box(W, 0.05, D, '#f3e6cc');
      k.g.add(s.g);
      break;
    }
    case 'swimBar': {
      k.box(W, 0.07, D, '#f3e6cc');
      const s = new Kit();
      s.box(1.1, 0.3, 0.22, '#2ec4b6', 0, 0.07, 0);
      s.box(1.2, 0.035, 0.32, P.white, 0, 0.37, 0);
      s.posts(1.1, 0.5, 0.66, P.woodDark, 0, 0.07, 0, 2, 0.03);
      s.thatch(1.45, 0.85, 0.36, 0, 0.74, 0);
      for (const x of [-0.35, 0, 0.35]) s.cyl(0.06, 0.05, 0.18, '#ff7a59', x, 0.07, 0.3, 8);
      s.g.rotation.y = side === 'back' ? 0 : side === 'left' ? Math.PI / 2 : -Math.PI / 2;
      k.g.add(s.g);
      break;
    }
    case 'cabanas': {
      k.box(W, 0.06, D, '#f3e6cc');
      const along = side === 'back';
      const n = Math.max(1, Math.round((along ? W : D) / 1.2));
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) / n - 0.5) * (along ? W : D);
        const x = along ? t : 0;
        const z = along ? 0 : t;
        k.posts(0.8, 0.8, 0.7, P.white, x, 0.06, z, 2, 0.025);
        k.box(0.9, 0.05, 0.9, i % 2 ? '#fff4e2' : '#cfeee6', x, 0.76, z);
        for (const s of [-0.38, 0.38]) k.box(0.03, 0.66, 0.16, P.white, x + s, 0.08, z - 0.32);
        k.lounger(x - 0.15, z, 0.06, '#ffd6c9');
        k.lounger(x + 0.15, z, 0.06, '#ffd6c9');
      }
      break;
    }
    case 'neonSign': {
      const neon = cached({ color: '#ff5fd2', emissive: '#ff2fb8', emissiveIntensity: 1.4 });
      const blue = cached({ color: '#7fe9ff', emissive: '#22c8ff', emissiveIntensity: 1.4 });
      const y = top + 0.06;
      for (const s of [-1, 1]) k.cyl(0.018, 0.018, 0.34, P.dark, s * w * 0.22, y - 0.14, h * 0.2, 5);
      k.box(w * 0.62, 0.26, 0.05, P.dark, 0, y + 0.12, h * 0.2);
      for (const yy of [0.14, 0.34]) k.box(w * 0.56, 0.025, 0.02, neon, 0, y + yy, h * 0.2 + 0.035);
      for (let i = 0; i < 4; i++) k.box(0.05, 0.11, 0.02, blue, -w * 0.2 + (i * w * 0.4) / 3, y + 0.19, h * 0.2 + 0.035);
      break;
    }
  }
  return k.g;
}
