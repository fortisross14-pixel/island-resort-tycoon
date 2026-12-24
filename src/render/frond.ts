import * as THREE from 'three';

/** One palm frond: a drooping leaf, folded along its rib. */
export function frond(length: number, droop: number, yaw: number, y: number, ox: number, oz: number): THREE.BufferGeometry {
  const segs = 5;
  const pos: number[] = [];
  const at = (t: number) => ({ r: length * (t - 0.12 * t * t), y: 0.16 * Math.sin(t * Math.PI * 0.6) * length * 1.4 - droop * t * t * length });
  const pt = (t: number, side: number) => {
    const a = at(t);
    const w = 0.15 * length * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) * side;
    const x = a.r;
    const z = w;
    const yy = a.y - Math.abs(w) * 0.55;
    return [ox + x * Math.cos(yaw) - z * Math.sin(yaw), y + yy, oz + x * Math.sin(yaw) + z * Math.cos(yaw)];
  };
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    for (const s of [1, -1]) {
      const a = pt(t0, 0), b = pt(t1, 0), c = pt(t1, s), d = pt(t0, s);
      const q = s > 0 ? [a, c, b, a, d, c] : [a, b, c, a, c, d];
      pos.push(...q.flat());
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  // Leaves read best lit from above.
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    const v = new THREE.Vector3(n.getX(i), Math.abs(n.getY(i)) + 0.7, n.getZ(i)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
