import * as THREE from 'three';
import type { BuildingKind } from '../sim/buildings';
import { Kit, PALETTE as P, cached, mat, type Face } from './kit';
import { doorColumn, summarise, type Interior } from '../sim/mainBuilding';

/**
 * Building models (Pass 6), composed from the kit so the resort shares one Caribbean look:
 * pastel walls with white trim, terracotta, teal and thatch roofs, shutters, verandas and
 * plenty of small life (loungers, parasols, plants, lanterns). Each model is built for
 * rotation 0, centred on the origin, standing on y = 0, front facing +z, inside its footprint
 * (w × h tiles along x × z).
 */

/** Height of one storey of a room building. */
export const STOREY = 0.58;
const FOOT = 0.1;

// ---------- rooms (they grow upwards with floors) ----------

interface Storeys {
  /** Body width and depth, and its centre z. */
  w: number;
  d: number;
  z: number;
  wall: string;
  floors: number;
  shutters: string | null;
  /** Windows per storey on the front. */
  windows: number;
  /** Balconies with railings on the upper floors. */
  balconies?: boolean;
  x?: number;
  /** Floor level of the ground storey (default: on the footing). */
  base?: number;
}

/** Walls, windows and balconies for a stack of storeys; returns the height of the top. */
function storeys(k: Kit, s: Storeys): number {
  const x = s.x ?? 0;
  const base = s.base ?? FOOT;
  const front = s.z + s.d / 2;
  for (let f = 0; f < s.floors; f++) {
    const y = base + f * STOREY;
    k.walls(s.w, STOREY, s.d, s.wall, x, y, s.z);
    // A white band between floors.
    if (f > 0) k.box(s.w + 0.04, 0.04, s.d + 0.04, P.white, x, y, s.z);
    if (f > 0) {
      k.windowRow(s.windows, s.w - 0.2, y + STOREY * 0.55, front, 'front', x, 0.17, 0.24, s.shutters);
      if (s.balconies !== false) {
        k.box(s.w - 0.1, 0.04, 0.2, P.white, x, y, front + 0.1);
        k.railing(x - s.w / 2 + 0.05, front + 0.2, x + s.w / 2 - 0.05, front + 0.2, y + 0.04, P.white, 0.13);
      }
    }
    // Back and side windows on every floor (the view turns, Pass 6).
    k.windowRow(Math.max(1, s.windows - 1), s.w - 0.3, y + STOREY * 0.55, s.z - s.d / 2, 'back', x, 0.16, 0.2, s.shutters);
    k.window(x - s.w / 2, y + STOREY * 0.55, s.z, 'left', 0.16, 0.2, s.shutters);
    k.window(x + s.w / 2, y + STOREY * 0.55, s.z, 'right', 0.16, 0.2, s.shutters);
  }
  return base + s.floors * STOREY;
}

function elevatorShaft(k: Kit, x: number, z: number, top: number): void {
  const glass = cached({ color: '#9fd8ee', transparent: true, opacity: 0.72 });
  k.box(0.26, top + 0.2, 0.26, glass, x, 0, z);
  k.box(0.3, 0.05, 0.3, P.white, x, top + 0.2, z);
  for (let f = 1; f * STOREY < top; f++) k.box(0.28, 0.025, 0.28, P.white, x, FOOT + f * STOREY, z);
}

function basicRooms(floors: number, elevator: boolean): THREE.Group {
  // Two simple rooms under a terracotta gable, a little porch each, loungers on the sand.
  const k = new Kit();
  const s: Storeys = { w: 1.56, d: 1.0, z: -0.28, wall: '#ffe9cf', floors, shutters: '#3fa7a0', windows: 2 };
  k.footing(1.72, 1.2, FOOT, P.stone, -0.24);
  const top = storeys(k, s);
  const front = s.z + s.d / 2;
  for (const sx of [-0.4, 0.4]) {
    k.door(sx - 0.14, FOOT, front, 'front', sx < 0 ? '#2e86c1' : '#e0704f', 0.2, 0.36, '#3fa7a0');
    k.window(sx + 0.17, FOOT + 0.32, front, 'front', 0.17, 0.2, '#3fa7a0');
  }
  k.box(0.04, STOREY, 0.06, P.white, 0, FOOT, front); // divider
  k.gable(1.82, 1.3, 0.42, P.roof, 0, top + 0.05, s.z);
  k.box(0.2, 0.2, 0.2, P.stoneDark, 0.45, top + 0.12, s.z - 0.2); // chimney
  // Front porch: plants, a lamp, two loungers.
  k.plant(-0.75, 0.42);
  k.plant(0.75, 0.42, 0, '#ff5fa2');
  k.lounger(-0.42, 0.7, 0, P.white);
  k.lounger(0.42, 0.7, 0, '#ffd6c9');
  k.parasol(0, 0.72, 0, P.roofSun, 0.22, 0.5);
  if (elevator) elevatorShaft(k, s.w / 2 + 0.05, s.z + 0.2, top);
  return k.g;
}

function standardRooms(floors: number, elevator: boolean): THREE.Group {
  // A breezy two-room lodge with a full veranda, blue shutters and a teal hip roof.
  const k = new Kit();
  const s: Storeys = { w: 1.6, d: 1.0, z: -0.35, wall: '#d9eefe', floors, shutters: '#2e86c1', windows: 3 };
  k.footing(1.76, 1.6, FOOT, P.stone, -0.05);
  const top = storeys(k, s);
  const front = s.z + s.d / 2;
  for (const sx of [-0.42, 0.42]) {
    k.door(sx, FOOT, front, 'front', '#2e86c1', 0.2, 0.38);
    k.window(sx - 0.26, FOOT + 0.32, front, 'front', 0.15, 0.22, '#2e86c1');
    k.window(sx + 0.26, FOOT + 0.32, front, 'front', 0.15, 0.22, '#2e86c1');
  }
  k.veranda(1.6, 0.34, front, FOOT + 0.02, 0.48, P.roofTeal, P.white, 0, 0.3);
  k.stairs(0, front + 0.34, FOOT + 0.02, 0.28, P.woodLight);
  k.hip(1.86, 1.28, 0.5, P.roofTeal, 0, top + 0.05, s.z);
  k.lantern(-0.5, FOOT + 0.36, front + 0.3);
  k.lantern(0.5, FOOT + 0.36, front + 0.3);
  k.plant(-0.78, 0.75, 0, '#ffd23d');
  k.plant(0.78, 0.75, 0, '#ff5fa2');
  if (elevator) elevatorShaft(k, s.w / 2 + 0.03, s.z, top);
  return k.g;
}

function gardenBungalows(floors: number, elevator: boolean): THREE.Group {
  // Two thatched cottages on low stilts, each with a deck, in a little garden.
  const k = new Kit();
  k.box(2.86, 0.03, 1.86, '#a8d878'); // lawn
  const walls = ['#fff0b8', '#ffd6c9'];
  let top = 0;
  for (const [i, sx] of [-0.78, 0.78].entries()) {
    const raise = 0.16;
    k.stilts(1.0, 0.9, raise, sx, -0.25, 0.48);
    k.deck(1.12, 1.25, raise, sx, -0.05);
    top = storeys(k, { w: 0.92, d: 0.8, z: -0.32, wall: walls[i], floors, shutters: i ? '#5aa860' : '#2e86c1', windows: 2, x: sx, balconies: true, base: raise + 0.02 });
    k.door(sx - 0.1, raise + 0.02, -0.32 + 0.4, 'front', P.woodDark, 0.2, 0.36);
    k.window(sx + 0.24, raise + 0.32, 0.08, 'front', 0.14, 0.18, i ? '#5aa860' : '#2e86c1');
    k.thatch(1.25, 1.12, 0.62, sx, top + 0.02, -0.32);
    k.railing(sx - 0.55, 0.55, sx - 0.15, 0.55, raise + 0.02, P.woodLight);
    k.railing(sx + 0.15, 0.55, sx + 0.55, 0.55, raise + 0.02, P.woodLight);
    k.stairs(sx, 0.58, raise, 0.26);
    k.lounger(sx + 0.36, 0.25, raise, P.white);
    k.lantern(sx - 0.42, raise + 0.38, 0.5);
  }
  k.palm(0, 0.55, 0.95, 0.2);
  k.palm(0, -0.72, 0.8, -0.15);
  k.hedge(0.7, -0.95, 0.85, '#ff5fa2');
  k.hedge(0.7, 0.95, 0.85, '#ffd23d');
  if (elevator) elevatorShaft(k, 1.3, -0.6, top);
  return k.g;
}

