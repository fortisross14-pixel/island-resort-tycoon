import { describe, expect, it } from 'vitest';
import { islandLayout } from '../src/sim/islands';
import {
  BUFFET_TILE,
  FLOOR_TILE,
  PIECES,
  SHELL_TILE,
  addPiece,
  paintBuffet,
  pieceAt,
  placeProblem,
  removePiece,
  summarise,
  type Interior,
  type Piece,
} from '../src/sim/mainBuilding';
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

const W = 5;
const H = 4;
const cell = (x: number, y: number) => y * W + x;
const piece = (kind: Piece['kind'], floor: number, x: number, y: number, rot: 0 | 1 = 0): Piece => ({ kind, floor, x, y, rot });

/**
 * Guest Services across the back, a buffet at the front (four tables, three kinds of station);
 * upstairs, two hotel rooms and restrooms.
 */
function fullPlan(): Interior {
  let p: Interior = { buffet: [], pieces: [] };
  p = addPiece(p, piece('service', 0, 1, 0));
  p = paintBuffet(p, W, H, [cell(0, 2), cell(1, 2), cell(3, 2), cell(4, 2), cell(0, 3), cell(1, 3), cell(3, 3), cell(4, 3)], true);
  for (const [x, y] of [
    [0, 2],
    [1, 2],
    [0, 3],
    [1, 3],
  ])
    p = addPiece(p, piece('table', 0, x, y));
  p = addPiece(p, piece('food', 0, 3, 2));
  p = addPiece(p, piece('drink', 0, 4, 2));
  p = addPiece(p, piece('dessert', 0, 3, 3));
  p = addPiece(p, piece('room', 1, 1, 0));
  p = addPiece(p, piece('room', 1, 2, 2));
  p = addPiece(p, piece('wc', 1, 0, 2));
  return p;
}

