import * as THREE from 'three';
import type { BuildingKind } from '../sim/buildings';
import { Kit, PALETTE as P, cached } from './kit';

/** The decoration packs (Pass 10): one tile each, standing on y = 0, front facing +z. */

const STONE = '#b9b5a8';
const MOSS = '#6f9a4f';
const MARBLE = '#f7f4ec';
const PINK = '#ff7fa8';
const GOLD = '#f2b441';
const BAMBOO = '#a9b85a';

/** A piece turned any way (kit pieces only turn about the upright). */
function tilt(m: THREE.Mesh, rx: number, ry = 0, rz = 0): THREE.Mesh {
  m.rotation.set(rx, ry, rz);
  return m;
}

function torus(k: Kit, r: number, t: number, color: string, x: number, y: number, z: number, arc = Math.PI * 2): THREE.Mesh {
  const src = k.box(0.01, 0.01, 0.01, color, x, y, z);
  src.geometry.dispose();
  src.geometry = new THREE.TorusGeometry(r, t, 6, 20, arc);
  src.position.set(x, y, z);
  return src;
}

function rock(k: Kit, r: number, x: number, y: number, z: number, color = STONE): void {
  k.ball(r, color, x, y, z).scale.y *= 0.75;
}

export const DECOR_PACKS: Partial<Record<BuildingKind, () => THREE.Group>> = {
  fernCluster() {
    const k = new Kit();
    for (const [x, z, s] of [[-0.2, -0.12, 1], [0.22, -0.05, 0.85], [0, 0.22, 0.7]]) {
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + x;
        const leaf = k.box(0.07 * s, 0.02, 0.42 * s, i % 2 ? '#3f9a52' : '#5fb857', x + Math.sin(a) * 0.16 * s, 0.2 * s, z + Math.cos(a) * 0.16 * s);
        tilt(leaf, -0.6, a);
        leaf.rotation.order = 'YXZ';
      }
    }
    rock(k, 0.1, 0.3, 0.05, 0.3);
    return k.g;
  },
  flowerArch() {
    const k = new Kit();
    for (const x of [-0.4, 0.4]) k.box(0.07, 0.85, 0.16, P.white, x, 0, 0);
    torus(k, 0.4, 0.05, P.white, 0, 0.85, 0, Math.PI);
    const c = [PINK, '#ffffff', '#ffd23d', '#ff5fa2'];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const a = Math.PI * (t * 1.5 - 0.25);
      const [x, y] = a < 0 ? [0.4, 0.85 + a] : a > Math.PI ? [-0.4, 0.85 - (a - Math.PI)] : [Math.cos(a) * 0.4, 0.85 + Math.sin(a) * 0.4];
      k.ball(0.09, i % 2 ? P.palmLeaf : '#2f7d3a', x, y, 0);
      k.ball(0.05, c[i % 4], x, y + 0.02, 0.09);
    }
    return k.g;
  },
  topiary() {
    const k = new Kit();
    k.box(0.34, 0.26, 0.34, P.white, 0, 0, 0);
    k.box(0.4, 0.04, 0.4, '#d8cdb8', 0, 0.24, 0);
    k.cyl(0.03, 0.03, 0.8, P.trunk, 0, 0.26, 0, 6);
    for (const [y, r] of [[0.46, 0.21], [0.8, 0.16], [1.06, 0.11]]) k.ball(r, '#3a8f45', 0, y, 0, 1);
    return k.g;
  },
  koiPond() {
    const k = new Kit();
    k.cyl(0.42, 0.44, 0.05, P.water, 0, 0.01, 0, 14);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      rock(k, 0.08 + (i % 3) * 0.015, Math.cos(a) * 0.43, 0.05, Math.sin(a) * 0.43, i % 2 ? STONE : '#a29d8e');
    }
    for (const [x, z, a, c] of [[-0.12, 0.08, 0.5, '#ff7a2f'], [0.15, -0.05, 2.2, '#ffffff'], [0.02, -0.22, 3.6, '#ff7a2f']] as const) {
      k.box(0.05, 0.015, 0.15, c, x, 0.06, z, a);
      k.box(0.07, 0.012, 0.04, c, x - Math.sin(a) * 0.09, 0.06, z - Math.cos(a) * 0.09, a);
    }
    for (const [x, z] of [[0.24, 0.18], [-0.26, -0.12]]) k.cyl(0.08, 0.08, 0.01, '#4fae5a', x, 0.065, z, 8);
    k.ball(0.04, PINK, 0.24, 0.1, 0.18);
    return k.g;
  },
  rockFall() {
    const k = new Kit();
    k.cyl(0.4, 0.42, 0.05, P.water, 0, 0.01, 0.12, 14);
    for (const [x, y, z, r] of [[-0.22, 0.16, -0.26, 0.24], [0.2, 0.18, -0.28, 0.26], [0, 0.42, -0.32, 0.24], [-0.16, 0.68, -0.34, 0.16], [0.18, 0.66, -0.34, 0.17]]) rock(k, r, x, y, z, y > 0.5 ? '#a29d8e' : STONE);
    const water = cached({ color: '#9fe2f5', transparent: true, opacity: 0.85 });
    k.box(0.2, 0.5, 0.03, water, 0, 0.22, -0.08);
    k.box(0.2, 0.03, 0.2, water, 0, 0.7, -0.18);
    k.ball(0.09, P.white, 0, 0.07, -0.02).scale.y *= 0.5;
    for (const [x, z] of [[-0.38, -0.05], [0.4, 0.0]]) k.ball(0.1, MOSS, x, 0.1, z);
    for (const [x, z] of [[-0.36, 0.3], [0.34, 0.36], [0, 0.5]]) rock(k, 0.08, x, 0.05, z);
    return k.g;
  },
  flamingos() {
    const k = new Kit();
    k.cyl(0.4, 0.42, 0.03, P.water, 0, 0, 0, 14);
    for (const [x, z, a, h] of [[-0.18, 0.05, 0.4, 0.42], [0.16, -0.12, -0.8, 0.48], [0.1, 0.22, 2.4, 0.34]]) {
      const [s, c] = [Math.sin(a), Math.cos(a)];
      k.cyl(0.012, 0.012, h, '#e0607f', x, 0, z, 5);
      const body = k.ball(0.11, PINK, x, h + 0.05, z);
      body.scale.set(0.8, 0.75, 1.3);
      body.rotation.y = a;
      k.cyl(0.02, 0.025, 0.24, '#ff94b8', x + s * 0.12, h + 0.08, z + c * 0.12, 5);
      k.ball(0.045, PINK, x + s * 0.13, h + 0.34, z + c * 0.13);
      k.box(0.025, 0.03, 0.08, P.dark, x + s * 0.18, h + 0.3, z + c * 0.18, a);
    }
    k.plant(-0.32, -0.28);
    return k.g;
  },
  parrotPerch() {
    const k = new Kit();
    k.cyl(0.035, 0.05, 0.85, P.trunk, 0, 0, 0, 6);
    tilt(k.cyl(0.025, 0.025, 0.7, P.trunk, 0, 0.78, 0, 6), 0, 0, Math.PI / 2);
    for (const [x, c, w] of [[-0.2, '#e0393b', '#2e6fd6'], [0.2, '#2e8fe0', '#ffd23d']] as const) {
      const b = k.ball(0.08, c, x, 0.93, 0);
      b.scale.set(0.85, 1.35, 0.85);
      k.ball(0.06, c, x, 1.07, 0.02);
      k.box(0.03, 0.04, 0.05, P.dark, x, 1.03, 0.08);
      for (const s of [-0.07, 0.07]) k.box(0.02, 0.15, 0.09, w, x + s, 0.86, -0.01);
      tilt(k.box(0.05, 0.22, 0.02, w, x, 0.65, -0.08), 0.2);
    }
    k.ball(0.13, P.palmLeaf, 0, 0.08, 0);
    return k.g;
  },
  sandcastle() {
    const k = new Kit();
    const s = '#e6c98d';
    k.cyl(0.4, 0.45, 0.06, '#d9b877', 0, 0, 0, 12);
    k.box(0.46, 0.2, 0.46, s, 0, 0.05, 0);
    for (const x of [-0.24, 0.24]) for (const z of [-0.24, 0.24]) {
      k.cyl(0.08, 0.1, 0.32, s, x, 0.05, z, 8);
      k.cyl(0.0, 0.09, 0.1, '#d9b877', x, 0.37, z, 8);
    }
    k.cyl(0.11, 0.13, 0.4, s, 0, 0.2, 0, 8);
    k.flag(0, 0, 0.3, '#ff5f4f', 0.6);
    k.box(0.12, 0.13, 0.02, '#a8834c', 0, 0.05, 0.235);
    k.cyl(0.07, 0.05, 0.12, '#2e8fe0', 0.38, 0.02, 0.3, 8);
    return k.g;
  },
  lifeRing() {
    const k = new Kit();
    k.cyl(0.035, 0.045, 1.0, P.white, 0, 0, 0, 8);
    k.box(0.36, 0.05, 0.06, '#e0393b', 0, 0.94, 0);
    torus(k, 0.17, 0.055, P.white, 0, 0.62, 0.08);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      k.box(0.11, 0.12, 0.13, '#e0393b', Math.cos(a) * 0.17, 0.56 + Math.sin(a) * 0.17, 0.08).rotation.z = a;
    }
    k.cyl(0.14, 0.16, 0.05, '#d9b877', 0, 0, 0, 8);
    return k.g;
  },
  firePit() {
    const k = new Kit();
    for (let i = 0; i < 9; i++) rock(k, 0.075, Math.cos((i / 9) * 6.283) * 0.19, 0.05, Math.sin((i / 9) * 6.283) * 0.19, '#8d897c');
    for (const a of [0.3, 1.4, 2.5]) tilt(k.cyl(0.03, 0.03, 0.26, P.woodDark, 0, 0.0, 0, 6), Math.PI / 2 - 0.3, a);
    const fire = (r: number, h: number, c: string, x = 0, z = 0) => {
      const m = k.cyl(0, r, h, P.wood, x, 0.08, z, 6);
      m.material = cached({ color: c, emissive: c, emissiveIntensity: 0.9 });
    };
    fire(0.11, 0.36, '#ff8a2f');
    fire(0.06, 0.26, '#ffd23d', 0.03, 0.04);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      k.box(0.36, 0.11, 0.12, P.trunk, Math.cos(a) * 0.38, 0, Math.sin(a) * 0.38, -a + Math.PI / 2);
    }
    return k.g;
  },
  leiStand() {
    const k = new Kit();
    k.box(0.7, 0.32, 0.3, P.woodLight, 0, 0, -0.02);
    k.box(0.78, 0.04, 0.38, P.wood, 0, 0.32, -0.02);
    for (const x of [-0.36, 0.36]) k.cyl(0.025, 0.03, 0.9, P.trunk, x, 0, -0.16, 6);
    k.thatch(0.95, 0.6, 0.26, 0, 0.88, -0.04);
    const c = [PINK, '#ffd23d', '#ffffff', '#b56bff'];
    c.forEach((col, i) => torus(k, 0.08, 0.025, col, -0.26 + i * 0.175, 0.66, -0.12));
    for (let i = 0; i < 3; i++) k.ball(0.07, c[i], -0.22 + i * 0.22, 0.4, 0.02);
    return k.g;
  },
  steelDrums() {
    const k = new Kit();
    for (const [x, c] of [[-0.22, '#2e8fe0'], [0.22, '#ff7a59']] as const) {
      for (const s of [-0.12, 0.12]) k.cyl(0.015, 0.015, 0.5, P.metal, x + s, 0, 0, 5);
      const pan = k.cyl(0.18, 0.13, 0.2, c, x, 0.44, 0, 12);
      pan.rotation.x = 0.2;
      const top = k.cyl(0.16, 0.16, 0.02, '#dfe5ea', x, 0.63, 0.02, 12);
      top.rotation.x = 0.2;
    }
    k.box(0.16, 0.26, 0.16, GOLD, 0, 0, -0.26);
    for (const x of [-0.04, 0.06]) tilt(k.cyl(0.01, 0.01, 0.24, P.wood, x, 0.6, 0.06, 5), 1.1, x * 6);
    return k.g;
  },
  boatPlanter() {
    const k = new Kit();
    k.box(0.38, 0.2, 0.62, '#2ec4b6', 0, 0.03, 0);
    k.box(0.42, 0.05, 0.66, P.white, 0, 0.2, 0);
    const bow = k.cyl(0.27, 0.2, 0.24, '#2ec4b6', 0, 0.02, 0.3, 3);
    bow.rotation.y = 0;
    k.box(0.3, 0.03, 0.54, '#6b4a2e', 0, 0.23, 0);
    const c = ['#ff3f6c', '#ffd23d', '#ff8a3d', '#ffffff', PINK];
    for (let i = 0; i < 8; i++) {
      const [x, z] = [((i % 2) - 0.5) * 0.16, -0.2 + Math.floor(i / 2) * 0.14];
      k.ball(0.09, P.palmLeaf, x, 0.29, z);
      k.ball(0.05, c[i % 5], x, 0.38, z);
    }
    tilt(k.box(0.05, 0.02, 0.7, P.woodLight, 0.28, 0.12, 0), 0.25);
    return k.g;
  },
  treasureChest() {
    const k = new Kit();
    k.cyl(0.42, 0.45, 0.04, P.sandDark, 0, 0, 0, 10);
    k.box(0.54, 0.24, 0.34, '#7a4a26', 0, 0.03, 0);
    for (const x of [-0.2, 0.2]) k.box(0.05, 0.25, 0.36, GOLD, x, 0.03, 0);
    k.box(0.5, 0.05, 0.3, GOLD, 0, 0.25, 0);
    const lid = k.box(0.54, 0.1, 0.34, '#8c5730', 0, 0.36, -0.22);
    lid.rotation.x = -1.0;
    for (const [x, y, z, c] of [[-0.12, 0.33, 0.05, '#ffd23d'], [0.1, 0.33, 0, '#ffd23d'], [0, 0.36, 0.08, '#e0393b'], [0.17, 0.33, 0.1, '#2ec4b6'], [0.3, 0.06, 0.28, '#ffd23d'], [-0.26, 0.06, 0.3, '#ffd23d']] as const) k.ball(0.055, c, x, y, z);
    return k.g;
  },
  cannon() {
    const k = new Kit();
    k.box(0.26, 0.16, 0.54, '#7a4a26', 0, 0.1, -0.06);
    for (const x of [-0.18, 0.18]) for (const z of [-0.22, 0.14]) tilt(k.cyl(0.11, 0.11, 0.05, '#5b3519', x, 0.08, z, 10), 0, 0, Math.PI / 2);
    tilt(k.cyl(0.08, 0.12, 0.72, '#3b4148', 0, 0, 0.02, 10), Math.PI / 2 - 0.18).position.set(0, 0.38, 0.06);
    k.ball(0.07, '#3b4148', 0, 0.31, -0.35);
    for (const [x, y] of [[-0.34, 0.07], [-0.34, 0.2]]) k.ball(0.07, P.dark, x, y, 0.3);
    k.ball(0.07, P.dark, -0.21, 0.07, 0.34);
    return k.g;
  },
  pirateMast() {
    const k = new Kit();
    for (const a of [0, 1, 2, 3]) rock(k, 0.13, Math.cos(a * 1.57) * 0.18, 0.06, Math.sin(a * 1.57) * 0.18, '#8d897c');
    k.cyl(0.045, 0.07, 2.0, '#7a4a26', 0, 0, 0, 8);
    tilt(k.cyl(0.03, 0.03, 0.9, '#8c5730', 0, 0.7, 0, 6), 0, 0, Math.PI / 2);
    const sail = k.box(0.74, 0.56, 0.02, '#efe3cb', 0, 0.62, 0.05);
    sail.rotation.x = 0.06;
    for (const x of [-0.22, 0, 0.22]) k.box(0.09, 0.56, 0.022, '#c9402f', x, 0.62, 0.052).rotation.x = 0.06;
    k.cyl(0.2, 0.15, 0.2, '#8c5730', 0, 1.45, 0, 10);
    k.box(0.34, 0.22, 0.015, P.dark, 0.19, 1.76, 0);
    k.ball(0.05, P.white, 0.19, 1.89, 0.0);
    k.box(0.14, 0.02, 0.03, P.white, 0.19, 1.8, 0);
    tilt(k.cyl(0.07, 0.07, 0.22, '#8c5730', 0.32, 0, 0.26, 10), 0);
    return k.g;
  },
  stoneLantern() {
    const k = new Kit();
    k.cyl(0.18, 0.21, 0.08, STONE, 0, 0, 0, 6);
    k.cyl(0.07, 0.09, 0.36, STONE, 0, 0.08, 0, 6);
    k.cyl(0.18, 0.12, 0.08, STONE, 0, 0.44, 0, 6);
    k.box(0.18, 0.17, 0.18, P.lamp, 0, 0.52, 0);
    for (const x of [-0.1, 0.1]) for (const z of [-0.1, 0.1]) k.box(0.04, 0.18, 0.04, STONE, x, 0.52, z);
    k.cyl(0.06, 0.28, 0.16, '#a29d8e', 0, 0.7, 0, 6);
    k.ball(0.05, STONE, 0, 0.9, 0);
    k.ball(0.1, MOSS, 0.24, 0.05, 0.16);
    return k.g;
  },
  bambooFountain() {
    const k = new Kit();
    k.cyl(0.24, 0.2, 0.22, STONE, 0.06, 0, 0.1, 10);
    k.cyl(0.18, 0.18, 0.02, P.water, 0.06, 0.21, 0.1, 10);
    for (const x of [-0.28, -0.18]) k.cyl(0.03, 0.03, 0.62, BAMBOO, x, 0, -0.2, 7);
    const spout = k.cyl(0.035, 0.035, 0.5, '#c2cf72', 0, 0, 0, 7);
    spout.position.set(-0.1, 0.48, -0.08);
    spout.rotation.set(0, -0.75, -1.25);
    k.box(0.025, 0.2, 0.025, cached({ color: '#9fe2f5' }), 0.06, 0.22, 0.06);
    for (let i = 0; i < 4; i++) k.cyl(0.025, 0.028, 0.75 + (i % 3) * 0.2, BAMBOO, 0.18 + i * 0.07, 0, -0.32 + (i % 2) * 0.06, 6);
    for (let i = 0; i < 5; i++) k.ball(0.08, '#7fb04a', 0.16 + i * 0.07, 0.8 + (i % 2) * 0.16, -0.32);
    rock(k, 0.1, -0.24, 0.05, 0.28);
    return k.g;
  },
  bonsai() {
    const k = new Kit();
    k.box(0.44, 0.34, 0.34, P.woodDark, 0, 0, 0);
    k.box(0.5, 0.04, 0.4, P.wood, 0, 0.34, 0);
    k.box(0.4, 0.09, 0.26, '#3b6e8f', 0, 0.38, 0);
    k.box(0.36, 0.02, 0.22, MOSS, 0, 0.465, 0);
    tilt(k.cyl(0.035, 0.05, 0.24, P.trunk, -0.03, 0.47, 0, 6), 0, 0, -0.45);
    tilt(k.cyl(0.028, 0.035, 0.2, P.trunk, 0.05, 0.66, 0, 6), 0, 0, 0.5);
    for (const [x, y, z, r] of [[0.0, 0.92, 0, 0.15], [0.16, 0.76, 0.03, 0.11], [-0.15, 0.8, -0.02, 0.1]]) k.ball(r, '#3a7f45', x, y, z, 1).scale.y *= 0.55;
    return k.g;
  },
  moonGate() {
    const k = new Kit();
    // A white wall with a round doorway, a tiled cap and stepping stones through it.
    const shape = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0.5, 1.12), new THREE.Vector2(-0.5, 1.12)]);
    shape.holes.push(new THREE.Path().absarc(0, 0.5, 0.37, 0, Math.PI * 2));
    const wall = k.box(0.01, 0.01, 0.01, MARBLE, 0, 0, 0);
    wall.geometry.dispose();
    wall.geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: false, curveSegments: 14 });
    wall.position.set(0, 0, -0.07);
    torus(k, 0.38, 0.03, STONE, 0, 0.5, 0.07);
    k.gable(1.1, 0.34, 0.14, '#54606b', 0, 1.12, 0, false, '#54606b');
    for (const z of [-0.26, 0.26]) k.cyl(0.13, 0.13, 0.03, STONE, 0, 0, z, 7);
    k.ball(0.11, MOSS, -0.4, 0.07, 0.2);
    k.ball(0.09, PINK, 0.4, 0.07, 0.2);
    return k.g;
  },
  fountain() {
    const k = new Kit();
    k.cyl(0.46, 0.48, 0.16, MARBLE, 0, 0, 0, 16);
    k.cyl(0.41, 0.41, 0.02, P.water, 0, 0.155, 0, 16);
    k.cyl(0.06, 0.09, 0.4, MARBLE, 0, 0.14, 0, 8);
    k.cyl(0.26, 0.1, 0.09, MARBLE, 0, 0.48, 0, 12);
    k.cyl(0.22, 0.22, 0.015, P.water, 0, 0.565, 0, 12);
    k.cyl(0.04, 0.05, 0.24, MARBLE, 0, 0.56, 0, 8);
    k.cyl(0.13, 0.05, 0.06, MARBLE, 0, 0.78, 0, 10);
    const water = cached({ color: '#c8f0fb', transparent: true, opacity: 0.8 });
    k.box(0.04, 0.16, 0.04, water, 0, 0.84, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      k.box(0.03, 0.4, 0.03, water, Math.cos(a) * 0.27, 0.16, Math.sin(a) * 0.27);
    }
    return k.g;
  },
  marbleStatue() {
    const k = new Kit();
    k.box(0.46, 0.1, 0.46, '#e2dccb', 0, 0, 0);
    k.box(0.36, 0.4, 0.36, MARBLE, 0, 0.1, 0);
    k.box(0.42, 0.05, 0.42, '#e2dccb', 0, 0.5, 0);
    // A leaping dolphin.
    const body = torus(k, 0.24, 0.075, MARBLE, 0, 0.62, 0, Math.PI * 0.85);
    body.rotation.z = 0.35;
    tilt(k.cyl(0, 0.07, 0.2, MARBLE, -0.27, 0.66, 0, 8), 0, 0, 2.6);
    k.box(0.05, 0.03, 0.26, MARBLE, 0.23, 0.6, 0);
    tilt(k.box(0.1, 0.12, 0.03, MARBLE, 0.02, 0.92, 0), 0, 0, -0.5);
    for (const [x, z] of [[-0.1, 0.1], [0.12, -0.08], [0.14, 0.12]]) k.ball(0.09, '#d6eef5', x, 0.57, z);
    return k.g;
  },
  clockTower() {
    const k = new Kit();
    k.cyl(0.14, 0.18, 0.14, '#2c4a4a', 0, 0, 0, 8);
    k.cyl(0.04, 0.06, 1.05, '#2c4a4a', 0, 0.14, 0, 8);
    k.ball(0.07, GOLD, 0, 0.62, 0);
    k.box(0.34, 0.34, 0.2, '#2c4a4a', 0, 1.15, 0);
    for (const z of [-0.105, 0.105]) {
      tilt(k.cyl(0.14, 0.14, 0.02, P.lamp, 0, 1.31, z, 16), Math.PI / 2).position.y = 1.32;
      k.box(0.02, 0.1, 0.03, P.dark, 0, 1.32, z);
      k.box(0.08, 0.02, 0.03, P.dark, 0.035, 1.31, z);
    }
    k.cyl(0.03, 0.2, 0.12, '#2c4a4a', 0, 1.49, 0, 4);
    k.ball(0.04, GOLD, 0, 1.64, 0);
    return k.g;
  },
  roseUrn() {
    const k = new Kit();
    k.box(0.3, 0.2, 0.3, '#e2dccb', 0, 0, 0);
    k.cyl(0.07, 0.11, 0.1, MARBLE, 0, 0.2, 0, 10);
    k.cyl(0.22, 0.09, 0.22, MARBLE, 0, 0.3, 0, 12);
    k.cyl(0.25, 0.25, 0.03, '#e2dccb', 0, 0.51, 0, 12);
    k.ball(0.2, '#3a7f45', 0, 0.6, 0, 1);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.05 + (i / 9) * 0.14;
      k.ball(0.055, i % 3 ? '#d6304f' : '#ff9db4', Math.cos(a) * r, 0.78 - r * 0.6, Math.sin(a) * r);
    }
    return k.g;
  },
};