function suites(floors: number, elevator: boolean): THREE.Group {
  // A white colonial villa: a columned portico, terracotta hip roof, a plunge pool in front.
  const k = new Kit();
  k.footing(2.7, 1.5, FOOT, P.stone, -0.55);
  const s: Storeys = { w: 2.5, d: 1.25, z: -0.6, wall: '#fffaf0', floors, shutters: '#3fa7a0', windows: 4 };
  const top = storeys(k, s);
  const front = s.z + s.d / 2;
  k.windowRow(4, 2.2, FOOT + 0.32, front, 'front', 0, 0.17, 0.26, '#3fa7a0');
  // Portico: four columns, a pediment over the door.
  k.box(0.9, 0.04, 0.4, P.stone, 0, FOOT, front + 0.2);
  for (const cx of [-0.38, -0.13, 0.13, 0.38]) k.cyl(0.04, 0.045, STOREY, P.white, cx, FOOT + 0.04, front + 0.33, 8);
  k.gable(1.0, 0.46, 0.2, P.roof, 0, FOOT + STOREY + 0.06, front + 0.2);
  k.door(0, FOOT + 0.04, front, 'front', '#7d5534', 0.24, 0.42);
  k.hip(2.75, 1.5, 0.55, P.roof, 0, top + 0.05, s.z);
  // Garden terrace with a plunge pool and loungers.
  k.box(2.8, 0.06, 1.15, '#efe3c8', 0, 0, 0.82);
  k.poolBasin(1.1, 0.5, -0.6, 0.06, 0.82);
  k.lounger(0.45, 0.8, 0.06, P.white);
  k.lounger(0.75, 0.8, 0.06, P.white);
  k.parasol(1.1, 0.75, 0.06, '#ffffff', 0.25, 0.55, P.roofTeal);
  k.hedge(2.6, 0, 1.36, '#ff5fa2');
  k.plant(-1.25, 0.25, 0, '#ffd23d');
  k.plant(1.25, 0.25, 0, '#ff5fa2');
  if (elevator) elevatorShaft(k, s.w / 2 + 0.08, s.z, top);
  return k.g;
}

function waterVillas(floors: number, elevator: boolean): THREE.Group {
  // Two thatched villas on stilts over the shallows, joined by a boardwalk, steps into the sea.
  const k = new Kit();
  const raise = 0.22;
  k.stilts(1.8, 1.7, raise, 0, 0, 0.45);
  k.deck(1.86, 1.76, raise, 0, 0, P.wood, true);
  let top = 0;
  for (const [i, sx] of [-0.45, 0.45].entries()) {
    const walls = { w: 0.7, d: 0.72, z: -0.42, wall: i ? '#f6d5ec' : '#cfeee6', floors, shutters: i ? '#e0704f' : '#3fa7a0', windows: 1, x: sx, balconies: true, base: raise + 0.02 };
    top = storeys(k, walls);
    k.door(sx, raise, -0.06, 'front', P.woodDark, 0.18, 0.34);
    k.thatch(0.98, 0.98, 0.6, sx, top + 0.02, -0.42);
    // A private plunge pool and a lounger on each deck.
    k.poolBasin(0.36, 0.26, sx - 0.12, raise, 0.42);
    k.lounger(sx + 0.24, 0.4, raise, P.white);
  }
  k.railing(-0.92, 0.86, 0.92, 0.86, raise + 0.02, P.woodLight);
  k.railing(-0.92, -0.86, -0.92, 0.86, raise + 0.02, P.woodLight);
  k.railing(0.92, -0.86, 0.92, 0.86, raise + 0.02, P.woodLight);
  k.lantern(-0.88, raise + 0.2, 0.86);
  k.lantern(0.88, raise + 0.2, 0.86);
  if (elevator) elevatorShaft(k, 0, -0.05, top);
  return k.g;
}

// ---------- food ----------

function snackBar(): THREE.Group {
  // A kiosk with a striped awning, a counter with stools and a menu board.
  const k = new Kit();
  k.footing(0.86, 0.86, 0.06, P.stone);
  k.walls(0.7, 0.5, 0.5, '#fff0b8', 0, 0.06, -0.14);
  k.box(0.74, 0.06, 0.16, P.wood, 0, 0.34, 0.15); // counter
  k.box(0.6, 0.12, 0.02, '#2e86c1', 0, 0.42, 0.12); // menu strip behind the counter
  k.awning(0.78, 0.26, 0.58, 0.1, [P.roofSun, P.white], 0, 6);
  k.flatRoof(0.76, 0.56, P.roofSun, 0, 0.56, -0.14);
  k.sign(0.4, 0.12, 0, 0.76, 0.12, '#e0704f', P.white);
  for (const sx of [-0.22, 0.22]) k.cyl(0.04, 0.035, 0.22, P.woodDark, sx, 0.06, 0.32, 6);
  k.parasol(0.32, 0.34, 0.06, P.roofTeal, 0.14, 0.42);
  k.plant(-0.36, 0.32);
  return k.g;
}

function buffet(): THREE.Group {
  // An open-sided dining pavilion: kitchen wall at the back, a long buffet, tables out front.
  const k = new Kit();
  k.box(2.86, 0.08, 1.86, '#efe3c8');
  k.walls(2.6, 0.62, 0.36, '#ffe2bd', 0, 0.08, -0.7);
  k.windowRow(3, 2.0, 0.42, -0.52, 'front', 0, 0.22, 0.18, null);
  k.posts(2.6, 1.0, 0.62, P.white, 0, 0.08, -0.38, 0.65, 0.04);
  k.hip(2.95, 1.5, 0.48, P.roofTeal, 0, 0.75, -0.38);
  // The buffet line: counter with trays and a sneeze guard.
  k.box(2.0, 0.2, 0.22, P.wood, 0, 0.08, -0.35);
  for (let i = 0; i < 6; i++) k.box(0.22, 0.03, 0.14, i % 2 ? '#ff7a59' : '#ffd23d', -0.8 + i * 0.32, 0.28, -0.35);
  k.box(2.0, 0.02, 0.18, '#cdeefa', 0, 0.42, -0.35);
  // Terrace tables with parasols.
  for (const tx of [-0.9, 0, 0.9]) {
    k.tableSet(tx, 0.52, 0.08);
    k.parasol(tx, 0.52, 0.08, tx === 0 ? P.roofSun : '#ff7a59', 0.22, 0.48);
  }
  k.sign(0.8, 0.16, 0, 1.12, 0.38, P.white, P.roofTeal);
  k.plant(-1.3, 0.8, 0.08, '#ff5fa2');
  k.plant(1.3, 0.8, 0.08, '#ffd23d');
  return k.g;
}

type Cuisine = 'italian' | 'seafood' | 'asian';

function restaurant(style: Cuisine): THREE.Group {
  const k = new Kit();
  k.box(2.86, 0.08, 2.86, style === 'seafood' ? P.wood : '#efe3c8');
  if (style === 'italian') {
    // Trattoria: ochre walls, terracotta gable, green awnings, a vine pergola terrace.
    k.walls(2.3, 0.75, 1.3, '#f5c98a', 0, 0.08, -0.6);
    k.windowRow(3, 1.8, 0.48, 0.05, 'front', 0, 0.2, 0.3, '#2e9e4f');
    k.door(0, 0.08, 0.05, 'front', '#7d5534', 0.26, 0.44);
    k.awning(2.2, 0.3, 0.74, 0.05, ['#2e9e4f', P.white], 0, 8);
    k.gable(2.5, 1.5, 0.5, P.roof, 0, 0.88, -0.6);
    k.box(0.2, 0.3, 0.2, P.stoneDark, 0.7, 1.1, -0.85); // pizza-oven chimney
    k.posts(2.4, 0.9, 0.6, P.woodDark, 0, 0.08, 0.85, 0.8, 0.03);
    for (let i = 0; i < 7; i++) k.box(0.05, 0.04, 0.98, P.woodDark, -1.2 + i * 0.4, 0.68, 0.85);
    for (let i = 0; i < 8; i++) k.ball(0.08, i % 2 ? '#4d9e3f' : '#5aa860', -1.1 + i * 0.32, 0.76, 0.85 + ((i % 3) - 1) * 0.25);
    for (const tx of [-0.8, 0, 0.8]) k.tableSet(tx, 0.85, 0.08, '#c0392b');
    k.sign(0.9, 0.18, 0, 0.98, 0.07, '#c0392b', '#f5f5f5');
  } else if (style === 'seafood') {
    // Fish shack: blue and white boards on a deck, a hip roof, nets, a boat-shaped sign.
    k.walls(2.2, 0.72, 1.2, '#eaf6ff', 0, 0.08, -0.7);
    for (let i = 0; i < 6; i++) k.box(2.22, 0.03, 1.22, '#2e86c1', 0, 0.12 + i * 0.12, -0.7);
    k.windowRow(4, 1.8, 0.48, -0.1, 'front', 0, 0.18, 0.22, P.white);
    k.door(0.8, 0.08, -0.1, 'front', '#2e86c1', 0.22, 0.42);
    k.hip(2.5, 1.5, 0.5, '#2e86c1', 0, 0.82, -0.7);
    k.veranda(2.4, 1.0, -0.1, 0.1, 0.55, P.white, P.white, 0, 0.35);
    for (const tx of [-0.75, 0.05]) k.tableSet(tx, 0.4, 0.1, P.white);
    // A rowing boat as a sign, nets and floats.
    k.box(0.6, 0.12, 0.2, '#ff7a59', -0.5, 0.95, 0.42);
    k.box(0.5, 0.04, 0.16, P.white, -0.5, 1.07, 0.42);
    for (const fx of [-1.1, 1.1]) k.ball(0.06, '#ff7a59', fx, 0.5, 0.95);
    k.box(0.6, 0.35, 0.02, '#c9b78f', 1.05, 0.12, -0.08);
  } else {
    // Pagoda: red columns, two tiers of curved-look roofs, lanterns and a moon gate garden.
    k.walls(2.0, 0.7, 1.4, '#fff4e2', 0, 0.08, -0.5);
    for (const cx of [-0.95, -0.5, 0.5, 0.95]) k.cyl(0.05, 0.05, 0.72, '#b03030', cx, 0.08, 0.25, 8);
    k.windowRow(2, 1.4, 0.45, 0.2, 'front', 0, 0.3, 0.22, null);
    k.door(0, 0.08, 0.2, 'front', '#8e2e2e', 0.3, 0.44);
    k.hip(2.7, 2.1, 0.32, '#8e2e2e', 0, 0.8, -0.4, '#f2b441');
    k.walls(1.2, 0.3, 0.9, '#fff4e2', 0, 1.08, -0.5);
    k.hip(1.7, 1.4, 0.34, '#8e2e2e', 0, 1.38, -0.5, '#f2b441');
    k.cyl(0.02, 0.04, 0.2, '#f2b441', 0, 1.7, -0.5, 6);
    for (const lx of [-0.7, -0.2, 0.3, 0.8]) {
      k.cyl(0.006, 0.006, 0.1, P.dark, lx, 0.62, 0.45, 4);
      k.ball(0.06, '#ff4d4d', lx, 0.58, 0.45);
    }
    k.box(2.6, 0.03, 0.9, '#cfc4a8', 0, 0.08, 0.95);
    k.ball(0.18, '#7a7a7a', -0.9, 0.16, 1.0);
    k.ball(0.12, '#8a8a8a', -0.7, 0.13, 1.15);
    k.plant(0.9, 1.0, 0.08, '#ff9ccc');
    for (const tx of [-0.2, 0.5]) k.tableSet(tx, 1.0, 0.08, '#8e2e2e');
  }
  return k.g;
}

