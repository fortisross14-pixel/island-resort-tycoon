import * as THREE from 'three';
import { walkHeight } from './terrain';
import { MAX_GUESTS, isMoving, isVisible, type Guest, type Sim } from '../sim/sim';
import { mat } from './models';
import { clipFrames, guestFigures, guestMesh, type GuestClip, type GuestFigure } from './guestModels';
import type { Stage } from './stage';

export const SHIRTS: Record<Guest['type'], string[]> = {
  backpacker: ['#ff9f43', '#f7d046', '#7bc96f', '#4fb0e8'],
  couple: ['#ff7aa8', '#ffffff', '#b38cf0', '#ff6b6b'],
  family: ['#4fb0e8', '#7bc96f', '#ffd166', '#ff9f43'],
  wellness: ['#ffffff', '#c9f0e4', '#e8e0ff'],
  party: ['#ff3fa4', '#9b5cff', '#00d1c1', '#ffe14d'],
  vip: ['#222831', '#f2b441', '#ffffff'],
  business: ['#34495e', '#5d6d7e', '#ffffff'],
};

/** Where each member of a party walks, relative to the first, in tiles. */
const PARTY_OFFSETS: Array<[number, number]> = [
  [0, 0],
  [0.2, 0.12],
  [-0.16, 0.2],
  [0.06, 0.32],
];
export const SKIN = ['#f4cfa8', '#d9a47a', '#a8724c', '#7a4f33'];
export const BOTTOMS = ['#3f6fb5', '#2e2d3a', '#e8dcc0', '#c0392b', '#2ec4b6', '#7a5534', '#ffffff'];
export const HAIRS = ['#2a1d15', '#5a3a22', '#b88a4a', '#e8d08a', '#1a1a1a', '#8a3a22'];

const BROLLY = ['#ff6b6b', '#ffd166', '#4fb0e8', '#7bc96f', '#b38cf0', '#ffffff'];

