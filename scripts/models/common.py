"""
Shared Blender helpers for Island Resort Tycoon models (Pass 6 step 3). Run the builders with a
Python that has the `bpy` module (pip install bpy; see docs/MODELS.md).

Axes: Blender Z is up and models face -Y. The exporters convert to the game's axes
(x, z, -y): Y up, front facing +z. Units are tiles.

A part is a bmesh piece with a *material* name of the form "<colour>|<pattern>|<slot>":
 - colour: hex colour (#rrggbb);
 - pattern: a surface pattern from src/render/textures.ts (plaster, tiles, straw, planks,
   stone, paving, grain, metal) or "-" for none;
 - slot (guests only): which per-guest colour replaces it (skin, top, bottom, hair), or "-".
"""
import base64
import json
import math
import os
import struct

import bpy  # noqa: F401 (bpy first: it provides bmesh and mathutils)
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def tf(bm, verts, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """Scale, then rotate (XYZ Euler, radians), then move some verts."""
    m = Matrix.Translation(Vector(loc)) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
    m = m @ Matrix.Diagonal(Vector((*scale, 1)))
    bmesh.ops.transform(bm, matrix=m, verts=verts)


def cyl(bm, r1, r2, h, seg, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1)):
    """A cylinder or cone standing on its base at loc (before rotation)."""
    g = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
    vs = g['verts']
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=vs)
    tf(bm, vs, loc, rot, scale)
    return vs


def box(bm, sx, sy, sz, loc=(0, 0, 0), rot=(0, 0, 0)):
    """A box with its base at loc."""
    g = bmesh.ops.create_cube(bm, size=1.0)
    vs = g['verts']
    bmesh.ops.translate(bm, vec=(0, 0, 0.5), verts=vs)
    tf(bm, vs, loc, rot, (sx, sy, sz))
    return vs


def ico(bm, r, sub, loc=(0, 0, 0), scale=(1, 1, 1)):
    g = bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    tf(bm, g['verts'], loc, (0, 0, 0), scale)
    return g['verts']


def sphere(bm, r, segs, rings, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0)):
    g = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    tf(bm, g['verts'], loc, rot, scale)
    return g['verts']


def disc_prism(bm, outline, z0, z1):
    """Extrude a closed outline [(x, y), ...] from z0 to z1 (a solid prism)."""
    bottom = [bm.verts.new((x, y, z0)) for x, y in outline]
    top = [bm.verts.new((x, y, z1)) for x, y in outline]
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((bottom[i], bottom[j], top[j], top[i]))
    bm.faces.new(list(reversed(bottom)))
    bm.faces.new(top)
    return bottom + top


def blob(n, rx, ry, wobble, seed):
    """A smooth closed blob outline (for freeform pools and islands)."""
    pts = []
    for i in range(n):
        a = i / n * math.tau
        r = 1 + wobble * (math.sin(a * 2 + seed) * 0.6 + math.sin(a * 3 + seed * 1.7) * 0.4)
        pts.append((math.cos(a) * rx * r, math.sin(a) * ry * r))
    return pts


def material(name):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        col = name.split('|')[0]
        if col.startswith('#'):
            c = [int(col[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            m.diffuse_color = (*c, 1)
    return m


def mesh_object(name, build, mat, parent_collection=None):
    """Make a mesh object from a bmesh build function and give it one material."""
    bm = bmesh.new()
    build(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    (parent_collection or bpy.context.scene.collection).objects.link(ob)
    me.materials.append(material(mat))
    return ob


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode('ascii')


def to_game(v):
    return (v.x, v.z, -v.y)


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as fh:
        json.dump(data, fh, separators=(',', ':'))


def export_static(name, kind, w, h, out_dir, blend_dir):
    """
    A static model, one part per material: positions (16-bit in the part's bounds, game axes)
    and indices. The game
    builds a mesh per part with its colour and pattern, so it merges like the kit models.
    """
    dg = bpy.context.evaluated_depsgraph_get()
    groups = {}  # material name -> {'verts': [...], 'keys': {...}, 'idx': [...]}
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH':
            continue
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.transform(ob.matrix_world)
        names = [s.material.name if s.material else '#ff00ff|-|-' for s in ob.material_slots] or ['#ff00ff|-|-']
        for f in bm.faces:
            g = groups.setdefault(names[min(f.material_index, len(names) - 1)], {'verts': [], 'keys': {}, 'idx': []})
            for lp in f.loops:
                key = tuple(round(c, 5) for c in lp.vert.co)
                i = g['keys'].get(key)
                if i is None:
                    i = g['keys'][key] = len(g['verts'])
                    g['verts'].append(to_game(lp.vert.co))
                g['idx'].append(i)
        bm.free()
        ev.to_mesh_clear()
    parts = []
    tris = 0
    for mname, g in groups.items():
        verts, idx = g['verts'], g['idx']
        col, pat = mname.split('|')[:2]
        lo = [min(v[a] for v in verts) for a in range(3)]
        hi = [max(v[a] for v in verts) for a in range(3)]
        # 16 bits per axis within the part's bounds (well under a millimetre).
        pos = b''.join(struct.pack('<HHH', *[int(round((v[a] - lo[a]) / max(1e-9, hi[a] - lo[a]) * 65535)) for a in range(3)]) for v in verts)
        ind = b''.join(struct.pack('<H', i) for i in idx)
        parts.append({'color': col, 'pattern': None if pat == '-' else pat, 'min': lo, 'max': hi, 'pos': b64(pos), 'idx': b64(ind)})
        tris += len(idx) // 3
    write_json(os.path.join(out_dir, f'{name}.json'), {'name': name, 'kind': kind, 'w': w, 'h': h, 'triangles': tris, 'parts': parts})
    os.makedirs(blend_dir, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(blend_dir, f'{name}.blend'))
    return tris