function fineDining(): THREE.Group {
  // Glass pavilion under a white pergola, a candlelit terrace and an infinity edge pond.
  const k = new Kit();
  k.box(2.86, 0.1, 2.86, '#f4ecdd');
  const glass = cached({ color: '#9fd8ee', transparent: true, opacity: 0.55 });
  k.box(2.2, 0.66, 1.1, glass, 0, 0.1, -0.7);
  k.posts(2.2, 1.1, 0.68, P.white, 0, 0.1, -0.7, 0.55, 0.035);
  k.flatRoof(2.5, 1.4, '#e8dcc4', 0, 0.78, -0.7);
  k.box(1.6, 0.04, 0.5, P.dark, 0, 0.1, -0.85); // the dining room inside
  for (const tx of [-0.6, 0, 0.6]) k.tableSet(tx, -0.55, 0.1, P.white);
  // Pergola terrace.
  k.posts(2.4, 1.1, 0.6, P.white, 0, 0.1, 0.65, 0.8, 0.03);
  for (let i = 0; i < 9; i++) k.box(0.04, 0.04, 1.16, P.white, -1.2 + i * 0.3, 0.7, 0.65);
  for (const tx of [-0.75, 0, 0.75]) {
    k.tableSet(tx, 0.6, 0.1, P.white);
    k.lantern(tx, 0.27, 0.6);
  }
  k.poolBasin(2.4, 0.22, 0, 0.1, 1.28);
  k.sign(0.7, 0.14, 0, 0.95, -0.15, P.dark, '#f2b441');
  k.plant(-1.3, 0.05, 0.1);
  k.plant(1.3, 0.05, 0.1);
  return k.g;
}

// ---------- fun ----------

function beachBar(): THREE.Group {
  // A thatched tiki bar on the shore: bamboo counter, stools, a parrot-bright sign.
  const k = new Kit();
  k.deck(1.86, 0.86, 0.06, 0, 0, P.woodLight);
  k.box(1.2, 0.26, 0.2, '#c9965f', 0, 0.06, -0.08);
  for (let i = 0; i < 9; i++) k.cyl(0.02, 0.02, 0.26, '#e0b878', -0.56 + i * 0.14, 0.06, 0.03, 5);
  k.box(1.28, 0.04, 0.28, P.woodDark, 0, 0.32, -0.08);
  k.box(1.0, 0.3, 0.1, P.wood, 0, 0.06, -0.33); // back shelf
  for (let i = 0; i < 6; i++) k.cyl(0.02, 0.02, 0.08, ['#2ecc71', '#ff7a59', '#ffd23d'][i % 3], -0.35 + i * 0.14, 0.36, -0.33, 5);
  k.posts(1.3, 0.6, 0.62, P.woodDark, 0, 0.06, -0.12, 1.3, 0.04);
  k.thatch(1.6, 0.95, 0.42, 0, 0.7, -0.12);
  for (const sx of [-0.42, -0.14, 0.14, 0.42]) {
    k.cyl(0.04, 0.035, 0.2, P.woodDark, sx, 0.06, 0.18, 6);
    k.cyl(0.06, 0.06, 0.02, '#ff7a59', sx, 0.26, 0.18, 8);
  }
  k.sign(0.5, 0.12, 0, 0.74, 0.32, '#2ec4b6', '#ffd23d');
  k.palm(0.82, 0.25, 0.9, 0.3, 0.06);
  k.lantern(-0.6, 0.52, 0.18);
  k.lantern(0.6, 0.52, 0.18);
  return k.g;
}

function giftShop(): THREE.Group {
  // A pastel corner shop with a big display window, an awning and a postcard rack.
  const k = new Kit();
  k.footing(0.88, 1.8, 0.06, P.stone);
  k.walls(0.78, 0.72, 1.3, '#f6d5ec', 0, 0.06, -0.15);
  k.box(0.5, 0.36, 0.02, P.window, 0.1, 0.22, 0.51); // display
  k.box(0.5, 0.06, 0.06, P.white, 0.1, 0.2, 0.52);
  k.door(-0.25, 0.06, 0.5, 'front', '#3fa7a0', 0.18, 0.38);
  k.awning(0.76, 0.24, 0.66, 0.5, ['#ff5fa2', P.white], 0, 5);
  k.window(0.39, 0.4, -0.15, 'right', 0.18, 0.22, '#ff5fa2');
  k.gable(0.92, 1.45, 0.34, P.roofTeal, 0, 0.84, -0.15, true);
  k.sign(0.5, 0.12, 0, 0.98, 0.52, P.white, '#ff5fa2');
  // Postcard rack, a stack of straw hats, a flower tub.
  k.cyl(0.015, 0.015, 0.4, P.metal, 0.22, 0.06, 0.72, 5);
  for (let i = 0; i < 3; i++) k.box(0.16, 0.08, 0.02, ['#ffd23d', '#2ec4b6', '#ff7a59'][i], 0.22, 0.18 + i * 0.1, 0.74);
  for (let i = 0; i < 3; i++) k.cyl(0.1 - i * 0.005, 0.12, 0.03, '#e8c878', -0.22, 0.06 + i * 0.035, 0.75, 10);
  k.plant(-0.3, -0.72, 0.06, '#ffd23d');
  return k.g;
}

function pool(): THREE.Group {
  // A stone deck with a big pool and a round spa tub, loungers, parasols and a pool bar.
  const k = new Kit();
  k.box(3.9, 0.07, 2.9, '#f3e6cc');
  for (let i = 0; i < 12; i++) k.box(0.02, 0.005, 2.88, '#e3d2b0', -1.9 + i * 0.34, 0.07, 0);
  k.poolBasin(2.5, 1.4, -0.45, 0.07, -0.35);
  // Spa tub.
  k.cyl(0.36, 0.36, 0.08, P.white, 1.35, 0.07, -0.8, 14);
  const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 14), cached({ color: '#7fdcf0' }));
  tub.position.set(1.35, 0.16, -0.8);
  k.g.add(tub);
  // Loungers along the front with parasols between.
  for (let i = 0; i < 5; i++) k.lounger(-1.55 + i * 0.55, 0.95, 0.07, i % 2 ? '#ffd6c9' : P.white);
  for (const [x, c] of [
    [-1.27, '#ff7aa8'],
    [-0.17, P.roofSun],
    [0.93, P.roofTeal],
  ] as const)
    k.parasol(x, 1.0, 0.07, c, 0.24, 0.6);
  // Pool bar with stools.
  k.box(0.7, 0.24, 0.24, P.wood, 1.35, 0.07, 0.15);
  k.box(0.76, 0.03, 0.3, P.woodDark, 1.35, 0.31, 0.15);
  k.posts(0.7, 0.3, 0.5, P.woodDark, 1.35, 0.07, 0.1, 0.7, 0.025);
  k.thatch(0.95, 0.6, 0.3, 1.35, 0.6, 0.1);
  for (const sx of [1.15, 1.55]) k.cyl(0.035, 0.03, 0.16, P.woodDark, sx, 0.07, 0.38, 6);
  k.palm(-1.75, -1.25, 1.0, 0.2, 0.07);
  k.palm(1.8, 1.25, 0.9, -0.25, 0.07);
  k.plant(1.8, -1.3, 0.07, '#ff5fa2');
  return k.g;
}

