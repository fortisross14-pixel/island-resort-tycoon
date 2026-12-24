/**
 * Plane geometry for gridless building: rectangles that can stand at any point and angle.
 *
 * Coordinates are tile units; a tile (x, y) covers x…x+1 and y…y+1. An angle `a` is the model's
 * turn about the vertical axis in the renderer's sense, so a building's front (its local +y
 * side) faces (sin a, cos a).
 */

export interface Pt {
  x: number;
  y: number;
}

/** A rectangle by its centre, size and angle. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  a: number;
}

/** A point given in a rectangle's own frame, on the map. */
export function toMap(r: Pt & { a: number }, lx: number, ly: number): Pt {
  const c = Math.cos(r.a);
  const s = Math.sin(r.a);
  return { x: r.x + lx * c + ly * s, y: r.y - lx * s + ly * c };
}

/** A map point in a rectangle's own frame. */
export function toLocal(r: Pt & { a: number }, px: number, py: number): Pt {
  const c = Math.cos(r.a);
  const s = Math.sin(r.a);
  const dx = px - r.x;
  const dy = py - r.y;
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

export function corners(r: Rect): Pt[] {
  const w = r.w / 2;
  const h = r.h / 2;
  return [toMap(r, -w, -h), toMap(r, w, -h), toMap(r, w, h), toMap(r, -w, h)];
}

export function inRect(r: Rect, px: number, py: number, margin = 0): boolean {
  const l = toLocal(r, px, py);
  return Math.abs(l.x) <= r.w / 2 + margin && Math.abs(l.y) <= r.h / 2 + margin;
}

/** The point of a rectangle nearest to (px, py). */
export function nearestOnRect(r: Rect, px: number, py: number): Pt {
  const l = toLocal(r, px, py);
  const lx = Math.max(-r.w / 2, Math.min(r.w / 2, l.x));
  const ly = Math.max(-r.h / 2, Math.min(r.h / 2, l.y));
  return toMap(r, lx, ly);
}

/** Distance from a point to a rectangle (0 inside it). */
export function rectDistance(r: Rect, px: number, py: number): number {
  const l = toLocal(r, px, py);
  return Math.hypot(Math.max(0, Math.abs(l.x) - r.w / 2), Math.max(0, Math.abs(l.y) - r.h / 2));
}

/** Do two rectangles overlap by more than `slack`? Buildings standing wall to wall don't. */
export function overlaps(a: Rect, b: Rect, slack = 0.03): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) > (Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) / 2) return false;
  const ca = corners(a);
  const cb = corners(b);
  for (const r of [a, b])
    for (const t of [r.a, r.a + Math.PI / 2]) {
      const ax = Math.cos(t);
      const ay = -Math.sin(t);
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const p of ca) {
        const d = p.x * ax + p.y * ay;
        a0 = Math.min(a0, d);
        a1 = Math.max(a1, d);
      }
      for (const p of cb) {
        const d = p.x * ax + p.y * ay;
        b0 = Math.min(b0, d);
        b1 = Math.max(b1, d);
      }
      if (a1 <= b0 + slack || b1 <= a0 + slack) return false;
    }
  return true;
}

/** The point of segment a–b nearest to p, and how far along it lies (0–1). */
export function nearestOnSegment(ax: number, ay: number, bx: number, by: number, px: number, py: number): Pt & { t: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return { x: ax + dx * t, y: ay + dy * t, t };
}

/** Distance between a rectangle and a segment (0 when they touch). */
export function segmentDistance(r: Rect, ax: number, ay: number, bx: number, by: number): number {
  // Path pieces are short, so sampling along them is accurate enough.
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 0.2));
  let best = Infinity;
  for (let i = 0; i <= n; i++) best = Math.min(best, rectDistance(r, ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n));
  return best;
}

/** Tiles whose centre lies in the rectangle; the nearest tile if it is too small to hold one. */
export function rasterRect(r: Rect): Pt[] {
  const cs = corners(r);
  const x0 = Math.floor(Math.min(...cs.map((c) => c.x)));
  const x1 = Math.ceil(Math.max(...cs.map((c) => c.x)));
  const y0 = Math.floor(Math.min(...cs.map((c) => c.y)));
  const y1 = Math.ceil(Math.max(...cs.map((c) => c.y)));
  const out: Pt[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (inRect(r, x + 0.5, y + 0.5, 1e-6)) out.push({ x, y });
  return out.length ? out : [{ x: Math.floor(r.x), y: Math.floor(r.y) }];
}

/** Every tile the rectangle reaches into, ignoring slivers under 0.1 wide. */
export function touchedTiles(r: Rect): Pt[] {
  const seen = new Map<string, Pt>();
  const w = Math.max(0.1, r.w / 2 - 0.1);
  const h = Math.max(0.1, r.h / 2 - 0.1);
  const nx = Math.ceil((w * 2) / 0.4);
  const ny = Math.ceil((h * 2) / 0.4);
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= ny; j++) {
      const p = toMap(r, -w + (2 * w * i) / nx, -h + (2 * h * j) / ny);
      const t = { x: Math.floor(p.x), y: Math.floor(p.y) };
      seen.set(`${t.x},${t.y}`, t);
    }
  return [...seen.values()];
}

/** Wrap an angle to -π…π. */
export function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
