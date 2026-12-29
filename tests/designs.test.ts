import { describe, expect, it } from 'vitest';
import { LODGES, designClass, designCost, designProblem, furnishDesign, lodgeOf, outdatedRooms, resizeDesign, stampDesign, startingDesigns, updateRooms, type DesignDraft } from '../src/sim/designs';
import { History } from '../src/sim/history';
import { emptyInterior, roomsOf } from '../src/sim/mainBuilding';
import { Sim } from '../src/sim/sim';
import { World } from '../src/sim/world';

/** A resort on open ground with a path up from the dock. */
function resort(): { w: World; sim: Sim } {
  const w = new World(20, 500000);
  for (let i = 1; i <= 12; i++) w.placePath(w.dock.x, w.dock.y - i);
  const sim = new Sim(w);
  w.ensureDesigns();
  return { w, sim };
}
const draft = (w: World, id: number): DesignDraft => structuredClone(w.design(id)!);
const lodge = (w: World, design: number, dy = 5) => w.placeFree('basicRooms', w.dock.x + 2.6, w.dock.y - dy, 0, design);

describe('room designs', () => {
  it('start with one for each class', () => {
    const all = startingDesigns();
    expect(all.map(designClass)).toEqual([1, 2, 3, 4]);
    expect(all.map(lodgeOf)).toEqual(LODGES);
    expect(all.map(designProblem)).toEqual([null, null, null, null]);
    expect(designCost(all[0])).toBe(1500);
  });

  it('what goes in raises the class, and taking it out lowers it', () => {
    let d: DesignDraft = { name: 'Mine', w: 2, h: 2, items: [], price: 2 };
    expect(designProblem(d)).toBe('Every room needs a bed');
    d = furnishDesign(d, 1, () => true);
    expect(designClass(d)).toBe(1);
    d = furnishDesign(resizeDesign(d, 4, 3), 4, () => true);
    expect(designClass(d)).toBe(4);
    expect(designProblem(d)).toBeNull();
    expect(designClass({ ...d, items: d.items.filter((i) => i.kind !== 'bath') })).toBe(1);
    // Smaller again: everything stays inside and off the door.
    const small = resizeDesign(d, 2, 2);
    expect(small.items).toHaveLength(3);
    expect(designProblem(small)).toBeNull();
  });

  it('are built for their price, and set the price of a night', () => {
    const { w, sim } = resort();
    const money = w.money;
    const b = lodge(w, 3).building!;
    expect(b.kind).toBe('gardenBungalows');
    expect(money - w.money).toBe(designCost(w.design(3)!));
    const rate = sim.roomRate(b);
    w.setDesignPrice(3, 4);
    expect(sim.roomRate(b)).toBeGreaterThan(rate);
    expect(w.outdated(b)).toBe(0);
  });

  it('change without touching what stands, until you pay to update it', () => {
    const { w, sim } = resort();
    const b = lodge(w, 1).building!;
    w.addFloor(b.id, 3);
    const d = draft(w, 1);
    expect(w.saveDesign(furnishDesign(resizeDesign(d, 3, 2), 2, () => true))).toMatchObject({ ok: true, changed: true });
    expect(b.kind).toBe('basicRooms');
    expect(w.outdated(b)).toBe(4);
    const cost = w.updateCost(b);
    expect(cost).toBe(Math.round((designCost(w.design(1)!) - 1500) * 1.6));
    const money = w.money;
    expect(sim.updateDesign(1)).toMatchObject({ ok: true, rooms: 4, cost });
    expect(money - w.money).toBe(cost);
    expect(b.kind).toBe('standardRooms');
    expect(w.outdated(b)).toBe(0);
    // Back to a cheaper one: half the difference returns.
    expect(w.saveDesign({ ...d, id: 1 }).ok).toBe(true);
    expect(w.updateLodge(b.id)).toEqual({ ok: true, cost: Math.round(-cost / 2) });
    expect(b.kind).toBe('basicRooms');
  });

  it('keep the plot when an update makes the building another size', () => {
    const { w } = resort();
    const b = lodge(w, 1).building!;
    const before = w.rectOf(b);
    w.saveDesign({ ...draft(w, 4), id: 1, name: 'Basic' });
    expect(w.updateLodge(b.id).ok).toBe(true);
    expect(b.kind).toBe('suites');
    expect(w.rectOf(b)).toEqual(before);
    expect(World.fromSnapshot(JSON.parse(JSON.stringify(w.snapshot()))).snapshot()).toEqual(w.snapshot());
  });

  it('need names of their own, and stay while rooms use them', () => {
    const { w } = resort();
    const { id: _, ...copy } = draft(w, 1);
    expect(w.saveDesign({ ...copy, name: ' luxury ' })).toEqual({ ok: false, reason: 'Another design has that name' });
    const mine = w.saveDesign({ ...copy, name: 'Hut' }).design!;
    lodge(w, mine.id);
    expect(w.deleteDesign(mine.id).ok).toBe(false);
    expect(w.deleteDesign(2).ok).toBe(true);
  });

  it('tie older saves to the design of their class, prices included', () => {
    const w = new World(20, 500000);
    for (let i = 1; i <= 12; i++) w.placePath(w.dock.x, w.dock.y - i);
    const b = w.placeBuilding('standardRooms', w.dock.x + 1, w.dock.y - 6, 0).building!;
    const sim = new Sim(w);
    sim.setRoomRate(2, 3);
    const rate = sim.roomRate(b);
    w.ensureDesigns(sim.roomRates);
    expect(w.nameOf(b)).toBe('Comfort rooms');
    expect(sim.roomRate(b)).toBe(rate);
    expect(w.outdated(b)).toBe(0);
  });

  it('undo like any other change', () => {
    const { w } = resort();
    const h = new History(w);
    const was = w.snapshot();
    h.run(() => w.saveDesign({ ...draft(w, 1), name: 'Hut' }));
    h.undo();
    expect(w.snapshot()).toEqual(was);
  });
});

