import * as THREE from 'three';
import type { Stage } from './stage';

/** What a badge shows for one room building. */
export interface RoomBadge {
  id: number;
  /** Centre of the footprint and the top of the roof (world units). */
  x: number;
  z: number;
  top: number;
  occupied: number;
  capacity: number;
  /** 0–100. */
  condition: number;
}

/**
 * A badge over every room building (Pass 6): a person per room, filled when someone is staying
 * and an outline when it's free, and a bar underneath for the building's condition. Textures
 * are cached by what they show; the badges keep the same size on screen at any zoom.
 */
export class RoomBadges {
  private group = new THREE.Group();
  private sprites = new Map<number, THREE.Sprite>();
  private textures = new Map<string, THREE.CanvasTexture>();
  private zoom = 0;

  constructor(private stage: Stage) {
    stage.scene.add(this.group);
  }

  set visible(v: boolean) {
    if (this.group.visible === v) return;
    this.group.visible = v;
    this.stage.requestRender();
  }

  update(badges: RoomBadge[]): void {
    const seen = new Set<number>();
    for (const b of badges) {
      seen.add(b.id);
      let s = this.sprites.get(b.id);
      if (!s) {
        s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
        s.center.set(0.5, 0);
        s.renderOrder = 11;
        this.sprites.set(b.id, s);
        this.group.add(s);
      }
      const tex = this.texture(b.occupied, b.capacity, Math.round(b.condition / 5) * 5);
      if (s.material.map !== tex) {
        s.material.map = tex;
        s.material.needsUpdate = true;
      }
      s.position.set(b.x, b.top + 0.25, b.z);
      s.userData.aspect = (tex.image as HTMLCanvasElement).width / (tex.image as HTMLCanvasElement).height;
    }
    for (const [id, s] of this.sprites)
      if (!seen.has(id)) {
        this.group.remove(s);
        s.material.dispose();
        this.sprites.delete(id);
      }
    this.zoom = 0; // re-scale below
    this.rescale();
    this.stage.requestRender();
  }

  /** Keep the badges the same size on screen however far you zoom. */
  rescale(): void {
    const u = this.stage.unitsPerPixel();
    if (u === this.zoom) return;
    this.zoom = u;
    // About 40 pixels tall on screen; from high up they shrink with the island instead of hiding it.
    const h = Math.min(u * 40, 1.5);
    for (const s of this.sprites.values()) s.scale.set(h * (s.userData.aspect ?? 2), h, 1);
  }

  private texture(occupied: number, capacity: number, condition: number): THREE.CanvasTexture {
    const key = `${occupied}/${capacity}/${condition}`;
    let t = this.textures.get(key);
    if (t) return t;
    const k = 4;
    const slot = 22 * k;
    const pad = 8 * k;
    const w = pad * 2 + Math.max(2, capacity) * slot;
    const h = 46 * k;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d')!;
    // A white pill with a soft shadow.
    g.fillStyle = 'rgba(16, 50, 59, 0.25)';
    roundRect(g, 2 * k, 3 * k, w - 4 * k, h - 4 * k, 12 * k);
    g.fill();
    g.fillStyle = '#ffffff';
    roundRect(g, 0, 0, w - 2 * k, h - 4 * k, 12 * k);
    g.fill();
    const x0 = (w - capacity * slot) / 2;
    for (let i = 0; i < capacity; i++) {
      const cx = x0 + (i + 0.5) * slot - k;
      const full = i < occupied;
      g.fillStyle = full ? '#1f8a5a' : 'transparent';
      g.strokeStyle = full ? '#1f8a5a' : '#8aa3a8';
      g.lineWidth = 2.2 * k;
      // Head and shoulders.
      g.beginPath();
      g.arc(cx, 10 * k, 4.2 * k, 0, Math.PI * 2);
      if (full) g.fill();
      g.stroke();
      g.beginPath();
      g.arc(cx, 24 * k, 7.5 * k, Math.PI, 0);
      g.closePath();
      if (full) g.fill();
      g.stroke();
    }
    // Condition bar.
    const bx = pad;
    const by = 30 * k;
    const bw = w - pad * 2 - 2 * k;
    const bh = 8 * k;
    g.fillStyle = '#e3e9ea';
    roundRect(g, bx, by, bw, bh, bh / 2);
    g.fill();
    g.fillStyle = condition >= 65 ? '#3cbf6a' : condition >= 35 ? '#f2b441' : '#e0503f';
    roundRect(g, bx, by, Math.max(bh, (bw * condition) / 100), bh, bh / 2);
    g.fill();
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    this.textures.set(key, t);
    return t;
  }
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