function gym(): THREE.Group {
  // A modern box with full-height windows, a flat roof and an outdoor rig.
  const k = new Kit();
  k.footing(1.86, 1.86, 0.06, '#d9d9d9');
  k.walls(1.5, 0.72, 1.1, '#eef2f5', -0.1, 0.06, -0.3, '#3a4250');
  const glass = cached({ color: P.window });
  for (let i = 0; i < 4; i++) k.box(0.3, 0.55, 0.02, glass, -0.6 + i * 0.34, 0.14, 0.26);
  k.door(0.5, 0.06, 0.25, 'front', '#3a4250', 0.22, 0.42);
  k.flatRoof(1.6, 1.2, '#cfd6dc', -0.1, 0.78, -0.3, '#3a4250');
  k.box(0.5, 0.12, 0.04, '#ff7a59', -0.1, 0.62, 0.27);
  // A dumbbell on the roof as the sign, and an outdoor pull-up rig.
  k.cyl(0.02, 0.02, 0.5, P.dark, -0.1, 1.0, -0.3, 6).rotation.z = Math.PI / 2;
  for (const sx of [-0.25, 0.25]) k.cyl(0.08, 0.08, 0.08, P.dark, -0.1 + sx, 0.96, -0.3, 10).rotation.z = Math.PI / 2;
  for (const sx of [-0.3, 0.3]) k.cyl(0.02, 0.02, 0.55, P.metal, 0.25 + sx, 0.06, 0.65, 6);
  k.box(0.62, 0.025, 0.025, P.metal, 0.25, 0.6, 0.65);
  k.box(0.5, 0.02, 0.3, '#3fa7a0', -0.55, 0.06, 0.65); // mat
  k.plant(0.8, -0.8, 0.06);
  return k.g;
}

function spa(): THREE.Group {
  // Calm and low: a dark-timber pavilion with a wide roof, a lily pond and stepping stones.
  const k = new Kit();
  k.box(2.86, 0.05, 2.86, '#cfe3c0');
  k.deck(1.9, 1.3, 0.12, 0, -0.65, '#8a6440');
  k.walls(1.6, 0.6, 0.9, '#f3eadb', 0, 0.12, -0.75, '#5a3d26');
  k.windowRow(3, 1.2, 0.42, -0.3, 'front', 0, 0.22, 0.22, null);
  k.door(0.55, 0.12, -0.3, 'front', '#5a3d26', 0.2, 0.38);
  k.hip(2.3, 1.6, 0.42, '#5a3d26', 0, 0.74, -0.75, '#3d2a1a');
  k.ball(0.06, P.roofSun, 0, 1.2, -0.75);
  // Pond with lilies and stepping stones.
  const pond = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.03, 16), cached({ color: '#5fb8c9' }));
  pond.scale.set(1.3, 1, 0.75);
  pond.position.set(-0.4, 0.06, 0.62);
  k.g.add(pond);
  for (const [x, z] of [
    [-0.75, 0.5],
    [-0.3, 0.8],
    [0.05, 0.5],
  ])
    k.cyl(0.07, 0.07, 0.015, '#5aa860', x, 0.075, z, 8);
  for (let i = 0; i < 4; i++) k.cyl(0.1, 0.11, 0.04, '#b5b0a5', 0.55 + (i % 2) * 0.12, 0.05, 0.05 + i * 0.32, 7);
  // Bamboo and stone lanterns.
  for (let i = 0; i < 5; i++) k.cyl(0.02, 0.02, 0.6 + (i % 2) * 0.2, '#8fbf5a', 1.15 + (i % 2) * 0.08, 0.05, -0.1 + i * 0.22, 5);
  for (const x of [-1.2, 0.95]) {
    k.box(0.1, 0.24, 0.1, '#b5b0a5', x, 0.05, 1.15);
    k.box(0.16, 0.04, 0.16, '#8f8a80', x, 0.29, 1.15);
    k.lantern(x, 0.2, 1.15);
  }
  k.palm(-1.2, -1.2, 0.85, 0.2, 0.05);
  return k.g;
}

function boutique(): THREE.Group {
  // A chic two-level shop: tall display windows, a canvas awning, flags and planters.
  const k = new Kit();
  k.footing(1.86, 1.86, 0.06, '#e7e0d2');
  k.walls(1.6, 1.0, 1.2, '#ffffff', 0, 0.06, -0.3, '#c9a96e');
  for (const sx of [-0.45, 0.45]) k.box(0.5, 0.48, 0.02, P.window, sx, 0.12, 0.31);
  for (const sx of [-0.45, 0.45]) k.box(0.3, 0.2, 0.02, '#f6d5ec', sx, 0.18, 0.32); // a dress on show
  k.door(0, 0.06, 0.3, 'front', '#c9a96e', 0.22, 0.46);
  k.awning(1.6, 0.28, 0.7, 0.3, ['#2a2d38', '#f4ecdd'], 0, 8);
  k.windowRow(3, 1.2, 0.86, 0.3, 'front', 0, 0.18, 0.2, null);
  k.flatRoof(1.7, 1.3, '#e8dcc4', 0, 1.06, -0.3, '#c9a96e');
  k.sign(0.8, 0.14, 0, 1.2, 0.3, '#2a2d38', '#c9a96e');
  for (const sx of [-0.7, 0.7]) k.flag(sx, 0.82, 0.8, '#c9a96e', 0.06);
  k.plant(-0.45, 0.72, 0.06, '#ff9ccc');
  k.plant(0.45, 0.72, 0.06, '#ff9ccc');
  return k.g;
}

function diveShop(): THREE.Group {
  // A surf-shack dive centre: tank rack, wetsuits drying, the red-and-white dive flag.
  const k = new Kit();
  k.deck(1.86, 1.86, 0.08, 0, 0, P.woodLight);
  k.walls(1.2, 0.62, 0.9, '#cfeee6', -0.25, 0.08, -0.4);
  k.door(-0.25, 0.08, 0.05, 'front', '#2e86c1', 0.22, 0.4);
  k.window(-0.65, 0.42, 0.05, 'front', 0.2, 0.2, '#ffd23d');
  k.window(0.15, 0.42, 0.05, 'front', 0.2, 0.2, '#ffd23d');
  k.shed(1.4, 1.1, 0.18, '#ffd23d', -0.25, 0.72, -0.4);
  // Tank rack.
  k.box(0.5, 0.04, 0.2, P.woodDark, 0.6, 0.3, -0.5);
  for (let i = 0; i < 4; i++) k.cyl(0.045, 0.045, 0.36, ['#ffd23d', '#ff7a59'][i % 2], 0.42 + i * 0.12, 0.08, -0.5, 8);
  // Wetsuits on a line.
  k.box(0.02, 0.6, 0.02, P.woodDark, 0.4, 0.08, 0.5);
  k.box(0.02, 0.6, 0.02, P.woodDark, 0.85, 0.08, 0.5);
  k.box(0.47, 0.01, 0.01, P.dark, 0.62, 0.66, 0.5);
  for (const x of [0.52, 0.72]) k.box(0.12, 0.3, 0.03, P.dark, x, 0.35, 0.5);
  k.flag(-0.85, 0.75, 1.0, '#e02424', 0.08);
  k.box(0.18, 0.025, 0.02, P.white, -0.75, 0.97, 0.75).rotation.z = -0.5;
  k.box(0.7, 0.04, 0.16, '#2ec4b6', 0.1, 0.08, 0.75); // a board
  return k.g;
}

function kidsClub(): THREE.Group {
  // A bright clubhouse with a slide tower, swings and a sandpit.
  const k = new Kit();
  k.box(2.86, 0.04, 1.86, '#a8d878');
  k.walls(1.3, 0.6, 0.9, '#fff0b8', -0.7, 0.04, -0.4);
  k.door(-0.7, 0.04, 0.05, 'front', '#ff5fa2', 0.22, 0.38);
  k.window(-1.1, 0.36, 0.05, 'front', 0.18, 0.18, '#2ec4b6');
  k.window(-0.3, 0.36, 0.05, 'front', 0.18, 0.18, '#7aa7ff');
  k.gable(1.5, 1.1, 0.4, '#ff5fa2', -0.7, 0.66, -0.4);
  // Rainbow stripes under the eaves.
  ['#ff7a59', '#ffd23d', '#2ecc71', '#7aa7ff'].forEach((c, i) => k.box(1.3, 0.04, 0.02, c, -0.7, 0.42 + i * 0.045, 0.06));
  // Slide tower.
  k.posts(0.4, 0.4, 0.4, '#7aa7ff', 0.65, 0.04, -0.4, 0.4, 0.03);
  k.box(0.46, 0.04, 0.46, '#ffd23d', 0.65, 0.44, -0.4);
  k.hip(0.55, 0.55, 0.3, '#ff7a59', 0.65, 0.75, -0.4, null);
  k.posts(0.4, 0.4, 0.3, '#7aa7ff', 0.65, 0.48, -0.4, 0.4, 0.02);
  const slide = k.box(0.18, 0.03, 0.7, '#2ecc71', 0.65, 0.22, 0.12);
  slide.rotation.x = 0.6;
  // Swings.
  for (const sx of [0.95, 1.35]) {
    k.cyl(0.02, 0.025, 0.55, '#ff5fa2', sx, 0.04, 0.55, 6);
  }
  k.box(0.46, 0.03, 0.03, '#ff5fa2', 1.15, 0.58, 0.55);
  for (const sx of [1.05, 1.25]) {
    k.box(0.005, 0.32, 0.005, P.dark, sx, 0.24, 0.55);
    k.box(0.1, 0.02, 0.06, '#ffd23d', sx, 0.22, 0.55);
  }
  // Sandpit with a bucket.
  k.box(0.7, 0.06, 0.5, P.woodLight, -0.6, 0.04, 0.6);
  k.box(0.62, 0.04, 0.42, P.sand, -0.6, 0.07, 0.6);
  k.cyl(0.05, 0.04, 0.08, '#ff7a59', -0.45, 0.1, 0.6, 8);
  k.ball(0.08, '#ffd23d', -0.8, 0.18, 0.55);
  return k.g;
}

