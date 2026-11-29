import { describe, expect, it } from 'vitest';
import { islandLayout } from '../src/sim/islands';
import { CELL_COST, FLOOR_TILE, SHELL_TILE, paint, summarise, type Interior } from '../src/sim/mainBuilding';
import { AUTO_ASSIGN_GUESTS, SECONDS_PER_GAME_HOUR, Sim, TICK } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { oneFerry } from './flow';

function runHours(sim: Sim, hours: number): void {
  const ticks = Math.round((hours * SECONDS_PER_GAME_HOUR) / TICK);
  for (let i = 0; i < ticks; i++) sim.step();
}

/** A 16-tile prototype island with a spine from the dock and a 5×4 Main Building beside it. */
function withMain(money = 200000) {
  const w = new World(16, money);
  const d = w.dock;
  for (let y = d.y - 1; y >= 0; y--) w.placePath(d.x, y);
  const r = w.placeMain(d.x + 1, 2, d.x + 5, 5);
  expect(r.ok).toBe(true);
  return { w, main: r.building! };
}

/** Cells of a w-wide grid, by (x, y). */
const at = (w: number, pts: Array<[number, number]>) => pts.map(([x, y]) => y * w + x);

/** A full plan: reception, restrooms and a buffet downstairs, four rooms upstairs. */
function fullPlan(main: { size?: { w: number; h: number }; interior?: Interior }): Interior {
  const { w, h } = main.size!;
  let p = main.interior!;
  p = paint(p, w, h, 0, at(w, [[1, 0], [2, 0]]), 'desk');
  p = paint(p, w, h, 0, at(w, [[3, 0]]), 'wc');
  p = paint(p, w, h, 0, at(w, [[0, 1], [1, 1], [0, 2], [1, 2]]), 'table');
  p = paint(p, w, h, 0, at(w, [[3, 1]]), 'food');
  p = paint(p, w, h, 0, at(w, [[3, 2]]), 'drink');
  p = paint(p, w, h, 0, at(w, [[4, 2]]), 'dessert');
  p = paint(p, w, h, 1, at(w, [[1, 0], [2, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1]]), 'room');
  return p;
}

