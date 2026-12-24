import { describe, expect, it } from 'vitest';
import { islandLayout } from '../src/sim/islands';
import {
  DOOR_COST,
  FLOOR_TILE,
  ITEMS,
  SHELL_TILE,
  WALL_COST,
  addFloor,
  doorColumn,
  stairsCell,
  addItem,
  drawRoom,
  editCost,
  edgeH,
  edgeV,
  emptyInterior,
  furnish,
  itemProblem,
  moveStairs,
  normaliseInterior,
  removeItem,
  resizeInterior,
  roomAt,
  roomsOf,
  setUse,
  setWalls,
  summarise,
  toggleDoor,
  validInterior,
  wallRun,
  type Interior,
} from '../src/sim/mainBuilding';
import { AUTO_ASSIGN_GUESTS, SECONDS_PER_GAME_HOUR, Sim, TICK } from '../src/sim/sim';
import { World } from '../src/sim/world';
import { oneFerry } from './flow';

function runHours(sim: Sim, hours: number): void {
  const ticks = Math.round((hours * SECONDS_PER_GAME_HOUR) / TICK);
  for (let i = 0; i < ticks; i++) sim.step();
}

const W = 7;
const H = 6;
const cell = (x: number, y: number) => y * W + x;
const all = () => true;
const none = () => false;

/** A 16-tile prototype island with a spine from the dock and a 7×6 Main Building beside it. */
function withMain(money = 200000) {
  const w = new World(16, money);
  const d = w.dock;
  for (let y = d.y - 1; y >= 0; y--) w.placePath(d.x, y);
  const r = w.placeMain(d.x + 1, 1, d.x + W, H);
  expect(r).toMatchObject({ ok: true });
  return { w, main: r.building! };
}

/** A furnished room drawn corner to corner. */
function fitted(p: Interior, f: number, x0: number, y0: number, x1: number, y1: number, use: Parameters<typeof drawRoom>[8], has = all): Interior {
  return furnish(drawRoom(p, W, H, f, x0, y0, x1, y1, use), W, H, f, cell(x0, y0), has);
}

/** Ground floor: a front desk, a buffet and restrooms; upstairs, two bedrooms. */
function fullPlan(): Interior {
  let p = emptyInterior(W, H);
  p = fitted(p, 0, 1, 0, 3, 1, 'reception');
  p = fitted(p, 0, 4, 0, 6, 3, 'buffet');
  p = fitted(p, 0, 0, 2, 1, 3, 'restroom');
  p = addFloor(p, W, H, false);
  p = fitted(p, 1, 2, 0, 4, 1, 'bedroom', none);
  p = fitted(p, 1, 2, 3, 4, 4, 'bedroom', none);
  return p;
}

/** Front desk downstairs and two bedrooms on each floor above. */
function grid(floors: number): Interior {
  let p = fitted(emptyInterior(W, H), 0, 1, 0, 3, 1, 'reception', none);
  for (let f = 1; f <= floors; f++) {
    p = addFloor(p, W, H, false);
    p = fitted(p, f, 2, 0, 4, 1, 'bedroom', none);
    p = fitted(p, f, 2, 3, 4, 4, 'bedroom', none);
  }
  return p;
}

