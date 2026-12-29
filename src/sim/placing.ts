import { BUILDINGS, type BuildingKind } from './buildings';
import { toLocal, toMap, wrapAngle, type Pt } from './geometry';
import { PATH_HALF, type Building, type Result, type World } from './world';

/**
 * Helping hands for gridless building: the ghost turns its front to the nearest footpath, stands
 * neatly beside it, lines up with its neighbours, and slides to the nearest spot that works.
 */

export interface Placement extends Pt {
  a: number;
  check: Result;
}

export interface PlaceOptions {
  /** Extra turn the player asked for, on top of the way it would face (radians). */
  turn: number;
  /** Off: exactly under the pointer, turned by `turn` alone. */
  snap: boolean;
  moving?: Building;
  /** The room design going up, if it's one. */
  design?: number;
}

/** Gap between a path's edge and a wall. */
const KERB = 0.1;
/** Snap walls together within this much. */
const FLUSH = 0.4;

export function suggest(w: World, kind: BuildingKind, px: number, py: number, o: PlaceOptions): Placement {
  const test = (p: Pt & { a: number }): Placement => ({ ...p, check: w.canPlaceFree(kind, p.x, p.y, p.a, o.moving, o.design) });
  if (!o.snap) return test({ x: px, y: py, a: o.turn });
  const def = o.moving?.plot ?? BUILDINGS[kind];
  const decor = BUILDINGS[kind].family === 'decor';
  const depth = (Math.abs(def.w * Math.sin(o.turn)) + Math.abs(def.h * Math.cos(o.turn))) / 2;
  const stand = depth + PATH_HALF + KERB;
  const path = w.nearestPath(px, py, stand + (decor ? 0.9 : 1.8));
  const first = path ? beside(px, py, path, stand, o.turn, decor) : { x: px, y: py, a: o.turn };
  const lined = decor ? first : align(w, kind, first, o.moving);
  const best = test(lined);
  if (best.check.ok || !worthSearching(best.check.reason)) return best;
  if (lined !== first) {
    const plain = test(first);
    if (plain.check.ok) return plain;
  }
  // Slide outwards until something fits.
  for (let r = 0.25; r <= 1.5; r += 0.25)
    for (let i = 0; i < 12; i++) {
      const t = (i / 12) * Math.PI * 2;
      const q = test({ x: first.x + Math.cos(t) * r, y: first.y + Math.sin(t) * r, a: first.a });
      if (q.check.ok) return q;
    }
  return best;
}

const worthSearching = (why: string) => /^(Blocked|Must|Goes on|Not on|That’s water|Too steep)/.test(why);

/** Beside a path, front towards it. */
function beside(px: number, py: number, path: Pt & { angle: number }, stand: number, turn: number, loose: boolean): Pt & { a: number } {
  let nx = path.x - px;
  let ny = path.y - py;
  const d = Math.hypot(nx, ny);
  const tx = Math.cos(path.angle);
  const ty = Math.sin(path.angle);
  const along = d > 1e-6 ? Math.abs(nx * tx + ny * ty) / d : 1;
  if (d > 0.05 && along > 0.35) {
    // Past the end of a path: face its tip.
    nx /= d;
    ny /= d;
  } else {
    const side = d < 0.05 || ny * tx - nx * ty >= 0 ? 1 : -1;
    nx = -ty * side;
    ny = tx * side;
  }
  const a = wrapAngle(Math.atan2(nx, ny) + turn);
  if (loose && d > stand) return { x: px, y: py, a };
  return { x: path.x - nx * stand, y: path.y - ny * stand, a };
}

/** Close a small gap to a neighbour that faces the same way, so rows look built, not dropped. */
function align(w: World, kind: BuildingKind, p: Pt & { a: number }, moving?: Building): Pt & { a: number } {
  const size = moving?.plot ?? BUILDINGS[kind];
  let dx = 0;
  let dy = 0;
  let best = FLUSH;
  for (const b of w.buildings) {
    if (b === moving || b.parentId !== undefined || BUILDINGS[b.kind].family === 'decor') continue;
    const r = w.rectOf(b);
    if (Math.hypot(r.x - p.x, r.y - p.y) > (r.w + r.h + size.w + size.h) / 2 + 1) continue;
    if (Math.abs(wrapAngle(r.a - p.a)) > 0.12) continue;
    const l = toLocal(p, r.x, r.y);
    if (Math.abs(l.y) > (r.h + size.h) / 2) continue;
    const gap = Math.abs(l.x) - (r.w + size.w) / 2;
    if (Math.abs(gap) < best) {
      best = Math.abs(gap);
      dx = gap * Math.sign(l.x);
      const front = l.y + r.h / 2 - size.h / 2;
      dy = Math.abs(front) < 0.25 ? front : 0;
    }
  }
  if (!dx && !dy) return p;
  return { ...toMap(p, dx, dy), a: p.a };
}