function nightclub(): THREE.Group {
  // Dark and glossy: a domed club with neon bands, a velvet-rope queue and palms lit at night.
  const k = new Kit();
  k.box(2.86, 0.08, 2.86, '#3a3f4b');
  k.walls(2.3, 1.0, 1.8, '#23262f', 0, 0.08, -0.35, '#9b5cff');
  for (const [i, c] of ['#ff3fa4', '#00d1c1', '#9b5cff'].entries()) k.box(2.34, 0.04, 1.84, c, 0, 0.32 + i * 0.25, -0.35);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), cached({ color: '#3a3f6b', flatShading: true }));
  dome.position.set(0, 1.08, -0.35);
  dome.castShadow = true;
  k.g.add(dome);
  k.box(2.4, 0.06, 1.9, '#2a2d38', 0, 1.08, -0.35);
  k.cyl(0.05, 0.05, 0.12, P.lamp, 0, 1.68, -0.35, 8); // beacon
  // Entrance canopy and the queue.
  k.box(0.7, 0.62, 0.06, P.dark, 0, 0.08, 0.56);
  k.box(0.5, 0.5, 0.02, '#ff3fa4', 0, 0.12, 0.6);
  k.box(0.9, 0.05, 0.5, '#9b5cff', 0, 0.72, 0.75);
  k.sign(1.0, 0.18, 0, 0.92, 0.57, '#ff3fa4', '#00d1c1');
  for (const x of [-0.9, -0.45, 0.45, 0.9]) {
    k.cyl(0.025, 0.03, 0.26, '#f2b441', x, 0.08, 1.15, 6);
    k.ball(0.035, '#f2b441', x, 0.36, 1.15);
  }
  k.box(0.45, 0.025, 0.025, '#c0392b', -0.67, 0.28, 1.15);
  k.box(0.45, 0.025, 0.025, '#c0392b', 0.67, 0.28, 1.15);
  k.palm(-1.2, 0.9, 1.0, 0.2, 0.08);
  k.palm(1.2, 0.9, 1.0, -0.2, 0.08);
  return k.g;
}

function movieTheater(): THREE.Group {
  // A deco cinema: a tall hall, a marquee lined with bulbs, poster boxes and a red carpet.
  const k = new Kit();
  k.box(2.86, 0.08, 2.86, '#efe3c8');
  k.walls(2.4, 1.1, 1.7, '#f6d5ec', 0, 0.08, -0.45);
  k.gable(2.6, 1.9, 0.4, '#8e2e2e', 0, 1.2, -0.45, true);
  // Facade tower and the marquee.
  k.walls(1.0, 1.45, 0.3, '#ffe2bd', 0, 0.08, 0.45);
  k.box(1.5, 0.22, 0.4, '#c0392b', 0, 0.62, 0.6);
  for (let i = 0; i < 10; i++) k.box(0.04, 0.04, 0.04, P.lamp, -0.68 + i * 0.151, 0.8, 0.81);
  for (let i = 0; i < 10; i++) k.box(0.04, 0.04, 0.04, P.lamp, -0.68 + i * 0.151, 0.6, 0.81);
  k.sign(0.9, 0.16, 0, 0.71, 0.81, P.white, '#2a2d38');
  k.sign(0.36, 0.5, 0, 1.15, 0.61, '#2a2d38', P.lamp);
  k.door(-0.2, 0.08, 0.6, 'front', '#8e2e2e', 0.2, 0.42);
  k.door(0.2, 0.08, 0.6, 'front', '#8e2e2e', 0.2, 0.42);
  for (const sx of [-0.9, 0.9]) k.box(0.3, 0.45, 0.06, '#2a2d38', sx, 0.12, 0.42);
  for (const sx of [-0.9, 0.9]) k.box(0.24, 0.36, 0.02, ['#ffd23d', '#2ec4b6'][sx > 0 ? 1 : 0], sx, 0.16, 0.46);
  k.box(0.5, 0.01, 0.75, '#c0392b', 0, 0.08, 1.0); // red carpet
  for (const x of [-0.32, 0.32]) k.cyl(0.02, 0.025, 0.22, '#f2b441', x, 0.08, 1.2, 6);
  return k.g;
}

// ---------- services ----------

function frontDesk(): THREE.Group {
  // Reception: a white pavilion with a columned porch, a gable, a bell sign and luggage carts.
  const k = new Kit();
  k.footing(1.86, 1.4, FOOT, P.stone, -0.2);
  k.walls(1.5, 0.66, 0.9, '#fffaf0', 0, FOOT, -0.35);
  k.windowRow(2, 1.1, FOOT + 0.36, 0.1, 'front', 0, 0.2, 0.26, P.roofTeal);
  k.door(0, FOOT, 0.1, 'front', '#3fa7a0', 0.26, 0.44);
  k.box(1.6, 0.04, 0.5, P.stone, 0, FOOT, 0.35);
  for (const cx of [-0.7, -0.25, 0.25, 0.7]) k.cyl(0.035, 0.04, 0.58, P.white, cx, FOOT + 0.04, 0.52, 8);
  k.shed(1.7, 0.56, 0.1, P.roofTeal, 0, FOOT + 0.62, 0.35);
  k.gable(1.72, 1.12, 0.46, P.roof, 0, FOOT + 0.72, -0.35);
  k.sign(0.8, 0.14, 0, FOOT + 0.78, 0.62, '#2e86c1', P.white);
  // A luggage cart with cases.
  k.box(0.3, 0.02, 0.2, '#f2b441', 0.68, 0.12, 0.8);
  for (const sx of [-0.12, 0.12]) k.cyl(0.012, 0.012, 0.3, '#f2b441', 0.68 + sx, 0.12, 0.8, 5);
  k.box(0.26, 0.02, 0.02, '#f2b441', 0.68, 0.42, 0.8);
  k.box(0.12, 0.12, 0.08, '#c0392b', 0.62, 0.14, 0.8);
  k.box(0.1, 0.16, 0.07, '#2e86c1', 0.75, 0.14, 0.8);
  k.plant(-0.75, 0.8, 0, '#ff5fa2');
  k.flag(-0.4, 0.82, 0.9, '#3fa7a0');
  return k.g;
}

function researchOffice(): THREE.Group {
  // A tidy office: flat roof with a satellite dish, solar panels and an antenna.
  const k = new Kit();
  k.footing(1.86, 1.6, FOOT, '#d9d9d9', -0.1);
  k.walls(1.5, 0.66, 1.1, '#e9f2ea', 0, FOOT, -0.3, '#5a6b5d');
  k.windowRow(3, 1.2, FOOT + 0.38, 0.25, 'front', 0, 0.22, 0.24, null);
  k.window(-0.75, FOOT + 0.38, -0.3, 'left', 0.2, 0.22);
  k.door(0.55, FOOT, 0.25, 'front', '#5a6b5d', 0.2, 0.4, '#5a6b5d');
  k.flatRoof(1.6, 1.2, '#cfd6dc', 0, FOOT + 0.66, -0.3, '#5a6b5d');
  for (let i = 0; i < 3; i++) {
    const p = k.box(0.3, 0.02, 0.4, '#24426b', -0.45 + i * 0.32, FOOT + 0.8, -0.5);
    p.rotation.x = -0.35;
  }
  k.cyl(0.02, 0.03, 0.2, P.metal, 0.5, FOOT + 0.72, -0.1, 6);
  const dish = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2.4), cached({ color: '#f4f4f4', side: 2 }));
  dish.rotation.x = -2.2;
  dish.position.set(0.5, FOOT + 0.98, -0.1);
  k.g.add(dish);
  k.cyl(0.008, 0.008, 0.6, P.metal, -0.65, FOOT + 0.72, -0.75, 4);
  k.ball(0.025, '#ff4d4d', -0.65, FOOT + 1.34, -0.75);
  k.postSign(-0.5, 0.65, '#5a6b5d', '#ffd23d');
  k.plant(0.78, 0.65);
  return k.g;
}

