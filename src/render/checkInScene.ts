import * as THREE from 'three';
import { BAR_AT, LINKS, POOL_AT, ROOMS, type CGuest } from '../sim/checkin';
import { BOTTOMS, HAIRS, SHIRTS, SKIN } from './guestView';
import { clipFrames, guestFigures, guestMesh, type GuestFigure } from './guestModels';
import { cached, mat } from './kit';
import { buildingModel, mergeByMaterial, palm } from './models';

/** The island's own lens and angle. */
const FOV = 30;
const YAW = Math.PI / 4;
const PITCH = THREE.MathUtils.degToRad(47);
const ACROSS = new THREE.Vector3(Math.cos(YAW), 0, -Math.sin(YAW));
const NEARER = new THREE.Vector3(Math.sin(YAW), 0, Math.cos(YAW));
/** From the board (across, towards you) to the ground. */
const ground = (u: number, v: number, y = 0) => new THREE.Vector3(0, y, 0).addScaledVector(ACROSS, u).addScaledVector(NEARER, v);

const HOUSE = { 1: { kind: 'basicRooms', scale: 1.75 }, 2: { kind: 'standardRooms', scale: 1.75 }, 3: { kind: 'suites', scale: 1.3 } } as const;
const PEOPLE: Record<CGuest, number> = { backpacker: 1, couple: 2, family: 4, party: 4, wellness: 1, vip: 1 };
const MAX_FIGURES = 60;

/** `good`, `bad`: what a neighbour would think. `on`: the room under your finger. */
export type Tone = 'none' | 'on' | 'good' | 'bad';

interface House {
  model: THREE.Group;
  pad: THREE.Mesh;
  scale: number;
  at: THREE.Vector3;
  /** Spring for the squash when somebody moves in: how far from its rest height, and its speed. */
  squash: number;
  speed: number;
  lift: number;
  liftGoal: number;
}
interface Tenants {
  type: CGuest;
  seed: number;
  /** Seconds since they moved in, or since they last cheered. */
  cheer: number;
  glad: boolean;
}

/**
 * The little island of the check-in challenge: ten rooms, a pool and a bar, all on one screen. It
 * has its own renderer, and draws only while the challenge is open.
 */
