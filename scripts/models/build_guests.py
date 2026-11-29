"""
Builds the guest figures in Blender and bakes their animations (Pass 6 step 3).

    <python with bpy> scripts/models/build_guests.py

Writes src/assets/models/<name>.json (8-bit positions per frame, indices, colour slots) and
assets3d/<name>.blend. The game draws every guest of a figure as one instanced mesh and
reads each one's frame from a float texture (src/render/guestModels.ts).

Figures (about 300 triangles each, toy-like proportions so they read at phone zoom):
 - guestShorts: T-shirt and shorts, short hair;
 - guestDress: a sundress, long hair with a flower;
 - guestHat: shirt and shorts with a straw sun hat and sunglasses.
Per-guest colours replace the slots skin, top, bottom and hair. Clips: idle, walk, lounge
(sitting back on the sand).
"""
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import ROOT, b64, box, cyl, ico, material, reset, sphere, tf, write_json  # noqa: E402

import bpy  # noqa: E402
import bmesh  # noqa: E402
from mathutils import Quaternion, Vector  # noqa: E402

OUT = os.path.join(ROOT, 'src/assets/models')
BLEND = os.path.join(ROOT, 'assets3d')

HIP = 0.2
KNEE = 0.105
CHEST = 0.355
NECK = 0.385
HEAD = 0.47
SHOULDER_X = 0.088

SKIN = '#e0b48c|-|skin'
TOP = '#ffffff|-|top'
BOTTOM = '#3f6fb5|-|bottom'
HAIR = '#3a2a1e|-|hair'
DARK = '#1c1a1a|-|-'
SANDAL = '#8a5a34|-|-'
STRAW = '#e8c878|straw|-'
BAND = '#c0392b|-|-'
FLOWER = '#ff5fa2|-|-'