function conferenceHall(): THREE.Group {
  // A modern hall: a glass front between stone piers, a deep roof, flags along the drive.
  const k = new Kit();
  k.box(3.86, 0.08, 2.86, '#e7e0d2');
  k.walls(3.4, 0.95, 1.7, '#f4f1ea', 0, 0.08, -0.45, '#8f8a80');
  const glass = cached({ color: P.window });
  for (let i = 0; i < 6; i++) k.box(0.44, 0.78, 0.02, glass, -1.3 + i * 0.52, 0.12, 0.41);
  for (let i = 0; i <= 6; i++) k.box(0.08, 0.95, 0.08, '#d8cdb8', -1.56 + i * 0.52, 0.08, 0.43);
  k.flatRoof(3.7, 2.1, '#cfd6dc', 0, 1.03, -0.3, '#8f8a80');
  k.box(3.7, 0.08, 0.5, '#e7e0d2', 0, 0.98, 0.5);
  k.sign(1.2, 0.16, 0, 0.92, 0.76, '#2a2d38', P.white);
  for (let i = 0; i < 5; i++) k.flag(-1.6 + i * 0.8, 1.25, 0.9, ['#2e86c1', '#c0392b', '#2ecc71', '#f2b441', '#9b5cff'][i], 0.08);
  for (const x of [-1.6, 1.6]) k.hedge(0.8, x, 0.9);
  return k.g;
}

function helipad(): THREE.Group {
  // A raised pad: the H, landing lights, a windsock and a little terminal.
  const k = new Kit();
  k.box(2.86, 0.18, 2.86, '#5d6d7e');
  k.box(2.7, 0.02, 2.7, '#4a5868', 0, 0.18, 0);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 0.92, 24).rotateX(-Math.PI / 2), cached({ color: '#f2b441' }));
  ring.position.set(0, 0.205, 0);
  k.g.add(ring);
  k.box(0.14, 0.01, 0.8, P.white, -0.24, 0.2, 0);
  k.box(0.14, 0.01, 0.8, P.white, 0.24, 0.2, 0);
  k.box(0.36, 0.01, 0.14, P.white, 0, 0.2, 0);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.box(0.05, 0.04, 0.05, i % 2 ? P.lamp : '#7fdc6f', Math.cos(a) * 1.2, 0.2, Math.sin(a) * 1.2);
  }
  k.stairs(1.0, 1.25, 0.18, 0.3, '#8f8a80');
  k.cyl(0.015, 0.015, 0.6, P.white, -1.25, 0.2, -1.25, 5);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 6), cached({ color: '#ff7a59' }));
  sock.rotation.z = Math.PI / 2;
  sock.position.set(-1.1, 0.76, -1.25);
  k.g.add(sock);
  return k.g;
}

function marina(): THREE.Group {
  // Jetties with yachts at their berths and a harbour office with a flag.
  const k = new Kit();
  k.deck(3.86, 0.6, 0.06, 0, -0.62, P.wood, true);
  for (const x of [-1.2, 0, 1.2]) {
    k.deck(0.18, 1.2, 0.06, x, 0.3, P.woodLight);
    k.stilts(0.18, 1.2, 0.06, x, 0.3, 0.6);
    // A yacht: hull, cabin, mast, furled sail.
    const yx = x + 0.38;
    k.box(0.36, 0.14, 0.9, P.white, yx, -0.06, 0.4);
    k.box(0.37, 0.03, 0.91, '#2e86c1', yx, 0.02, 0.4);
    k.box(0.22, 0.12, 0.34, '#eaf6ff', yx, 0.08, 0.3);
    k.cyl(0.012, 0.012, 0.9, P.metal, yx, 0.08, 0.5, 5);
    k.box(0.04, 0.04, 0.4, '#f4ecdd', yx, 0.36, 0.65);
  }
  k.walls(0.9, 0.5, 0.42, '#eaf6ff', -1.35, 0.06, -0.68);
  k.windowRow(2, 0.6, 0.34, -0.47, 'front', -1.35, 0.16, 0.16, '#2e86c1');
  k.hip(1.1, 0.6, 0.3, '#2e86c1', -1.35, 0.6, -0.68);
  k.flag(1.75, -0.7, 0.9, '#2e86c1', 0.06);
  for (const x of [-0.6, 0.6, 1.4]) k.cyl(0.04, 0.04, 0.12, P.woodDark, x, 0.06, -0.38, 6);
  return k.g;
}

// ---------- activities ----------

function trailHut(): THREE.Group {
  const k = new Kit();
  k.deck(0.8, 0.6, 0.08, 0, -0.1);
  k.walls(0.56, 0.42, 0.42, '#c9965f', 0, 0.08, -0.15, P.woodDark);
  k.door(0, 0.08, 0.06, 'front', P.woodDark, 0.16, 0.3);
  k.gable(0.74, 0.6, 0.3, '#5a8a3a', 0, 0.52, -0.15);
  k.postSign(0.25, 0.33, '#f4ecdd', '#5a8a3a', 0.24, 0.16);
  k.box(0.08, 0.12, 0.05, '#c0392b', -0.3, 0.08, 0.3); // backpack
  k.cyl(0.01, 0.01, 0.4, P.woodDark, -0.38, 0, 0.32, 4); // walking stick
  return k.g;
}

function yogaDeck(): THREE.Group {
  const k = new Kit();
  k.stilts(1.8, 1.8, 0.12, 0, 0, 0.9);
  k.deck(1.86, 1.86, 0.12, 0, 0, P.woodLight);
  k.posts(1.7, 1.7, 0.72, P.white, 0, 0.12, 0, 1.7, 0.035);
  for (let i = 0; i < 7; i++) k.box(0.04, 0.04, 1.76, P.white, -0.84 + i * 0.28, 0.84, 0);
  // Light canopy cloth.
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.7).rotateX(-Math.PI / 2), cached({ color: '#f4ecdd', side: 2 }));
  cloth.position.set(0, 0.9, -0.4);
  k.g.add(cloth);
  const mats = ['#2ec4b6', '#ff7a59', '#7aa7ff', '#ffd23d'];
  for (let i = 0; i < 4; i++) k.box(0.22, 0.015, 0.5, mats[i], -0.55 + (i % 2) * 1.1, 0.12, -0.35 + Math.floor(i / 2) * 0.7);
  k.plant(0.75, 0.75, 0.12, '#ff9ccc');
  k.plant(-0.75, 0.75, 0.12);
  k.lantern(0, 0.12, 0.8);
  return k.g;
}

function kayakRental(): THREE.Group {
  const k = new Kit();
  k.deck(0.86, 0.86, 0.05, 0, 0, P.woodLight);
  k.box(0.04, 0.34, 0.5, P.woodDark, -0.3, 0.05, -0.1);
  k.box(0.04, 0.34, 0.5, P.woodDark, 0.3, 0.05, -0.1);
  for (const [i, c] of ['#ff7a59', '#ffd23d', '#2ec4b6'].entries()) {
    const kay = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.6, 2, 6), cached({ color: c, flatShading: true }));
    kay.rotation.z = Math.PI / 2;
    kay.position.set(0, 0.16 + i * 0.1, -0.1);
    kay.castShadow = true;
    k.g.add(kay);
  }
  k.cyl(0.01, 0.01, 0.5, P.woodDark, 0.3, 0.05, 0.3, 4).rotation.z = 0.3;
  k.postSign(-0.2, 0.32, '#2ec4b6', P.white, 0.26, 0.12);
  return k.g;
}

function excursionPier(): THREE.Group {
  const k = new Kit();
  k.stilts(0.7, 1.8, 0.06, 0, 0, 0.6);
  k.deck(0.78, 1.9, 0.06, 0, 0, P.wood, true);
  k.walls(0.5, 0.42, 0.45, '#fff4e2', 0, 0.06, -0.6);
  k.window(0, 0.32, -0.375, 'front', 0.24, 0.14, '#2e86c1');
  k.box(0.52, 0.04, 0.1, P.woodDark, 0, 0.2, -0.34);
  k.hip(0.68, 0.62, 0.26, '#2e86c1', 0, 0.5, -0.6);
  k.flag(0.3, 0.75, 0.9, '#ff7a59', 0.06);
  k.railing(-0.38, -0.3, -0.38, 0.9, 0.08, P.white, 0.14);
  for (const z of [0.2, 0.7]) k.cyl(0.04, 0.04, 0.12, P.woodDark, 0.34, 0.06, z, 6);
  k.box(0.14, 0.06, 0.14, '#ff7a59', -0.2, 0.06, 0.5); // life ring box
  return k.g;
}

// ---------- welcome center and beach ----------

const WELCOME_NAMES = ['Hut', 'Kiosk', 'Lodge', 'Pavilion', 'Grand Terminal'];

