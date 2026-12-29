import * as THREE from 'three';
import { BUILDINGS, type BuildingKind } from '../sim/buildings';
import { corners, type Pt, type Rect } from '../sim/geometry';
import { moduleRect, type Module } from '../sim/modules';
import type { Building, PathPlan, Tile, World } from '../sim/world';
import { buildingModel, mergeByMaterial, mergeLayer, stackedModel } from './models';
import { buildFlora } from './flora';
import { landformOf, type Landform } from './landform';
import { moduleModel } from './moduleModels';
import { buildPier, buildReef, tileTop } from './terrain';
import type { Stage } from './stage';
import { Scenery } from './scenery';
import { mainBuildingModel } from './buildings3d';
import { groundUniforms, tickWater } from './textures';

export type HighlightTone = 'ok' | 'warn' | 'bad' | 'info';

const TONES: Record<HighlightTone, string> = { ok: '#4fe07a', warn: '#ffc93c', bad: '#ff5a4f', info: '#ffffff' };
/** Bubble fills and text: dark ink on light fills, white only on the deep red (all 4.5:1 or better). */
const BUBBLES: Record<HighlightTone, { fill: string; ink: string }> = {
  ok: { fill: '#8ff0b0', ink: '#10323b' },
  warn: { fill: '#ffd666', ink: '#10323b' },
  bad: { fill: '#b3301d', ink: '#ffffff' },
  info: { fill: '#ffffff', ink: '#10323b' },
};
const POP_TIME = 0.42;
const DUST_TIME = 0.6;

/** One room's check-in preview: a plate around the footprint and a score bubble above the roof. */
export interface RoomMark {
  id: number;
  tone: HighlightTone;
  label: string;
  /** Floors, so the bubble clears a tall building's roof. */
  floors?: number;
  /** A neighbour's smile or frown: stays readable from far away. */
  face?: boolean;
}

