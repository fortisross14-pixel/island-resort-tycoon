import * as THREE from 'three';
import { Kit, PALETTE as P } from './kit';
import { mergeByMaterial } from './models';
import { itemModel } from './interiorModels';
import { USES, doorColumn, edgeInfo, stairsCell, type Interior, type Item, type Room } from '../sim/mainBuilding';

/** Inside walls are cut low, and so are the outside walls on your side: you look over them. */
const WALL = 0.42;
const LOW = 0.12;
const T = 0.07;
/** The same lens and angle as the island. */
const FOV = 30;
const START = { yaw: Math.PI / 4, pitch: THREE.MathUtils.degToRad(44) };
const PLAN_PITCH = THREE.MathUtils.degToRad(84);

export interface Ghost {
  ok: boolean;
  cells?: number[];
  edges?: number[];
  item?: Item;
}

/**
 * One floor of the Main Building in 3D, for the editor: tinted rooms, low cut-away walls with
 * doors, the furniture, and a ghost of what you're about to do. It has its own renderer and
 * draws only when something changes. It looks from the same angle as the island and turns like it;
 * `plan` looks from above instead.
 */
export class InteriorScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
  private content = new THREE.Group();
  private ghost = new THREE.Group();
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private w = 1;
  private h = 1;
  private zoom = 1;
  private pan = { x: 0, y: 0 };
  private yaw = START.yaw;
  private yawGoal = START.yaw;
  private pitch = START.pitch;
  private distance = 20;
  /** Looking straight down. */
  plan = false;
  /** The outside walls, tall and cut, by the way they face. */
  private sides: Array<{ x: number; z: number; tall: THREE.Object3D; cut: THREE.Object3D }> = [];
  /** Where each piece of furniture is, for picking it by its sides and top too. */
  private boxes: THREE.Box3[] = [];
  /** Called whenever the picture changes, so labels can follow. */
  onDraw: () => void = () => {};
  private mats = {
    ok: new THREE.MeshBasicMaterial({ color: '#35c968', transparent: true, opacity: 0.55, depthWrite: false }),
    bad: new THREE.MeshBasicMaterial({ color: '#ff5a4f', transparent: true, opacity: 0.6, depthWrite: false }),
    pick: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false }),
  };

  /** `wall`: how tall the outside walls stand. */
  constructor(readonly canvas: HTMLCanvasElement, private wall = 0.62) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Shadows change with the plan, not with the ghost under your finger.
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.add(new THREE.HemisphereLight('#fff6e0', '#8aa0a8', 1.8));
    const sun = new THREE.DirectionalLight('#fff1d6', 1.9);
    sun.position.set(-5, 14, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13 });
    this.scene.add(sun, sun.target, this.content, this.ghost);
  }

  private at(x: number, y: number): [number, number] {
    return [x - this.w / 2, y - this.h / 2];
  }

  show(w: number, h: number, floor: number, int: Interior, rooms: Room[], picked: Room | null): void {
    if (w !== this.w || h !== this.h) this.resetView();
    this.w = w;
    this.h = h;
    this.clear(this.content);
    this.sides = [];
    const fl = int.floors[floor];
    const k = new Kit();
    k.box(w + 0.5, 0.12, h + 0.5, '#cdbf9f', 0, -0.14, 0);
    k.box(w + 2.4, 0.1, h + 2.4, '#8fc565', 0, -0.24, 0);
    const tint = new Map<number, string>();
    for (const r of rooms) if (r.floor === floor) for (const i of r.cells) tint.set(i, USES[r.use].color);
    for (let i = 0; i < w * h; i++) {
      const [x, z] = this.at((i % w) + 0.5, Math.floor(i / w) + 0.5);
      const c = new THREE.Color(tint.get(i) ?? '#efe3cb');
      if (((i % w) + Math.floor(i / w)) % 2) c.offsetHSL(0, 0, -0.025);
      k.box(1, 0.02, 1, `#${c.getHexString()}`, x, -0.02, z);
    }
    // Outer walls, with windows; the ones on your side are cut down so you can see in.
    const door = floor === 0 ? doorColumn(int, w) : -1;
    const [left, back] = this.at(0, 0);
    const H = this.wall;
    const pane = { y: H * 0.36, h: H * 0.4 };
    for (const [nx, nz] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const len = nz ? w : h;
      const make = (tall: boolean) => {
        const g = new Kit();
        const put = (l: number, hh: number, t: number, col: string, along: number, y: number, out: number) =>
          nz ? g.box(l, hh, t, col, along, y, nz * (h / 2 + out)) : g.box(t, hh, l, col, nx * (w / 2 + out), y, along);
        for (let n = 0; n < len; n++) {
          const at = n + 0.5 - len / 2;
          const gap = nz === 1 && n === door;
          if (!gap) put(1, tall ? H : LOW, T, '#fff4e2', at, 0, T / 2);
          else if (tall) put(1, H - 0.62, T, '#fff4e2', at, 0.62, T / 2);
          if (!tall || gap) continue;
          for (const out of [-0.005, T + 0.005]) {
            put(0.58, pane.h + 0.08, 0.02, '#ffffff', at, pane.y - 0.04, out);
            put(0.5, pane.h, 0.03, '#8fd0ea', at, pane.y, out);
          }
        }
        // Corner posts belong to the back and front.
        if (nz) for (const c of [-1, 1]) g.box(T, tall ? H : LOW, T, '#fff4e2', c * (w / 2 + T / 2), 0, nz * (h / 2 + T / 2));
        if (tall || nz !== 1 || door < 0) put(len + T * 2, 0.03, T + 0.04, '#d9b48a', 0, tall ? H : LOW, T / 2);
        else for (const [from, to] of [[0, door], [door + 1, len]]) if (to > from) put(to - from, 0.03, T + 0.04, '#d9b48a', (from + to - len) / 2, LOW, T / 2);
        const m = mergeByMaterial(g.g);
        m.traverse((o) => {
          if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
        });
        this.content.add(m);
        return m;
      };
      this.sides.push({ x: nx, z: nz, tall: make(true), cut: make(false) });
    }
    if (door >= 0) {
      k.box(0.86, 0.015, 0.5, '#3fa7a0', left + door + 0.5, 0, h / 2 - 0.25);
      for (const s of [-0.48, 0.48]) k.box(0.08, 0.6, 0.12, '#3fa7a0', left + door + 0.5 + s, 0, h / 2 + 0.03);
    }
    const doors = new Set(fl.doors);
    for (const e of fl.walls) {
      const i = edgeInfo(w, h, e);
      const [x, z] = this.at(i.x, i.y);
      const cx = i.vertical ? x : x + 0.5;
      const cz = i.vertical ? z + 0.5 : z;
      const bar = (len: number, y: number, hh: number, col: string, off = 0, t = T) =>
        i.vertical ? k.box(t, hh, len, col, cx, y, cz + off) : k.box(len, hh, t, col, cx + off, y, cz);
      if (doors.has(e)) {
        for (const s of [-0.41, 0.41]) bar(0.18 + T, 0, WALL, '#fffaf0', s);
        for (const s of [-0.3, 0.3]) bar(0.05, 0, WALL + 0.04, '#b9693f', s, T + 0.05);
        bar(0.56, 0, 0.012, '#b9693f');
      } else {
        bar(1 + T, 0, WALL, '#fffaf0');
        bar(1 + T, WALL, 0.02, '#d9b48a');
      }
    }
    // A single room (the room designer) has none.
    const s = stairsCell(int);
    const [sx, sz] = this.at((s % w) + 0.5, Math.floor(s / w) + 0.5);
    if (s >= 0) for (let n = 0; n < 5; n++) k.box(0.84, 0.07 + n * 0.08, 0.18, n % 2 ? P.wood : P.woodLight, sx, 0, sz + 0.36 - n * 0.18);
    this.boxes = [];
    for (const it of fl.items) {
      const m = this.placed(it);
      m.updateMatrixWorld(true);
      this.boxes.push(new THREE.Box3().setFromObject(m));
      k.g.add(m);
    }
    const all = mergeByMaterial(k.g);
    all.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    this.content.add(all);
    const lines: number[] = [];
    for (let x = 1; x < w; x++) lines.push(left + x, 0.006, back, left + x, 0.006, -back);
    for (let y = 1; y < h; y++) lines.push(left, 0.006, back + y, -left, 0.006, back + y);
    this.content.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)), new THREE.LineBasicMaterial({ color: '#9b8a66', transparent: true, opacity: 0.35 })));
    if (picked && picked.floor === floor) this.content.add(...picked.cells.map((i) => this.tile(i, this.mats.pick)));
    this.fit();
    this.renderer.shadowMap.needsUpdate = true;
    this.render();
  }

  private placed(it: Item): THREE.Group {
    const m = itemModel(it.kind);
    const [x, z] = this.at(it.x + 0.5, it.y + 0.5);
    m.position.set(x, 0, z);
    m.rotation.y = (-it.rot * Math.PI) / 2;
    return m;
  }

  private tile(i: number, mat: THREE.Material): THREE.Mesh {
    const q = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 0.98).rotateX(-Math.PI / 2), mat);
    const [x, z] = this.at((i % this.w) + 0.5, Math.floor(i / this.w) + 0.5);
    q.position.set(x, 0.02, z);
    return q;
  }

  /** What a tap would do, green if it can, red if not; null hides it. */
  setGhost(g: Ghost | null): void {
    this.clear(this.ghost);
    if (g) {
      const mat = this.mats[g.ok ? 'ok' : 'bad'];
      for (const i of g.cells ?? []) this.ghost.add(this.tile(i, mat));
      for (const e of g.edges ?? []) {
        const i = edgeInfo(this.w, this.h, e);
        const [x, z] = this.at(i.x, i.y);
        const b = new THREE.Mesh(new THREE.BoxGeometry(i.vertical ? 0.16 : 1.05, WALL + 0.06, i.vertical ? 1.05 : 0.16), mat);
        b.position.set(i.vertical ? x : x + 0.5, WALL / 2, i.vertical ? z + 0.5 : z);
        this.ghost.add(b);
      }
      if (g.item) {
        const m = this.placed(g.item);
        m.traverse((o) => {
          if (o instanceof THREE.Mesh) o.material = mat;
        });
        this.ghost.add(m, this.tile(g.item.y * this.w + g.item.x, mat));
      }
    }
    this.render();
  }

  private clear(g: THREE.Group): void {
    for (const c of [...g.children]) {
      c.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      g.remove(c);
    }
  }

  /** The piece of furniture under a screen point, sides and top included, as its number on this floor. */
  itemUnder(clientX: number, clientY: number): number {
    if (!this.pointAt(clientX, clientY)) return -1;
    const hit = new THREE.Vector3();
    let best = -1;
    let near = Infinity;
    this.boxes.forEach((b, i) => {
      if (!this.ray.ray.intersectBox(b, hit)) return;
      const d = hit.distanceTo(this.ray.ray.origin);
      if (d < near) [near, best] = [d, i];
    });
    return best;
  }

  /** The spot on the floor under a screen point, in tiles; may be outside the walls. `up`: at that height instead. */
  pointAt(clientX: number, clientY: number, up = 0): { x: number; y: number } | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    this.plane.constant = -up;
    return this.ray.ray.intersectPlane(this.plane, p) ? { x: p.x + this.w / 2, y: p.z + this.h / 2 } : null;
  }

  /** Where a spot on the floor (or `up` above it) is on the canvas, in pixels. */
  screenOf(x: number, y: number, up = 0.02): { x: number; y: number } {
    const [wx, wz] = this.at(x, y);
    const v = new THREE.Vector3(wx, up, wz).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }

  /** Pixels a tile takes on screen, for sizing labels. */
  get tilePx(): number {
    return this.canvas.clientHeight / (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  }

  zoomBy(f: number): void {
    this.zoom = Math.max(1, Math.min(4, this.zoom * f));
    if (this.zoom === 1) this.pan = { x: 0, y: 0 };
    this.fit();
    this.render();
  }

  /** Slide the plan with the finger. */
  panBy(dx: number, dy: number): void {
    if (this.zoom === 1) return;
    const [mx, my] = [dx / this.tilePx, dy / this.tilePx / Math.max(0.35, Math.sin(this.pitch))];
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    this.pan.x -= mx * c + my * s;
    this.pan.y -= my * c - mx * s;
    this.fit();
    this.render();
  }

  /** Turn and tilt by hand (radians). */
  orbit(dYaw: number, dPitch: number): void {
    this.yaw = this.yawGoal = this.yaw + dYaw;
    if (!this.plan) this.pitch = THREE.MathUtils.clamp(this.pitch + dPitch, THREE.MathUtils.degToRad(26), THREE.MathUtils.degToRad(76));
    this.fit();
    this.render();
  }

  /** A quarter turn, so the walls end up square to you as they were. */
  turn(dir: 1 | -1): void {
    this.yawGoal += (dir * Math.PI) / 2;
    if (document.documentElement.classList.contains('reduce-motion')) this.yaw = this.yawGoal;
    this.fit();
    this.render();
  }

  /** From above, or from the island's angle. */
  setPlan(on: boolean): void {
    this.plan = on;
    this.pitch = on ? PLAN_PITCH : START.pitch;
    this.yaw = this.yawGoal = on ? 0 : START.yaw;
    this.fit();
    this.render();
  }

  resetView(): void {
    this.zoom = 1;
    this.pan = { x: 0, y: 0 };
  }

  resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.fit();
    this.render();
  }

  private fit(): void {
    const { clientWidth: cw, clientHeight: ch } = this.canvas;
    const aspect = cw && ch ? cw / ch : 1.4;
    const cam = this.camera;
    cam.aspect = aspect;
    const flat = Math.cos(this.pitch);
    const away = new THREE.Vector3(Math.sin(this.yaw) * flat, Math.sin(this.pitch), Math.cos(this.yaw) * flat);
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const up = new THREE.Vector3().crossVectors(away, right);
    // Far enough back for every corner to show.
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    // On a wide enough stage, leave room at the sides for the buttons.
    const wide = aspect * (cw > 560 ? 1 - 132 / cw : 1);
    let d = 1;
    const v = new THREE.Vector3();
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        for (const y of [-0.1, this.wall]) {
          v.set((x * (this.w + 0.7)) / 2, y - this.wall / 2, (z * (this.h + 0.7)) / 2);
          d = Math.max(d, v.dot(away) + Math.max(Math.abs(v.dot(right)) / (t * wide), Math.abs(v.dot(up)) / t));
        }
    this.distance = d / this.zoom;
    this.pan.x = THREE.MathUtils.clamp(this.pan.x, -this.w / 2, this.w / 2);
    this.pan.y = THREE.MathUtils.clamp(this.pan.y, -this.h / 2, this.h / 2);
    const at = new THREE.Vector3(this.pan.x, this.wall / 2, this.pan.y);
    cam.position.copy(at).addScaledVector(away, this.distance);
    cam.up.copy(up);
    cam.lookAt(at);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    for (const s of this.sides) {
      const near = this.plan || s.x * Math.sin(this.yaw) + s.z * Math.cos(this.yaw) > 0.02;
      if (s.cut.visible !== near || s.tall.visible === near) this.renderer.shadowMap.needsUpdate = true;
      s.cut.visible = near;
      s.tall.visible = !near;
    }
  }

  private queued = 0;
  /** Draw on the next frame: many pointer moves make one picture. */
  render(): void {
    if (this.queued) return;
    this.queued = requestAnimationFrame(() => {
      this.queued = 0;
      const left = this.yawGoal - this.yaw;
      if (left) {
        this.yaw = Math.abs(left) < 0.01 ? this.yawGoal : this.yaw + left * 0.2;
        this.fit();
        this.render();
      }
      this.renderer.render(this.scene, this.camera);
      this.onDraw();
    });
  }
}
