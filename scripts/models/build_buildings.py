"""
Builds the signature buildings in Blender (Pass 6 step 3): the shapes the box kit can't do,
round thatch, flared roofs, freeform pools, arched cabanas.

    <python with bpy> scripts/models/build_buildings.py [name ...]

Writes src/assets/buildings/<name>.json (one part per colour and pattern, game axes) and
assets3d/<name>.blend. The game adds small props from the kit on top (loungers, parasols,
palms): see src/render/blenderModels.ts.

Footprint: x across (w tiles), the front faces -Y (the game's +z), y in [-h/2, h/2].
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, blob, box, cyl, disc_prism, export_static, ico, material, reset, sphere, tf  # noqa: E402

import bpy  # noqa: E402
import bmesh  # noqa: E402

OUT = os.path.join(ROOT, 'src/assets/buildings')
BLEND = os.path.join(ROOT, 'assets3d')

# Materials: colour|pattern|slot (see common.py and src/render/textures.ts).
THATCH = '#d9b46a|straw|-'
THATCH_D = '#b98f45|straw|-'
WOOD = '#a8754a|planks|-'
WOOD_D = '#7d5534|planks|-'
WOOD_L = '#c9965f|planks|-'
STONE = '#d8cdb8|stone|-'
PAVING = '#f3e6cc|paving|-'
WHITE = '#ffffff|-|-'
PLASTER = '#fff4e2|plaster|-'
WATER = '#4fc6e8|water|-'
ROCK = '#9a948a|stone|-'
CLOTH = '#fffaf0|-|-'
DARK = '#5a3d26|planks|-'


class Model:
    def __init__(self, name, kind, w, h):
        self.name, self.kind, self.w, self.h = name, kind, w, h
        self.scene = reset()
        self.n = 0

    def add(self, mat, build):
        bm = bmesh.new()
        build(bm)
        # Revolved and hand-built pieces: make every face point outwards.
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(f'{self.name}{self.n}')
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(me.name, me)
        self.scene.collection.objects.link(ob)
        me.materials.append(material(mat))
        self.n += 1
        return ob

    def export(self):
        tris = export_static(self.name, self.kind, self.w, self.h, OUT, BLEND)
        print(self.name, tris, 'triangles')


# ---------- shapes ----------

def revolve(bm, profile, segs, loc=(0, 0, 0), jag=None, scale=(1, 1)):
    """
    Spin a closed profile [(r, z), ...] round the Z axis. `jag(point_index, seg)` can scale a
    point's radius per segment (ragged thatch edges). Returns the verts.
    """
    rings = []
    for s in range(segs):
        a = s / segs * math.tau
        ring = []
        for i, (r, z) in enumerate(profile):
            k = jag(i, s) if jag else 1.0
            ring.append(bm.verts.new((loc[0] + math.cos(a) * r * k * scale[0], loc[1] + math.sin(a) * r * k * scale[1], loc[2] + z)))
        rings.append(ring)
    n = len(profile)
    for s in range(segs):
        a, b = rings[s], rings[(s + 1) % segs]
        for i in range(n):
            j = (i + 1) % n
            vs = [a[i], b[i], b[j], a[j]]
            # Points on the axis collapse two corners: make a triangle.
            uniq = []
            for v in vs:
                if all((v.co - u.co).length > 1e-6 for u in uniq):
                    uniq.append(v)
            if len(uniq) >= 3:
                try:
                    bm.faces.new(uniq)
                except ValueError:
                    pass
    return [v for r in rings for v in r]


def thatch_cone(r, h, segs=16, loc=(0, 0, 0), flare=0.12, scale=(1, 1), seed=0):
    """A round thatched roof: a slightly bowed cone with a thick, ragged eave."""
    rnd = random.Random(seed)
    jag_tab = [1.0 + (0.06 if s % 2 else -0.02) + rnd.uniform(-0.02, 0.02) for s in range(segs)]
    prof = [
        (0.0, h),
        (r * 0.35, h * 0.72),
        (r * 0.72, h * 0.33),
        (r * (1 + flare), 0.0),
        (r * (1 + flare) * 0.97, -0.07),
        (r * 0.85, -0.04),
        (0.0, 0.02),
    ]

    def jag(i, s):
        return jag_tab[s] if i in (3, 4) else 1.0

    return lambda bm: revolve(bm, prof, segs, loc, jag, scale)


def flared_roof(r, h, segs=16, loc=(0, 0, 0), curl=0.1):
    """A flared (pagoda-like) roof: concave sides that sweep out and up at the eaves."""
    prof = [(0.0, h), (r * 0.25, h * 0.55), (r * 0.6, h * 0.2), (r * 0.92, 0.02), (r * 1.04, curl), (r * 1.02, curl - 0.04), (r * 0.6, 0.0), (0.0, 0.0)]
    return lambda bm: revolve(bm, prof, segs, loc)


def ring(r_out, r_in, h, segs, loc=(0, 0, 0), start=0.0, sweep=math.tau):
    """A ring or arc (a curved counter), standing on loc."""
    def build(bm):
        n = max(3, int(segs * sweep / math.tau))
        full = abs(sweep - math.tau) < 1e-6
        pts = n if full else n + 1
        outer_b, outer_t, inner_b, inner_t = [], [], [], []
        for i in range(pts):
            a = start + sweep * i / n
            c, s = math.cos(a), math.sin(a)
            outer_b.append(bm.verts.new((loc[0] + c * r_out, loc[1] + s * r_out, loc[2])))
            outer_t.append(bm.verts.new((loc[0] + c * r_out, loc[1] + s * r_out, loc[2] + h)))
            inner_b.append(bm.verts.new((loc[0] + c * r_in, loc[1] + s * r_in, loc[2])))
            inner_t.append(bm.verts.new((loc[0] + c * r_in, loc[1] + s * r_in, loc[2] + h)))
        m = pts if full else pts - 1
        for i in range(m):
            j = (i + 1) % pts
            bm.faces.new((outer_b[i], outer_b[j], outer_t[j], outer_t[i]))
            bm.faces.new((inner_b[j], inner_b[i], inner_t[i], inner_t[j]))
            bm.faces.new((outer_t[i], outer_t[j], inner_t[j], inner_t[i]))
            bm.faces.new((outer_b[j], outer_b[i], inner_b[i], inner_b[j]))
        if not full:
            bm.faces.new((outer_b[0], outer_t[0], inner_t[0], inner_b[0]))
            bm.faces.new((outer_b[-1], inner_b[-1], inner_t[-1], outer_t[-1]))
    return build


def arch(w, d, h, thick=0.03, segs=8, loc=(0, 0, 0)):
    """A curved canopy: half a cylinder shell along X, spanning d in Y, rising h."""
    def build(bm):
        outer, inner = [], []
        for i in range(segs + 1):
            a = math.pi * i / segs
            y, z = -math.cos(a) * d / 2, math.sin(a) * h
            outer.append((y, z))
            inner.append((y * (1 - thick / (d / 2)), z - thick))
        prof = outer + list(reversed(inner))
        left = [bm.verts.new((loc[0] - w / 2, loc[1] + y, loc[2] + z)) for y, z in prof]
        right = [bm.verts.new((loc[0] + w / 2, loc[1] + y, loc[2] + z)) for y, z in prof]
        n = len(prof)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((left[i], left[j], right[j], right[i]))
        bm.faces.new(list(reversed(left)))
        bm.faces.new(right)
    return build


def planks(w, d, y0, z, along_x=True, gap=0.008, width=0.12):
    """A deck of boards at height z (its top), boards along x by default."""
    def build(bm):
        n = max(2, round((d if along_x else w) / width))
        for i in range(n):
            if along_x:
                box(bm, w, d / n - gap, 0.04, (0, y0 - d / 2 + (i + 0.5) * d / n, z - 0.04))
            else:
                box(bm, w / n - gap, d, 0.04, (-w / 2 + (i + 0.5) * w / n, y0, z - 0.04))
    return build


def posts(pts, r, h, z0=0.0, segs=6):
    def build(bm):
        for x, y in pts:
            cyl(bm, r, r * 1.1, h, segs, (x, y, z0))
    return build


# ---------- the buildings ----------

def pool():
    m = Model('pool', 'pool', 4, 3)
    # Stone deck, then a freeform lagoon pool with a white coping and a waterfall of rocks.
    m.add(PAVING, lambda bm: box(bm, 3.9, 2.9, 0.07, (0, 0, 0)))
    outline = blob(28, 1.35, 0.78, 0.13, 1.3)
    m.add(WHITE, lambda bm: disc_prism(bm, [(x * 1.07 - 0.3, y * 1.1 - 0.15) for x, y in outline], 0.0, 0.1))
    m.add('#2a9fc4|-|-', lambda bm: disc_prism(bm, [(x - 0.3, y - 0.15) for x, y in outline], 0.0, 0.102))
    m.add(WATER, lambda bm: disc_prism(bm, [(x * 0.97 - 0.3, y * 0.96 - 0.15) for x, y in outline], 0.0, 0.118))
    # The swim-up bar on its own little island.
    m.add(STONE, lambda bm: cyl(bm, 0.22, 0.24, 0.16, 12, (0.35, -0.05, 0)))
    m.add(WOOD, ring(0.2, 0.16, 0.12, 14, (0.35, -0.05, 0.16)))
    m.add(WOOD_D, posts([(0.35, -0.05)], 0.025, 0.45, 0.16))
    m.add(THATCH, thatch_cone(0.32, 0.22, 14, (0.35, -0.05, 0.6), seed=3))
    # Rock waterfall at the back, with a stream of white water.
    rnd = random.Random(7)

    def rocks(bm):
        for i in range(7):
            x = -1.45 + i * 0.1 + rnd.uniform(-0.04, 0.04)
            ico(bm, 0.12 + rnd.uniform(0, 0.08), 1, (x, 0.65 + rnd.uniform(-0.06, 0.06), 0.1 + (i % 3) * 0.08), (1, 0.8, 0.8))
        for i in range(3):
            ico(bm, 0.1, 1, (-1.3 + i * 0.12, 0.62, 0.34 + i * 0.04), (1, 0.8, 0.8))
    m.add(ROCK, rocks)
    m.add('#e9fbff|-|-', lambda bm: box(bm, 0.14, 0.03, 0.32, (-1.28, 0.5, 0.1), (0.3, 0, 0)))
    m.export()


def beach_club():
    m = Model('beachClub', 'beachClub', 3, 2)
    m.add(WOOD_L, planks(2.86, 1.86, 0, 0.06))
    # A round bar under a big thatched cone.
    m.add(WOOD, ring(0.42, 0.32, 0.26, 20, (-0.65, 0.3, 0.06)))
    m.add(WOOD_D, ring(0.46, 0.3, 0.035, 20, (-0.65, 0.3, 0.32)))
    m.add(WOOD_D, posts([(-0.65 + math.cos(a) * 0.5, 0.3 + math.sin(a) * 0.5) for a in [i * math.tau / 6 for i in range(6)]], 0.03, 0.62, 0.06))
    m.add(THATCH_D, thatch_cone(0.62, 0.42, 18, (-0.65, 0.3, 0.68), seed=1))
    m.add(THATCH, thatch_cone(0.36, 0.22, 16, (-0.65, 0.3, 0.98), flare=0.05, seed=2))
    # Bar stools round the outside.
    m.add(WOOD_D, posts([(-0.65 + math.cos(a) * 0.55, 0.3 + math.sin(a) * 0.55) for a in [math.pi * (0.9 + i * 0.25) for i in range(5)]], 0.035, 0.2, 0.06))
    # Two cabanas with arched canopies and daybeds.
    for i, x in enumerate((0.55, 1.12)):
        y = -0.35
        m.add(WHITE, posts([(x - 0.24, y - 0.24), (x + 0.24, y - 0.24), (x - 0.24, y + 0.24), (x + 0.24, y + 0.24)], 0.018, 0.5, 0.06))
        m.add(CLOTH, arch(0.52, 0.52, 0.16, 0.02, 8, (x, y, 0.56)))
        m.add(WHITE, lambda bm, x=x, y=y: box(bm, 0.46, 0.46, 0.1, (x, y, 0.06)))
        m.add(['#2ec4b6|-|-', '#ff5fa2|-|-'][i], lambda bm, x=x, y=y: box(bm, 0.42, 0.42, 0.05, (x, y, 0.16)))
        m.add(WHITE, lambda bm, x=x, y=y: box(bm, 0.4, 0.1, 0.1, (x, y + 0.16, 0.2)))
    # DJ booth: a curved front.
    m.add('#2a2d38|-|-', ring(0.22, 0.16, 0.3, 14, (1.0, 0.5, 0.06), math.pi, math.pi))
    m.add('#9b5cff|-|-', lambda bm: box(bm, 0.3, 0.12, 0.02, (1.0, 0.45, 0.36)))
    m.export()


def water_villas():
    m = Model('waterVillas', 'waterVillas', 2, 2)
    z = 0.22
    m.add(WOOD_D, posts([(x, y) for x in (-0.85, -0.3, 0.3, 0.85) for y in (-0.85, 0, 0.85)], 0.035, z + 0.1, -0.1))
    m.add(WOOD, planks(1.86, 1.86, 0, z))
    for i, x in enumerate((-0.45, 0.45)):
        y = 0.3
        m.add(['#cfeee6|plaster|-', '#f6d5ec|plaster|-'][i], lambda bm, x=x, y=y: cyl(bm, 0.34, 0.34, 0.5, 14, (x, y, z)))
        m.add(WHITE, lambda bm, x=x, y=y: cyl(bm, 0.35, 0.35, 0.04, 14, (x, y, z + 0.46)))
        m.add('#7d5534|-|-', lambda bm, x=x, y=y: box(bm, 0.16, 0.04, 0.32, (x, y - 0.335, z)))
        m.add('#3b6e8f|-|-', lambda bm, x=x, y=y: box(bm, 0.14, 0.04, 0.12, (x + 0.2, y - 0.28, z + 0.22), (0, 0, -0.6)))
        m.add(THATCH_D, thatch_cone(0.44, 0.42, 16, (x, y, z + 0.5), seed=4 + i))
        m.add(THATCH, thatch_cone(0.24, 0.2, 14, (x, y, z + 0.78), flare=0.04, seed=6 + i))
        # Round plunge pool on the front deck.
        m.add(WHITE, lambda bm, x=x: cyl(bm, 0.17, 0.17, 0.03, 16, (x, -0.42, z)))
        m.add(WATER, lambda bm, x=x: cyl(bm, 0.14, 0.14, 0.04, 16, (x, -0.42, z)))
    m.add(WOOD_L, lambda bm: box(bm, 1.86, 0.03, 0.03, (0, -0.92, z + 0.16)))
    m.add(WOOD_L, posts([(x, -0.92) for x in (-0.9, -0.45, 0, 0.45, 0.9)], 0.015, 0.16, z))
    m.export()


def spa():
    m = Model('spa', 'spa', 3, 3)
    m.add('#cfe3c0|-|-', lambda bm: box(bm, 2.86, 2.86, 0.04, (0, 0, 0)))
    # A round pavilion on a stone plinth, under two flared roofs.
    m.add(STONE, lambda bm: cyl(bm, 0.78, 0.82, 0.12, 20, (0, 0.45, 0)))
    m.add('#f3eadb|plaster|-', lambda bm: cyl(bm, 0.6, 0.6, 0.55, 20, (0, 0.45, 0.12)))
    m.add(DARK, posts([(math.cos(a) * 0.72, 0.45 + math.sin(a) * 0.72) for a in [i * math.tau / 10 for i in range(10)]], 0.03, 0.6, 0.12))
    m.add('#5a3d26|tiles|-', flared_roof(0.95, 0.4, 20, (0, 0.45, 0.72)))
    m.add('#5a3d26|tiles|-', flared_roof(0.5, 0.3, 16, (0, 0.45, 1.02)))
    m.add('#f2b441|-|-', lambda bm: sphere(bm, 0.05, 8, 6, (0, 0.45, 1.34)))
    m.add('#3b6e8f|-|-', lambda bm: box(bm, 0.22, 0.04, 0.32, (0, 0.45 - 0.6, 0.12)))
    # A round reflecting pool with stepping stones, and lanterns.
    m.add(STONE, lambda bm: cyl(bm, 0.56, 0.56, 0.05, 22, (-0.6, -0.75, 0.0)))
    m.add(WATER, lambda bm: cyl(bm, 0.5, 0.5, 0.06, 22, (-0.6, -0.75, 0.0)))
    m.add('#b5b0a5|stone|-', lambda bm: [cyl(bm, 0.1, 0.11, 0.08, 9, (0.15 + i * 0.05, -0.55 - i * 0.3, 0)) for i in range(3)])
    for x, y in ((1.15, -1.1), (-1.25, 0.95), (1.15, 0.95)):
        m.add('#b5b0a5|stone|-', lambda bm, x=x, y=y: (cyl(bm, 0.06, 0.08, 0.22, 6, (x, y, 0.04)), cyl(bm, 0.12, 0.1, 0.05, 6, (x, y, 0.26)), cyl(bm, 0.02, 0.1, 0.06, 6, (x, y, 0.31))))
        m.add('#f6d98b|-|-', lambda bm, x=x, y=y: box(bm, 0.07, 0.07, 0.05, (x, y, 0.21)))
    m.export()


def beach_bar():
    m = Model('beachBar', 'beachBar', 2, 1)
    m.add(WOOD_L, planks(1.86, 0.86, 0, 0.06))
    # A curved bamboo bar facing the front, under a wide thatch.
    m.add('#c9965f|-|-', ring(0.55, 0.45, 0.26, 22, (0, 0.05, 0.06), math.pi * 1.05, math.pi * 0.9))
    m.add(WOOD_D, ring(0.6, 0.42, 0.035, 22, (0, 0.05, 0.32), math.pi * 1.05, math.pi * 0.9))
    m.add('#e0b878|-|-', lambda bm: [cyl(bm, 0.018, 0.018, 0.26, 5, (math.cos(a) * 0.56, 0.05 + math.sin(a) * 0.56, 0.06)) for a in [math.pi * (1.08 + i * 0.07) for i in range(13)]])
    m.add(WOOD_D, posts([(-0.62, 0.2), (0.62, 0.2), (-0.3, 0.32), (0.3, 0.32)], 0.035, 0.62, 0.06))
    m.add(THATCH_D, thatch_cone(0.62, 0.36, 18, (0, 0.18, 0.7), scale=(1.35, 0.72), seed=9))
    m.add(WOOD, lambda bm: box(bm, 0.9, 0.1, 0.3, (0, 0.33, 0.06)))
    m.add('#ff7a59|-|-', lambda bm: [cyl(bm, 0.06, 0.06, 0.02, 10, (math.cos(a) * 0.72, 0.05 + math.sin(a) * 0.72, 0.26)) for a in [math.pi * (1.18 + i * 0.16) for i in range(5)]])
    m.add(WOOD_D, lambda bm: [cyl(bm, 0.035, 0.03, 0.2, 6, (math.cos(a) * 0.72, 0.05 + math.sin(a) * 0.72, 0.06)) for a in [math.pi * (1.18 + i * 0.16) for i in range(5)]])
    m.export()


BUILDERS = {'pool': pool, 'beachClub': beach_club, 'waterVillas': water_villas, 'spa': spa, 'beachBar': beach_bar}

if __name__ == '__main__':
    for n in sys.argv[1:] or list(BUILDERS):
        BUILDERS[n]()