/** Keeps the Three.js scene in sync with the World and draws build previews. */
export class WorldView {
  private buildingsGroup = new THREE.Group();
  private ghostGroup = new THREE.Group();
  private highlightGroup = new THREE.Group();
  private marksGroup = new THREE.Group();
  private marks = new Map<number, THREE.Sprite>();
  private terrainGroup = new THREE.Group();
  private scenery: Scenery | null = null;
  private floraGroup = new THREE.Group();
  private form: Landform;
  private pierGroup = new THREE.Group();
  private forSaleGroup = new THREE.Group();
  private landMode = false;
  private landKey = '';
  private floraKey = '';
  /** Island id and size the camera was fitted to (refit when a new game changes island). */
  private islandKey = '';
  /** Placed buildings, merged per material and keyed by what they look like. */
  private models = new Map<number, { key: string; obj: THREE.Group }>();
  private popping = new Map<THREE.Group, number>();
  private dust: Array<{ mesh: THREE.Mesh; t: number }> = [];
  private dustGeo = new THREE.RingGeometry(0.55, 0.8, 24).rotateX(-Math.PI / 2);
  private synced = false;
  /** Every settled building baked into one mesh per material (a handful of draw calls in all). */
  private staticGroup = new THREE.Group();
  /** Phones: leave out the grass. */
  lite = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  /** Reduced motion: the sea, plants and boats hold still. */
  still = false;
  /** Skip the placement pop and dust. */
  reduceMotion = false;
  private ghostMats: Record<'ok' | 'bad', THREE.MeshBasicMaterial> = {
    ok: new THREE.MeshBasicMaterial({ color: TONES.ok, transparent: true, opacity: 0.55, depthWrite: false }),
    bad: new THREE.MeshBasicMaterial({ color: TONES.bad, transparent: true, opacity: 0.55, depthWrite: false }),
  };
  private tileMats: Record<HighlightTone, THREE.MeshBasicMaterial> = {
    ok: new THREE.MeshBasicMaterial({ color: TONES.ok, transparent: true, opacity: 0.45, depthWrite: false }),
    bad: new THREE.MeshBasicMaterial({ color: TONES.bad, transparent: true, opacity: 0.45, depthWrite: false }),
    warn: new THREE.MeshBasicMaterial({ color: TONES.warn, transparent: true, opacity: 0.5, depthWrite: false }),
    info: new THREE.MeshBasicMaterial({ color: TONES.info, transparent: true, opacity: 0.3, depthWrite: false }),
  };
  /** Footprints and path previews: drawn over the ground, whatever its slope. */
  private plateMats = Object.fromEntries(
    (Object.keys(TONES) as HighlightTone[]).map((t) => [t, new THREE.MeshBasicMaterial({ color: TONES[t], transparent: true, opacity: 0.5, depthWrite: false, depthTest: false, side: THREE.DoubleSide })]),
  ) as Record<HighlightTone, THREE.MeshBasicMaterial>;
  private edgeMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false, depthTest: false, side: THREE.DoubleSide });

  constructor(
    private stage: Stage,
    private world: World,
  ) {
    const s = stage.scene;
    this.form = landformOf(world);
    stage.groundHeight = (x, z) => this.form.height(x, z);
    s.add(this.form.mesh, this.terrainGroup, this.floraGroup, this.pierGroup, this.forSaleGroup);
    s.add(this.staticGroup, this.buildingsGroup, this.highlightGroup, this.marksGroup, this.ghostGroup);
    world.onChange(() => this.sync());
    this.sync();
    this.frameStart();
  }

  /** Camera limits and sun shadows for the island's size (again after a new game). */
  private fitIsland(): void {
    const w = this.world;
    const key = `${w.layout.id ?? 'square'}:${w.size}`;
    if (key === this.islandKey) return;
    const resized = !this.islandKey.endsWith(`:${w.size}`);
    this.islandKey = key;
    if (resized) this.buildEnvironment();
    this.stage.setBounds(-2, w.size + 2, -2, w.size + 3);
  }

  /** Centre the camera on the land you own. */
  frameStart(): void {
    const owned = this.world.plots.filter((p) => p.owned);
    const x0 = Math.min(...owned.map((p) => p.x));
    const y0 = Math.min(...owned.map((p) => p.y));
    const x1 = Math.max(...owned.map((p) => p.x + p.w));
    const y1 = Math.max(...owned.map((p) => p.y + p.h));
    // Islands: show some of the land around yours too, so you can see where to grow.
    const margin = this.world.layout.terrain ? 4 : 0;
    // On a phone, start close enough to tap things: the plot by the dock, not the whole island.
    const phone = window.innerWidth < 600;
    this.stage.setFit(phone ? Math.min(13, Math.max(x1 - x0, y1 - y0)) : Math.max(x1 - x0, y1 - y0) + margin);
    // Aim a little towards the camera so the island sits above the build tray.
    const lift = this.stage.towardCamera((window.innerWidth < window.innerHeight ? 2.6 : 1) * Math.SQRT2);
    const dock = this.world.dock;
    const cx = phone ? (dock.x * 2 + (x0 + x1) / 2) / 3 : (x0 + x1) / 2;
    const cy = phone ? (dock.y * 2 + (y0 + y1) / 2) / 3 : (y0 + y1) / 2;
    this.stage.lookAt(cx + lift.x, cy + lift.z);
  }

  /** While building, your own land stands out from the rest. */
  setGridVisible(v: boolean): void {
    if (groundUniforms.uOwned.value === (v ? 1 : 0)) return;
    groundUniforms.uOwned.value = v ? 1 : 0;
    this.stage.requestRender();
  }

  /** Show the beach area in gold (the Beach tool, and while placing beach buildings). */
  setBeachMode(on: boolean): void {
    groundUniforms.uBeach.value = on ? 1 : 0;
    this.stage.requestRender();
  }

  setLandMode(on: boolean): void {
    this.landMode = on;
    this.syncForSale();
  }

  /** Per frame: placement effects. Returns true while animating. */
  update(dt: number): boolean {
    // Zoomed since the marks were sized: size them again.
    if (this.marks.size && Math.abs(this.stage.viewSpan / this.markSpan - 1) > 0.03) this.focusRoomMark(this.focusedMark);
    if (!this.still) {
      tickWater(dt);
      this.scenery?.update(dt);
    }
    return this.updateEffects(dt);
  }

  /** Placement feedback: an ease-out-back scale pop and a ring of dust. */
  private updateEffects(dt: number): boolean {
    if (!this.popping.size && !this.dust.length) return false;
    for (const [obj, t0] of this.popping) {
      const t = Math.min(1, t0 + dt / POP_TIME);
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const e = 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
      const sxz = 0.6 + 0.4 * e;
      obj.scale.set(sxz, 0.3 + 0.7 * e, sxz);
      if (t >= 1) {
        obj.scale.set(1, 1, 1);
        this.popping.delete(obj);
        this.buildingsGroup.remove(obj);
        if (!this.popping.size) this.rebuildStatic();
      } else this.popping.set(obj, t);
    }
    for (const d of [...this.dust]) {
      d.t += dt / DUST_TIME;
      const k = Math.min(1, d.t);
      d.mesh.scale.setScalar(d.mesh.userData.size * (0.6 + 0.8 * (1 - (1 - k) ** 2)));
      (d.mesh.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - k);
      if (k >= 1) {
        this.stage.scene.remove(d.mesh);
        (d.mesh.material as THREE.Material).dispose();
        this.dust.splice(this.dust.indexOf(d), 1);
      }
    }
    return true;
  }

  private placeEffect(obj: THREE.Group, w: number, h: number): void {
    if (this.reduceMotion) return;
    obj.scale.set(0.6, 0.3, 0.6);
    this.popping.set(obj, 0);
    this.buildingsGroup.add(obj);
    const ring = new THREE.Mesh(this.dustGeo, new THREE.MeshBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0.7, depthWrite: false }));
    ring.userData.size = Math.max(w, h) * 0.75;
    ring.position.set(obj.position.x, obj.position.y + 0.05, obj.position.z);
    ring.renderOrder = 5;
    this.stage.scene.add(ring);
    this.dust.push({ mesh: ring, t: 0 });
  }

  // ---------- scenery ----------

  /** The sea, the sea bed and the horizon (rebuilt when the island's size changes). */
  private buildEnvironment(): void {
    if (this.scenery) {
      this.stage.scene.remove(this.scenery.group);
      disposeTree(this.scenery.group);
    }
    this.scenery = new Scenery(this.world.size);
    this.stage.scene.add(this.scenery.group);
    this.stage.setHorizon(this.world.size);
  }

  /** Bring the ground, the reef and the pier in line with the island. */
  private syncTerrain(): void {
    const w = this.world;
    this.fitIsland();
    this.form.sync();
    const key = `${w.layout.id ?? ''}:${w.size}:${w.dock.x},${w.dock.y}`;
    if (key === this.landKey) return;
    this.landKey = key;
    for (const [group, obj] of [
      [this.terrainGroup, buildReef(w)],
      [this.pierGroup, mergeByMaterial(buildPier(w))],
    ] as const) {
      disposeTree(group);
      clear(group);
      if (obj) group.add(obj);
    }
  }

  /** Plants keep clear of paths and buildings. */
  private syncFlora(): void {
    const w = this.world;
    let key = this.landKey;
    for (const t of w.pathTiles()) key += `${t.x},${t.y};`;
    for (const b of w.buildings) key += `b${b.id},${b.x},${b.y},${b.free?.a ?? b.rot},${b.modules?.length ?? 0}`;
    let wild = 0;
    for (let y = 0; y < w.size; y++) for (let x = 0; x < w.size; x++) if ('jk'.includes(w.terrainAt(x, y))) wild++;
    key += `|${wild}`;
    if (!w.layout.terrain) key += w.plots.map((p) => (p.owned ? 1 : 0)).join('');
    if (key === this.floraKey) return;
    this.floraKey = key;
    // Shared geometry: only the instance buffers go.
    for (const c of [...this.floraGroup.children]) {
      this.floraGroup.remove(c);
      c.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
    }
    this.floraGroup.add(buildFlora(w, !this.lite));
  }

  /** Price tags on the plots you could buy next (only while the Land tool is on). */
  private syncForSale(): void {
    for (const c of [...this.forSaleGroup.children]) if (c instanceof THREE.Sprite) c.material.map?.dispose();
    disposeTree(this.forSaleGroup);
    clear(this.forSaleGroup);
    if (this.landMode) {
      const w = this.world;
      for (const p of w.plots) {
        if (p.owned || !p.buyable) continue;
        const r = w.canBuyPlot(p.id);
        const adjacent = r.ok || r.reason === 'Not enough coins';
        if (!adjacent) continue;
        const tone: HighlightTone = r.ok ? 'ok' : 'bad';
        const tiles = w.layout.terrain ? w.plotTiles(p.id) : rectTiles(p);
        if (tiles.length) {
          const plane = new THREE.Mesh(this.drape(tiles, 0.07), this.tileMats[tone]);
          plane.renderOrder = 2;
          this.forSaleGroup.add(plane);
        }
        // The tag sits over the plot's middle tile.
        const cx = tiles.reduce((a, t) => a + t.x, 0) / Math.max(1, tiles.length);
        const cy = tiles.reduce((a, t) => a + t.y, 0) / Math.max(1, tiles.length);
        const mid = tiles.reduce((best, t) => (Math.hypot(t.x - cx, t.y - cy) < Math.hypot(best.x - cx, best.y - cy) ? t : best), tiles[0] ?? { x: p.x, y: p.y });
        const label = labelSprite(w.priceOf(p.id).toLocaleString('en-US'), tone);
        label.position.set(mid.x + 0.5, this.form.height(mid.x + 0.5, mid.y + 0.5) + 0.6, mid.y + 0.5);
        this.forSaleGroup.add(label);
      }
    }
    this.stage.requestRender();
  }

  // ---------- dynamic world ----------

  private sync(): void {
    this.syncTerrain();
    if (this.landMode) this.syncForSale();
    const w = this.world;
    this.syncFlora();
    // Buildings: keep unchanged models, rebuild changed ones, pop the new ones.
    const seen = new Set<number>();
    let changed = false;
    const fresh: Array<{ obj: THREE.Group; w: number; h: number }> = [];
    for (const b of w.buildings) {
      // A Main Building's wings live inside it: the building draws them (Pass 8).
      if (b.parentId !== undefined) continue;
      seen.add(b.id);
      const plan = b.kind === 'mainBuilding' ? JSON.stringify([b.size, b.interior]) : '';
      const key = `${b.kind}|${b.x}|${b.y}|${b.rot}|${b.floors ?? 1}|${b.elevator ? 1 : 0}|${b.level ?? 1}|${plan}|${b.plot ? `${b.plot.w}x${b.plot.h}` : ''}|${b.free ? `${b.free.x},${b.free.y},${b.free.a}` : ''}|${(b.modules ?? []).map((m) => m.kind + (m.side ?? '')).join()}`;
      const have = this.models.get(b.id);
      if (have && have.key === key) continue;
      if (have) this.dropModel(b.id);
      const model =
        b.kind === 'mainBuilding' && b.size && b.interior
          ? mainBuildingModel(b.size.w, b.size.h, b.interior)
          : stackedModel(b.kind, b.floors ?? 1, !!b.elevator, b.level ?? 1);
      for (const m of b.modules ?? []) model.add(this.placedModule(b, m));
      const at = w.rectOf(b);
      const obj = mergeByMaterial(onPlot(model, b));
      obj.position.set(at.x, this.floorOf(b), at.y);
      obj.rotation.y = at.a;
      this.models.set(b.id, { key, obj });
      changed = true;
      if (!have) fresh.push({ obj, w: at.w, h: at.h });
    }
    for (const id of [...this.models.keys()])
      if (!seen.has(id)) {
        this.dropModel(id);
        changed = true;
      }
    // Pop only what the player just placed (not a load or a new island).
    if (this.synced && fresh.length <= 2) for (const f of fresh) this.placeEffect(f.obj, f.w, f.h);
    this.synced = true;
    if (changed) this.rebuildStatic();
    this.stage.requestRender();
  }

  /** Re-bake the static layer from every building that isn't mid-animation. */
  private rebuildStatic(): void {
    clear(this.staticGroup);
    const objs = [...this.models.values()].map((m) => m.obj).filter((o) => !this.popping.has(o));
    const layer = mergeLayer(objs);
    if (layer) this.staticGroup.add(layer);
    this.stage.requestRender();
  }

  private dropModel(id: number): void {
    const m = this.models.get(id);
    if (!m) return;
    this.buildingsGroup.remove(m.obj);
    this.popping.delete(m.obj);
    disposeTree(m.obj);
    this.models.delete(id);
  }

  /** Height a building stands at. */
  floorOf(b: Building): number {
    return b.free ? tileTop(this.world, Math.floor(b.free.x), Math.floor(b.free.y)) : tileTop(this.world, b.x, b.y);
  }

  private placedModule(b: Building, m: Module): THREE.Object3D {
    const r = this.world.rectOf(b);
    const local: Rect = { x: 0, y: 0, w: r.w, h: r.h, a: 0 };
    const spot = moduleRect(local, m);
    const obj = moduleModel(m.kind, b.kind, r.w, r.h, b.floors ?? 1, spot, m.side);
    if (spot) obj.position.set(spot.x, 0, spot.y);
    return obj;
  }

  private ghostKey = '';

  /** Translucent preview of a building at any point and angle, tinted by whether it can go there. */
  showGhost(kind: BuildingKind, at: Pt & { a: number }, ok: boolean, moving?: Building): void {
    const key = `${kind}|${moving?.id ?? ''}|${ok}`;
    const y = Math.max(0, tileTop(this.world, Math.floor(at.x), Math.floor(at.y)));
    if (key !== this.ghostKey || !this.ghostGroup.children.length) {
      clear(this.ghostGroup);
      this.ghostKey = key;
      const model = moving ? stackedModel(kind, moving.floors ?? 1, !!moving.elevator, moving.level ?? 1) : buildingModel(kind);
      for (const m of moving?.modules ?? []) model.add(this.placedModule(moving!, m));
      const merged = mergeByMaterial(moving ? onPlot(model, moving) : model);
      merged.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.material = this.ghostMats[ok ? 'ok' : 'bad'];
          o.castShadow = false;
        }
      });
      this.ghostGroup.add(merged);
    }
    const g = this.ghostGroup.children[0];
    g.position.set(at.x, y + 0.02, at.y);
    g.rotation.y = at.a;
    clear(this.highlightGroup);
    const size = moving?.plot ?? BUILDINGS[kind];
    this.plate({ x: at.x, y: at.y, w: size.w, h: size.h, a: at.a }, y, ok ? 'ok' : 'bad');
    // Decor: show how far its appeal reaches.
    const d = BUILDINGS[kind].decor;
    if (d && ok) this.circle(at.x, at.y, d.radius + 0.5, y);
    this.stage.requestRender();
  }

  /** A footprint on the ground with its front edge marked. */
  plate(r: Rect, y: number, tone: HighlightTone): void {
    const [a, b, c, d] = corners({ ...r, w: r.w + 0.16, h: r.h + 0.16 });
    const geo = new THREE.BufferGeometry();
    const h = y + 0.05;
    geo.setAttribute('position', new THREE.Float32BufferAttribute([a, d, c, a, c, b].flatMap((p) => [p.x, h, p.y]), 3));
    const m = new THREE.Mesh(geo, this.plateMats[tone]);
    m.renderOrder = 6;
    this.highlightGroup.add(m);
    // Front: a thicker bright edge.
    const f = { x: Math.sin(r.a) * 0.14, y: Math.cos(r.a) * 0.14 };
    const front = new THREE.BufferGeometry();
    front.setAttribute('position', new THREE.Float32BufferAttribute([d, { x: d.x + f.x, y: d.y + f.y }, { x: c.x + f.x, y: c.y + f.y }, d, { x: c.x + f.x, y: c.y + f.y }, c].flatMap((p) => [p.x, h, p.y]), 3));
    const e = new THREE.Mesh(front, this.edgeMat);
    e.renderOrder = 7;
    this.highlightGroup.add(e);
  }

  private circle(x: number, z: number, r: number, y: number): void {
    const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r, 48).rotateX(-Math.PI / 2), this.edgeMat);
    m.position.set(x, y + 0.08, z);
    m.renderOrder = 6;
    this.highlightGroup.add(m);
  }

  /** Walls being drawn for a Main Building. */
  showPlan(r: Rect, ok: boolean): void {
    clear(this.ghostGroup);
    clear(this.highlightGroup);
    const y = Math.max(0, tileTop(this.world, Math.floor(r.x), Math.floor(r.y)));
    this.plate(r, y, ok ? 'ok' : 'bad');
    const box = new THREE.Mesh(new THREE.BoxGeometry(r.w, 0.9, r.h), this.ghostMats[ok ? 'ok' : 'bad']);
    box.position.set(r.x, y + 0.45, r.y);
    box.rotation.y = r.a;
    this.ghostGroup.add(box);
    this.stage.requestRender();
  }

  /** The footpath a stroke would lay, draped over the ground. */
  showPath(plan: PathPlan, ok: boolean): void {
    clear(this.ghostGroup);
    clear(this.highlightGroup);
    this.ribbon(plan.line, 0.36, ok ? 'ok' : 'bad');
    this.stage.requestRender();
  }

  /** A dot where a path would start. */
  showDot(x: number, z: number, ok: boolean): void {
    clear(this.ghostGroup);
    clear(this.highlightGroup);
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.36, 24).rotateX(-Math.PI / 2), this.plateMats[ok ? 'ok' : 'bad']);
    m.position.set(x, Math.max(-0.3, this.form.height(x, z)) + 0.07, z);
    m.renderOrder = 6;
    this.highlightGroup.add(m);
    this.stage.requestRender();
  }

  private ribbon(line: Pt[], half: number, tone: HighlightTone): void {
    if (line.length < 2) return;
    const pos: number[] = [];
    const side = (i: number) => {
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(line.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = (-(b.y - a.y) / l) * half;
      const ny = ((b.x - a.x) / l) * half;
      const p = line[i];
      const y = this.form.height(p.x, p.y) + 0.08;
      return [[p.x + nx, y, p.y + ny], [p.x - nx, y, p.y - ny]];
    };
    for (let i = 0; i < line.length - 1; i++) {
      const [a, b] = side(i);
      const [c, d] = side(i + 1);
      pos.push(...a, ...c, ...b, ...b, ...c, ...d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(geo, this.plateMats[tone]);
    m.renderOrder = 6;
    this.highlightGroup.add(m);
  }

  /** Mark a building's footprint (and its modules'). */
  highlightBuilding(b: Building, tone: HighlightTone): void {
    clear(this.highlightGroup);
    for (const r of this.world.rectsOf(b)) this.plate(r, this.floorOf(b), tone);
    this.stage.requestRender();
  }

  /** Everything picked to bulldoze. */
  showMarks(tiles: Tile[], buildings: Building[]): void {
    clear(this.ghostGroup);
    clear(this.highlightGroup);
    for (const b of buildings) for (const r of this.world.rectsOf(b)) this.plate(r, this.floorOf(b), 'bad');
    this.addTiles(tiles, 'bad');
  }

  hideGhost(): void {
    if (!this.ghostGroup.children.length && !this.highlightGroup.children.length) return;
    clear(this.ghostGroup);
    clear(this.highlightGroup);
    this.stage.requestRender();
  }

  /** Show check-in previews for rooms (replaces any previous set). */
  showRoomMarks(marks: RoomMark[]): void {
    this.clearRoomMarks();
    for (const mk of marks) {
      const b = this.world.building(mk.id);
      if (!b) continue;
      const r = this.world.rectOf(b);
      const top = this.floorOf(b);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(r.w + 0.4, r.h + 0.4).rotateX(-Math.PI / 2), this.tileMats[mk.tone]);
      plate.position.set(r.x, top + 0.06, r.y);
      plate.rotation.y = r.a;
      plate.renderOrder = 2;
      this.marksGroup.add(plate);
      const sprite = labelSprite(mk.label, mk.tone);
      sprite.position.set(r.x, top + 2.0 + ((mk.floors ?? 1) - 1) * 0.62, r.y);
      this.marksGroup.add(sprite);
      sprite.userData.face = mk.face;
      sprite.renderOrder = mk.face ? 31 : 30;
      this.marks.set(mk.id, sprite);
    }
    this.focusRoomMark(null);
  }

  private focusedMark: number | null = null;
  private markSpan = 0;

  /** Enlarge one room's bubble (the room under the finger while dragging). */
  focusRoomMark(id: number | null): void {
    this.focusedMark = id;
    this.markSpan = this.stage.viewSpan;
    for (const [k, sp] of this.marks) {
      const far = sp.userData.face ? Math.min(2.6, Math.max(1, this.stage.viewSpan / 20)) : 1;
      const f = (k === id ? 1.35 : 1) * far;
      sp.scale.set(sp.userData.w * f, sp.userData.h * f, 1);
    }
    this.stage.requestRender();
  }

  clearRoomMarks(): void {
    if (!this.marksGroup.children.length) return;
    for (const c of [...this.marksGroup.children]) {
      if (c instanceof THREE.Sprite) {
        c.material.map?.dispose();
        c.material.dispose();
      }
    }
    clear(this.marksGroup);
    this.marks.clear();
    this.stage.requestRender();
  }

  highlight(tiles: Tile[], tone: HighlightTone): void {
    clear(this.highlightGroup);
    this.addTiles(tiles, tone);
  }

  private addTiles(tiles: Tile[], tone: HighlightTone): void {
    const inside = tiles.filter((t) => this.world.inBounds(t.x, t.y));
    if (inside.length) {
      const m = new THREE.Mesh(this.drape(inside, 0.07), this.tileMats[tone]);
      m.renderOrder = 2;
      this.highlightGroup.add(m);
    }
    this.stage.requestRender();
  }

  /** Tiles as one sheet lying on the ground (it follows the height samples exactly). */
  private drape(tiles: Tile[], lift: number): THREE.BufferGeometry {
    const pos: number[] = [];
    const y = (x: number, z: number) => Math.max(-0.34, this.form.height(x, z)) + lift;
    for (const t of tiles)
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 2; j++) {
          const x0 = t.x + i / 2;
          const z0 = t.y + j / 2;
          const x1 = x0 + 0.5;
          const z1 = z0 + 0.5;
          const a = [x0, y(x0, z0), z0], b = [x0, y(x0, z1), z1], c = [x1, y(x1, z1), z1], d = [x1, y(x1, z0), z0];
          pos.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    return g;
  }
}

/** Remove children (geometries are small and recreated; shared materials are kept). */
function clear(g: THREE.Group): void {
  for (const c of [...g.children]) {
    g.remove(c);
    c.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== undefined) o.geometry.dispose();
    });
  }
}

