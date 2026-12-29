import * as THREE from 'three';
import { Kit, PALETTE as P } from './kit';
import { mergeByMaterial } from './models';
import { itemModel } from './interiorModels';
import { USES, doorColumn, edgeInfo, stairsCell, type Interior, type Item, type Room } from '../sim/mainBuilding';

const WALL = 0.42;
const T = 0.07;

export interface Ghost {
  ok: boolean;
  cells?: number[];
  edges?: number[];
  item?: Item;
}

/**
 * One floor of the Main Building in 3D, for the editor: tinted rooms, low cut-away walls with
 * doors, the furniture, and a ghost of what you're about to do. It has its own renderer and
 * draws only when something changes. Pinch, wheel or drag to look around.
 */
export class InteriorScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  private content = new THREE.Group();
  private ghost = new THREE.Group();
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private w = 1;
  private h = 1;
  private zoom = 1;
  private pan = { x: 0, y: 0 };
  /** Called whenever the picture changes, so labels can follow. */
  onDraw: () => void = () => {};
  private mats = {
    ok: new THREE.MeshBasicMaterial({ color: '#35c968', transparent: true, opacity: 0.55, depthWrite: false }),
    bad: new THREE.MeshBasicMaterial({ color: '#ff5a4f', transparent: true, opacity: 0.6, depthWrite: false }),
    pick: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.4, depthWrite: false }),
  };

  constructor(readonly canvas: HTMLCanvasElement) {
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
    const fl = int.floors[floor];
    const k = new Kit();
    k.box(w + 0.5, 0.1, h + 0.5, '#cdbf9f', 0, -0.12, 0);
    const tint = new Map<number, string>();
    for (const r of rooms) if (r.floor === floor) for (const i of r.cells) tint.set(i, USES[r.use].color);
    for (let i = 0; i < w * h; i++) {
      const [x, z] = this.at((i % w) + 0.5, Math.floor(i / w) + 0.5);
      const c = new THREE.Color(tint.get(i) ?? '#efe3cb');
      if (((i % w) + Math.floor(i / w)) % 2) c.offsetHSL(0, 0, -0.025);
      k.box(1, 0.02, 1, `#${c.getHexString()}`, x, -0.02, z);
    }
    // Outer walls: lower at the front so you can see in, with the front door left open.
    const door = floor === 0 ? doorColumn(int, w) : -1;
    const [left, back] = this.at(0, 0);
    k.box(w + T * 2, WALL, T, '#fff4e2', 0, 0, back - T / 2);
    for (const s of [-1, 1]) k.box(T, WALL, h, '#fff4e2', s * (w / 2 + T / 2), 0, 0);
    for (let x = 0; x < w; x++) if (x !== door) k.box(1, 0.16, T, '#fff4e2', left + x + 0.5, 0, h / 2 + T / 2);
    // Windows along the back and sides.
    for (let x = 0; x < w; x++) k.box(0.5, 0.18, 0.02, '#8fd0ea', left + x + 0.5, 0.16, back + 0.005);
    for (let y = 0; y < h; y++) for (const s of [-1, 1]) k.box(0.02, 0.18, 0.5, '#8fd0ea', s * (w / 2 - 0.005), 0.16, back + y + 0.5);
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
    for (const it of fl.items) k.g.add(this.placed(it));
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

  /** The spot on the floor under a screen point, in tiles; may be outside the walls. */
  pointAt(clientX: number, clientY: number): { x: number; y: number } | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(this.plane, p) ? { x: p.x + this.w / 2, y: p.z + this.h / 2 } : null;
  }

  /** Where a spot on the floor is on the canvas, in pixels. */
  screenOf(x: number, y: number): { x: number; y: number } {
    const [wx, wz] = this.at(x, y);
    const v = new THREE.Vector3(wx, 0.1, wz).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }

  /** Pixels a tile takes on screen, for sizing labels. */
  get tilePx(): number {
    return this.canvas.clientWidth / (this.camera.right - this.camera.left);
  }

  zoomBy(f: number): void {
    this.zoom = Math.max(1, Math.min(4, this.zoom * f));
    if (this.zoom === 1) this.pan = { x: 0, y: 0 };
    this.fit();
    this.render();
  }

  panBy(dx: number, dy: number): void {
    if (this.zoom === 1) return;
    this.pan.x -= dx / this.tilePx;
    this.pan.y += dy / this.tilePx;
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
    // From the front, steeply down: walls read as walls and tiles stay easy to hit.
    this.camera.position.set(0, 30, 13);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    const tilt = 30 / Math.hypot(30, 13);
    const half = Math.max((this.h * tilt) / 2 + 0.5, (this.w / 2 + 0.5) / aspect) / this.zoom;
    const lim = { x: this.w / 2, y: (this.h * tilt) / 2 };
    this.pan.x = Math.max(-lim.x, Math.min(lim.x, this.pan.x));
    this.pan.y = Math.max(-lim.y, Math.min(lim.y, this.pan.y));
    this.camera.left = this.pan.x - half * aspect;
    this.camera.right = this.pan.x + half * aspect;
    this.camera.top = this.pan.y + half + 0.1;
    this.camera.bottom = this.pan.y - half + 0.1;
    this.camera.updateProjectionMatrix();
  }

  private queued = 0;
  /** Draw on the next frame: many pointer moves make one picture. */
  render(): void {
    if (this.queued) return;
    this.queued = requestAnimationFrame(() => {
      this.queued = 0;
      this.renderer.render(this.scene, this.camera);
      this.onDraw();
    });
  }
}