describe('the Main Building (Pass 8)', () => {
  it('is drawn as walls on flat land you own, beside a path, on the bigger islands only', () => {
    const small = World.onIsland(islandLayout('coconutKey'), 50000);
    expect(small.mainBuildingAllowed).toBe(false);
    const { w } = withMain();
    expect(w.placeMain(1, 9, 3, 11).ok).toBe(false); // one per resort
    const fresh = new World(16, 200000);
    const d = fresh.dock;
    for (let y = d.y - 1; y >= 0; y--) fresh.placePath(d.x, y);
    expect(fresh.canPlaceMain(d.x + 1, 2, d.x + 2, 5)).toEqual({ ok: false, reason: 'At least 3×3 tiles' });
    expect(fresh.canPlaceMain(d.x + 2, 2, d.x + 5, 5)).toEqual({ ok: false, reason: 'Must touch a path' });
    const ok = fresh.canPlaceMain(d.x + 1, 2, d.x + 4, 4);
    expect(ok.ok).toBe(true);
    expect(ok.cost).toBe(4 * 3 * SHELL_TILE);
    const before = fresh.money;
    fresh.placeMain(d.x + 1, 2, d.x + 4, 4);
    expect(fresh.money).toBe(before - 12 * SHELL_TILE);
    expect(fresh.buildingAt(d.x + 3, 3)?.kind).toBe('mainBuilding');
  });

  it('turns its floor plan into wings: rooms, a reception, a buffet and restrooms', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    const money = w.money;
    const plan = fullPlan(main);
    const r = sim.editInterior(main.id, plan);
    expect(r.ok).toBe(true);
    const s = summarise(plan);
    expect(s).toMatchObject({ rooms: 4, floors: 2, reception: true, wc: 1, seats: 16, variety: 2 });
    const kinds = w.wingsOf(main.id).map((b) => b.kind).sort();
    expect(kinds).toEqual(['buffetHall', 'hotelRooms', 'lobbyDesk', 'restrooms']);
    const rooms = w.wingsOf(main.id).find((b) => b.kind === 'hotelRooms')!;
    expect(sim.capacity(rooms)).toBe(4);
    expect(sim.hasFrontDesk).toBe(true);
    const buffet = w.wingsOf(main.id).find((b) => b.kind === 'buffetHall')!;
    expect(sim.venueDef(buffet)!.capacity).toBe(16);
    // Paid: the fit-out plus a second storey of walls.
    const cells = 2 * CELL_COST.desk + CELL_COST.wc + 4 * CELL_COST.table + CELL_COST.food + CELL_COST.drink + CELL_COST.dessert + 8 * CELL_COST.room;
    expect(money - w.money).toBe(cells + 5 * 4 * FLOOR_TILE);
    expect(main.floors).toBe(2);
    // Wings have no tiles of their own: the map still shows the Main Building.
    expect(w.buildingAt(main.x + 1, main.y + 1)?.id).toBe(main.id);
  });

  it('gives half back for what you take out, and won’t take rooms guests are in', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.editInterior(main.id, fullPlan(main));
    const rooms = w.wingsOf(main.id).find((b) => b.kind === 'hotelRooms')!;
    const before = w.money;
    const { w: mw, h: mh } = main.size!;
    const fewer = paint(main.interior!, mw, mh, 1, at(mw, [[0, 1], [1, 1]]), '');
    expect(sim.editInterior(main.id, fewer).ok).toBe(true);
    expect(w.money - before).toBe(CELL_COST.room); // two tiles, half back
    expect(sim.capacity(rooms)).toBe(3);
    // Fill the rooms, then try to take one away.
    oneFerry(sim, 3);
    sim.autoCheckIn = true;
    runHours(sim, 2);
    expect(sim.occupancy(rooms.id)).toBe(3);
    const less = paint(main.interior!, mw, mh, 1, at(mw, [[1, 0], [2, 0]]), '');
    expect(sim.editInterior(main.id, less)).toEqual({ ok: false, reason: 'Guests are staying in those rooms' });
  });

  it('guests book its rooms, eat at its buffet and use its restrooms', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.editInterior(main.id, fullPlan(main));
    const buffet = w.wingsOf(main.id).find((b) => b.kind === 'buffetHall')!;
    const rooms = w.wingsOf(main.id).find((b) => b.kind === 'hotelRooms')!;
    sim.autoCheckIn = true;
    let ate = 0;
    sim.on((e) => e.type === 'purchase' && e.buildingId === buffet.id && ate++);
    runHours(sim, 10);
    expect(sim.occupancy(rooms.id)).toBeGreaterThan(0);
    expect(ate).toBeGreaterThan(0);
  });

  it('saves and reloads with its walls, plan and wings', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.editInterior(main.id, fullPlan(main));
    const back = World.fromSnapshot(JSON.parse(JSON.stringify(w.snapshot())));
    const m2 = back.buildings.find((b) => b.kind === 'mainBuilding')!;
    expect(m2.size).toEqual(main.size);
    expect(summarise(m2.interior!).rooms).toBe(4);
    expect(back.wingsOf(m2.id)).toHaveLength(4);
    expect(back.buildingAt(main.x + 2, main.y + 2)?.id).toBe(m2.id);
    // Bulldozing it takes the wings too.
    expect(back.removeBuilding(m2.id).ok).toBe(true);
    expect(back.buildings.some((b) => b.parentId === m2.id)).toBe(false);
  });
});

describe('automation (Pass 8)', () => {
  it('auto-assign unlocks at 20 guests on the island, auto-hire with more than 10 rooms', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.progression = true;
    expect(sim.autoAssignUnlocked).toBe(false);
    expect(sim.setAutoAssign(true)).toBe(false);
    sim.peakGuests = AUTO_ASSIGN_GUESTS;
    expect(sim.setAutoAssign(true)).toBe(true);
    expect(sim.autoCheckIn).toBe(true);
    expect(sim.autoMaintenanceUnlocked).toBe(false);
    const { w: mw, h: mh } = main.size!;
    let p = main.interior!;
    const all = Array.from({ length: mw * mh }, (_, i) => i);
    p = paint(p, mw, mh, 1, all, 'room');
    p = paint(p, mw, mh, 2, all, 'room');
    expect(sim.editInterior(main.id, p).ok).toBe(true);
    expect(sim.totalRooms).toBeGreaterThan(10);
    expect(sim.setAutoMaintenance(true)).toBe(true);
    sim.staff = []; // nobody looking after the buildings: the team is short
    const staff = sim.staff.length;
    sim.pauseAtNight = true;
    for (let i = 0; !sim.night && i < 400000; i++) sim.step();
    // Short-handed: someone was hired.
    expect(sim.staff.length).toBeGreaterThan(staff);
    const back = new Sim(World.fromSnapshot(w.snapshot()));
    back.restore(JSON.parse(JSON.stringify(sim.snapshot())));
    expect(back.autoCheckIn).toBe(true);
    expect(back.autoMaintenance).toBe(true);
  });
});
