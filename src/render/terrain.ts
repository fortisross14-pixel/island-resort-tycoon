import * as THREE from 'three';
import type { World } from '../sim/world';
import { PALETTE, mat } from './models';
import { Kit } from './kit';
import { WATER_Y, hash, landformOf } from './landform';

export { WATER_Y, hash, tileTop, walkHeight } from './landform';

/** What lives and stands in the shallows: coral on the reef and the pier. */

export function buildReef(world: World): THREE.Object3D | null {
  if (!world.layout.terrain) return null;
  const reef: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < world.size; y++) for (let x = 0; x < world.size; x++) if (world.terrainAt(x, y) === '*') reef.push({ x, y });
  if (!reef.length) return null;
  const form = landformOf(world);
  const coral = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.14, 1), new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true }), reef.length * 2);
  const tints = ['#ff8a7a', '#ffb067', '#c88cff', '#ffd166', '#ff6f9f'];
  const m = new THREE.Matrix4();
  const c = new THREE.Color();
  let k = 0;
  for (const t of reef)
    for (let j = 0; j < 2; j++) {
      const h = hash(t.x * 3 + j, t.y * 7 + j);
      const s = 0.8 + (h % 9) / 6;
      const x = t.x + (h % 100) / 100;
      const z = t.y + ((h >> 9) % 100) / 100;
      const y = form.height(x, z);
      if (y > WATER_Y - 0.15) continue;
      m.makeScale(s, s * (0.6 + ((h >> 4) % 10) / 10), s).setPosition(x, y + 0.04, z);
      coral.setMatrixAt(k, m);
      coral.setColorAt(k++, c.set(tints[h % tints.length]));
    }
  coral.count = k;
  return coral;
}

/** The pier from the dock out over the water (the ferry is FerryView). */
export function buildPier(world: World): THREE.Group {
  const d = world.dock;
  const k = new Kit();
  k.deck(1.0, 3.4, 0.0, 0, 1.55, PALETTE.wood);
  for (const px of [-0.46, 0.46])
    for (let i = 0; i < 4; i++) {
      const z = 0.35 + i * 0.95;
      k.cyl(0.055, 0.065, 1.3, PALETTE.woodDark, px, -1.0, z, 7);
      k.cyl(0.07, 0.07, 0.04, PALETTE.white, px, 0.3, z, 7);
      if (i < 3) {
        const rope = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.012, 4, 10, Math.PI * 0.5), mat('#e8d9b8'));
        rope.position.set(px, 0.68, z + 0.475);
        rope.rotation.set(0, Math.PI / 2, 0);
        rope.rotateZ(-Math.PI * 0.75);
        k.g.add(rope);
      }
    }
  for (const px of [-0.46, 0.46]) k.lantern(px, 0.34, 3.2);
  k.lantern(-0.46, 0.34, 0.35);
  const g = new THREE.Group();
  k.g.position.set(d.x + 0.5, 0.04, d.y + 1);
  g.add(k.g);
  return g;
}