function welcomeCenter(level: number): THREE.Group {
  // Grows with its level: a thatched hut, a kiosk with a counter, a lodge, a pavilion, a terminal.
  const k = new Kit();
  const L = Math.max(1, Math.min(WELCOME_NAMES.length, level));
  k.deck(1.86, 0.86, 0.06, 0, 0, P.woodLight, true);
  if (L === 1) {
    k.walls(0.9, 0.45, 0.5, '#ffe2bd', -0.3, 0.06, -0.12);
    k.box(0.9, 0.05, 0.16, P.wood, -0.3, 0.32, 0.2);
    k.posts(0.9, 0.5, 0.55, P.woodDark, -0.3, 0.06, -0.05, 0.9, 0.03);
    k.thatch(1.25, 0.8, 0.4, -0.3, 0.62, -0.05);
  } else if (L === 2) {
    k.walls(1.3, 0.5, 0.5, '#cfeee6', -0.15, 0.06, -0.15);
    k.box(1.3, 0.05, 0.16, P.wood, -0.15, 0.34, 0.18);
    k.awning(1.3, 0.24, 0.54, 0.1, ['#2ec4b6', P.white], -0.15, 7);
    k.hip(1.5, 0.75, 0.34, P.roofTeal, -0.15, 0.62, -0.15);
  } else {
    const h = L >= 4 ? 0.7 : 0.58;
    k.walls(1.7, h, 0.5, L === 5 ? '#fffaf0' : '#ffe2bd', 0, 0.06, -0.15);
    k.windowRow(3, 1.3, 0.06 + h * 0.58, 0.1, 'front', 0, 0.18, 0.2, P.roofTeal);
    k.door(0, 0.06, 0.1, 'front', '#3fa7a0', 0.24, 0.4, P.roofTeal);
    if (L === 3) k.thatch(2.0, 0.85, 0.5, 0, 0.06 + h + 0.02, -0.15);
    else {
      k.gable(1.95, 0.8, 0.4, L === 5 ? P.roof : P.roofTeal, 0, 0.06 + h + 0.03, -0.15);
      k.posts(1.7, 0.3, h - 0.08, P.white, 0, 0.06, 0.25, 0.42, 0.03);
      k.shed(1.8, 0.35, 0.06, P.roofTeal, 0, 0.06 + h - 0.06, 0.26);
    }
    if (L === 5) {
      k.walls(0.42, 0.5, 0.36, '#fffaf0', 0.62, 0.06 + h, -0.15);
      k.hip(0.55, 0.5, 0.3, P.roof, 0.62, 0.06 + h + 0.5, -0.15);
      k.flag(-0.8, 0.3, 1.25, '#2ec4b6', 0.06);
    }
  }
  k.sign(0.6, 0.12, L <= 2 ? -0.2 : 0, L <= 2 ? 0.58 : 0.06 + (L >= 4 ? 0.7 : 0.58) + 0.12, 0.12, '#ff5fa2', P.white);
  // Flower garlands waiting for the guests.
  for (const x of [-0.82, 0.82]) k.ball(0.07, '#ff5fa2', x, 0.14, 0.33);
  k.ball(0.06, '#ffd23d', 0.7, 0.14, 0.3);
  return k.g;
}

function lifeguardTower(): THREE.Group {
  const k = new Kit();
  k.stilts(0.5, 0.5, 0.52, 0, -0.08, 0.5);
  k.box(0.58, 0.04, 0.58, P.wood, 0, 0.52, -0.08);
  k.walls(0.44, 0.3, 0.36, '#e02424', 0, 0.56, -0.12, P.white);
  k.box(0.44, 0.08, 0.37, P.white, 0, 0.7, -0.12);
  k.window(0, 0.74, 0.06, 'front', 0.22, 0.1, null);
  k.hip(0.62, 0.56, 0.18, P.white, 0, 0.88, -0.1, '#e02424');
  k.railing(-0.27, 0.2, 0.27, 0.2, 0.56, P.white, 0.12);
  const ladder = k.box(0.16, 0.6, 0.02, P.woodDark, 0, 0, 0.32);
  ladder.rotation.x = -0.35;
  k.flag(0.22, -0.3, 1.25, '#ffd23d', 0);
  k.box(0.14, 0.14, 0.04, '#ff7a59', -0.22, 0.6, 0.2); // rescue board
  return k.g;
}

function changingRooms(): THREE.Group {
  // A row of cabins with bright doors and an outdoor shower.
  const k = new Kit();
  k.deck(1.86, 0.86, 0.05, 0, 0, P.woodLight, true);
  k.walls(1.3, 0.56, 0.48, P.white, -0.2, 0.05, -0.14);
  ['#2ec4b6', '#ff7a59', '#ffd23d', '#7aa7ff'].forEach((c, i) => k.door(-0.68 + i * 0.32, 0.05, 0.1, 'front', c, 0.2, 0.4));
  k.shed(1.4, 0.6, 0.1, '#3fa7a0', -0.2, 0.62, -0.14);
  // Shower post.
  k.cyl(0.02, 0.02, 0.6, P.metal, 0.7, 0.05, 0.05, 6);
  k.box(0.14, 0.02, 0.02, P.metal, 0.64, 0.62, 0.05);
  k.cyl(0.04, 0.03, 0.03, P.metal, 0.58, 0.6, 0.05, 8);
  k.box(0.3, 0.02, 0.3, '#cfd6dc', 0.7, 0.05, 0.05);
  return k.g;
}

function lockers(): THREE.Group {
  const k = new Kit();
  k.box(0.7, 0.04, 0.5, P.woodLight, 0, 0, -0.05);
  k.box(0.62, 0.55, 0.3, '#cfd6dc', 0, 0.04, -0.12);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 4; c++) k.box(0.13, 0.15, 0.01, ['#2ec4b6', '#ff7a59', '#ffd23d', '#7aa7ff'][(r + c) % 4], -0.22 + c * 0.148, 0.1 + r * 0.17, 0.035);
  k.shed(0.7, 0.4, 0.05, '#3fa7a0', 0, 0.6, -0.1);
  return k.g;
}

function towelRental(): THREE.Group {
  const k = new Kit();
  k.box(0.6, 0.32, 0.36, '#fff4e2', 0, 0, -0.12);
  k.box(0.66, 0.04, 0.42, P.wood, 0, 0.32, -0.12);
  for (let i = 0; i < 4; i++) k.box(0.22, 0.04, 0.2, ['#2ec4b6', '#ff5fa2', '#ffd23d', P.white][i], -0.12, 0.36 + i * 0.045, -0.12);
  for (let i = 0; i < 3; i++) k.box(0.18, 0.04, 0.18, ['#7aa7ff', '#ff7a59', P.white][i], 0.15, 0.36 + i * 0.045, -0.1);
  k.parasol(0, -0.12, 0, '#ff5fa2', 0.36, 0.72, P.white);
  k.lounger(0.18, 0.28, 0, '#2ec4b6');
  return k.g;
}

function beachFoodPost(): THREE.Group {
  // A juice and snack cart under a big umbrella.
  const k = new Kit();
  k.box(0.5, 0.3, 0.3, '#ffd23d', 0, 0.06, -0.05);
  k.box(0.52, 0.04, 0.32, P.white, 0, 0.36, -0.05);
  for (const sx of [-0.2, 0.2]) {
    const wheel = k.cyl(0.07, 0.07, 0.03, P.dark, sx, 0, 0.11, 10);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.y = 0.07;
  }
  for (let i = 0; i < 3; i++) k.ball(0.04, ['#ff7a59', '#2ecc71', '#ffd23d'][i], -0.12 + i * 0.12, 0.43, -0.05);
  k.parasol(0, -0.05, 0, '#2ec4b6', 0.32, 0.72, '#ffd23d');
  k.postSign(0.3, 0.3, '#ff7a59', P.white, 0.2, 0.1);
  return k.g;
}

function beachClub(): THREE.Group {
  // Canopied daybeds, a thatched bar, a DJ booth and torches on a sand-coloured deck.
  const k = new Kit();
  k.deck(2.86, 1.86, 0.06, 0, 0, '#e8d3a8', true);
  // Bar at the back.
  k.box(1.4, 0.28, 0.24, P.wood, -0.5, 0.06, -0.62);
  k.box(1.46, 0.03, 0.3, P.woodDark, -0.5, 0.34, -0.62);
  k.posts(1.4, 0.5, 0.62, P.woodDark, -0.5, 0.06, -0.7, 1.4, 0.035);
  k.thatch(1.7, 0.75, 0.38, -0.5, 0.7, -0.7);
  for (const sx of [-0.95, -0.65, -0.35, -0.05]) k.cyl(0.035, 0.03, 0.2, P.woodDark, sx, 0.06, -0.38, 6);
  // DJ booth.
  k.box(0.5, 0.3, 0.3, P.dark, 0.95, 0.06, -0.6);
  k.box(0.4, 0.02, 0.2, '#9b5cff', 0.95, 0.36, -0.6);
  for (const sx of [0.7, 1.2]) k.box(0.14, 0.3, 0.14, P.dark, sx, 0.06, -0.8);
  // Daybeds with canopies.
  for (const [i, x] of [-0.9, 0, 0.9].entries()) {
    k.box(0.55, 0.12, 0.42, P.white, x, 0.06, 0.5);
    k.box(0.5, 0.05, 0.38, ['#2ec4b6', '#ff5fa2', '#ffd23d'][i], x, 0.18, 0.5);
    k.posts(0.55, 0.42, 0.55, P.white, x, 0.06, 0.5, 0.55, 0.015);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.48).rotateX(-Math.PI / 2), cached({ color: '#fffaf0', side: 2 }));
    top.position.set(x, 0.62, 0.5);
    k.g.add(top);
  }
  for (const x of [-1.35, 1.35]) {
    k.cyl(0.02, 0.025, 0.55, P.woodDark, x, 0.06, 0.82, 5);
    k.box(0.06, 0.08, 0.06, P.lamp, x, 0.6, 0.82);
  }
  k.palm(1.3, 0.05, 1.0, -0.2, 0.06);
  k.sign(0.7, 0.14, -0.5, 1.12, -0.32, '#ff5fa2', '#ffd23d');
  return k.g;
}

// ---------- the Main Building (Pass 8) ----------