class Figure:
    def __init__(self, name):
        self.name = name
        self.scene = reset()
        self.parts = []  # (object, bone)

    def part(self, name, bone, mat, build):
        bm = bmesh.new()
        build(bm)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(name, me)
        self.scene.collection.objects.link(ob)
        me.materials.append(material(mat))
        self.parts.append((ob, bone))

    # ---------- body ----------

    def legs(self, shorts=True):
        for side, x in (('l', -0.042), ('r', 0.042)):
            self.part(f'thigh_{side}', f'leg_{side}', SKIN, lambda bm, x=x: cyl(bm, 0.03, 0.034, HIP - KNEE, 6, (x, 0, KNEE)))
            self.part(f'shin_{side}', f'shin_{side}', SKIN, lambda bm, x=x: cyl(bm, 0.024, 0.029, KNEE - 0.02, 6, (x, 0, 0.02)))
            self.part(f'foot_{side}', f'shin_{side}', SANDAL, lambda bm, x=x: box(bm, 0.05, 0.085, 0.026, (x, -0.014, 0)))
            if shorts:
                self.part(f'short_{side}', f'leg_{side}', BOTTOM, lambda bm, x=x: cyl(bm, 0.038, 0.04, 0.07, 7, (x, 0, KNEE + 0.035)))
        if shorts:
            self.part('seat', 'hips', BOTTOM, lambda bm: box(bm, 0.15, 0.085, 0.07, (0, 0, HIP - 0.05)))

    def torso(self, dress=False):
        if dress:
            # A sundress from the chest down to the knees (it moves with the hips).
            self.part('bodice', 'spine', TOP, lambda bm: cyl(bm, 0.07, 0.068, CHEST - HIP + 0.01, 8, (0, 0, HIP - 0.01), scale=(1, 0.78, 1)))
            self.part('skirt', 'hips', TOP, lambda bm: cyl(bm, 0.11, 0.07, HIP - 0.08, 9, (0, 0, 0.09), scale=(1, 0.85, 1)))
            self.part('sash', 'spine', BOTTOM, lambda bm: cyl(bm, 0.072, 0.072, 0.022, 8, (0, 0, HIP + 0.01), scale=(1, 0.8, 1)))
        else:
            self.part('shirt', 'spine', TOP, lambda bm: cyl(bm, 0.072, 0.082, CHEST - HIP + 0.012, 8, (0, 0, HIP - 0.012), scale=(1, 0.74, 1)))
        self.part('neck', 'spine', SKIN, lambda bm: cyl(bm, 0.022, 0.022, 0.04, 6, (0, 0, CHEST)))
        for side, x in (('l', -SHOULDER_X), ('r', SHOULDER_X)):
            self.part(f'arm_{side}', f'arm_{side}', SKIN, lambda bm, x=x: cyl(bm, 0.02, 0.024, 0.13, 6, (x, 0, CHEST - 0.15)))
            self.part(f'hand_{side}', f'arm_{side}', SKIN, lambda bm, x=x: ico(bm, 0.026, 1, (x, 0, CHEST - 0.165)))
            if not dress:
                self.part(f'sleeve_{side}', f'arm_{side}', TOP, lambda bm, x=x: cyl(bm, 0.03, 0.032, 0.055, 7, (x, 0, CHEST - 0.05)))
            else:
                self.part(f'strap_{side}', 'spine', TOP, lambda bm, x=x: box(bm, 0.02, 0.05, 0.03, (x * 0.55, 0, CHEST - 0.01)))

    def head(self, hair='short'):
        self.part('head', 'head', SKIN, lambda bm: sphere(bm, 0.085, 10, 7, (0, 0, HEAD)))
        for x in (-0.03, 0.03):
            self.part(f'eye{x}', 'head', DARK, lambda bm, x=x: box(bm, 0.016, 0.01, 0.02, (x, -0.082, HEAD - 0.002)))
        if hair == 'short':
            self.part('hair', 'head', HAIR, lambda bm: sphere(bm, 0.089, 10, 6, (0, 0.012, HEAD + 0.02), (1, 1, 0.82)))
        elif hair == 'long':
            self.part('hair', 'head', HAIR, lambda bm: sphere(bm, 0.091, 10, 6, (0, 0.012, HEAD + 0.016), (1.02, 1, 0.86)))
            self.part('hairback', 'head', HAIR, lambda bm: box(bm, 0.15, 0.06, 0.13, (0, 0.05, HEAD - 0.11)))
            self.part('flower', 'head', FLOWER, lambda bm: ico(bm, 0.026, 1, (0.075, -0.02, HEAD + 0.04)))
        elif hair == 'hat':
            self.part('hair', 'head', HAIR, lambda bm: sphere(bm, 0.088, 10, 6, (0, 0.01, HEAD + 0.005), (1, 1, 0.8)))
            self.part('brim', 'head', STRAW, lambda bm: cyl(bm, 0.16, 0.16, 0.012, 14, (0, 0, HEAD + 0.035)))
            self.part('crown', 'head', STRAW, lambda bm: cyl(bm, 0.08, 0.075, 0.06, 12, (0, 0, HEAD + 0.045)))
            self.part('band', 'head', BAND, lambda bm: cyl(bm, 0.081, 0.081, 0.016, 12, (0, 0, HEAD + 0.047)))
            self.part('shades', 'head', DARK, lambda bm: box(bm, 0.1, 0.012, 0.024, (0, -0.085, HEAD + 0.002)))

    # ---------- rig, poses and bake ----------

    def rig_and_bake(self):
        arm = bpy.data.armatures.new('Rig')
        rig = bpy.data.objects.new('Rig', arm)
        self.scene.collection.objects.link(rig)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode='EDIT')
        eb = arm.edit_bones
        B = {}

        def bone(name, head, tail, parent=None):
            b = eb.new(name)
            b.head, b.tail = Vector(head), Vector(tail)
            if parent:
                b.parent = B[parent]
            B[name] = b

        bone('hips', (0, 0, HIP), (0, 0, HIP + 0.05))
        bone('spine', (0, 0, HIP), (0, 0, CHEST), 'hips')
        bone('head', (0, 0, NECK), (0, 0, NECK + 0.1), 'spine')
        for side, x in (('l', -SHOULDER_X), ('r', SHOULDER_X)):
            bone(f'arm_{side}', (x, 0, CHEST), (x, 0, CHEST - 0.15), 'spine')
        for side, x in (('l', -0.042), ('r', 0.042)):
            bone(f'leg_{side}', (x, 0, HIP), (x, 0, KNEE), 'hips')
            bone(f'shin_{side}', (x, 0, KNEE), (x, 0, 0.01), f'leg_{side}')
        bpy.ops.object.mode_set(mode='OBJECT')

        for ob, bname in self.parts:
            vg = ob.vertex_groups.new(name=bname)
            vg.add(list(range(len(ob.data.vertices))), 1.0, 'REPLACE')
        bpy.ops.object.select_all(action='DESELECT')
        for ob, _ in self.parts:
            ob.select_set(True)
        body = self.parts[0][0]
        bpy.context.view_layer.objects.active = body
        bpy.ops.object.join()
        body.name = self.name
        body.modifiers.new('Armature', 'ARMATURE').object = rig
        body.parent = rig

        rig.animation_data_create()
        pb = rig.pose.bones
        for p in pb:
            p.rotation_mode = 'QUATERNION'

        def rotw(name, axis, angle):
            p = pb[name]
            rest = p.bone.matrix_local.to_3x3()
            ax = Vector({'X': (1, 0, 0), 'Y': (0, 1, 0), 'Z': (0, 0, 1)}[axis])
            p.rotation_quaternion = p.rotation_quaternion @ Quaternion(rest.inverted() @ ax, angle)

        def loc(name, v):
            pb[name].location = v

        clips = []
        for cname, frames, fn in POSES:
            act = bpy.data.actions.new(cname)
            rig.animation_data.action = act
            for f in range(frames):
                for p in pb:
                    p.rotation_quaternion = (1, 0, 0, 0)
                    p.location = (0, 0, 0)
                fn(rotw, loc, f / frames)
                for p in pb:
                    p.keyframe_insert('rotation_quaternion', frame=f)
                    p.keyframe_insert('location', frame=f)
            clips.append((cname, frames, act))

        # Unique vertices per (vertex, material): every vertex has one colour slot.
        bm = bmesh.new()
        bm.from_mesh(body.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        mats = [s.material.name for s in body.material_slots]
        corners, verts_out, indices = {}, [], []
        for f in bm.faces:
            for lp in f.loops:
                k = (lp.vert.index, f.material_index)
                if k not in corners:
                    corners[k] = len(verts_out)
                    verts_out.append(k)
                indices.append(corners[k])
        bm.free()

        dg = bpy.context.evaluated_depsgraph_get()
        frames_out, meta_clips = [], []
        for cname, n, act in clips:
            rig.animation_data.action = act
            start = len(frames_out)
            for f in range(n):
                self.scene.frame_set(f)
                dg.update()
                ev = body.evaluated_get(dg)
                m = ev.to_mesh()
                frames_out.append([v.co.copy() for v in m.vertices])
                ev.to_mesh_clear()
            meta_clips.append({'name': cname, 'start': start, 'frames': n})

        allc = [(c.x, c.z, -c.y) for co in frames_out for c in co]
        lo = [min(p[a] for p in allc) for a in range(3)]
        hi = [max(p[a] for p in allc) for a in range(3)]
        SLOTS = {'-': 0, 'skin': 1, 'top': 2, 'bottom': 3, 'hair': 4}
        slot = bytes(SLOTS[mats[mi].split('|')[2]] for (_, mi) in verts_out)
        color = b''
        for (_, mi) in verts_out:
            h = mats[mi].split('|')[0]
            color += bytes(int(h[i:i + 2], 16) for i in (1, 3, 5))
        pos = bytearray()
        for co in frames_out:
            for (vi, _) in verts_out:
                c = co[vi]
                g = (c.x, c.z, -c.y)
                # 8 bits per axis: under 3 mm on a guest, invisible at game zoom.
                pos += struct.pack('<BBB', *[int(round((g[a] - lo[a]) / max(1e-9, hi[a] - lo[a]) * 255)) for a in range(3)])
        meta = {
            'name': self.name,
            'vertices': len(verts_out),
            'triangles': len(indices) // 3,
            'frames': len(frames_out),
            'clips': meta_clips,
            'min': lo,
            'max': hi,
            'indices': b64(struct.pack(f'<{len(indices)}H', *indices)),
            'slot': b64(slot),
            'color': b64(color),
            'pos': b64(bytes(pos)),
        }
        write_json(os.path.join(OUT, f'{self.name}.json'), meta)
        os.makedirs(BLEND, exist_ok=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(BLEND, f'{self.name}.blend'))
        return meta


# ---------- poses: (clip, frames, fn(rotw, loc, t)) ----------

def idle(rotw, loc, t):
    a = math.sin(t * math.tau)
    rotw('spine', 'Y', a * 0.03)
    rotw('head', 'Z', math.sin(t * math.tau + 1) * 0.25)
    rotw('arm_l', 'Y', -0.08 - a * 0.03)
    rotw('arm_r', 'Y', 0.08 + a * 0.03)
    loc('hips', (0, 0, a * 0.003))


def walk(rotw, loc, t):
    s = math.sin(t * math.tau)
    c = math.cos(t * math.tau)
    # Legs swing (forward is -Y; a negative X turn brings the foot forward).
    rotw('leg_l', 'X', -s * 0.55)
    rotw('leg_r', 'X', s * 0.55)
    rotw('shin_l', 'X', max(0, s) * 0.7)
    rotw('shin_r', 'X', max(0, -s) * 0.7)
    rotw('arm_l', 'X', s * 0.5)
    rotw('arm_r', 'X', -s * 0.5)
    rotw('spine', 'Z', s * 0.08)
    rotw('head', 'Z', -s * 0.05)
    loc('hips', (0, 0, abs(c) * 0.012))


def lounge(rotw, loc, t):
    # Sitting back on the sand: legs out in front, leaning on the hands, breathing.
    a = math.sin(t * math.tau)
    loc('hips', (0, 0, -(HIP - 0.045)))
    rotw('leg_l', 'X', -1.45)
    rotw('leg_r', 'X', -1.4)
    rotw('shin_l', 'X', 0.15)
    rotw('shin_r', 'X', 0.35)
    rotw('spine', 'X', 0.55 + a * 0.02)
    rotw('arm_l', 'X', 0.75)
    rotw('arm_r', 'X', 0.75)
    rotw('arm_l', 'Y', -0.25)
    rotw('arm_r', 'Y', 0.25)
    rotw('head', 'X', -0.35)


POSES = [('idle', 16, idle), ('walk', 16, walk), ('lounge', 8, lounge)]


def build(name):
    f = Figure(name)
    if name == 'guestShorts':
        f.legs(shorts=True)
        f.torso()
        f.head('short')
    elif name == 'guestDress':
        f.legs(shorts=False)
        f.torso(dress=True)
        f.head('long')
    elif name == 'guestHat':
        f.legs(shorts=True)
        f.torso()
        f.head('hat')
    meta = f.rig_and_bake()
    print(name, meta['vertices'], 'vertices', meta['triangles'], 'triangles', meta['frames'], 'frames')


if __name__ == '__main__':
    for n in sys.argv[1:] or ['guestShorts', 'guestDress', 'guestHat']:
        build(n)
