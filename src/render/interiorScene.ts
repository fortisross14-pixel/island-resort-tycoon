import * as THREE from 'three';
import { Kit, PALETTE as P } from './kit';
import { mergeByMaterial } from './models';
import { pieceModel } from './interiorModels';
import { pieceSize, reservedCell, type Interior, type Piece, type PieceKind } from '../sim/mainBuilding';

/**
 * The Main Building's floor in 3D (Pass 8), for the floor editor: the floor with a grid, low
 * cut-away walls, the door and the stairs, every piece on that floor, and a ghost of the
 * piece you're about to place. It has its own renderer on the editor's canvas and draws only
 * when something changes.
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
  private ghostMats = {
    ok: new THREE.MeshBasicMaterial({ color: '#4fe07a', transparent: true, opacity: 0.55, depthWrite: false }),
    bad: new THREE.MeshBasicMaterial({ color: '#ff5a4f', transparent: true, opacity: 0.55, depthWrite: false }),
  };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.HemisphereLight('#fff6e0', '#8aa0a8', 1.7));
    const sun = new THREE.DirectionalLight('#fff1d6', 2.0);
    sun.position.set(-4, 10, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
    this.scene.add(sun, sun.target);
    this.scene.add(this.content, this.ghost);
  }

  /** Show a floor of a building w × h tiles. */
  show(w: number, h: number, floor: number, int: Interior): void {
    this.w = w;
    this.h = h;
    for (const c of [...this.content.children]) this.content.remove(c);
    const k = new Kit();
    // Floor slab, the grid, and the walls round the outside (cut low, the door gap at the front).
    k.box(w, 0.06, h, floor === 0 ? '#e8dcc4' : '#efe3cb', 0, -0.06, 0);
    const t = 0.08;
    const door = floor === 0 ? Math.floor(w / 2) : -1;
    k.box(w + t, 0.45, t, '#fff4e2', 0, -0.06, -h / 2 - t / 2);
    k.box(t, 0.45, h + t, '#fff4e2', -w / 2 - t / 2, -0.06, 0);
    k.box(t, 0.45, h + t, '#fff4e2', w / 2 + t / 2, -0.06, 0);
    for (let x = 0; x < w; x++) if (x !== door) k.box(1, 0.2, t, '#fff4e2', -w / 2 + x + 0.5, -0.06, h / 2 + t / 2);
    const buffet = new Set(floor === 0 ? int.buffet : []);
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      const y = Math.floor(i / w);
      const cx = -w / 2 + x + 0.5;
      const cz = -h / 2 + y + 0.5;
      if (buffet.has(i)) k.box(0.96, 0.012, 0.96, (x + y) % 2 ? '#f2d6a2' : '#ecc98b', cx, 0, cz);
      const res = reservedCell(w, h, floor, i);
      if (res === 'door') {
        k.box(0.9, 0.012, 0.9, '#3fa7a0', cx, 0, cz);
        k.box(0.5, 0.01, 0.2, P.white, cx, 0.012, cz + 0.2);
      }
      if (res === 'stairs') for (let s = 0; s < 4; s++) k.box(0.9, 0.06 + s * 0.06, 0.22, P.wood, cx, 0, cz - 0.35 + s * 0.23);
    }
    const lines: number[] = [];
    for (let x = 0; x <= w; x++) lines.push(-w / 2 + x, 0.015, -h / 2, -w / 2 + x, 0.015, h / 2);
    for (let y = 0; y <= h; y++) lines.push(-w / 2, 0.015, -h / 2 + y, w / 2, 0.015, -h / 2 + y);
    const grid = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)), new THREE.LineBasicMaterial({ color: '#b8a888', transparent: true, opacity: 0.6 }));
    this.content.add(mergeByMaterial(k.g), grid);
    for (const p of int.pieces) if (p.floor === floor) this.content.add(this.placed(p));
    this.fit();
    this.render();
  }

  private placed(p: Piece): THREE.Object3D {
    const m = mergeByMaterial(pieceModel(p.kind));
    const s = pieceSize(p);
    m.position.set(-this.w / 2 + p.x + s.w / 2, 0, -this.h / 2 + p.y + s.h / 2);
    m.rotation.y = p.rot ? -Math.PI / 2 : 0;
    m.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    return m;
  }

  /** A see-through ghost of a piece at a spot, green if it fits, red if not; null hides it. */
  setGhost(p: { kind: PieceKind; x: number; y: number; rot: 0 | 1 } | null, ok: boolean, cells: number[] = []): void {
    for (const c of [...this.ghost.children]) this.ghost.remove(c);
    if (p) {
      const m = pieceModel(p.kind);
      m.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material = this.ghostMats[ok ? 'ok' : 'bad'];
      });
      const s = pieceSize(p);
      m.position.set(-this.w / 2 + p.x + s.w / 2, 0.02, -this.h / 2 + p.y + s.h / 2);
      m.rotation.y = p.rot ? -Math.PI / 2 : 0;
      this.ghost.add(m);
    }
    for (const i of cells) {
      const q = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94).rotateX(-Math.PI / 2), this.ghostMats[ok ? 'ok' : 'bad']);
      q.position.set(-this.w / 2 + (i % this.w) + 0.5, 0.03, -this.h / 2 + Math.floor(i / this.w) + 0.5);
      this.ghost.add(q);
    }
    this.render();
  }

  /** The floor cell under a screen point, or null. */
  cellAt(clientX: number, clientY: number): { x: number; y: number } | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    const p = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(this.plane, p)) return null;
    const x = Math.floor(p.x + this.w / 2);
    const y = Math.floor(p.z + this.h / 2);
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? { x, y } : null;
  }

  resize(): void {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.renderer.setSize(r.width, r.height, false);
    this.fit();
    this.render();
  }

  private fit(): void {
    const r = this.canvas.getBoundingClientRect();
    const aspect = r.width && r.height ? r.width / r.height : 1.4;
    // Looking from the front, a little to the right, steeply down.
    this.camera.position.set(this.w * 0.35, 14, 10 + this.h * 0.2);
    this.camera.lookAt(0, 0, 0.3);
    this.camera.updateMatrixWorld();
    // Fit the floor's corners (and the tops of the walls) in view at any aspect, phone or wide.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const v = new THREE.Vector3();
    for (const x of [-this.w / 2, this.w / 2])
      for (const z of [-this.h / 2, this.h / 2])
        for (const y of [0, 0.5]) {
          v.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
          x0 = Math.min(x0, v.x);
          x1 = Math.max(x1, v.x);
          y0 = Math.min(y0, v.y);
          y1 = Math.max(y1, v.y);
        }
    const pad = 0.4;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const half = Math.max((y1 - y0) / 2, (x1 - x0) / 2 / aspect) + pad;
    this.camera.left = cx - half * aspect;
    this.camera.right = cx + half * aspect;
    this.camera.top = cy + half;
    this.camera.bottom = cy - half;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}