/** An open umbrella over a guest's head: eight panels and a thin pole. */
function umbrellaMesh(max: number): THREE.InstancedMesh {
  const top = new THREE.ConeGeometry(0.17, 0.08, 8, 1, true).translate(0.05, 0.58, 0.03);
  const mesh = new THREE.InstancedMesh(top, new THREE.MeshStandardMaterial({ roughness: 0.7, side: THREE.DoubleSide, flatShading: true }), max);
  mesh.setColorAt(0, new THREE.Color('#ffffff'));
  mesh.count = 0;
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/**
 * Guests as Blender-built figures (Pass 6 step 3): three outfits, each one instanced mesh with
 * baked animation (idle, walk, lounge), so a crowd costs three draw calls. Each guest faces
 * where they walk and keeps their own skin, clothes and hair. Positions are interpolated
 * between sim ticks for smooth motion at any speed.
 */
export class GuestView {
  private crowds: Array<{ fig: GuestFigure; mesh: THREE.InstancedMesh; n: number }> = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();
  private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);
  private time = 0;
  private ring: THREE.Mesh;
  /** Umbrellas come out in the rain (Pass 9). */
  umbrellas = false;
  private brollies: THREE.InstancedMesh;
  private selected: number | null = null;
  /** Which way each party last faced (radians about y). */
  private facing = new Map<number, number>();

  constructor(
    stage: Stage,
    private sim: Sim,
  ) {
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.28, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ff8a4c', depthWrite: false }),
    );
    this.ring.renderOrder = 3;
    this.ring.visible = false;
    stage.scene.add(this.ring);
    this.brollies = umbrellaMesh(MAX_GUESTS * 4);
    stage.scene.add(this.brollies);
    for (const fig of guestFigures()) {
      const mesh = guestMesh(fig, MAX_GUESTS * 4);
      stage.scene.add(mesh);
      this.crowds.push({ fig, mesh, n: 0 });
    }
  }

  /** Mark one party with a ring (the card being placed). */
  setSelected(id: number | null): void {
    this.selected = id;
  }

  /** alpha = fraction of the way from the previous tick to the current one. */
  update(alpha: number, dtReal: number): void {
    this.time += dtReal;
    this.ring.visible = false;
    if (!this.crowds.length) return;
    for (const c of this.crowds) c.n = 0;
    let wet = 0;
    const seen = new Set<number>();
    for (const g of this.sim.guests) {
      if (!isVisible(g)) continue;
      seen.add(g.id);
      const [ox, oz] = offset(g);
      const x = g.px + (g.x - g.px) * alpha + ox;
      const z = g.pz + (g.z - g.pz) * alpha + oz;
      const moving = isMoving(g);
      // Face the way they're going; keep the last heading when they stop.
      const dx = g.x - g.px;
      const dz = g.z - g.pz;
      let yaw = this.facing.get(g.id) ?? (g.look % 8) * (Math.PI / 4);
      if (dx * dx + dz * dz > 1e-6) yaw = Math.atan2(dx, dz);
      this.facing.set(g.id, yaw);
      this.q.setFromAxisAngle(this.up, yaw);
      const clip: GuestClip = g.state === 'lounging' ? 'lounge' : moving ? 'walk' : 'idle';
      const shirts = SHIRTS[g.type];
      for (let k = 0; k < g.size; k++) {
        // The rest of the party walks a step beside the first; children are smaller.
        const [ox2, oz2] = PARTY_OFFSETS[k % PARTY_OFFSETS.length];
        const child = g.type === 'family' && k >= 2;
        const seed = g.look * 7 + k * 13 + g.id;
        const crowd = this.crowds[seed % this.crowds.length];
        if (crowd.n >= MAX_GUESTS * 4) continue;
        const i = crowd.n++;
        this.p.set(x + ox2, walkHeight(this.sim.world, x + ox2, z + oz2) + 0.01, z + oz2);
        const sc = child ? 0.7 : 1;
        this.s.set(sc, sc, sc);
        this.m.compose(this.p, this.q, this.s);
        crowd.mesh.setMatrixAt(i, this.m);
        if (this.umbrellas && !child && wet < MAX_GUESTS * 4) {
          this.brollies.setMatrixAt(wet, this.m);
          this.brollies.setColorAt(wet++, this.c.set(BROLLY[(seed >> 1) % BROLLY.length]));
        }
        const geo = crowd.mesh.geometry;
        const rate = clip === 'walk' ? (child ? 2.2 : 1.7) : clip === 'idle' ? 0.25 : 0.2;
        const [fa, fb, ft] = clipFrames(crowd.fig, clip, this.time + (seed % 17) * 0.13, rate);
        (geo.attributes.iAnim as THREE.InstancedBufferAttribute).setXYZ(i, fa, fb, ft);
        this.setColour(geo, 'iTop', i, shirts[(g.look + k) % shirts.length]);
        this.setColour(geo, 'iSkin', i, SKIN[(g.look + k * 2) % SKIN.length]);
        this.setColour(geo, 'iBottom', i, BOTTOMS[(seed >> 1) % BOTTOMS.length]);
        this.setColour(geo, 'iHair', i, HAIRS[(seed >> 2) % HAIRS.length]);
      }
      if (g.id === this.selected) {
        this.ring.visible = true;
        this.ring.position.set(x + (g.size - 1) * 0.1, walkHeight(this.sim.world, x, z) + 0.06, z + (g.size - 1) * 0.06);
      }
    }
    this.brollies.count = wet;
    this.brollies.visible = wet > 0;
    if (wet) {
      this.brollies.instanceMatrix.needsUpdate = true;
      this.brollies.instanceColor!.needsUpdate = true;
    }
    for (const id of [...this.facing.keys()]) if (!seen.has(id)) this.facing.delete(id);
    for (const c of this.crowds) {
      c.mesh.count = c.n;
      c.mesh.instanceMatrix.needsUpdate = true;
      for (const a of ['iAnim', 'iTop', 'iSkin', 'iBottom', 'iHair']) (c.mesh.geometry.attributes[a] as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
  }

  private setColour(geo: THREE.BufferGeometry, name: string, i: number, hex: string): void {
    this.c.set(hex);
    (geo.attributes[name] as THREE.InstancedBufferAttribute).setXYZ(i, this.c.r, this.c.g, this.c.b);
  }

  /** Guest drawn nearest a screen point, within reach in CSS pixels (for tap-to-inspect). */
  pickScreen(clientX: number, clientY: number, camera: THREE.Camera, canvas: HTMLCanvasElement, reach = 26): Guest | null {
    const rect = canvas.getBoundingClientRect();
    let best: Guest | null = null;
    let bestD = reach;
    for (const g of this.sim.guests) {
      if (!isVisible(g)) continue;
      const [ox, oz] = offset(g);
      // Aim at the middle of the figure (or between the two people of a couple).
      this.p.set(g.x + ox + (g.size - 1) * 0.1, walkHeight(this.sim.world, g.x, g.z) + 0.28, g.z + oz + (g.size - 1) * 0.06).project(camera);
      const sx = rect.left + ((this.p.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - this.p.y) / 2) * rect.height;
      const d = Math.hypot(sx - clientX, sy - clientY);
      if (d < bestD) {
        bestD = d;
        best = g;
      }
    }
    return best;
  }
}

/** A small per-guest offset so groups don't stand inside each other. */
function offset(g: Guest): [number, number] {
  return [(((g.look * 37) % 100) / 100 - 0.5) * 0.36, (((g.look * 61) % 100) / 100 - 0.5) * 0.36];
}

/** The ferry: sails in from the open sea to the pier and back out. */
export class FerryView {
  private boat = new THREE.Group();
  private time = 0;

  constructor(
    stage: Stage,
    private sim: Sim,
  ) {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 2.0), mat('#ffffff'));
    hull.castShadow = true;
    // Pointed bow: a box turned 45° so a corner sticks out ahead of the hull.
    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.636, 0.3, 0.636), mat('#ffffff'));
    bow.rotation.y = Math.PI / 4;
    bow.scale.set(1, 1, 1);
    bow.position.set(0, 0, -1.0);
    bow.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.06, 2.02), mat('#3fa7a0'));
    stripe.position.y = 0.06;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.8), mat('#3fa7a0'));
    cabin.position.set(0, 0.32, 0.15);
    cabin.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.95), mat('#fff4e2'));
    roof.position.set(0, 0.52, 0.15);
    this.boat.add(hull, bow, stripe, cabin, roof);
    stage.scene.add(this.boat);
    this.update(0);
  }

  update(dtReal: number): void {
    this.time += dtReal;
    const f = this.sim.ferry;
    const pos = this.sim.ferryPosition(f.t);
    this.boat.visible = f.phase !== 'away';
    // Gentle bob, a bit stronger while under way.
    const sway = f.phase === 'docked' ? 0.012 : 0.03;
    this.boat.position.set(pos.x, -0.28 + Math.sin(this.time * 2.2) * sway, pos.z);
    this.boat.rotation.z = Math.sin(this.time * 1.7) * sway;
    // Bow points towards the island when arriving, out to sea when leaving.
    this.boat.rotation.y = f.phase === 'leaving' ? Math.PI : 0;
  }
}
