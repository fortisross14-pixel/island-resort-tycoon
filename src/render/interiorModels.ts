import * as THREE from 'three';
import { Kit, PALETTE as P, cached } from './kit';
import type { PieceKind } from '../sim/mainBuilding';

/**
 * Low-poly furniture for the Main Building's floor editor (Pass 8). Each piece is built for
 * rotation 0, centred on its footprint (w × h tiles along x × z), standing on y = 0; modules
 * have low, cut-away walls so you can see in from above.
 */

const WALL_H = 0.32;

function moduleWalls(k: Kit, w: number, d: number, color: string, door: 'front' | 'back' = 'front'): void {
  const t = 0.05;
  const fz = door === 'front' ? d / 2 - t / 2 : -d / 2 + t / 2;
  const bz = -fz;
  k.box(w, WALL_H, t, color, 0, 0, bz);
  k.box(t, WALL_H, d, color, -w / 2 + t / 2, 0, 0);
  k.box(t, WALL_H, d, color, w / 2 - t / 2, 0, 0);
  // The door side: two short walls either side of a doorway.
  const gap = 0.5;
  const side = (w - gap) / 2;
  k.box(side, WALL_H, t, color, -w / 2 + side / 2, 0, fz);
  k.box(side, WALL_H, t, color, w / 2 - side / 2, 0, fz);
  // A white cap along the top of the walls.
  k.box(w, 0.02, t + 0.01, P.white, 0, WALL_H, bz);
}

function room(): THREE.Group {
  const k = new Kit();
  const w = 3;
  const d = 2;
  k.box(w - 0.08, 0.03, d - 0.08, '#e9dcc4', 0, 0, 0); // floor
  k.box(1.1, 0.02, 0.8, '#3fa7a0', 0.2, 0.03, 0.15); // rug
  moduleWalls(k, w - 0.04, d - 0.04, '#ffe2bd');
  // A double bed against the back wall, with pillows and a throw.
  k.box(0.95, 0.16, 1.05, P.woodDark, -0.55, 0.03, -0.38);
  k.box(0.9, 0.08, 1.0, P.white, -0.55, 0.19, -0.38);
  k.box(0.9, 0.03, 0.42, '#e0704f', -0.55, 0.27, -0.12);
  for (const sx of [-0.78, -0.32]) k.box(0.34, 0.06, 0.18, '#fff4e2', sx, 0.27, -0.78);
  k.box(0.98, 0.28, 0.06, P.woodDark, -0.55, 0.03, -0.92); // headboard
  // Nightstands and lamps, a wardrobe, a desk and chair.
  for (const sx of [-1.18, 0.08]) {
    k.box(0.22, 0.18, 0.22, P.wood, sx, 0.03, -0.8);
    k.cyl(0.05, 0.07, 0.12, P.lamp, sx, 0.21, -0.8, 8);
  }
  k.box(0.32, 0.3, 0.7, P.woodLight, 1.2, 0.03, -0.5);
  k.box(0.6, 0.04, 0.32, P.wood, 0.85, 0.2, 0.55);
  k.cyl(0.08, 0.08, 0.14, '#2e86c1', 0.85, 0.03, 0.3, 8);
  k.plant(1.25, 0.6, 0.03, '#ff5fa2');
  return k.g;
}

function service(): THREE.Group {
  const k = new Kit();
  const w = 3;
  const d = 2;
  k.box(w - 0.08, 0.03, d - 0.08, '#d9eef0', 0, 0, 0);
  moduleWalls(k, w - 0.04, d - 0.04, '#cfeee6');
  // A curved desk (a few angled pieces), a bell and a screen, a sign on the back wall.
  for (let i = 0; i < 5; i++) {
    const a = -0.9 + i * 0.45;
    const seg = k.box(0.5, 0.26, 0.18, P.wood, Math.sin(a) * 0.75, 0.03, Math.cos(a) * 0.3 - 0.15);
    seg.rotation.y = a;
  }
  k.box(0.18, 0.12, 0.03, P.dark, -0.15, 0.29, -0.2);
  k.ball(0.04, P.roofSun, 0.25, 0.32, -0.05);
  k.box(1.0, 0.16, 0.03, '#2e86c1', 0, 0.12, -d / 2 + 0.08);
  k.box(0.6, 0.05, 0.035, P.white, 0, 0.17, -d / 2 + 0.09);
  k.cyl(0.08, 0.08, 0.14, '#e0704f', 0, 0.03, -0.55, 8); // the clerk's chair
  // A waiting sofa and a plant.
  k.box(0.7, 0.12, 0.26, '#3fa7a0', 0.9, 0.03, 0.55);
  k.box(0.7, 0.14, 0.06, '#3fa7a0', 0.9, 0.12, 0.7);
  k.plant(-1.25, 0.6, 0.03, '#ffd23d');
  return k.g;
}

