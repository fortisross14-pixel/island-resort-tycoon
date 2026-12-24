import * as THREE from 'three';
import { Kit, PALETTE as P, cached } from './kit';
import type { ItemKind } from '../sim/mainBuilding';

/**
 * Low-poly furniture for the Main Building's editor. Every piece fills one tile, stands on
 * y = 0 and has its back to −z (turning is done by the scene).
 */
const TEAL = '#3fa7a0';
const CORAL = '#e0704f';

function counter(k: Kit, top: string): void {
  k.box(0.84, 0.26, 0.56, P.woodLight, 0, 0, -0.06);
  k.box(0.9, 0.03, 0.62, top, 0, 0.26, -0.06);
}

const BUILDERS: Record<ItemKind, (k: Kit) => void> = {
  bed(k) {
    k.box(0.86, 0.36, 0.06, P.woodDark, 0, 0, -0.45);
    k.box(0.8, 0.13, 0.86, P.wood, 0, 0, -0.02);
    k.box(0.76, 0.08, 0.82, P.white, 0, 0.13, -0.02);
    k.box(0.78, 0.03, 0.42, CORAL, 0, 0.21, 0.18);
    for (const x of [-0.19, 0.19]) k.box(0.3, 0.07, 0.17, '#fff4e2', x, 0.21, -0.31);
  },
  bath(k) {
    k.box(0.94, 0.02, 0.94, '#c9e4ee', 0, 0, 0);
    k.box(0.36, 0.16, 0.78, P.white, -0.24, 0.02, -0.04);
    k.box(0.28, 0.02, 0.68, '#8fd3ea', -0.24, 0.17, -0.04);
    k.box(0.04, 0.5, 0.9, cached({ color: '#cfefff', transparent: true, opacity: 0.45 }), 0.0, 0.02, 0);
    k.box(0.2, 0.22, 0.1, P.white, 0.25, 0.02, -0.4);
    k.cyl(0.11, 0.08, 0.13, P.white, 0.25, 0.02, -0.22, 10);
    k.box(0.3, 0.16, 0.2, P.woodLight, 0.27, 0.02, 0.3);
    k.cyl(0.08, 0.08, 0.03, '#eef6fa', 0.27, 0.18, 0.3, 10);
  },
  wardrobe(k) {
    k.box(0.84, 0.58, 0.32, P.wood, 0, 0, -0.3);
    for (const x of [-0.2, 0.2]) {
      k.box(0.36, 0.5, 0.02, P.woodLight, x, 0.04, -0.13);
      k.box(0.02, 0.08, 0.02, P.roofSun, x * 0.2, 0.26, -0.11);
    }
  },
  desk(k) {
    k.box(0.84, 0.04, 0.4, P.wood, 0, 0.27, -0.25);
    for (const x of [-0.38, 0.38]) k.box(0.05, 0.27, 0.36, P.woodDark, x, 0, -0.25);
    k.box(0.22, 0.14, 0.02, P.dark, -0.05, 0.32, -0.34);
    k.cyl(0.05, 0.07, 0.12, P.lamp, 0.3, 0.31, -0.3, 8);
    k.box(0.26, 0.16, 0.24, TEAL, 0, 0, 0.12);
    k.box(0.26, 0.2, 0.04, TEAL, 0, 0.14, 0.24);
  },
  sofa(k) {
    k.box(0.9, 0.16, 0.42, TEAL, 0, 0, -0.18);
    k.box(0.9, 0.22, 0.12, '#338c86', 0, 0.14, -0.36);
    for (const x of [-0.4, 0.4]) k.box(0.12, 0.26, 0.42, '#338c86', x, 0, -0.18);
    k.box(0.2, 0.14, 0.06, P.roofSun, -0.2, 0.16, -0.26);
    k.box(0.46, 0.1, 0.22, P.woodLight, 0, 0, 0.24);
  },
  tv(k) {
    k.box(0.84, 0.18, 0.28, P.woodDark, 0, 0, -0.32);
    k.box(0.72, 0.4, 0.04, P.dark, 0, 0.2, -0.38);
    k.box(0.66, 0.34, 0.01, '#6fc4ea', 0, 0.23, -0.355);
  },
  minibar(k) {
    k.box(0.44, 0.42, 0.38, '#e9eef0', -0.18, 0, -0.28);
    k.box(0.03, 0.2, 0.03, P.metal, 0, 0.14, -0.08);
    k.box(0.36, 0.28, 0.34, P.wood, 0.26, 0, -0.28);
    for (const [i, c] of ['#2e9e4f', CORAL, '#f2b441'].entries()) k.cyl(0.03, 0.03, 0.15, c, 0.16 + i * 0.09, 0.28, -0.3, 6);
  },
  jacuzzi(k) {
    k.cyl(0.46, 0.46, 0.2, P.white, 0, 0, 0, 14);
    k.cyl(0.37, 0.37, 0.02, P.water, 0, 0.195, 0, 14);
    for (const [x, z] of [[-0.15, 0.1], [0.12, -0.12], [0.18, 0.14], [-0.05, -0.2]]) k.ball(0.04, P.white, x, 0.23, z);
  },
  table(k) {
    k.cyl(0.03, 0.04, 0.22, P.metal, 0, 0, 0, 6);
    k.cyl(0.29, 0.3, 0.04, TEAL, 0, 0.2, 0, 12);
    k.cyl(0.27, 0.27, 0.02, P.white, 0, 0.235, 0, 12);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const [x, z] = [Math.cos(a) * 0.4, Math.sin(a) * 0.4];
      k.box(0.17, 0.13, 0.17, P.wood, x, 0, z, -a);
      k.box(0.03, 0.17, 0.17, P.woodDark, x + Math.cos(a) * 0.08, 0.11, z + Math.sin(a) * 0.08, -a);
    }
    k.ball(0.04, '#ff5fa2', 0, 0.29, 0);
  },
  food(k) {
    counter(k, '#f4f4f4');
    for (const x of [-0.28, 0, 0.28]) {
      k.box(0.22, 0.04, 0.34, P.metal, x, 0.29, -0.06);
      k.ball(0.1, '#c8ced4', x, 0.34, -0.06);
    }
  },
  drink(k) {
    counter(k, '#2e86c1');
    for (const [i, c] of ['#ff9f43', '#7bc96f', '#ff5fa2'].entries()) k.cyl(0.08, 0.08, 0.24, c, -0.26 + i * 0.26, 0.29, -0.14, 10);
    for (let i = 0; i < 4; i++) k.cyl(0.03, 0.025, 0.06, P.white, -0.3 + i * 0.2, 0.29, 0.14, 6);
  },
  dessert(k) {
    counter(k, '#f6d5ec');
    for (const [x, c] of [[-0.27, '#ffd6c9'], [0, '#7a4f33'], [0.27, '#fff0b8']] as const) {
      k.cyl(0.1, 0.1, 0.09, c, x, 0.31, -0.06, 10);
      k.ball(0.03, '#e0503f', x, 0.42, -0.06);
    }
  },
  kitchen(k) {
    k.box(0.94, 0.3, 0.42, '#cfd6dc', 0, 0, -0.26);
    k.box(0.96, 0.03, 0.46, P.metal, 0, 0.3, -0.26);
    for (const x of [-0.3, -0.06]) k.cyl(0.08, 0.08, 0.1, P.dark, x, 0.33, -0.26, 10);
    k.box(0.32, 0.02, 0.28, P.woodLight, 0.28, 0.33, -0.26);
    k.box(0.6, 0.16, 0.3, '#b7c0c7', -0.16, 0.62, -0.32);
    k.box(0.06, 0.32, 0.06, '#b7c0c7', -0.16, 0.33, -0.44);
    k.box(0.9, 0.24, 0.2, P.woodLight, 0, 0, 0.3);
    k.box(0.12, 0.05, 0.08, CORAL, 0.2, 0.24, 0.3);
  },
  barCounter(k) {
    k.box(0.92, 0.5, 0.14, P.woodDark, 0, 0, -0.42);
    for (let i = 0; i < 6; i++) k.cyl(0.03, 0.03, 0.14, ['#2e9e4f', CORAL, '#f2b441', '#2e86c1'][i % 4], -0.36 + i * 0.145, 0.5, -0.42, 6);
    k.box(0.92, 0.32, 0.2, P.wood, 0, 0, 0.02);
    k.box(0.96, 0.04, 0.28, P.woodDark, 0, 0.32, 0.02);
    for (const x of [-0.32, 0, 0.32]) {
      k.cyl(0.02, 0.05, 0.2, P.metal, x, 0, 0.32, 6);
      k.cyl(0.09, 0.09, 0.04, CORAL, x, 0.2, 0.32, 8);
    }
  },
  piano(k) {
    k.box(0.84, 0.36, 0.3, P.dark, 0, 0, -0.28);
    k.box(0.84, 0.16, 0.08, P.dark, 0, 0.36, -0.38);
    k.box(0.76, 0.03, 0.14, P.white, 0, 0.27, -0.08);
    k.box(0.4, 0.16, 0.2, '#5b4033', 0, 0, 0.24);
  },
  stall(k) {
    for (const x of [-0.44, 0.44]) k.box(0.04, 0.44, 0.84, '#cfd6dc', x, 0, -0.06);
    k.box(0.22, 0.24, 0.1, P.white, 0, 0, -0.4);
    k.cyl(0.13, 0.1, 0.14, P.white, 0, 0, -0.22, 10);
    k.box(0.4, 0.36, 0.03, TEAL, -0.22, 0.05, 0.36);
  },
  sink(k) {
    k.box(0.88, 0.24, 0.32, P.woodLight, 0, 0, -0.3);
    k.box(0.92, 0.03, 0.36, P.white, 0, 0.24, -0.3);
    for (const x of [-0.22, 0.22]) k.cyl(0.11, 0.11, 0.02, '#9fd8ee', x, 0.27, -0.28, 10);
    k.box(0.8, 0.26, 0.02, '#bfe6f5', 0, 0.34, -0.46);
  },
  counter(k) {
    k.box(0.92, 0.32, 0.24, P.wood, 0, 0, 0.06);
    k.box(0.98, 0.04, 0.34, P.white, 0, 0.32, 0.06);
    k.box(0.2, 0.13, 0.03, P.dark, -0.2, 0.36, 0.02);
    k.ball(0.05, P.roofSun, 0.22, 0.4, 0.1);
    k.box(0.8, 0.2, 0.03, '#2e86c1', 0, 0.36, -0.46);
    k.box(0.2, 0.18, 0.2, CORAL, 0, 0, -0.24);
  },
  machine(k) {
    k.box(0.34, 0.08, 0.8, P.dark, -0.24, 0, 0);
    k.box(0.28, 0.02, 0.7, '#55606a', -0.24, 0.08, 0.02);
    for (const x of [-0.39, -0.09]) k.box(0.03, 0.44, 0.03, P.metal, x, 0.06, -0.34);
    k.box(0.34, 0.12, 0.04, CORAL, -0.24, 0.44, -0.34);
    k.box(0.22, 0.12, 0.6, P.dark, 0.25, 0.1, 0);
    k.box(0.5, 0.03, 0.03, P.metal, 0.22, 0.4, -0.22);
    for (const x of [0, 0.44]) k.box(0.05, 0.16, 0.16, P.dark, x, 0.34, -0.22);
  },
  massage(k) {
    k.box(0.44, 0.06, 0.84, P.white, 0, 0.24, 0);
    k.box(0.36, 0.24, 0.6, P.woodLight, 0, 0, 0);
    k.box(0.46, 0.03, 0.34, '#7ed0b4', 0, 0.3, 0.18);
    k.cyl(0.08, 0.08, 0.05, P.white, 0, 0.3, -0.32, 8);
    k.cyl(0.03, 0.04, 0.12, P.lamp, 0.36, 0, -0.36, 6);
  },
  shelf(k) {
    k.box(0.88, 0.56, 0.08, P.woodDark, 0, 0, -0.42);
    for (const y of [0.05, 0.24, 0.43]) k.box(0.88, 0.03, 0.26, P.woodLight, 0, y, -0.3);
    const c = ['#ff5fa2', '#ffd23d', '#2ec4b6', '#7aa7ff', CORAL];
    for (let i = 0; i < 10; i++) k.box(0.12, 0.11, 0.14, c[(i * 3) % 5], -0.34 + (i % 5) * 0.17, i < 5 ? 0.08 : 0.27, -0.3);
  },
  plant(k) {
    k.cyl(0.14, 0.1, 0.18, CORAL, 0, 0, 0, 8);
    k.plant(0, 0, 0.14);
    k.ball(0.14, P.palmLeaf, 0.03, 0.42, 0.02);
  },
};

export function itemModel(kind: ItemKind): THREE.Group {
  const k = new Kit();
  BUILDERS[kind](k);
  return k.g;
}