/** Pitched roofs along all four sides of a rectangle, open in the middle. */
function ringRoof(k: Kit, w: number, d: number, run: number, rise: number, y: number): void {
  const ring = (inset: number, h: number): Array<[number, number, number]> => {
    const [x, z] = [w / 2 - inset, d / 2 - inset];
    return [[-x, h, z], [x, h, z], [x, h, -z], [-x, h, -z]];
  };
  const rings = [ring(0, 0), ring(run / 2, rise), ring(run, 0.02)];
  const pos: number[] = [];
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 4; i++) {
      const [a, b, c, e] = [rings[r][i], rings[r][(i + 1) % 4], rings[r + 1][(i + 1) % 4], rings[r + 1][i]];
      pos.push(...a, ...b, ...c, ...a, ...c, ...e);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat('#d98463', 'tiles'));
  m.position.y = y;
  m.castShadow = m.receiveShadow = true;
  k.g.add(m);
}

/**
 * A Main Building from its drawn walls and floor plan: a tall lobby with big windows, a storey
 * per floor of rooms with balconies, and a roof to suit its size. The entrance (the door cell)
 * is at the front middle; a reception adds flags, a buffet a striped awning.
 */
export function mainBuildingModel(w: number, h: number, int: Interior): THREE.Group {
  const k = new Kit();
  const s = summarise(int, w, h);
  const door = doorColumn(int, w);
  const W = w - 0.14;
  const D = h - 0.14;
  const lobby = STOREY * 1.25;
  k.footing(w - 0.02, h - 0.02, FOOT, P.stone);
  // Ground floor: the lobby, glazed along the front.
  k.walls(W, lobby, D, '#fff4e2', 0, FOOT, 0);
  const front = D / 2;
  const glass = cached({ color: P.window });
  for (let i = 0; i < w; i++) {
    const x = -W / 2 + i + 0.5 - 0.07 * (i === 0 ? -1 : i === w - 1 ? 1 : 0);
    if (i === door) continue;
    k.box(0.7, lobby * 0.62, 0.02, glass, x, FOOT + 0.1, front + 0.005);
    k.box(0.04, lobby * 0.62, 0.03, P.white, x - 0.35, FOOT + 0.1, front + 0.01);
  }
  for (let j = 0; j < h; j++) {
    k.window(-W / 2, FOOT + lobby * 0.5, -D / 2 + j + 0.5, 'left', 0.3, 0.26, P.roofTeal);
    k.window(W / 2, FOOT + lobby * 0.5, -D / 2 + j + 0.5, 'right', 0.3, 0.26, P.roofTeal);
  }
  // The entrance: double doors under a canopy, a sign above.
  const dx = -W / 2 + door + 0.5;
  k.door(dx - 0.13, FOOT, front, 'front', '#3fa7a0', 0.24, 0.46);
  k.door(dx + 0.13, FOOT, front, 'front', '#3fa7a0', 0.24, 0.46);
  k.box(0.95, 0.05, 0.5, P.roofTeal, dx, FOOT + 0.56, front + 0.25);
  for (const sx of [-0.42, 0.42]) k.cyl(0.025, 0.025, 0.56, P.white, dx + sx, FOOT, front + 0.46, 6);
  k.sign(Math.min(1.4, W * 0.4), 0.16, dx, FOOT + lobby + 0.02, front + 0.03, '#2e86c1', P.white);
  // Somewhere to eat or drink: a striped awning on the longer side of the entrance.
  if (s.venues) {
    const right = door < w / 2;
    const span = Math.min(2.4, (right ? W / 2 - dx : dx + W / 2) - 0.7);
    if (span > 0.8) k.awning(span, 0.32, FOOT + lobby * 0.78, front, ['#e0704f', P.white], right ? (dx + 0.6 + W / 2) / 2 : (dx - 0.6 - W / 2) / 2, 8);
  }
  if (s.reception) for (const sx of [-0.7, 0.7]) k.flag(dx + sx, front + 0.6, 1.1, sx < 0 ? '#3fa7a0' : '#e0704f');
  // Floors of rooms, each with windows all round and a balcony along the front.
  let top = FOOT + lobby;
  for (let f = 1; f < s.floors; f++) {
    k.box(W + 0.06, 0.05, D + 0.06, P.white, 0, top, 0);
    k.walls(W, STOREY, D, f % 2 ? '#ffe2bd' : '#fff0d8', 0, top, 0);
    k.windowRow(w, W - 0.3, top + STOREY * 0.55, front, 'front', 0, 0.2, 0.24, P.roofTeal);
    k.windowRow(w, W - 0.3, top + STOREY * 0.55, -D / 2, 'back', 0, 0.2, 0.24, P.roofTeal);
    k.windowRow(h, D - 0.3, top + STOREY * 0.55, -W / 2, 'left', 0, 0.2, 0.24, P.roofTeal);
    k.windowRow(h, D - 0.3, top + STOREY * 0.55, W / 2, 'right', 0, 0.2, 0.24, P.roofTeal);
    k.box(W - 0.2, 0.04, 0.22, P.white, 0, top, front + 0.11);
    k.railing(-W / 2 + 0.1, front + 0.22, W / 2 - 0.1, front + 0.22, top + 0.04, P.white, 0.13);
    top += STOREY;
  }
  // The roof: one hip roof on a narrow building; on a big one, tiled roofs all round a sun
  // terrace with a pool. A gable over the entrance marks the way in.
  const short = Math.min(w, h);
  if (short < 6) k.hip(W + 0.4, D + 0.4, 0.22 * short, P.roof, 0, top + 0.03, 0);
  else {
    const run = Math.min(2.1, short * 0.24);
    const rise = run * 0.34;
    ringRoof(k, W + 0.4, D + 0.4, run, rise, top + 0.03);
    k.box(W + 0.4, 0.06, D + 0.4, P.white, 0, top - 0.02, 0);
    const tw = W + 0.4 - run * 2;
    const td = D + 0.4 - run * 2;
    const y = top + 0.05;
    k.deck(tw, td, y, 0, 0, P.woodLight);
    const pw = Math.min(5, tw * 0.5);
    const pd = Math.min(2.4, td * 0.45);
    k.box(pw + 0.24, 0.1, pd + 0.24, P.white, 0, y, -td * 0.12);
    k.box(pw, 0.02, pd, P.water, 0, y + 0.1, -td * 0.12);
    const n = Math.max(2, Math.floor(tw / 1.1));
    for (let i = 0; i < n; i++) {
      const x = -tw / 2 + (tw * (i + 0.5)) / n;
      if (i % 3 === 1) k.parasol(x, td / 2 - 0.45, y + 0.02, [P.roofSun, P.roofTeal, '#ff7f6b'][i % 3 === 1 ? Math.floor(i / 3) % 3 : 0], 0.42, 0.6);
      else k.lounger(x, td / 2 - 0.45, y + 0.02);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.plant(sx * (tw / 2 - 0.25), sz * (td / 2 - 0.2), y, sx * sz > 0 ? '#ff5fa2' : '#ffd23d');
  }
  if (w >= 6) {
    const gx = Math.max(-W / 2 + 1.1, Math.min(W / 2 - 1.1, dx));
    k.walls(1.9, top - FOOT + 0.12, 0.3, '#fff4e2', gx, FOOT, front - 0.1);
    k.gable(2.1, 0.9, 0.62, P.roof, gx, top + 0.12, front - 0.25, true);
    for (let f = 1; f < s.floors; f++) k.window(gx, FOOT + lobby + (f - 1) * STOREY + STOREY * 0.5, front + 0.05, 'front', 0.6, 0.34, P.roofTeal);
  }
  // Pilasters break up a long front.
  for (let x = 3; x < w - 1; x += 3) if (Math.abs(x - 0.5 - door) > 1.4) k.box(0.12, top - FOOT, 0.06, P.white, -W / 2 + x, FOOT, front + 0.02);
  k.palm(-W / 2 - 0.05, front + 0.05, 1.1, 0.25);
  k.palm(W / 2 + 0.05, front + 0.05, 1.0, -0.25);
  return k.g;
}

// ---------- the table ----------

type RoomBuilder = (floors: number, elevator: boolean) => THREE.Group;

/** Room buildings take their floors (they grow upwards); the rest are fixed. */
export const ROOM_MODELS: Partial<Record<BuildingKind, RoomBuilder>> = {
  basicRooms,
  standardRooms,
  gardenBungalows,
  suites,
  waterVillas,
};

export const KIT_MODELS: Partial<Record<BuildingKind, (level: number) => THREE.Group>> = {
  snackBar,
  buffet,
  italianRestaurant: () => restaurant('italian'),
  seafoodRestaurant: () => restaurant('seafood'),
  asianRestaurant: () => restaurant('asian'),
  fineDining,
  beachBar,
  giftShop,
  pool,
  gym,
  spa,
  boutique,
  diveShop,
  kidsClub,
  nightclub,
  movieTheater,
  frontDesk,
  researchOffice,
  conferenceHall,
  helipad,
  marina,
  trailHut,
  yogaDeck,
  kayakRental,
  excursionPier,
  welcomeCenter,
  lifeguardTower,
  changingRooms,
  lockers,
  towelRental,
  beachFoodPost,
  beachClub,
};

export type { Face };
