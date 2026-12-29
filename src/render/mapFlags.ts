import * as THREE from 'three';
import type { Stage } from './stage';

/** Something to see to: no footpath reaches it, or its rooms are behind their design. */
export type FlagKind = 'path' | 'update';

export interface MapFlag {
  id: number;
  kind: FlagKind;
  x: number;
  z: number;
  top: number;
  /** Sits above the room badge instead of on the roof. */
  raised: boolean;
}

const PIXELS = 36;

/** Round signs over buildings that need the player (Pass 13), the same size on screen at any zoom. */
export class MapFlags {
  private group = new THREE.Group();
  private sprites = new Map<number, THREE.Sprite>();
  private mats: Record<FlagKind, THREE.SpriteMaterial> = { path: sign('path'), update: sign('update') };
  private flags: MapFlag[] = [];
  private zoom = 0;

  constructor(private stage: Stage) {
    stage.scene.add(this.group);
  }

  update(flags: MapFlag[]): void {
    const key = (f: MapFlag[]) => JSON.stringify(f);
    if (key(flags) === key(this.flags)) return;
    this.flags = flags;
    const seen = new Set(flags.map((f) => f.id));
    for (const [id, s] of this.sprites)
      if (!seen.has(id)) {
        this.group.remove(s);
        this.sprites.delete(id);
      }
    for (const f of flags) {
      let s = this.sprites.get(f.id);
      if (!s) {
        s = new THREE.Sprite(this.mats[f.kind]);
        s.renderOrder = 12;
        this.sprites.set(f.id, s);
        this.group.add(s);
      }
      s.material = this.mats[f.kind];
      s.center.set(0.5, f.raised ? -1.2 : 0);
      s.position.set(f.x, f.top + 0.25, f.z);
    }
    this.zoom = 0;
    this.rescale();
    this.stage.requestRender();
  }

  rescale(): void {
    const u = this.stage.unitsPerPixel();
    if (u === this.zoom) return;
    this.zoom = u;
    const h = Math.min(u * PIXELS, 1.4);
    for (const s of this.sprites.values()) s.scale.set(h, h, 1);
  }

  /** The building whose sign is under a screen point: people tap the sign, not the wall. */
  at(clientX: number, clientY: number): number | null {
    const box = this.stage.canvas.getBoundingClientRect();
    for (const f of this.flags) {
      const v = new THREE.Vector3(f.x, f.top + 0.25, f.z).project(this.stage.camera);
      const x = box.left + ((v.x + 1) / 2) * box.width;
      const y = box.top + ((1 - v.y) / 2) * box.height - PIXELS * (f.raised ? 1.7 : 0.5);
      if (Math.hypot(x - clientX, y - clientY) < 24) return f.id;
    }
    return null;
  }
}

function sign(kind: FlagKind): THREE.SpriteMaterial {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const disc = (r: number, fill: string, dy = 0) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(64, 62 + dy, r, 0, Math.PI * 2);
    g.fill();
  };
  disc(58, 'rgba(16, 50, 59, 0.3)', 4);
  disc(58, '#ffffff');
  disc(50, kind === 'path' ? '#d8392b' : '#e8890c');
  g.strokeStyle = g.fillStyle = '#ffffff';
  g.lineCap = g.lineJoin = 'round';
  if (kind === 'path') {
    // A footpath, struck out.
    g.lineWidth = 11;
    g.setLineDash([15, 19]);
    g.beginPath();
    g.moveTo(46, 92);
    g.bezierCurveTo(52, 68, 80, 66, 78, 32);
    g.stroke();
    g.setLineDash([]);
    g.lineWidth = 10;
    g.beginPath();
    g.moveTo(32, 34);
    g.lineTo(96, 90);
    g.stroke();
  } else {
    // An arrow up: a newer version is ready.
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(64, 90);
    g.lineTo(64, 36);
    g.moveTo(40, 58);
    g.lineTo(64, 34);
    g.lineTo(88, 58);
    g.stroke();
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, depthTest: false, transparent: true });
}