function wc(): THREE.Group {
  const k = new Kit();
  const w = 2;
  const d = 2;
  k.box(w - 0.08, 0.03, d - 0.08, '#d9e6ff', 0, 0, 0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) k.box(0.43, 0.005, 0.43, '#c2d4f5', -0.69 + i * 0.46, 0.03, -0.69 + j * 0.46);
  moduleWalls(k, w - 0.04, d - 0.04, '#eef2ff');
  // Two cubicles at the back with coloured doors, a sink counter at the front.
  k.box(0.04, WALL_H, 0.8, '#cfd6dc', 0, 0, -0.5);
  for (const [sx, c] of [
    [-0.5, '#2ec4b6'],
    [0.5, '#ff7a59'],
  ] as const) {
    k.box(0.7, 0.26, 0.04, c, sx, 0, -0.1);
    k.cyl(0.1, 0.08, 0.12, P.white, sx, 0.03, -0.62, 10);
  }
  k.box(0.9, 0.16, 0.24, P.white, -0.35, 0.03, 0.6);
  k.cyl(0.07, 0.07, 0.03, '#9fd8ee', -0.55, 0.19, 0.6, 10);
  k.cyl(0.07, 0.07, 0.03, '#9fd8ee', -0.15, 0.19, 0.6, 10);
  return k.g;
}

function counter(k: Kit, top: string): void {
  k.box(0.82, 0.24, 0.6, P.woodLight, 0, 0, 0);
  k.box(0.86, 0.03, 0.64, top, 0, 0.24, 0);
}

function food(): THREE.Group {
  const k = new Kit();
  counter(k, '#f4f4f4');
  // Chafing dishes with domed lids, and a little steam.
  for (const sx of [-0.25, 0.05, 0.3]) {
    k.box(0.2, 0.04, 0.28, P.metal, sx, 0.27, 0);
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), cached({ color: '#c8ced4', flatShading: true }));
    lid.scale.set(0.95, 0.7, 1.25);
    lid.position.set(sx, 0.31, 0);
    lid.castShadow = true;
    k.g.add(lid);
  }
  k.ball(0.03, '#ffffff', -0.25, 0.45, 0);
  k.ball(0.025, '#ffffff', 0.3, 0.47, 0.03);
  return k.g;
}

function drink(): THREE.Group {
  const k = new Kit();
  counter(k, '#2e86c1');
  // Juice dispensers: tall glass jars in bright colours, cups beside them.
  for (const [i, c] of ['#ff9f43', '#7bc96f', '#ff5fa2'].entries()) {
    k.cyl(0.07, 0.07, 0.24, c, -0.25 + i * 0.25, 0.27, -0.08, 10);
    k.cyl(0.075, 0.075, 0.03, P.metal, -0.25 + i * 0.25, 0.51, -0.08, 10);
  }
  for (let i = 0; i < 4; i++) k.cyl(0.03, 0.025, 0.06, P.white, -0.3 + i * 0.2, 0.27, 0.2, 6);
  return k.g;
}

function dessert(): THREE.Group {
  const k = new Kit();
  counter(k, '#f6d5ec');
  // A glass display case with cakes on stands.
  const glass = cached({ color: '#cfefff', transparent: true, opacity: 0.45 });
  k.box(0.74, 0.26, 0.5, glass, 0, 0.27, 0);
  for (const [sx, c] of [
    [-0.22, '#ffd6c9'],
    [0.08, '#7a4f33'],
    [0.28, '#fff0b8'],
  ] as const) {
    k.cyl(0.08, 0.08, 0.08, c, sx, 0.29, 0, 10);
    k.ball(0.02, '#e0503f', sx, 0.39, 0);
  }
  return k.g;
}

function table(): THREE.Group {
  const k = new Kit();
  // A round table with a cloth and four chairs.
  k.cyl(0.03, 0.04, 0.22, P.metal, 0, 0, 0, 6);
  k.cyl(0.28, 0.28, 0.03, P.white, 0, 0.22, 0, 14);
  k.cyl(0.29, 0.3, 0.04, '#3fa7a0', 0, 0.19, 0, 14);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * 0.36;
    const z = Math.sin(a) * 0.36;
    k.box(0.16, 0.03, 0.16, P.wood, x, 0.12, z);
    for (const [ox, oz] of [
      [-0.06, -0.06],
      [0.06, -0.06],
      [-0.06, 0.06],
      [0.06, 0.06],
    ])
      k.box(0.02, 0.12, 0.02, P.woodDark, x + ox, 0, z + oz);
    const back = k.box(0.16, 0.14, 0.02, P.wood, x + Math.cos(a) * 0.08, 0.15, z + Math.sin(a) * 0.08);
    back.rotation.y = -a + Math.PI / 2;
  }
  k.ball(0.04, '#ff5fa2', 0, 0.28, 0);
  return k.g;
}

const BUILDERS: Record<PieceKind, () => THREE.Group> = { room, service, wc, food, drink, dessert, table };

export function pieceModel(kind: PieceKind): THREE.Group {
  return BUILDERS[kind]();
}