/** A rounded speech-bubble label drawn on a canvas, always facing the camera. */
function labelSprite(text: string, tone: HighlightTone): THREE.Sprite {
  const { fill: color, ink } = BUBBLES[tone];
  const scale = 4;
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d')!;
  const font = `800 ${15 * scale}px ui-rounded, system-ui, sans-serif`;
  ctx.font = font;
  const tw = ctx.measureText(text).width;
  const pad = 9 * scale;
  c.width = Math.ceil(tw + pad * 2);
  c.height = 30 * scale + 8 * scale;
  ctx.font = font;
  const bh = 30 * scale;
  ctx.fillStyle = 'rgba(20, 50, 58, 0.25)';
  roundRect2d(ctx, 0, 3 * scale, c.width, bh, bh / 2);
  ctx.fill();
  ctx.fillStyle = color;
  roundRect2d(ctx, 0, 0, c.width, bh, bh / 2);
  ctx.fill();
  // Little pointer under the bubble.
  ctx.beginPath();
  ctx.moveTo(c.width / 2 - 6 * scale, bh - 1);
  ctx.lineTo(c.width / 2 + 6 * scale, bh - 1);
  ctx.lineTo(c.width / 2, bh + 7 * scale);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, bh / 2 + scale);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const sp = new THREE.Sprite(m);
  const h = 0.62;
  const w = (h * c.width) / c.height;
  sp.scale.set(w, h, 1);
  sp.userData = { w, h };
  sp.center.set(0.5, 0);
  sp.renderOrder = 10;
  return sp;
}

function roundRect2d(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}



function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) c.geometry.dispose();
  });
}


function rectTiles(p: { x: number; y: number; w: number; h: number }): Tile[] {
  const out: Tile[] = [];
  for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) out.push({ x, y });
  return out;
}

/** A building updated to another size stays on its old plot: stretch it to match. */
function onPlot(model: THREE.Group, b: Building): THREE.Group {
  if (!b.plot) return model;
  const g = new THREE.Group();
  const { w, h } = BUILDINGS[b.kind];
  model.scale.set(b.plot.w / w, Math.sqrt((b.plot.w * b.plot.h) / (w * h)), b.plot.h / h);
  g.add(model);
  return g;
}