describe('the Main Building (Pass 8)', () => {
  it('is drawn as walls on flat land you own, beside a path, on the bigger islands only', () => {
    const small = World.onIsland(islandLayout('coconutKey'), 50000);
    expect(small.mainBuildingAllowed).toBe(false);
    const { w } = withMain();
    expect(w.placeMain(1, 9, 4, 12).ok).toBe(false); // one per resort
    const fresh = new World(16, 200000);
    const d = fresh.dock;
    for (let y = d.y - 1; y >= 0; y--) fresh.placePath(d.x, y);
    expect(fresh.canPlaceMain(d.x + 1, 2, d.x + 3, 5)).toEqual({ ok: false, reason: 'At least 4×4 tiles' });
    expect(fresh.canPlaceMain(d.x + 2, 2, d.x + 6, 5)).toEqual({ ok: false, reason: 'Must touch a path' });
    const ok = fresh.canPlaceMain(d.x + 1, 2, d.x + 4, 5);
    expect(ok.ok).toBe(true);
    expect(ok.cost).toBe(16 * SHELL_TILE);
    fresh.placeMain(d.x + 1, 2, d.x + 4, 5);
    expect(fresh.buildingAt(d.x + 3, 3)?.kind).toBe('mainBuilding');
  });

  it('places modules and furniture by their rules', () => {
    let p: Interior = { buffet: [], pieces: [] };
    // The door (front middle) and the stairs (back-left) stay clear.
    expect(placeProblem(W, H, p, piece('room', 0, 0, 0))).toBe('Keep the door and the stairs clear');
    expect(placeProblem(W, H, p, piece('room', 0, 3, 0))).toBe('Doesn’t fit inside the walls');
    expect(placeProblem(W, H, p, piece('room', 0, 3, 0, 1))).toBeNull(); // turned, it fits
    expect(placeProblem(W, H, p, piece('table', 0, 1, 2))).toBe('Furniture goes on the buffet floor');
    p = paintBuffet(p, W, H, [cell(1, 2)], true);
    expect(placeProblem(W, H, p, piece('table', 0, 1, 2))).toBeNull();
    expect(placeProblem(W, H, p, piece('wc', 0, 0, 2))).toBe('Not on the buffet floor');
    expect(placeProblem(W, H, p, piece('service', 1, 1, 0))).toBe('Guest Servicess go on the ground floor');
    expect(placeProblem(W, H, p, piece('room', 2, 1, 0))).toBe('Furnish the floor below first');
    p = addPiece(p, piece('table', 0, 1, 2));
    expect(placeProblem(W, H, p, piece('food', 0, 1, 2))).toBe('Something is already there');
    // Floor under furniture can't be taken up until the furniture goes.
    expect(paintBuffet(p, W, H, [cell(1, 2)], false).buffet).toContain(cell(1, 2));
    const t = pieceAt(p, W, 0, cell(1, 2))!;
    p = removePiece(p, t);
    expect(paintBuffet(p, W, H, [cell(1, 2)], false).buffet).toEqual([]);
  });

  it('turns its plan into wings: rooms, Guest Services, a buffet and restrooms', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    const money = w.money;
    const plan = fullPlan();
    const r = sim.editInterior(main.id, plan);
    expect(r.ok).toBe(true);
    const s = summarise(plan);
    expect(s).toMatchObject({ rooms: 2, floors: 2, reception: true, wc: 1, seats: 16, food: 1, drink: 1, dessert: 1 });
    expect(s.quality).toBeGreaterThan(3);
    const kinds = w.wingsOf(main.id).map((b) => b.kind).sort();
    expect(kinds).toEqual(['buffetHall', 'hotelRooms', 'lobbyDesk', 'restrooms']);
    const rooms = w.wingsOf(main.id).find((b) => b.kind === 'hotelRooms')!;
    expect(sim.capacity(rooms)).toBe(2);
    expect(sim.hasFrontDesk).toBe(true);
    const buffet = w.wingsOf(main.id).find((b) => b.kind === 'buffetHall')!;
    expect(sim.venueDef(buffet)!.capacity).toBe(16);
    const pieces = plan.pieces.reduce((n, p) => n + PIECES[p.kind].cost, 0);
    expect(money - w.money).toBe(pieces + 8 * BUFFET_TILE + 5 * 4 * FLOOR_TILE);
    expect(main.floors).toBe(2);
    expect(w.buildingAt(main.x + 1, main.y + 1)?.id).toBe(main.id);
  });

  it('a bigger, more varied buffet is a better one', () => {
    let p: Interior = { buffet: [], pieces: [] };
    p = paintBuffet(p, W, H, [cell(1, 2), cell(3, 2), cell(4, 2), cell(3, 3), cell(4, 3)], true);
    p = addPiece(addPiece(p, piece('table', 0, 1, 2)), piece('food', 0, 3, 2));
    const one = summarise(p).quality;
    const more = addPiece(addPiece(p, piece('drink', 0, 4, 2)), piece('dessert', 0, 3, 3));
    expect(summarise(more).quality).toBeGreaterThan(one + 1.5);
    expect(summarise(addPiece(more, piece('food', 0, 4, 3))).quality).toBeGreaterThan(summarise(more).quality);
  });

  it('gives half back for what you take out, and won’t take rooms guests are in', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.editInterior(main.id, fullPlan());
    const rooms = w.wingsOf(main.id).find((b) => b.kind === 'hotelRooms')!;
    oneFerry(sim, 2);
    sim.autoCheckIn = true;
    runHours(sim, 2);
    expect(sim.occupancy(rooms.id)).toBe(2);
    const room = pieceAt(main.interior!, W, 1, cell(1, 0))!;
    expect(sim.editInterior(main.id, removePiece(main.interior!, room))).toEqual({ ok: false, reason: 'Guests are staying in those rooms' });
    const before = w.money;
    const wc = pieceAt(main.interior!, W, 1, cell(0, 2))!;
    expect(sim.editInterior(main.id, removePiece(main.interior!, wc)).ok).toBe(true);
    expect(w.money - before).toBe(PIECES.wc.cost / 2);
  });

  it('guests book its rooms and eat at its buffet', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.editInterior(main.id, fullPlan());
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
    sim.editInterior(main.id, fullPlan());
    const back = World.fromSnapshot(JSON.parse(JSON.stringify(w.snapshot())));
    const m2 = back.buildings.find((b) => b.kind === 'mainBuilding')!;
    expect(m2.size).toEqual(main.size);
    expect(summarise(m2.interior!).rooms).toBe(2);
    expect(back.wingsOf(m2.id)).toHaveLength(4);
    expect(back.buildingAt(main.x + 2, main.y + 2)?.id).toBe(m2.id);
    expect(back.removeBuilding(m2.id).ok).toBe(true);
    expect(back.buildings.some((b) => b.parentId === m2.id)).toBe(false);
  });
});

describe('automation (Pass 8)', () => {
  it('auto-assign unlocks at 20 guests on the island, auto-hire with more than 10 rooms', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.progression = true;
    expect(sim.setAutoAssign(true)).toBe(false);
    sim.peakGuests = AUTO_ASSIGN_GUESTS;
    expect(sim.setAutoAssign(true)).toBe(true);
    expect(sim.autoCheckIn).toBe(true);
    expect(sim.autoMaintenanceUnlocked).toBe(false);
    // Three floors of two rooms, and three blocks of Basic Rooms: twelve rooms.
    let p: Interior = { buffet: [], pieces: [] };
    p = addPiece(p, piece('service', 0, 1, 0));
    for (const f of [1, 2, 3]) {
      p = addPiece(p, piece('room', f, 1, 0));
      p = addPiece(p, piece('room', f, 2, 2));
    }
    expect(sim.editInterior(main.id, p).ok).toBe(true);
    for (const y of [2, 5, 8]) expect(w.placeBuilding('basicRooms', w.dock.x - 2, y, 0).ok).toBe(true);
    expect(sim.totalRooms).toBeGreaterThan(10);
    expect(sim.setAutoMaintenance(true)).toBe(true);
    sim.staff = [];
    sim.pauseAtNight = true;
    for (let i = 0; !sim.night && i < 400000; i++) sim.step();
    expect(sim.staff.length).toBeGreaterThan(0);
    const back = new Sim(World.fromSnapshot(w.snapshot()));
    back.restore(JSON.parse(JSON.stringify(sim.snapshot())));
    expect(back.autoCheckIn).toBe(true);
    expect(back.autoMaintenance).toBe(true);
  });
});