describe('the Main Building plan (Pass 10)', () => {
  it('walls close off rooms; a wall through a room makes two, taking it out joins them', () => {
    let p = drawRoom(emptyInterior(W, H), W, H, 0, 1, 0, 6, 1, 'bedroom');
    const beds = () => roomsOf(p, W, H).filter((r) => r.use === 'bedroom');
    expect(beds()).toHaveLength(1);
    expect(beds()[0].area).toBe(12);
    const across = wallRun(W, H, 4, 0, 4, 2);
    expect(across).toEqual([edgeV(W, 4, 0), edgeV(W, 4, 1)]);
    p = setWalls(p, W, H, 0, across, true);
    expect(beds().map((r) => r.area)).toEqual([6, 6]);
    // Both halves got a door guests can reach.
    expect(beds().every((r) => r.reached)).toBe(true);
    p = setWalls(p, W, H, 0, across, false);
    expect(beds().map((r) => r.area)).toEqual([12]);
  });

  it('an area closed off by hand can be given a use', () => {
    let p = emptyInterior(W, H);
    p = setWalls(p, W, H, 0, [...wallRun(W, H, 0, 3, 3, 3), ...wallRun(W, H, 3, 3, 3, 6)], true);
    p = setUse(p, W, H, 0, cell(0, 5), 'gym');
    const r = roomAt(roomsOf(p, W, H), 0, cell(2, 3))!;
    expect(r).toMatchObject({ use: 'gym', area: 9, works: false, why: 'Needs a Gym Machine', reached: true });
    p = furnish(p, W, H, 0, cell(0, 5), all);
    expect(roomAt(roomsOf(p, W, H), 0, cell(2, 3))!.works).toBe(true);
  });

  it('rooms need a door, and doors keep clear of furniture', () => {
    let p = fitted(emptyInterior(W, H), 0, 2, 0, 4, 1, 'bedroom');
    const door = p.floors[0].doors[0];
    const shut = toggleDoor(p, W, H, 0, door);
    expect(shut.ok).toBe(true);
    if (shut.ok) expect(roomAt(roomsOf(shut.int, W, H), 0, cell(2, 0))).toMatchObject({ works: false, why: 'Guests can’t reach it: add a door' });
    const bed = p.floors[0].items.find((i) => i.kind === 'bed')!;
    expect(itemProblem(p, W, H, 0, { ...bed })).toBe('Something is already there');
    p = removeItem(p, 0, bed.x, bed.y);
    expect(itemProblem(p, W, H, 0, { ...bed })).toBeNull();
    expect(itemProblem(p, W, H, 0, { ...bed, kind: 'kitchen' })).toBe('Not in a Bedroom');
    expect(itemProblem(p, W, H, 0, { kind: 'plant', x: 3, y: H - 1, rot: 0 })).toBe('Keep the front door clear');
    expect(itemProblem(p, W, H, 0, { kind: 'plant', x: 0, y: 0, rot: 0 })).toBe('Keep the stairs clear');
    expect(toggleDoor(p, W, H, 0, edgeH(W, H, 5, H)).ok).toBe(true); // the front door moves
    expect(toggleDoor(p, W, H, 0, edgeV(W, 0, 3)).ok).toBe(false);
  });

  it('space, furniture and daylight make a better class of bedroom; noise next door hurts', () => {
    const cls = (p: Interior, c: number) => roomAt(roomsOf(p, W, H), 0, c)!;
    const small = fitted(emptyInterior(W, H), 0, 2, 0, 4, 0, 'bedroom');
    expect(cls(small, cell(2, 0)).cls).toBe(1);
    // Without research there's no private bathroom, so it stays Simple however big it is.
    expect(cls(fitted(emptyInterior(W, H), 0, 1, 0, 4, 2, 'bedroom', none), cell(1, 0)).cls).toBe(1);
    const mid = fitted(emptyInterior(W, H), 0, 2, 0, 3, 1, 'bedroom');
    expect(cls(mid, cell(2, 0)).cls).toBe(2);
    const big = fitted(emptyInterior(W, H), 0, 1, 0, 4, 2, 'bedroom');
    expect(cls(big, cell(1, 0)).cls).toBe(4);
    const noisy = fitted(mid, 0, 4, 0, 6, 3, 'buffet');
    expect(cls(noisy, cell(2, 0)).comfort).toBe(cls(mid, cell(2, 0)).comfort - 1);
  });

  it('a more varied buffet is a better one', () => {
    let p = drawRoom(emptyInterior(W, H), W, H, 0, 3, 0, 6, 3, 'buffet');
    const add = (kind: 'food' | 'drink' | 'dessert' | 'table', x: number, y: number) => {
      expect(itemProblem(p, W, H, 0, { kind, x, y, rot: 0 })).toBeNull();
      p = addItem(p, 0, { kind, x, y, rot: 0 });
    };
    const q = () => roomAt(roomsOf(p, W, H), 0, cell(5, 0))!;
    add('table', 5, 1);
    expect(q().works).toBe(false);
    add('food', 5, 0);
    const one = q().quality;
    add('drink', 6, 0);
    add('dessert', 6, 1);
    expect(q().quality).toBeGreaterThan(one + 1.5);
    expect(q().units).toBe(4);
  });

  it('a room drawn over the stairs or the front door moves them into the hallway', () => {
    let p = addFloor(emptyInterior(W, H), W, H, false);
    p = drawRoom(p, W, H, 0, 0, 0, 2, 2, 'bedroom'); // the corner, where the stairs start
    expect([stairsCell(p) % W, Math.floor(stairsCell(p) / W)]).not.toEqual([0, 0]);
    p = drawRoom(p, W, H, 1, 0, 0, 2, 2, 'bedroom');
    const d = doorColumn(p, W);
    p = drawRoom(p, W, H, 0, d - 1, H - 2, d, H - 1, 'bedroom');
    expect(doorColumn(p, W)).not.toBe(d);
    const has = () => true;
    for (const [f, c] of [[0, 0], [1, 0], [0, (H - 1) * W + d]]) p = furnish(p, W, H, f, c, has);
    expect(roomsOf(p, W, H).filter((r) => r.use === 'bedroom').map((r) => r.why)).toEqual([null, null, null]);
  });

  it('furnishes a bedroom up to the class asked for, and can take it further later', () => {
    const has = () => true;
    const cls = (p: Interior) => roomsOf(p, W, H).find((r) => r.use === 'bedroom')!.cls;
    const bare = drawRoom(emptyInterior(W, H), W, H, 0, 3, 0, 5, 3, 'bedroom');
    expect([1, 2, 3, 4].map((n) => cls(furnish(bare, W, H, 0, 3, has, n)))).toEqual([1, 2, 3, 4]);
    expect(cls(furnish(furnish(bare, W, H, 0, 3, has, 1), W, H, 0, 3, has, 4))).toBe(4);
  });

  it('rooms drawn side by side each get their own door to the hallway', () => {
    let p = emptyInterior(18, 12);
    for (const x of [0, 3, 6, 9, 12, 15]) p = furnish(drawRoom(p, 18, 12, 0, x, 0, x + 2, 3, 'bedroom'), 18, 12, 0, x, () => true);
    const beds = roomsOf(p, 18, 12).filter((r) => r.use === 'bedroom');
    expect(beds.map((r) => [r.why, r.passage])).toEqual(Array(6).fill([null, false]));
    expect(validInterior(18, 12, p).ok).toBe(true);
  });

  it('floors can be copied, the stairs moved and the sides pushed out and in', () => {
    let p = fitted(emptyInterior(W, H), 0, 2, 0, 4, 1, 'bedroom');
    p = addFloor(p, W, H, true);
    expect(summarise(p, W, H).rooms).toBe(2);
    const m = moveStairs(p, W, H, cell(6, 0));
    expect(m.ok && summarise(m.int, W, H).rooms).toBe(2);
    for (const side of ['left', 'right', 'back', 'front'] as const) {
      const r = resizeInterior(p, W, H, side, 1);
      if (!r.ok) throw new Error(r.reason);
      expect(validInterior(r.w, r.h, r.int)).toEqual({ ok: true });
      expect(summarise(r.int, r.w, r.h).rooms, side).toBe(2);
      const back = resizeInterior(r.int, r.w, r.h, side, -1);
      expect(back.ok, side).toBe(true);
    }
    expect(resizeInterior(p, W, H, 'back', -1).ok).toBe(false); // the stairs and beds are there
  });

  it('charges for what is added and gives half back for what goes', () => {
    const a = emptyInterior(W, H);
    const b = fullPlan();
    const n = b.floors.reduce((s, f) => s + f.walls.length * WALL_COST + f.doors.length * DOOR_COST + f.items.reduce((x, i) => x + ITEMS[i.kind].cost, 0), 0);
    expect(editCost(W, H, a, b)).toBe(n + W * H * FLOOR_TILE);
    expect(editCost(W, H, b, a)).toBe(Math.round(-editCost(W, H, a, b) / 2));
  });
});