describe('buildings without a path', () => {
  it('take no guests until one reaches them', () => {
    const { w, sim } = resort();
    const b = w.placeFree('basicRooms', w.dock.x + 6, w.dock.y - 5, 0, 1).building!;
    expect(w.hasPath(b)).toBe(false);
    expect(sim.hasVacancy(b)).toBe(false);
    for (let i = 1; i <= 4; i++) w.placePath(w.dock.x + i, w.dock.y - 5);
    expect(w.hasPath(b)).toBe(true);
    expect(sim.hasVacancy(b)).toBe(true);
  });
});

describe('designs in the Main Building', () => {
  const [W, H] = [10, 8];
  const designs = startingDesigns();

  it('stamp a furnished room whichever way its door meets the hallway', () => {
    const d = designs[1];
    const r = stampDesign(emptyInterior(W, H), W, H, 0, 5, 2, d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const room = roomsOf(r.int, W, H).find((x) => x.use === 'bedroom')!;
    expect(room).toMatchObject({ works: true, cls: 2, area: 6, design: { d: 2, v: 1 } });
    expect(room.items.map((i) => i.kind).sort()).toEqual(d.items.map((i) => i.kind).sort());
    // Every way round works out in the open.
    for (const t of [0, 1, 2, 3] as const) expect(stampDesign(emptyInterior(W, H), W, H, 0, 5, 3, d, t).ok).toBe(true);
    expect(stampDesign(r.int, W, H, 0, 5, 2, d).ok).toBe(false);
  });

  it('update in place, grow where there is space, and say when there is not', () => {
    const plan = stampDesign(emptyInterior(W, H), W, H, 0, 5, 2, designs[0]);
    if (!plan.ok) throw new Error(plan.reason);
    const bigger = { ...designs[2], id: 1, v: 2 };
    expect(outdatedRooms(plan.int, W, H, [bigger])).toHaveLength(1);
    const r = updateRooms(plan.int, W, H, [bigger]);
    expect(r).toMatchObject({ done: 1, stuck: 0 });
    const beds = roomsOf(r.int, W, H).filter((x) => x.use === 'bedroom');
    expect(beds).toHaveLength(1);
    expect(beds[0]).toMatchObject({ works: true, area: 9, cls: 3, design: { v: 2 } });
    const huge = { ...designs[0], v: 2, w: 5, h: 5 };
    const tight = stampDesign(emptyInterior(4, 4), 4, 4, 0, 2, 1, designs[0]);
    expect(tight.ok && updateRooms(tight.int, 4, 4, [huge])).toMatchObject({ done: 0, stuck: 1 });
  });

  it('have their own price, and a room changed by hand is no longer the design', () => {
    const { w, sim } = resort();
    const main = w.placeMain(w.dock.x + 1, w.dock.y - 10, w.dock.x + 8, w.dock.y - 3).building!;
    const { w: mw, h: mh } = main.size!;
    let plan = main.interior!;
    for (const [x, d] of [[1, 1], [5, 3]]) {
      const r = stampDesign(plan, mw, mh, 0, x, 2, w.design(d)!);
      if (!r.ok) throw new Error(r.reason);
      plan = r.int;
    }
    expect(sim.editInterior(main.id, plan).ok).toBe(true);
    const wings = w.wingsOf(main.id);
    expect(wings.map((b) => b.design?.id).sort()).toEqual([1, 3]);
    const rate = sim.roomRate(wings.find((b) => b.design!.id === 1)!);
    w.setDesignPrice(1, 4);
    expect(sim.roomRate(wings.find((b) => b.design!.id === 1)!)).toBeGreaterThan(rate);
    // A new version shows as outdated until updated.
    w.saveDesign({ ...draft(w, 1), items: [...draft(w, 1).items, { kind: 'plant', x: 0, y: 1, rot: 3 }] });
    expect(w.outdated(main)).toBe(1);
    expect(sim.updateDesign(1)).toMatchObject({ ok: true, rooms: 1 });
    expect(w.outdated(main)).toBe(0);
    // By hand: a plant goes, and so does the design.
    const room = roomsOf(main.interior!, mw, mh).find((r) => r.design?.d === 1)!;
    const next = structuredClone(main.interior!);
    next.floors[0].items = next.floors[0].items.filter((i) => !(i.kind === 'plant' && room.cells.includes(i.y * mw + i.x)));
    expect(sim.editInterior(main.id, next).ok).toBe(true);
    expect(roomsOf(main.interior!, mw, mh).filter((r) => r.design)).toHaveLength(1);
  });
});
