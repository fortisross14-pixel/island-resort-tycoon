import * as THREE from 'three';
import { Kit, PALETTE as P, cached, mat, palmModel } from './kit';
import { mergeByMaterial } from './models';
import { seaMaterial } from './textures';
import { WATER_Y, hash } from './terrain';

/**
 * Everything past the island (Pass 6 step 2): the deep sea bed, the see-through sea, a ring of
 * distant islands and a few sailboats on the horizon. Built once per island size; the boats
 * drift when the scene redraws.
 */
export class Scenery {
  readonly group = new THREE.Group();
  private boats: Array<{ obj: THREE.Object3D; cx: number; cz: number; r: number; a: number; speed: number }> = [];

  constructor(size: number) {
    const cx = size / 2;
    const cz = size / 2;
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), mat('#1c7fa0'));
    bed.position.set(cx, -2.45, cz);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600, 1, 1).rotateX(-Math.PI / 2), seaMaterial());
    sea.receiveShadow = true;
    sea.position.set(cx, WATER_Y, cz);
    sea.renderOrder = 1;
    this.group.add(bed, sea);
    // Distant islands in a ring, far enough out to stay clear of the playable sea.
    const ring = size * 0.8 + 34;
    for (let i = 0; i < 8; i++) {
      const h = hash(i * 13 + size, i * 7);
      const a = (i / 8) * Math.PI * 2 + ((h % 100) / 100) * 0.5;
      const r = ring + (h % 22);
      const isle = distantIsland(h, 7 + (h % 9));
      isle.position.set(cx + Math.cos(a) * r, 0, cz + Math.sin(a) * r);
      isle.rotation.y = (h % 628) / 100;
      this.group.add(isle);
    }
    // Sailboats tacking slowly around the horizon.
    for (let i = 0; i < 4; i++) {
      const h = hash(i * 31, size + i);
      const obj = mergeByMaterial(sailboat(i));
      const r = size * 0.62 + 6 + (h % 12);
      this.boats.push({ obj, cx, cz, r, a: (h % 628) / 100, speed: (0.006 + (h % 5) * 0.002) * (i % 2 ? 1 : -1) });
      this.group.add(obj);
    }
    this.update(0);
  }

  /** Move the boats along; returns false (they never force a redraw on their own). */
  update(dt: number): boolean {
    for (const b of this.boats) {
      b.a += b.speed * dt;
      b.obj.position.set(b.cx + Math.cos(b.a) * b.r, WATER_Y - 0.02, b.cz + Math.sin(b.a) * b.r);
      b.obj.rotation.y = -b.a + (b.speed > 0 ? Math.PI : 0);
    }
    return false;
  }
}

/** A small island on the horizon: a sand rim, a green hump or two and a few palms. */
function distantIsland(seed: number, size: number): THREE.Group {
  const g = new THREE.Group();
  const sand = new THREE.Mesh(new THREE.CylinderGeometry(size, size * 1.15, 0.5, 9), mat(P.sand, 'grain'));
  sand.position.y = WATER_Y + 0.05;
  sand.scale.z = 0.6 + (seed % 5) * 0.08;
  g.add(sand);
  const humps = 1 + (seed % 3);
  for (let i = 0; i < humps; i++) {
    const r = size * (0.55 - i * 0.12);
    const hill = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat(i % 2 ? '#3f8f4a' : '#4f9e4f'));
    hill.scale.set(1, 0.45 + (seed % 4) * 0.1, 0.7);
    hill.position.set((i - (humps - 1) / 2) * size * 0.5, WATER_Y + 0.2, 0);
    g.add(hill);
  }
  for (let i = 0; i < 4; i++) {
    const p = palmModel(1.4, 0.25 * ((i % 2) * 2 - 1));
    const a = (i / 4) * Math.PI * 2 + seed;
    p.position.set(Math.cos(a) * size * 0.8, WATER_Y + 0.3, Math.sin(a) * size * 0.45);
    p.scale.setScalar(1.6);
    g.add(p);
  }
  return mergeByMaterial(g);
}

function sailboat(i: number): THREE.Group {
  const k = new Kit();
  k.box(0.5, 0.2, 1.4, P.white, 0, 0, 0);
  k.box(0.52, 0.05, 1.42, ['#2e86c1', '#e0704f', '#3fa7a0', '#f2b441'][i % 4], 0, 0.08, 0);
  k.cyl(0.02, 0.02, 1.6, P.white, 0, 0.2, 0.1, 5);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.35, 0.1, 0, 1.75, 0.12, 0, 0.35, -0.55], 3));
  geo.computeVertexNormals();
  k.g.add(new THREE.Mesh(geo, cached({ color: '#fffaf0', side: THREE.DoubleSide })));
  k.g.scale.setScalar(1.6);
  return k.g;
}
