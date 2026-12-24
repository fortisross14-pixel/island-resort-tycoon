import { LINK_DIRS, type Tile, type World } from './world';

/** Distance value for tiles that cannot reach the goal. */
export const UNREACHABLE = 0x7fff;

/**
 * Walking distances over the footpath network (GDD tech: "a path graph, paths as
 * edges, cached distances from each room").
 *
 * For each goal (a building's access tiles, the dock, or one tile) we BFS outwards
 * once and cache the distance field (in tiles walked). A route is then just "step to the
 * neighbour on the shortest way", which is cheap enough for hundreds of guests.
 * The cache is dropped whenever the map changes.
 */
export class PathGraph {
  private fields = new Map<string, Float32Array>();

  constructor(private world: World) {
    world.onChange(() => this.fields.clear());
  }

  invalidate(): void {
    this.fields.clear();
  }

  /** Distance field towards a set of goal tiles, keyed so it can be cached. */
  field(key: string, goals: Tile[]): Float32Array {
    let f = this.fields.get(key);
    if (f) return f;
    const w = this.world;
    const n = w.size;
    f = new Float32Array(n * n).fill(UNREACHABLE);
    const queue: number[] = [];
    for (const g of goals) {
      if (!w.isPath(g.x, g.y)) continue;
      const i = g.y * n + g.x;
      if (f[i] === 0) continue;
      f[i] = 0;
      queue.push(i);
    }
    // Pieces differ little in length, so revisiting the few nodes a shorter way turns up for is cheap.
    for (let head = 0; head < queue.length; head++) {
      const i = queue[head];
      const x = i % n;
      const y = (i - x) / n;
      const bits = w.linkBits(x, y);
      for (let k = 0; k < 8; k++) {
        if (!(bits & (1 << k))) continue;
        const nx = x + LINK_DIRS[k][0];
        const ny = y + LINK_DIRS[k][1];
        if (!w.isPath(nx, ny)) continue;
        const j = ny * n + nx;
        const d = f[i] + this.step(x, y, nx, ny);
        if (f[j] <= d + 1e-3) continue;
        f[j] = d;
        queue.push(j);
      }
    }
    this.fields.set(key, f);
    return f;
  }

  private step(ax: number, ay: number, bx: number, by: number): number {
    const a = this.world.nodePos({ x: ax, y: ay });
    const b = this.world.nodePos({ x: bx, y: by });
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  distance(key: string, goals: Tile[], from: Tile): number {
    if (!this.world.inBounds(from.x, from.y)) return UNREACHABLE;
    return this.field(key, goals)[from.y * this.world.size + from.x];
  }

  /**
   * Tiles to walk from `from` (exclusive) to the nearest goal (inclusive).
   * Empty if already there; null if the goal can't be reached.
   */
  route(key: string, goals: Tile[], from: Tile): Tile[] | null {
    const w = this.world;
    const n = w.size;
    const f = this.field(key, goals);
    if (!w.inBounds(from.x, from.y)) return null;
    if (f[from.y * n + from.x] === UNREACHABLE) return null;
    const out: Tile[] = [];
    let { x, y } = from;
    while (f[y * n + x] > 0 && out.length < n * n) {
      let best: Tile | null = null;
      let cost = Infinity;
      const bits = w.linkBits(x, y);
      for (let k = 0; k < 8; k++) {
        if (!(bits & (1 << k))) continue;
        const nx = x + LINK_DIRS[k][0];
        const ny = y + LINK_DIRS[k][1];
        if (!w.isPath(nx, ny) || f[ny * n + nx] >= f[y * n + x]) continue;
        const c = f[ny * n + nx] + this.step(x, y, nx, ny);
        if (c < cost - 1e-2) {
          cost = c;
          best = { x: nx, y: ny };
        }
      }
      if (!best) return null;
      out.push(best);
      ({ x, y } = best);
    }
    return out;
  }
}