describe('the Main Building in the resort', () => {
  it('goes up on any island, on flat land you own beside a path', () => {
    expect(World.onIsland(islandLayout('coconutKey'), 50000).canPlaceMain(0, 0, 5, 5)).not.toMatchObject({ reason: 'Only on the bigger islands' });
    const { w } = withMain();
    expect(w.placeMain(1, 9, 4, 12)).toEqual({ ok: false, reason: 'One Main Building per resort' });
    const fresh = new World(16, 200000);
    const d = fresh.dock;
    for (let y = d.y - 1; y >= 0; y--) fresh.placePath(d.x, y);
    expect(fresh.canPlaceMain(d.x + 1, 2, d.x + 3, 5)).toEqual({ ok: false, reason: 'At least 4×4 tiles' });
    expect(fresh.canPlaceMain(d.x + 2, 2, d.x + 6, 5)).toEqual({ ok: false, reason: 'Must touch a path' });
    expect(fresh.canPlaceMain(d.x + 1, 2, d.x + 4, 5)).toMatchObject({ ok: true, cost: 16 * SHELL_TILE });
  });

  it('every working room becomes part of the resort, two restaurants included', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    expect(sim.editInterior(main.id, fullPlan()).ok).toBe(true);
    expect(w.wingsOf(main.id).map((b) => b.kind).sort()).toEqual(['buffetHall', 'hotelRooms', 'lobbyDesk', 'restrooms']);
    expect(sim.hasFrontDesk).toBe(true);
    const buffet = w.wingsOf(main.id).find((b) => b.kind === 'buffetHall')!;
    expect(sim.venueDef(buffet)!.capacity).toBe(roomsOf(main.interior!, W, H).find((r) => r.use === 'buffet')!.units);
    let p = fitted(emptyInterior(W, H), 0, 1, 0, 6, 1, 'italian');
    p = fitted(p, 0, 0, 3, 1, 5, 'gym');
    p = addFloor(p, W, H, false);
    p = fitted(p, 1, 1, 0, 6, 1, 'italian');
    expect(sim.editInterior(main.id, p).ok).toBe(true);
    const ids = w.wingsOf(main.id).filter((b) => b.kind === 'italianRestaurant').map((b) => b.id);
    expect(ids).toHaveLength(2);
    // Editing one room leaves the others' wings (and their prices) alone.
    sim.setPrice(ids[1], 4);
    const plant = p.floors[0].items.find((i) => i.kind === 'plant');
    expect(sim.editInterior(main.id, plant ? removeItem(p, 0, plant.x, plant.y) : p).ok).toBe(true);
    expect(w.wingsOf(main.id).filter((b) => b.kind === 'italianRestaurant').map((b) => b.id)).toEqual(ids);
    expect(sim.venue(ids[1]).price).toBe(4);
    // Pushing a wall out keeps them too.
    expect(sim.resizeMain(main.id, 'back', 1).ok).toBe(true);
    expect(w.wingsOf(main.id).filter((b) => b.kind === 'italianRestaurant').map((b) => b.id)).toEqual(ids);
  });

  it('asks for research first', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    sim.progression = true;
    const p = fitted(emptyInterior(W, H), 0, 1, 0, 6, 1, 'italian');
    expect(sim.editInterior(main.id, p)).toMatchObject({ ok: false, reason: expect.stringMatching(/^Research /) });
    expect(sim.editInterior(main.id, fitted(emptyInterior(W, H), 0, 2, 0, 4, 1, 'bedroom', none)).ok).toBe(true);
  });

  it('won’t take beds guests are in, but moves guests when a room is upgraded', () => {
    const { w, main } = withMain();
    const sim = new Sim(w);
    const plan = fullPlan();
    sim.editInterior(main.id, plan);
    const simple = w.wingsOf(main.id).find((b) => b.kind === 'hotelRooms')!;
    oneFerry(sim, 2);
    sim.autoCheckIn = true;
    runHours(sim, 2);
    expect(sim.occupancy(simple.id)).toBe(2);
    const bed = plan.floors[1].items.find((i) => i.kind === 'bed')!;
    expect(sim.editInterior(main.id, removeItem(plan, 1, bed.x, bed.y))).toEqual({ ok: false, reason: 'Guests are staying in those rooms' });
    const better = fitted(plan, 1, 2, 0, 5, 1, 'bedroom');
    expect(sim.editInterior(main.id, better).ok).toBe(true);
    const wings = w.wingsOf(main.id).filter((b) => b.kind.startsWith('hotel'));
    expect(wings.length).toBe(2);
    expect(wings.map((b) => sim.occupancy(b.id))).toEqual([1, 1]);
    runHours(sim, 1);
    expect(sim.guests.filter((g) => g.leaving)).toHaveLength(0);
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
    new Sim(w).editInterior(main.id, fullPlan());
    const back = World.fromSnapshot(JSON.parse(JSON.stringify(w.snapshot())));
    const m2 = back.buildings.find((b) => b.kind === 'mainBuilding')!;
    expect(m2.interior).toEqual(main.interior);
    expect(back.wingsOf(m2.id)).toEqual(w.wingsOf(main.id));
    expect(back.removeBuilding(m2.id).ok).toBe(true);
    expect(back.buildings.some((b) => b.parentId === m2.id)).toBe(false);
  });

  it('a plan from before Pass 10 turns into rooms that still work, with the same wings', () => {
    const { w, main } = withMain();
    const old = {
      buffet: [3, 4, 5, 6].flatMap((x) => [2, 3].map((y) => cell(x, y))),
      pieces: [
        { kind: 'service', floor: 0, x: 1, y: 0, rot: 0 },
        { kind: 'wc', floor: 0, x: 0, y: 3, rot: 0 },
        { kind: 'food', floor: 0, x: 3, y: 2, rot: 0 },
        { kind: 'drink', floor: 0, x: 4, y: 2, rot: 0 },
        { kind: 'table', floor: 0, x: 5, y: 3, rot: 0 },
        { kind: 'room', floor: 1, x: 1, y: 0, rot: 0 },
        { kind: 'room', floor: 1, x: 4, y: 0, rot: 0 },
        { kind: 'room', floor: 1, x: 0, y: 2, rot: 1 },
        { kind: 'room', floor: 1, x: 2, y: 2, rot: 1 },
      ],
    };
    const snap = JSON.parse(JSON.stringify(w.snapshot()));
    const m = snap.buildings.find((b: { id: number }) => b.id === main.id);
    m.interior = old;
    const wing = (id: number, kind: string, units: number) => ({ id, kind, x: m.x, y: m.y, rot: 0, builtDay: 1, parentId: m.id, units });
    snap.buildings.push(wing(901, 'hotelRooms', 4), wing(902, 'buffetHall', 4), wing(903, 'lobbyDesk', 1), wing(904, 'restrooms', 2));
    const back = World.fromSnapshot(snap);
    const wings = back.wingsOf(main.id);
    expect(wings.map((b) => [b.id, b.kind, b.units])).toEqual([[901, 'hotelRooms', 4], [902, 'buffetHall', 4], [903, 'lobbyDesk', 1], [904, 'restrooms', 2]]);
    const b2 = back.buildings.find((b) => b.id === main.id)!;
    expect(summarise(b2.interior!, W, H)).toMatchObject({ rooms: 4, floors: 2, reception: true, buffet: true, broken: 0 });
    expect(validInterior(W, H, b2.interior!)).toEqual({ ok: true });
    expect(normaliseInterior(null, W, H)).toEqual(emptyInterior(W, H));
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
    // Six rooms over three floors, and three blocks of Basic Rooms: twelve rooms.
    const p = grid(3);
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