export class CheckInScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 300);
  private houses: House[] = [];
  private paths: THREE.Mesh[] = [];
  private tenants: Array<Tenants | null> = ROOMS.map(() => null);
  private crowds: Array<{ fig: GuestFigure; mesh: THREE.InstancedMesh; n: number }> = [];
  private time = 0;
  still = false;
  private c = new THREE.Color();
  private pads = {
    none: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }),
    on: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false }),
    good: new THREE.MeshBasicMaterial({ color: '#35c968', transparent: true, opacity: 0.7, depthWrite: false }),
    bad: new THREE.MeshBasicMaterial({ color: '#ff5a4f', transparent: true, opacity: 0.7, depthWrite: false }),
  };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.scene.background = new THREE.Color('#35afc6');
    this.scene.add(new THREE.HemisphereLight('#fff6e0', '#4a8a9a', 1.6));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
    sun.position.set(-14, 32, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 });
    this.scene.add(sun, sun.target);
    this.land();
    for (const r of ROOMS) {
      const { kind, scale } = HOUSE[r.tier];
      const model = mergeByMaterial(buildingModel(kind));
      const at = ground(r.u, r.v);
      model.position.copy(at);
      model.scale.setScalar(scale);
      const pad = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.35, 40).rotateX(-Math.PI / 2), this.pads.none);
      pad.position.copy(at).setY(0.05);
      pad.renderOrder = 2;
      this.scene.add(model, pad);
      this.houses.push({ model, pad, scale, at, squash: 0, speed: 0, lift: 0, liftGoal: 0 });
    }
    for (const fig of guestFigures()) {
      const mesh = guestMesh(fig, MAX_FIGURES);
      this.scene.add(mesh);
      this.crowds.push({ fig, mesh, n: 0 });
    }
  }

  /** Sand, grass, the paths between neighbours, the pool, the bar and the palms. */
  private land(): void {
    // A long, soft-edged island: the same outline a little bigger for each layer down.
    const layer = (rx: number, ry: number, y: number, material: THREE.Material) => {
      const shape = new THREE.Shape();
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const wob = 1 + 0.035 * Math.sin(a * 3 + 1) + 0.025 * Math.sin(a * 5 + 2.2);
        const p = ground(Math.cos(a) * rx * wob, Math.sin(a) * ry * wob);
        if (i) shape.lineTo(p.x, -p.z);
        else shape.moveTo(p.x, -p.z);
      }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2), material);
      m.position.y = y;
      m.receiveShadow = true;
      this.scene.add(m);
    };
    const shoal = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    layer(23, 17, -0.5, shoal('#58cfd2', 0.55));
    layer(20, 14.4, -0.45, shoal('#8fe6db', 0.65));
    layer(17.6, 12.2, -0.2, mat('#f2deaa', 'grain'));
    layer(15.4, 10.2, -0.08, mat('#8ccb58', 'grain'));
    for (const [a, b] of LINKS) {
      const p = ground(ROOMS[a].u, ROOMS[a].v);
      const q = ground(ROOMS[b].u, ROOMS[b].v);
      const path = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, p.distanceTo(q)), mat('#ead9b4', 'paving'));
      path.position.copy(p).add(q).multiplyScalar(0.5).setY(-0.03);
      path.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
      path.receiveShadow = true;
      this.scene.add(path);
      this.paths.push(path);
    }
    const put = (g: THREE.Object3D, u: number, v: number, scale: number, turn = 0) => {
      const m = mergeByMaterial(g);
      m.position.copy(ground(u, v));
      m.scale.setScalar(scale);
      m.rotation.y = turn;
      this.scene.add(m);
    };
    put(buildingModel('pool'), POOL_AT.u, POOL_AT.v, 1.15);
    put(buildingModel('beachBar'), BAR_AT.u, BAR_AT.v, 1.5);
    const palms: Array<[number, number, number]> = [
      [-14.6, -3.6, 1.9], [-13, 5.4, 2.1], [-6.6, -9.4, 1.8], [0, -10, 2], [6.2, -9, 1.9], [13.4, -3.4, 2.1], [14, 5.6, 1.8], [3.9, 10.6, 1.9], [-3.4, 10.6, 2.1], [-9.6, 9.4, 1.7], [11, 9, 2.1], [-8.4, -1.6, 1.6], [9.6, -1.2, 1.5],
    ];
    palms.forEach(([u, v, s], i) => put(palm(1.2 + (i % 3) * 0.15, 0.15 + (i % 4) * 0.06), u, v, s, i * 1.7));
    const parasol = cached({ color: '#e0704f' });
    for (const [u, v] of [[-15.6, 1.4], [15.8, 1], [-1, 11.6]]) {
      const top = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.4, 8), parasol);
      top.position.copy(ground(u, v, 1.5));
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.5, 6), mat('#ffffff'));
      pole.position.copy(ground(u, v, 0.7));
      top.castShadow = pole.castShadow = true;
      this.scene.add(top, pole);
    }
  }

  // ---------- who's where ----------

  moveIn(room: number, type: CGuest, seed: number, glad: boolean): void {
    this.tenants[room] = { type, seed, cheer: 0, glad };
    if (!this.still) this.houses[room].speed = -5.5;
  }

  moveOut(room: number): void {
    this.tenants[room] = null;
  }

  /** The neighbours look up when someone moves in next door. */
  react(room: number, glad: boolean): void {
    const t = this.tenants[room];
    if (t) Object.assign(t, { cheer: 0, glad });
  }

  clear(): void {
    this.tenants.fill(null);
    this.tones(ROOMS.map(() => 'none'));
  }

  /** Light up the room you're over and its neighbours; the room itself lifts a little. */
  tones(tones: Tone[]): void {
    this.houses.forEach((h, i) => {
      h.pad.material = this.pads[tones[i]];
      h.liftGoal = tones[i] === 'on' ? 0.55 : 0;
    });
    const on = tones.indexOf('on');
    LINKS.forEach(([a, b], i) => {
      const other = a === on ? b : b === on ? a : -1;
      const t = other >= 0 ? tones[other] : 'none';
      this.paths[i].material = t === 'good' ? mat('#35c968') : t === 'bad' ? mat('#ff5a4f') : mat('#ead9b4', 'paving');
    });
  }

  // ---------- the picture ----------

  /** `top`, `bottom`: pixels taken by the bars, so the board sits between them. */
  resize(top = 0, bottom = 0): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    const cam = this.camera;
    cam.aspect = w / h;
    // Far enough back for the whole board to show in the part that's free.
    const free = Math.max(0.35, (h - top - bottom) / h);
    const t = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const wide = 14.6 / (t * cam.aspect) + 4;
    const tall = (8.6 * Math.sin(PITCH) + 1.5) / (t * free) + 5;
    const d = Math.max(wide, tall);
    const away = new THREE.Vector3().addScaledVector(NEARER, Math.cos(PITCH)).setY(Math.sin(PITCH));
    cam.position.copy(ground(0, 0.2)).addScaledVector(away, d);
    cam.lookAt(ground(0, 0.2));
    cam.setViewOffset(w, h, 0, (bottom - top) / 2, w, h);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
  }

  /** Where a room is on the canvas, in pixels: `up` above the ground. */
  screenOf(room: number, up = 0): { x: number; y: number } {
    const v = this.houses[room].at.clone().setY(up).project(this.camera);
    return { x: ((v.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - v.y) / 2) * this.canvas.clientHeight };
  }

  /** The room nearest a point on the canvas, if it's near enough to mean it. */
  roomAt(x: number, y: number): number | null {
    let best: number | null = null;
    // Half the way to the next room, so there's hardly a gap between them.
    let near = Math.abs(this.screenOf(8).x - this.screenOf(7).x) * 0.62;
    for (const r of ROOMS) {
      const p = this.screenOf(r.id, 0.9);
      const d = Math.hypot(p.x - x, (p.y - y) * 1.1);
      if (d < near) [near, best] = [d, r.id];
    }
    return best;
  }

  draw(dt: number): void {
    this.time += dt;
    for (const h of this.houses) {
      // A stiff spring, settled for good once it hardly moves.
      const n = Math.min(4, Math.max(1, Math.ceil(dt / 0.012)));
      for (let i = 0; i < n; i++) {
        h.speed += (-260 * h.squash - 15 * h.speed) * (Math.min(dt, 0.05) / n);
        h.squash += h.speed * (Math.min(dt, 0.05) / n);
      }
      if (Math.abs(h.squash) < 0.002 && Math.abs(h.speed) < 0.02) h.squash = h.speed = 0;
      h.lift = this.still ? h.liftGoal : h.lift + (h.liftGoal - h.lift) * (1 - Math.exp(-16 * dt));
      h.model.scale.set(h.scale * (1 - h.squash * 0.5), h.scale * (1 + h.squash), h.scale * (1 - h.squash * 0.5));
      h.model.position.y = h.lift;
    }
    this.people(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private people(dt: number): void {
    if (!this.crowds.length) return;
    for (const c of this.crowds) c.n = 0;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), YAW);
    this.tenants.forEach((t, room) => {
      if (!t) return;
      t.cheer += dt;
      for (let k = 0; k < PEOPLE[t.type]; k++) {
        const crowd = this.crowds[(t.seed + k) % this.crowds.length];
        if (crowd.n >= MAX_FIGURES) continue;
        const i = crowd.n++;
        const child = t.type === 'family' && k >= 2;
        const s = child ? 1.5 : 2.1;
        // They step out in front: glad ones hop, the others just stand there.
        const beat = t.cheer - k * 0.08;
        const hop = t.glad && !this.still && beat > 0 && beat < 1.2 ? Math.abs(Math.sin(beat * Math.PI * 2.5)) * 0.55 * (1 - beat / 1.2) : 0;
        const p = ground(ROOMS[room].u + (k - (PEOPLE[t.type] - 1) / 2) * 0.75, ROOMS[room].v + 2.35 + (k % 2) * 0.25, hop);
        crowd.mesh.setMatrixAt(i, m.compose(p, q, new THREE.Vector3(s, s, s)));
        const geo = crowd.mesh.geometry;
        const [a, b, f] = clipFrames(crowd.fig, 'idle', this.time + k * 0.4 + room, 0.25);
        (geo.attributes.iAnim as THREE.InstancedBufferAttribute).setXYZ(i, a, b, f);
        const paint = (name: string, list: string[], n: number) => {
          this.c.set(list[n % list.length]);
          (geo.attributes[name] as THREE.InstancedBufferAttribute).setXYZ(i, this.c.r, this.c.g, this.c.b);
        };
        paint('iTop', SHIRTS[t.type], t.seed + k);
        paint('iSkin', SKIN, t.seed + k * 2);
        paint('iBottom', BOTTOMS, t.seed + k * 3);
        paint('iHair', HAIRS, t.seed * 3 + k);
      }
    });
    for (const c of this.crowds) {
      c.mesh.count = c.n;
      c.mesh.instanceMatrix.needsUpdate = true;
      for (const a of ['iAnim', 'iTop', 'iSkin', 'iBottom', 'iHair']) (c.mesh.geometry.attributes[a] as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
  }
}
