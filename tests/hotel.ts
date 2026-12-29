import { addFloor, doorColumn, drawRoom, emptyInterior, furnish, moveStairs, type Interior, type Use } from '../src/sim/mainBuilding';

/** A Main Building any player could draw, room by room; shared by the mission tests. */

export const W = 14;
export const H = 10;

type Step = { f: number; r: [number, number, number, number]; use: Use; cls?: number };

/** The order a player would build in: desk, bedrooms, buffet, more bedrooms, a restaurant, then up. */
export function plan(): Step[] {
  const d = doorColumn(emptyInterior(W, H), W);
  const bed = (f: number, x: number, y0: number, y1: number): Step => ({ f, r: [x, y0, x + 2, y1], use: 'bedroom' });
  const out: Step[] = [
    { f: 0, r: [Math.max(6, d - 1), 6, d + 1, 7], use: 'reception' },
    bed(0, 0, 0, 2),
    bed(0, 3, 0, 2),
    bed(0, 6, 0, 2),
    bed(0, 9, 0, 2),
    { f: 0, r: [1, 6, 4, 9], use: 'buffet' },
    { f: 1, r: [0, 0, 2, 3], use: 'bedroom' },
    bed(1, 3, 0, 3),
    { f: 0, r: [10, 6, 13, 9], use: 'italian' },
  ];
  for (let f = 1; f < 5; f++) {
    for (const x of [0, 3, 6, 9]) if (f > 1 || x > 3) out.push(bed(f, x, 0, 3));
    for (const x of [1, 4, 7, 10]) out.push(bed(f, x, 6, 9));
    if (f === 2) out.push({ f: 0, r: [12, 0, 13, 3], use: 'bar' });
  }
  // Every third bedroom is a grander one, for the guests who can pay.
  out.filter((s) => s.use === 'bedroom').forEach((s, i) => i % 3 === 2 && (s.cls = 3));
  return out;
}

/** Draw and furnish one step of the plan on top of what stands. */
export function draw(int: Interior, { f, r, use, cls = 2 }: Step, has: (t: string) => boolean): Interior {
  let p = int;
  while (p.floors.length <= f) p = addFloor(p, W, H, false);
  return furnish(drawRoom(p, W, H, f, ...r, use), W, H, f, r[1] * W + r[0], has, cls);
}

/** Stairs at the side of the hallway, out of the way. */
export function empty(): Interior {
  const p = emptyInterior(W, H);
  const stairs = moveStairs(p, W, H, 5 * W);
  return stairs.ok ? stairs.int : p;
}
