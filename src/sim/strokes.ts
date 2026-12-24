import type { Pt } from './geometry';

/** Tidying what a finger or mouse draws before it becomes a path. */

/** How far a stroke may wander off the straight line and still count as meant to be straight. */
const STRAIGHT = 0.3;

/**
 * Smooth a freehand stroke: nearly straight ones become exactly straight, others lose their
 * jitter while keeping their ends and their curves.
 */
export function tidyStroke(raw: Pt[]): Pt[] {
  const pts = raw.filter((p, i) => i === 0 || Math.hypot(p.x - raw[i - 1].x, p.y - raw[i - 1].y) > 0.02);
  if (pts.length < 3) return pts;
  const a = pts[0];
  const b = pts[pts.length - 1];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const off = (p: Pt) => (len < 1e-6 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len);
  if (len > 0.5 && pts.every((p) => off(p) < STRAIGHT) && travelled(pts) < len * 1.25) return [a, b];
  let line = resample(pts, 0.3);
  for (let pass = 0; pass < 4; pass++)
    line = line.map((p, i) => (i === 0 || i === line.length - 1 ? p : { x: (line[i - 1].x + 2 * p.x + line[i + 1].x) / 4, y: (line[i - 1].y + 2 * p.y + line[i + 1].y) / 4 }));
  return line;
}

export function travelled(pts: Pt[]): number {
  let n = 0;
  for (let i = 1; i < pts.length; i++) n += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return n;
}

/** Points at even steps along a line, both ends kept. */
export function resample(pts: Pt[], step: number): Pt[] {
  const total = travelled(pts);
  const n = Math.max(1, Math.round(total / step));
  const out: Pt[] = [pts[0]];
  let seg = 1;
  let done = 0;
  for (let k = 1; k < n; k++) {
    const want = (total * k) / n;
    while (seg < pts.length - 1 && done + Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].y - pts[seg - 1].y) < want) {
      done += Math.hypot(pts[seg].x - pts[seg - 1].x, pts[seg].y - pts[seg - 1].y);
      seg++;
    }
    const a = pts[seg - 1];
    const b = pts[seg];
    const t = (want - done) / (Math.hypot(b.x - a.x, b.y - a.y) || 1);
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  out.push(pts[pts.length - 1]);
  return out;
}
