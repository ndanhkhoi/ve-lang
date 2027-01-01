"""Dresses the OpenGame bodies as people of the Mekong Delta: new faces, áo bà ba, khăn rằn, nón lá.

Keeps the head, hands and skeleton of each source model. Clothes are built from the size of the skeleton,
draped with Blender's cloth simulation and then follow the same bones.
Run: blender -b --factory-startup -P tools/tailor.py -- [role ...]
Reads art/characters/{source,faces}, writes art/characters/dressed. None of these may be published.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, kdtree
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../art/characters"))
OUT = os.path.join(ROOT, "dressed")
P = "mixamorig:"
SHOULDER_DROP = -.05  # sleeves hang from below the joint, so the shoulder line slopes
HEADWEAR = ("leaf hat", "cloth hat", "ribbon", "headscarf", "hair cap")

# cuff: where the sleeve ends, 0 at the elbow and 1 at the wrist (negative: above the elbow). hem: trouser length, metres above the ground.
# sink: how far the head sits down into the collar. slim: thickness of the original arms.
CAST = {
    "player": dict(model="malai-srisai", width=.94, cuff=1.03, hem=.09, shirt=("#8d5d66", "plain"), trousers="#1d1c21", wear=("hair_cap", "leaf_hat", "ponytail"), hair="#15110f", sink=.067, slippers="#6b4a38", size=1.0),
    "ma": dict(model="natsuko-urushibara", width=1.06, cuff=.5, hem=.1, shirt=("#7c5a4a", "flowers"), trousers="#1b1a1d", wear=("headscarf",), hair="#2f2b29", sink=.073, slippers="#8a4b3c", size=.95),
    "ba": dict(model="sokha-phan", width=1.1, cuff=.3, hem=.11, shirt=("#8d8571", "plain"), trousers="#2a292d", wear=("scarf",), hair=None, sink=.052, slippers="#1e2226", size=.98),
    "bac-ba": dict(model="ramil-soriano", width=1.17, cuff=-.28, hem=.1, shirt=("#7a9bb0", "shirt"), trousers="#3a3b3d", wear=("cloth_hat", "pouch"), hair=None, sink=.054, slippers="#5a4632", size=.99),
    "ti": dict(model="quang-huy-le", width=.9, cuff=-.3, hem=.43, shirt=("#cfa04a", "tee"), trousers="#3c5068", wear=(), hair="#15110f", skull=.118, head=1.1, sink=.068, slim=.86, slippers="#b5402f", size=.77),
}


def srgb(value):
    rgb = [int(value[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return np.array(rgb)


def picture(name, pixels):
    """An image from a (height, width, 3) array of sRGB values, top row first."""
    h, w, _ = pixels.shape
    image = bpy.data.images.new(name, w, h, alpha=False)
    full = np.ones((h, w, 4), np.float32)
    full[..., :3] = np.clip(pixels[::-1], 0, 1)
    image.pixels.foreach_set(full.ravel())
    image.pack()
    return image


def cloth_picture(name, color, pattern):
    size = 512
    rng = np.random.default_rng(4)
    y, x = np.mgrid[0:size, 0:size]
    weave = .018 * (np.sin(x * math.pi / 2) * np.sin(y * math.pi / 2)) + rng.normal(0, .012, (size, size))
    fade = np.zeros((size, size))
    for k in range(1, 5):
        a, b, c, d = rng.integers(-k, k + 1), rng.integers(-k, k + 1), *rng.uniform(0, 6.3, 2)
        fade += np.sin(2 * math.pi * (a * x + b * y) / size + c) * np.cos(2 * math.pi * (b * x - a * y) / size + d) * .018
    out = color[None, None] * (1 + fade + weave)[..., None] + weave[..., None] * .3
    if pattern == "flowers":
        # The small scattered flowers of a mother's everyday áo bà ba.
        for i in range(46):
            cx, cy = rng.uniform(0, size, 2)
            turn, r = rng.uniform(0, 6.3), rng.uniform(9, 14)
            dx, dy = (x - cx + size / 2) % size - size / 2, (y - cy + size / 2) % size - size / 2
            d, a = np.hypot(dx, dy), np.arctan2(dy, dx) + turn
            petal = d < r * (.62 + .38 * np.cos(5 * a))
            out[petal] = srgb(["#d9b8a0", "#c98f86", "#dccfae"][i % 3]) * .95
            out[d < r * .24] = srgb("#a3672f")
    if pattern == "tee":
        out = np.where((y % 128 < 22)[..., None], out * np.array([.66, .7, .8]), out)
    if pattern == "shirt":
        out = np.where(((x // 8) % 8 == 0)[..., None], out * .88, out)
    if pattern == "check":
        # Khăn rằn: black checks on white, darkest where the stripes cross.
        step = size // 16
        bx, by = (x // (step // 2)) % 2, (y // (step // 2)) % 2
        light = np.where(bx & by, .07, np.where(bx | by, .38, .88))
        out = np.repeat((light + weave * 3)[..., None], 3, 2) * np.array([1, .985, .95])
    return picture(name, out)


def leaf_hat_picture():
    """Nón lá, seen as height (rows, tip first) by angle (columns)."""
    h, w = 512, 1024
    rng = np.random.default_rng(8)
    y, x = np.mgrid[0:h, 0:w]
    strips = 46
    at = x / w * strips
    tone = rng.uniform(.9, 1.04, strips)[at.astype(int) % strips]
    vein = .035 * np.sin(at * 2 * math.pi * 5 + 1.5 * np.sin(y / 60))
    light = tone + vein + rng.normal(0, .012, (h, w)) - .16 * (np.abs(at % 1 - .5) > .46)
    ring = (y / h * 16) % 1
    light = light - .13 * (ring < .1) - .06 * ((ring > .1) & (ring < .17))
    stitches = (ring < .1) & ((x // 5) % 3 == 0)
    out = light[..., None] * srgb("#e6d6ac")
    out[stitches] = srgb("#f5edd6")
    out[y > h * .975] = srgb("#a98a55")
    return picture("non-la", out)


def material(name, image=None, color=None, roughness=.85, both=True):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = roughness
    if image:
        t = m.node_tree.nodes.new("ShaderNodeTexImage")
        t.image = image
        m.node_tree.links.new(t.outputs["Color"], b.inputs["Base Color"])
    if color is not None:
        b.inputs["Base Color"].default_value = (*(np.asarray(color) ** 2.2), 1)
    m.use_backface_culling = not both
    return m


def select(*objects):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]


def add_object(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def modify(ob, kind, **settings):
    m = ob.modifiers.new(kind, kind)
    for key, value in settings.items():
        setattr(m, key, value)
    select(ob)
    bpy.ops.object.modifier_apply(modifier=m.name)


def tube(bm, rings, sides=28):
    """rings: (centre, direction, half width across x, half depth). Closed at both ends."""
    rows = []
    for center, ahead, rx, ry in rings:
        ahead = ahead.normalized()
        across = Vector((1, 0, 0)) - ahead * ahead.x
        if across.length < .3:
            across = Vector((0, 0, 1)) - ahead * ahead.z
        across.normalize()
        deep = ahead.cross(across)
        rows.append([bm.verts.new(center + across * math.cos(a) * rx + deep * math.sin(a) * ry)
                     for a in (2 * math.pi * k / sides for k in range(sides))])
    for a, b in zip(rows, rows[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bm.faces.new(rows[0][::-1])
    bm.faces.new(rows[-1])


class Tailor:
    def __init__(self, role):
        self.role, self.spec = role, CAST[role]
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "source", self.spec["model"] + ".glb"))
        for o in [o for o in bpy.data.objects if o.type == "MESH" and not o.find_armature()]:
            bpy.data.objects.remove(o)
        self.body = next(o for o in bpy.data.objects if o.type == "MESH")
        self.rig = self.body.find_armature()
        self.body.data.transform(self.body.matrix_world)
        # Work in metres in the world; the meshes return to the rig's own units at the end.
        self.body.parent = None
        self.body.matrix_world = Matrix()
        for m in list(self.body.modifiers):
            self.body.modifiers.remove(m)
        # Seams in the picture split the surface into hundreds of islands: join them again.
        bm = bmesh.new()
        bm.from_mesh(self.body.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.00005)
        bm.to_mesh(self.body.data)
        bm.free()
        self.at = {b.name.replace(P, ""): self.rig.matrix_world @ b.head_local for b in self.rig.data.bones}
        self.parts = [self.body]

    # --- the body -------------------------------------------------------------------------------------------

    def strongest(self, ob):
        names = [g.name.replace(P, "") for g in ob.vertex_groups]
        return [names[max(v.groups, key=lambda g: g.weight).group] if v.groups else "" for v in ob.data.vertices]

    def arm_share(self, p, side):
        """How far along the arm a point is: 0 at the elbow, 1 at the wrist, below 0 on the upper arm."""
        shoulder, elbow, wrist = (self.at[side + n] for n in ("Arm", "ForeArm", "Hand"))
        lower = (p - elbow).dot(wrist - elbow) / (wrist - elbow).length_squared
        upper = (p - elbow).dot(elbow - shoulder) / (elbow - shoulder).length_squared
        return lower if lower > 0 else min(upper, 0)

    def skin_points(self, ob):
        """Which points of a body carry the colour of bare skin: that of its own hands."""
        mesh = ob.data
        image = next(n for n in mesh.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and n.image and "color" in n.image.name).image
        px = pixels_of(image)
        h, w, _ = px.shape
        color = np.zeros((len(mesh.vertices), 3))
        uv = mesh.uv_layers[0].data
        for loop in mesh.loops:
            u, v = uv[loop.index].uv
            color[loop.vertex_index] = px[min(max(int(v * h), 0), h - 1), min(max(int(u * w), 0), w - 1)]
        hands = np.array(["Hand" in name for name in self.strongest(ob)])
        hue = np.stack([color[:, 0] / (color[:, 1] + .01), color[:, 1] / (color[:, 2] + .01)], 1)
        usual = np.median(hue[hands], axis=0)
        light = np.median(color[hands].mean(1))
        warmth = 1 - color[:, 2] / (color[:, 0] + .01)
        return (np.abs(hue - usual) < (.3, .38)).all(1) & (color.mean(1) > light * .42) & (warmth > np.median(warmth[hands]) * .62)

    def undress(self):
        """Keeps head, neck, hands and bare skin; everything else gives way to the new clothes."""
        at, spec = self.at, self.spec
        owner = self.strongest(self.body)
        head, neck = at["Head"], at["Neck"]
        skin = self.skin_points(self.body)
        # Whole patches, not single points: otherwise the edges come out ragged.
        a, b = np.array([e.vertices[:] for e in self.body.data.edges]).T
        patch = skin.astype(float)
        for _ in range(12):
            total, count = patch.copy(), np.ones(len(patch))
            np.add.at(total, a, patch[b]); np.add.at(total, b, patch[a]); np.add.at(count, a, 1); np.add.at(count, b, 1)
            patch = total / count
        skin = patch > .5
        keep = []
        for v, name in zip(self.body.data.vertices, owner):
            p = v.co
            side = "Left" if p.x > 0 else "Right"
            limit = -.06
            if "Hand" in name or "ForeArm" in name or name.endswith("Arm"):
                share = self.arm_share(p, side)
                if spec["cuff"] < 1 and "Hand" not in name and not spec.get("slim"):
                    # Rolled sleeves end at the wrist side of the elbow on these bodies; the new arm takes over there.
                    keep.append(share > .7)
                    continue
                lo, hi = at[side + "Arm"], at[side + "Hand"]
                line = (hi - lo).normalized()
                off = ((p - lo) - line * (p - lo).dot(line)).length
                keep.append(share > spec["cuff"] + limit and (off < .1 or "Hand" in name) and (share > 1.1 or skin[v.index] or bool(spec.get("slim"))))
            elif name in ("Head", "Neck") or (name == "Spine2" and p.z > neck.z - .03):
                across = math.hypot(p.x - head.x, (p.y - head.y) * .8)
                radius = math.hypot(p.x - head.x, p.y - head.y)
                if p.z > head.z + (.11 if self.role == "player" else .05):
                    fits = across < spec.get("skull", .16) and (self.role != "player" or p.z < head.z + .15 or skin[v.index])
                elif p.y < head.y - .05:
                    # Nose, mouth and chin.
                    fits = p.z > head.z - (.03 if self.role == "ba" else .05) and abs(p.x - head.x) < (.07 if self.role == "ba" and p.z < head.z + .02 else .085)
                elif self.role in ("ba", "bac-ba"):
                    # Collars and scarves touch the head here; the new neck reaches up behind the ears instead.
                    fits = p.z > head.z + .03 and radius < .1
                elif self.role == "player":
                    # Her own hair is rebuilt: only cheeks, jaw and ears stay.
                    fits = p.z > head.z - .05 and skin[v.index] and radius < .088
                else:
                    fits = p.z > head.z - .05 and abs(p.x - head.x) < .084 and p.y < head.y + .09
                keep.append(p.z > neck.z - .05 and fits)
            else:
                keep.append(False)
        bm = bmesh.new()
        bm.from_mesh(self.body.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(keep[v.index] for v in f.verts)], context="FACES")
        # Loose scraps of gear left floating around.
        seen = set()
        for start in bm.verts:
            if start in seen:
                continue
            stack, island = [start], []
            seen.add(start)
            while stack:
                v = stack.pop()
                island.append(v)
                for e in v.link_edges:
                    o = e.other_vert(v)
                    if o not in seen:
                        seen.add(o)
                        stack.append(o)
            if len(island) < (500 if self.role == "ma" else 60):
                for v in island:
                    v.tag = True
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.tag], context="VERTS")
        bm.to_mesh(self.body.data)
        bm.free()
        # One clean line: up along the jaw to the ear, then level around the nape.
        around = lambda c: abs(c.x) < .2 and c.z > neck.z - .1
        chin = head.z - (.02 if self.role != "player" else .012)
        self.cut(self.body, Vector((0, head.y - .05, chin)), Vector((0, .5, -.87)), lambda c: head.y - .05 < c.y <= head.y + .012 and around(c))
        self.cut(self.body, Vector((0, 0, chin + .034)), Vector((0, 0, -1)), lambda c: c.y > head.y + .012 and around(c))
        if spec["cuff"] < 1 and not spec.get("slim"):
            for side, sign in (("Left", 1), ("Right", -1)):
                elbow, wrist = at[side + "ForeArm"], at[side + "Hand"]
                self.cut(self.body, elbow.lerp(wrist, .84), (elbow - wrist).normalized(), lambda c, s=sign: c.x * s > .2)
        if spec.get("slim"):
            owner = self.strongest(self.body)
            for v, name in zip(self.body.data.vertices, owner):
                if "Arm" in name or "Hand" in name:
                    side = "Left" if v.co.x > 0 else "Right"
                    a, b = (at[side + "Arm"], at[side + "ForeArm"]) if "ForeArm" not in name and "Hand" not in name else (at[side + "ForeArm"], at[side + "Hand"])
                    line = (b - a).normalized()
                    foot = a + line * (v.co - a).dot(line)
                    v.co = foot + (v.co - foot) * (spec["slim"] if "Hand" not in name else .88)

    # --- the face ------------------------------------------------------------------------------------------

    def repaint(self):
        """Projects the painted Vietnamese face onto the head and brings the other skin to the same tone."""
        front = os.path.join(ROOT, "faces", self.role.replace("-", "") + "_vn.png")
        info = json.load(open(os.path.join(ROOT, "faces", self.role.replace("-", "") + ".json")))
        mesh = self.body.data
        mat = mesh.materials[0]
        tree = mat.node_tree
        bsdf = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        skin_node = bsdf.inputs["Base Color"].links[0].from_node
        original = skin_node.image

        first = mesh.uv_layers[0]
        flat = mesh.uv_layers.new(name="front")
        c, scale = Vector(info["center"]), info["scale"]
        for loop in mesh.loops:
            p = mesh.vertices[loop.vertex_index].co
            flat.data[loop.index].uv = ((p.x - c.x) / scale + .5, (p.z - c.z) / scale + .5)
        tree_of = BVHTree.FromPolygons([v.co for v in mesh.vertices], [p.vertices for p in mesh.polygons])
        head, neck = self.at["Head"], self.at["Neck"]
        paint = mesh.color_attributes.new("paint", "FLOAT_COLOR", "POINT")
        for v in mesh.vertices:
            n, p = v.normal, v.co
            share = smooth(.12, .55, -n.y) * smooth(neck.z - .01, neck.z + .035, p.z) * (abs(p.x - head.x) < .14)
            if share and tree_of.ray_cast(p + n * .002 + Vector((0, -.012, 0)), Vector((0, -1, 0)), .4)[0]:
                share = 0
            paint.data[v.index].color = (share, share, share, 1)
        # The hidden-or-not test is ragged at its border, so soften it.
        near = [[e.vertices[0], e.vertices[1]] for e in mesh.edges]
        values = np.array([d.color[0] for d in paint.data])
        for _ in range(6):
            total, count = values.copy(), np.ones(len(values))
            a, b = np.array(near).T
            np.add.at(total, a, values[b]); np.add.at(total, b, values[a]); np.add.at(count, a, 1); np.add.at(count, b, 1)
            values = np.minimum(values, total / count) if _ < 2 else total / count
        for d, s in zip(paint.data, values):
            d.color = (s, s, s, 1)

        # One tone for face, ears, neck, arms and feet.
        face = bpy.data.images.load(front)
        old = bpy.data.images.load(front.replace("_vn", "_front"))
        mean = lambda image: self.skin_tone(image)
        ratio = mean(face) / mean(old)
        px = pixels_of(original)
        light = px.mean(2)
        skin = (px[..., 0] > px[..., 2] * 1.12) & (light > .18)
        px[skin] = px[skin] * ratio
        if self.spec["hair"]:
            self.darken_headwear(px)
        original.pixels.foreach_set(with_alpha(px).ravel())
        original.update()
        target = bpy.data.images.new(self.role + "-skin", 2048, 2048)
        nodes, links = tree.nodes, tree.links
        out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
        uv0, uv1 = nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeUVMap")
        uv0.uv_map, uv1.uv_map = first.name, "front"
        links.new(uv0.outputs[0], skin_node.inputs["Vector"])
        t = nodes.new("ShaderNodeTexImage"); t.image = face; links.new(uv1.outputs[0], t.inputs["Vector"])
        share = nodes.new("ShaderNodeVertexColor"); share.layer_name = "paint"
        mix = nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
        links.new(share.outputs["Color"], mix.inputs["Factor"]); links.new(skin_node.outputs["Color"], mix.inputs["A"]); links.new(t.outputs["Color"], mix.inputs["B"])
        light = nodes.new("ShaderNodeEmission"); links.new(mix.outputs["Result"], light.inputs[0]); links.new(light.outputs[0], out.inputs[0])
        baked = nodes.new("ShaderNodeTexImage"); baked.image = target; nodes.active = baked
        links.new(uv0.outputs[0], baked.inputs["Vector"])
        scene = bpy.context.scene
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 1
        scene.render.bake.margin = 8
        mesh.uv_layers.active = first
        first.active_render = True
        select(self.body)
        bpy.ops.object.bake(type="EMIT")
        target.pack()
        links.new(bsdf.outputs[0], out.inputs[0])
        links.new(baked.outputs["Color"], bsdf.inputs["Base Color"])
        for n in (t, share, mix, light, uv1, skin_node):
            nodes.remove(n)
        # The shine map shows the old face and wet-looking hair.
        for link in list(bsdf.inputs["Roughness"].links) + list(bsdf.inputs["Metallic"].links):
            links.remove(link)
        bsdf.inputs["Roughness"].default_value, bsdf.inputs["Metallic"].default_value = .74, 0
        # The picture already has every pore; the old bumps belong to the old face, so keep them faint.
        for n in nodes:
            if n.type == "NORMAL_MAP":
                n.inputs["Strength"].default_value = .2
        mesh.uv_layers.remove(mesh.uv_layers["front"])
        mesh.color_attributes.remove(mesh.color_attributes["paint"])

    def skin_tone(self, image):
        px = pixels_of(image)
        h, w, _ = px.shape
        part = px[int(h * .28):int(h * .62), int(w * .36):int(w * .64)].reshape(-1, 3)
        return np.median(part[part[:, 0] > part[:, 2] * 1.1], axis=0)

    def darken_headwear(self, px):
        """Cloth and trimmings left around the head become hair; only pixels used by the head are touched."""
        mesh, h, w = self.body.data, *px.shape[:2]
        head = self.at["Head"]
        uv = mesh.uv_layers[0].data
        mask = np.zeros((h, w), bool)
        sure = np.zeros((h, w), bool)  # certainly hair or headwear, whatever its colour
        for poly in mesh.polygons:
            c = poly.center
            if c.z < head.z - .3 or (abs(c.x) > .2):
                continue
            if self.role == "ti" and not (c.z > head.z + .05 and c.y > head.y + .035):
                continue
            # The painted face itself stays as it is.
            if c.y < head.y - .062 and c.z < head.z + .135 and abs(c.x - head.x) < .068:
                continue
            pts = np.array([uv[i].uv for i in poly.loop_indices][:3]) * (w, h)
            x0, y0 = np.maximum(np.floor(pts.min(0)).astype(int) - 1, 0)
            x1, y1 = np.ceil(pts.max(0)).astype(int) + 2
            gy, gx = np.mgrid[y0:min(y1, h), x0:min(x1, w)]
            inside = np.ones(gx.shape, bool)
            turn = np.sign(np.cross(pts[1] - pts[0], pts[2] - pts[0]) or 1)
            for a, b in ((0, 1), (1, 2), (2, 0)):
                d = pts[b] - pts[a]
                inside &= turn * (d[0] * (gy - pts[a][1]) - d[1] * (gx - pts[a][0])) >= -1.5 * (abs(d[0]) + abs(d[1]))
            mask[gy[inside], gx[inside]] = True
            ear = abs(c.x - head.x) > .062 and head.z + .02 < c.z < head.z + .12 and abs(c.y - head.y) < .035
            if c.z > head.z + .06 and c.y > head.y - .04 and not ear:
                sure[gy[inside], gx[inside]] = True
        skin = (px[..., 0] > px[..., 2] * 1.5) & (px.mean(2) > .25) & ~sure
        cloth = mask & ~skin
        grey = px[cloth].mean(1, keepdims=True)
        px[cloth] = srgb(self.spec["hair"]) * (.55 + .9 * np.clip(grey / max(float(grey.mean()), .05), .2, 1.15))

    def flatten_headwear(self):
        """Presses a turban down to the size of a head of hair."""
        if self.role != "player":
            return
        head = self.at["Head"]
        center = Vector((head.x, head.y - .005, head.z + .1))
        size = Vector((.088, .108, .125))
        for v in self.body.data.vertices:
            if v.co.z < head.z + .03:
                continue
            d = v.co - center
            far = math.sqrt(sum((d[i] / size[i]) ** 2 for i in range(3)))
            face = smooth(head.y - .05, head.y - .09, v.co.y) * (1 - smooth(head.z + .14, head.z + .17, v.co.z))
            if far > 1:
                v.co = center + d * ((1 + (far - 1) * .12) / far * (1 - face) + face)

    # --- clothes -------------------------------------------------------------------------------------------

    def torso(self, ease):
        a, w = self.at, self.spec["width"]
        y = lambda name, back=0: a[name].y + back
        ring = lambda z, yy, rx, ry: (Vector((0, yy, z)), Vector((0, 0, 1)), rx * w + ease, ry * w + ease)
        # The neckline lies on the skin.
        snug = lambda z, yy, rx, ry: (Vector((0, yy, z)), Vector((0, 0, 1)), rx * max(w, .94) + ease * .3, ry * max(w, .94) + ease * .3)
        hips, chest, arm, neck = a["Hips"], a["Spine2"], a["LeftArm"], a["Neck"]
        mid = a["Spine"]
        out = .008
        waist = (.118, .088) if self.role == "player" else (.13, .096)
        return [
            ring(hips.z - .2, y("Hips", -.005), .196 if ease > .01 else .166, .134 if ease > .01 else .114), ring(hips.z - .08, y("Hips", -.005), .184 if ease > .01 else .166, .128 if ease > .01 else .116), ring(hips.z + .03, y("Hips", -.008), .15, .108),
            ring(mid.z + .05, y("Spine1", -out), *waist), ring(chest.z - .05, y("Spine2", -out - .004), .138, .1), ring(chest.z + .03, y("Spine2", -out), .152, .104),
            ring(arm.z - .04, y("Spine2", 0), .16, .098), ring(arm.z - .012, y("Neck", -.005), .158, .08), ring(arm.z + .014, y("Neck", -.005), .124, .07), snug(neck.z - .008, y("Neck", -.004), .066, .06), snug(neck.z + .05, y("Neck", -.008), .058, .056),
        ]

    def pelvis(self):
        hips, w = self.at["Hips"], self.spec["width"]
        rows = ((.13, .13, .096), (.05, .142, .104), (-.02, .158, .112), (-.08, .156, .11), (-.13, .11, .08), (-.155, .06, .05))
        return [(Vector((0, hips.y - .005, hips.z + z)), Vector((0, 0, 1)), rx * w, ry * w) for z, rx, ry in rows]

    def arm(self, side, sizes, end):
        shoulder, elbow, wrist = (self.at[side + n] for n in ("Arm", "ForeArm", "Hand"))
        inner = shoulder.lerp(Vector((0, shoulder.y, shoulder.z)), .32)
        drop = Vector((0, 0, SHOULDER_DROP))
        shoulder, inner = shoulder + drop, inner + drop
        rows = [(inner, elbow - shoulder, sizes[0] * .8)]
        for t in (0, .25, .6):
            rows.append((shoulder.lerp(elbow, t), elbow - shoulder, sizes[0] + (sizes[1] - sizes[0]) * t))
        if end > 0:
            for t in (0, .4, .8, 1.15):
                if t < end + .25:
                    rows.append((elbow.lerp(wrist, t), wrist - shoulder if t == 0 else wrist - elbow, sizes[1] + (sizes[2] - sizes[1]) * t))
        else:
            rows.append((shoulder.lerp(elbow, 1 + end + .12), elbow - shoulder, sizes[1]))
        k = self.spec["width"]
        return [(c, d, r * k, r * k) for c, d, r in rows]

    def leg(self, side, sizes, low):
        up, knee, foot = (self.at[side + n] for n in ("UpLeg", "Leg", "Foot"))
        down = Vector((0, 0, -1))
        top = Vector((max(-.078, min(.078, up.x)), up.y - .005, up.z + .03))
        rows = [(top, down, sizes[0]), (up.lerp(knee, .3), down, sizes[0] * .96), (up.lerp(knee, .7), down, (sizes[0] + sizes[1]) / 2), (knee, down, sizes[1])]
        if low < knee.z:
            rows += [(knee.lerp(foot, t), down, sizes[1] + (sizes[2] - sizes[1]) * t) for t in (.35, .7, 1)]
            rows.append((Vector((foot.x, foot.y, low - .06)), down, sizes[2]))
        return [(c, d, r * self.spec["width"], r * self.spec["width"] * 1.04) for c, d, r in rows]

    def build(self, ease):
        """What gives a clothed body its shape: chest, belly and shoulder blades, as soft ellipsoids."""
        a, w = self.at, self.spec["width"]
        chest, hips = a["Spine2"], a["Hips"]
        belly = {"player": .0, "ma": .5, "ba": .35, "bac-ba": 1.0, "ti": .2}[self.role]
        lumps = [
            # Shoulder blades, and the small of the back filled less than the seat.
            (Vector((s * .068 * w, chest.y + .052, chest.z + .035)), (.062, .045, .085)) for s in (-1, 1)] + [
            (Vector((0, hips.y - .03 - .035 * belly, hips.z + .07)), (.115 * w, .075 + .03 * belly, .1 + .02 * belly)),
            (Vector((0, hips.y + .035, hips.z - .06)), (.135 * w, .085, .085)),
        ]
        # The slope from neck to upper arm, one unbroken line.
        arm = a["LeftArm"]
        lumps += [(Vector((s * .118 * w, arm.y - .004, arm.z - .05)), (.085, .068, .062)) for s in (-1, 1)]
        if self.role in ("player", "ma"):
            low = .012 if self.role == "ma" else 0
            lumps += [(Vector((s * .066 * w, chest.y - .068, chest.z - .004 - low)), (.064, .052, .06)) for s in (-1, 1)]
            lumps.append((Vector((0, chest.y - .05, chest.z + .035)), (.1, .05, .06)))
        else:
            k = .75 if self.role == "ti" else 1
            lumps += [(Vector((s * .068 * w * k, chest.y - .055 * k, chest.z + .035)), (.082 * k, .048 * k, .06)) for s in (-1, 1)]
        return [(c, [x + ease for x in size]) for c, size in lumps]

    def solid(self, name, tubes, voxel, rounds=6, lumps=()):
        bm = bmesh.new()
        for rings in tubes:
            tube(bm, rings)
        for center, size in lumps:
            bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1, matrix=Matrix.Translation(center) @ Matrix.Diagonal((*size, 1)))
        ob = add_object(name, bm)
        modify(ob, "REMESH", mode="VOXEL", voxel_size=voxel)
        modify(ob, "SMOOTH", factor=.5, iterations=rounds)
        return ob

    def mannequin(self):
        """A plain body for the cloth to fall on."""
        pelvis = [(c, d, rx * .96, ry * .96) for c, d, rx, ry in self.pelvis()]
        tubes = [self.torso(-.004)[2:]] + [self.arm(s, (.046, .04, .03), 1) for s in ("Left", "Right")] + [self.leg(s, (.078, .055, .042), .1) for s in ("Left", "Right")] + [pelvis]
        ob = self.solid("mannequin", tubes, .01, 10, self.build(-.004))
        ob.modifiers.new("Collision", "COLLISION")
        ob.collision.thickness_outer = .004
        ob.collision.thickness_inner = .03
        ob.collision.cloth_friction = 12
        return ob

    def cut(self, ob, point, normal, only=None):
        """Removes everything on the side `normal` points to."""
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        geom = list(bm.faces) if only is None else [f for f in bm.faces if only(f.calc_center_median())]
        geom = set(geom) | {e for f in geom for e in f.edges} | {v for f in geom for v in f.verts}
        bmesh.ops.bisect_plane(bm, geom=list(geom), plane_co=point, plane_no=normal)
        drop = [f for f in bm.faces if (f.calc_center_median() - point).dot(normal) > 0 and (only is None or only(f.calc_center_median()))]
        bmesh.ops.delete(bm, geom=drop, context="FACES")
        bm.to_mesh(ob.data)
        bm.free()

    def drape(self, ob, pinned, frames=55, stiff=3):
        group = ob.vertex_groups.new(name="pin")
        for v in ob.data.vertices:
            w = pinned(v.co)
            if w > 0:
                group.add([v.index], w, "REPLACE")
        m = ob.modifiers.new("Cloth", "CLOTH")
        s = m.settings
        s.quality = 7
        s.mass = .22
        s.tension_stiffness = s.compression_stiffness = 14
        s.shear_stiffness = 6
        s.bending_stiffness = stiff * .05
        s.vertex_group_mass = "pin"
        m.collision_settings.distance_min = .004
        m.collision_settings.collision_quality = 3
        m.collision_settings.use_self_collision = False
        m.point_cache.frame_start, m.point_cache.frame_end = 1, frames
        scene = bpy.context.scene
        scene.frame_start, scene.frame_end = 1, frames
        for f in range(1, frames + 1):
            scene.frame_set(f)
        select(ob)
        bpy.ops.object.modifier_apply(modifier=m.name)
        scene.frame_set(1)
        ob.vertex_groups.remove(ob.vertex_groups["pin"])

    def shirt(self):
        spec, a = self.spec, self.at
        tee = spec["shirt"][1] == "tee"
        sleeve = (.056, .055, .056) if not tee else (.064, .084, .096)
        ob = self.solid("shirt", [self.torso(.02)] + [self.arm(s, sleeve, spec["cuff"]) for s in ("Left", "Right")], .0085, 26, self.build(.012))
        for side, sign in (("Left", 1), ("Right", -1)):
            shoulder, elbow, wrist = (a[side + n] for n in ("Arm", "ForeArm", "Hand"))
            low = spec["cuff"] >= 0
            point = elbow.lerp(wrist, spec["cuff"]) if low else elbow.lerp(shoulder, -spec["cuff"])
            way = (wrist - elbow if low else elbow - shoulder).normalized()
            # Only the sleeve: the hem can be as wide as the hand is far from the body.
            self.cut(ob, point, way, lambda c, s=sign, p=point: c.x * s > .2 and (c - p - way * (c - p).dot(way)).length < .12)
        hem = a["Hips"].z - (.13 if not tee else .07)
        self.cut(ob, Vector((0, 0, hem)), Vector((0, 0, -1)), lambda c: abs(c.x) < .25 and c.z < a["Hips"].z + .05)
        neck = a["Neck"]
        # A round neckline, lower in front.
        self.cut(ob, Vector((0, neck.y - .05, neck.z - .036)), Vector((0, -.3, .95)).normalized(), lambda c: abs(c.x) < .12 and c.z > neck.z - .12)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        if spec["shirt"][1] in ("plain", "flowers"):
            # Slits at both sides, as an áo bà ba has.
            y, high = a["Hips"].y, a["Hips"].z - .015
            for edge in (-.003, .003):
                low = [f for f in bm.faces if f.calc_center_median().z < high]
                bmesh.ops.bisect_plane(bm, geom=list({x for f in low for x in (f, *f.edges, *f.verts)}), plane_co=(0, y + edge, 0), plane_no=(0, 1, 0))
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_center_median().z < high and abs(f.calc_center_median().y - y) < .003], context="FACES")
        bm.to_mesh(ob.data)
        bm.free()
        top = neck.z - .05
        self.drape(ob, lambda p: smooth(top - .02, top + .02, p.z) if abs(p.x) < .11 else 0)
        rolled = -.2 > spec["cuff"] or spec["cuff"] < 1
        cloth = srgb(spec["shirt"][0])
        self.trim(ob, lambda p: p.z > neck.z - .1 and abs(p.x) < .12, .0055 if not tee else .008, cloth * .82)
        for s in (-1, 1):
            self.trim(ob, lambda p: p.x * s > .2, .0085 if rolled and not tee else .005, cloth * .92)
        return self.finish(ob, material("shirt", cloth_picture("shirt", srgb(spec["shirt"][0]), spec["shirt"][1]), roughness=1), .3, 9000)

    def trim(self, ob, where, radius, color):
        """A rounded border along an open edge of the cloth: a bound neckline or a rolled cuff."""
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        edges = {e for e in bm.edges if e.is_boundary and where(e.verts[0].co) and where(e.verts[1].co)}
        best = []
        while edges:
            first = edges.pop()
            loop = [first.verts[0], first.verts[1]]
            while True:
                step = next((e for e in loop[-1].link_edges if e in edges), None)
                if not step:
                    break
                edges.discard(step)
                loop.append(step.other_vert(loop[-1]))
            # The first edge may lie in the middle of an open run: go on from its other end as well.
            while True:
                step = next((e for e in loop[0].link_edges if e in edges), None)
                if not step:
                    break
                edges.discard(step)
                loop.insert(0, step.other_vert(loop[0]))
            if len(loop) > len(best):
                best = loop
        path = [v.co.copy() for v in best]
        bm.free()
        if len(path) < 12:
            return
        if (path[0] - path[-1]).length < .02:
            path.pop()
        for _ in range(8):
            path = [(path[i - 1] + path[i] * 2 + path[(i + 1) % len(path)]) / 4 for i in range(len(path))]
        path = path[::max(1, len(path) // 48)]
        middle = sum(path, Vector()) / len(path)
        bm = bmesh.new()
        rows = []
        for i, p in enumerate(path):
            ahead = (path[(i + 1) % len(path)] - path[i - 1]).normalized()
            out = (p - middle).normalized()
            up = ahead.cross(out).normalized()
            rows.append([bm.verts.new(p + out * math.cos(a) * radius + up * math.sin(a) * radius * 1.7) for a in (math.pi * k / 4 for k in range(8))])
        for i in range(len(rows)):
            a, b = rows[i - 1], rows[i]
            for k in range(8):
                bm.faces.new((a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k]))
        self.finish(add_object("trim", bm), material("trim", color=color, roughness=.85), .3, 10 ** 6)

    def trousers(self):
        spec, a = self.spec, self.at
        short = spec["hem"] > .2
        sizes = (.086, .08, .086) if not short else (.086, .092, .096)
        ob = self.solid("trousers", [self.pelvis()] + [self.leg(s, sizes, spec["hem"]) for s in ("Left", "Right")], .0095)
        self.cut(ob, Vector((0, 0, spec["hem"])), Vector((0, 0, -1)))
        waist = a["Hips"].z + .07
        self.cut(ob, Vector((0, 0, waist)), Vector((0, 0, 1)))
        self.drape(ob, lambda p: smooth(waist - .05, waist - .02, p.z), stiff=4)
        # The shirt has to hang outside the trousers.
        over = ob.copy()
        over.data = ob.data.copy()
        over.name = "under the shirt"
        bpy.context.scene.collection.objects.link(over)
        over.modifiers.new("Collision", "COLLISION")
        over.collision.thickness_outer = .005
        over.collision.thickness_inner = .03
        self.helpers.append(over)
        return self.finish(ob, material("trousers", cloth_picture("trousers", srgb(spec["trousers"]), "plain"), roughness=.95), .3, 5500)

    def finish(self, ob, mat, metres, triangles):
        """Thickness at the edges, a picture on the cloth, a sensible number of triangles."""
        modify(ob, "SMOOTH", factor=.4, iterations=1)
        count = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        if count > triangles:
            modify(ob, "DECIMATE", ratio=triangles / count)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        # Turn every open edge inwards, so the cloth looks as if it had a hem.
        edges = [e for e in bm.edges if e.is_boundary]
        made = bmesh.ops.extrude_edge_only(bm, edges=edges)
        for v in (g for g in made["geom"] if isinstance(g, bmesh.types.BMVert)):
            v.co -= v.normal * .007
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        uv = bm.loops.layers.uv.new("UVMap")
        for f in bm.faces:
            n = f.normal
            for loop in f.loops:
                p = loop.vert.co
                loop[uv].uv = ((p.x if abs(n.y) >= abs(n.x) else p.y) / metres, p.z / metres)
        bm.to_mesh(ob.data)
        bm.free()
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        self.parts.append(ob)
        return ob

    def details(self, shirt):
        """Front opening, buttons and the two low pockets, laid on the draped cloth."""
        if self.spec["shirt"][1] == "tee":
            return
        low_pockets = self.spec["shirt"][1] != "shirt"
        bvh = BVHTree.FromPolygons([v.co for v in shirt.data.vertices], [p.vertices for p in shirt.data.polygons])
        hips, neck = self.at["Hips"], self.at["Neck"]

        def front(x, z, lift):
            hit = bvh.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
            return hit[0] + hit[1] * lift * (1 if hit[1].y < 0 else -1) if hit[0] else None

        bm = bmesh.new()

        def patch(x0, x1, z0, z1, lift, nx, nz):
            grid = [[front(x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz, lift) for i in range(nx + 1)] for j in range(nz + 1)]
            if any(p is None for row in grid for p in row):
                return
            verts = [[bm.verts.new(p) for p in row] for row in grid]
            for j in range(nz):
                for i in range(nx):
                    bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))

        top, low = neck.z - .075, hips.z - .12
        patch(-.011, .013, low, top, .0045, 2, 40)
        for s in (-1, 1):
            if low_pockets:
                patch(s * .088 - .047, s * .088 + .047, hips.z - .105, hips.z + .0, .005, 8, 8)
                patch(s * .088 - .049, s * .088 + .049, hips.z - .012, hips.z + .006, .0075, 8, 2)
        if not low_pockets:
            chest = self.at["Spine2"].z + .03
            patch(.045, .125, chest - .05, chest + .04, .005, 7, 7)
        cloth = add_object("front", bm)
        self.finish(cloth, shirt.data.materials[0], .3, 10 ** 6)
        bm = bmesh.new()
        for i in range(5):
            p = front(.001, top - .02 - i * (top - low - .08) / 4, .0075)
            if p:
                bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=.0062, matrix=Matrix.Translation(p) @ Matrix.Diagonal((1, .45, 1, 1)))
        self.finish(add_object("buttons", bm), material("button", color=srgb("#cfc4ae") if self.spec["shirt"][0] != "#2a2a30" else srgb("#4a4a50"), roughness=.4), 1, 10 ** 6)

    def scarf(self):
        """Khăn rằn: twice around the neck, both ends hanging in front."""
        neck, wide = self.at["Neck"], self.spec["width"]
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        rng = np.random.default_rng(3)

        def band(path, normals, widths, thick, folds):
            rows = []
            long = 0
            for i, (p, n, w) in enumerate(zip(path, normals, widths)):
                ahead = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
                across = ahead.cross(n).normalized()
                if i:
                    long += (p - path[i - 1]).length
                row = []
                for k in range(11):
                    s = k / 10 * 2 - 1
                    lift = thick * (1 - s * s) + .0045 * math.sin(k * 1.9 + folds + i * .22)
                    row.append((bm.verts.new(p + across * s * w + n * lift), (s * w + .1) / .2, long / .2))
                rows.append(row)
            for a, b in zip(rows, rows[1:]):
                for k in range(10):
                    f = bm.faces.new((a[k][0], a[k + 1][0], b[k + 1][0], b[k][0]))
                    for loop, d in zip(f.loops, (a[k], a[k + 1], b[k + 1], b[k])):
                        loop[uv].uv = (d[1], d[2])

        # One loose turn, resting on the shoulders; it begins and ends at the back.
        path, normals = [], []
        for i in range(49):
            t = math.pi + i / 48 * 2 * math.pi
            front = .5 + .5 * math.cos(t)
            out = Vector((math.sin(t), -math.cos(t), 0))
            path.append(Vector((0, neck.y - .008, neck.z + .024 - .05 * front)) + Vector((out.x * (.1 + .012 * (1 - abs(math.cos(t)))) * wide, out.y * (.086 + .02 * front) * wide, 0)))
            normals.append((out + Vector((0, 0, .75))).normalized())
        band(path, normals, [.036] * 49, .01, 1.0)
        cloth = next(p for p in self.parts if p.name.startswith("shirt"))
        shirt = BVHTree.FromPolygons([v.co for v in cloth.data.vertices], [p.vertices for p in cloth.data.polygons])
        for side, length in ((-1, .29), (1, .25)):
            path, normals = [], []
            for i in range(15):
                t = i / 14
                x, z = side * (.03 + .032 * t), neck.z - .03 - length * t
                hit = shirt.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
                y = (hit[0].y if hit[0] else neck.y - .09) - .021
                path.append(Vector((x, min(y, neck.y - .1 + .03 * t), z)))
                normals.append(Vector((side * .15, -1, 0)).normalized())
            band(path, normals, [.022 + .018 * smooth(0, .5, i / 14) for i in range(15)], .007, side + rng.random())
        ob = add_object("scarf", bm)
        ob.data.materials.append(material("scarf", cloth_picture("khan-ran", srgb("#ffffff"), "check"), roughness=.9))
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        self.parts.append(ob)
        return ob

    def limbs(self):
        """Bare arms between sleeve and wrist, bare shins below shorts."""
        bm = bmesh.new()
        k = self.spec["width"]
        if self.spec["cuff"] < 1 and not self.spec.get("slim"):
            for side in ("Left", "Right"):
                shoulder, elbow, wrist = (self.at[side + n] for n in ("Arm", "ForeArm", "Hand"))
                shoulder = shoulder + Vector((0, 0, SHOULDER_DROP))
                shape = ((-.5, .035, .038), (-.2, .037, .039), (0, .038, .04), (.15, .04, .042), (.35, .038, .04), (.55, .034, .038), (.72, .031, .036), (.84, .0295, .0355), (.96, .023, .029))
                rows = [(elbow.lerp(wrist, t) if t >= 0 else elbow.lerp(shoulder, -t), rx, ry) for t, rx, ry in shape if t > self.spec["cuff"] - .25]
                tube(bm, [(c, (wrist - shoulder), rx * k, ry * k) for c, rx, ry in rows], 20)
        if self.spec["hem"] > .2:
            for side in ("Left", "Right"):
                knee, foot = self.at[side + "Leg"], self.at[side + "Foot"]
                rows = [(-.2, .044, .047, .0), (0, .043, .048, -.004), (.18, .043, .05, .008), (.38, .041, .048, .012), (.62, .032, .038, .007), (.82, .0275, .034, .002), (.95, .0285, .0355, .0), (1.1, .027, .034, .0)]
                tube(bm, [(knee.lerp(foot, t) + Vector((0, back, 0)), Vector((0, 0, -1)), rx, ry) for t, rx, ry, back in rows], 20)
        if bm.verts:
            self.skin_piece("limbs", bm)
        else:
            bm.free()

    def feet(self):
        """Bare feet in plain rubber slippers, what everybody wears around the yard."""
        skin, sole, strap = bmesh.new(), bmesh.new(), bmesh.new()
        small = .86 if self.role in ("player", "ma") else .94 if self.role == "ti" else 1
        for side, sign in (("Left", 1), ("Right", -1)):
            ankle, toe = self.at[side + "Foot"], self.at[side + "ToeBase"]
            ahead = Vector((toe.x - ankle.x, toe.y - ankle.y, 0)).normalized()
            # Local axes: x away from the other foot, y towards the heel, z up.
            place = Matrix.Translation((ankle.x, ankle.y, .02)) @ Matrix(((-ahead.y * 1, -ahead.x, 0), (ahead.x, -ahead.y, 0), (0, 0, 1))).to_4x4() @ Matrix.Scale(small, 4)
            ball = lambda c, size: bmesh.ops.create_uvsphere(skin, u_segments=16, v_segments=10, radius=1, matrix=place @ Matrix.Translation(c) @ Matrix.Diagonal((*size, 1)))
            ball((0, .025, .034), (.031, .036, .034)); ball((.002, -.03, .04), (.031, .055, .034)); ball((.003, -.085, .026), (.04, .05, .025)); ball((.002, -.112, .018), (.043, .032, .017))
            for i, (x, y, size) in enumerate(((-.027, -.152, .0145), (-.006, -.155, .0105), (.011, -.149, .01), (.026, -.14, .0095), (.038, -.128, .009))):
                ball((x * sign * sign, y, size * .95), (size, size * 1.75, size * .95))
            tube(skin, [(place @ Vector((0, .012, .05)), Vector((0, 0, 1)), .028, .034), (Vector((ankle.x, ankle.y, ankle.z)), Vector((0, 0, 1)), .029, .036), (Vector((ankle.x, ankle.y, ankle.z + .07)), Vector((0, 0, 1)), .03, .037)], 16)
            outline = []
            for k in range(36):
                a = 2 * math.pi * k / 36
                y = .078 - (.262 * (1 - math.cos(a)) / 2)
                wide = .036 + .015 * smooth(.02, -.1, y)
                outline.append(Vector((math.sin(a) * wide * (1 if abs(math.sin(a)) > .5 else 1.05), y - .004, 0)))
            low = [sole.verts.new(place @ (p + Vector((0, 0, -.02 / small)))) for p in outline]
            high = [sole.verts.new(place @ (p * 1.0 + Vector((0, 0, .001)))) for p in outline]
            for k in range(36):
                sole.faces.new((low[k], low[(k + 1) % 36], high[(k + 1) % 36], high[k]))
            sole.faces.new(low[::-1]); sole.faces.new(high)
            last = None
            for k in range(13):
                a = math.pi * k / 12
                half = .03 + .008 * math.sin(a)
                x, z = math.cos(a) * .05, .0 + math.sin(a) ** .8 * .053
                pair = [strap.verts.new(place @ Vector((x + .003, -.072 + s * half, z * (1 if s > 0 else .84)))) for s in (-1, 0, 1)]
                if last:
                    for j in range(2):
                        strap.faces.new((last[j], last[j + 1], pair[j + 1], pair[j]))
                last = pair
        ob = add_object("feet", skin)
        modify(ob, "REMESH", mode="VOXEL", voxel_size=.0042)
        modify(ob, "SMOOTH", factor=.5, iterations=4)
        modify(ob, "DECIMATE", ratio=min(1, 2600 / (2 * len(ob.data.polygons))))
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bpy.data.objects.remove(ob)
        self.skin_piece("feet", bm, .9)
        color = srgb(self.spec["slippers"])
        self.finish(add_object("sole", sole), material("sole", color=color * .7, roughness=.7), .3, 10 ** 6)
        self.finish(add_object("strap", strap), material("strap", color=color, roughness=.55), .3, 10 ** 6)

    def skin_piece(self, name, bm, low=.7):
        """Bare skin in the tone of the painted face, a little darker towards the top, where the jaw or a hem shades it."""
        front = bpy.data.images.load(os.path.join(ROOT, "faces", self.role.replace("-", "") + "_vn.png"), check_existing=True)
        size = 128
        y, x = np.mgrid[0:size, 0:size]
        rng = np.random.default_rng(6)
        shade = low + (.96 - low) * np.clip((y / size - .25) / .4, 0, 1) + rng.normal(0, .013, (size, size)) + .012 * np.sin(y * .9 + np.sin(x * .2))
        ob = self.finish(add_object(name, bm), material(name, picture(name, shade[..., None] * self.skin_tone(front)), roughness=.6), .3, 10 ** 6)
        z = [v.co.z for v in ob.data.vertices]
        for loop in ob.data.loops:
            p = ob.data.vertices[loop.vertex_index].co
            ob.data.uv_layers[0].data[loop.index].uv = (p.x * 4 % 1 * .9 + .05, .01 + .98 * (p.z - min(z)) / (max(z) - min(z)))

    def throat(self):
        """A plain neck inside the collar, where old clothes used to cover the skin."""
        neck, head = self.at["Neck"], self.at["Head"]
        bm = bmesh.new()
        k = {"player": .9, "ma": .94, "ti": .88, "ba": 1.06, "bac-ba": 1.12}[self.role]
        y = lambda z: neck.y + (head.y - neck.y) * (z - neck.z) / (head.z - neck.z)
        tube(bm, [(Vector((0, y(z) + back, z)), Vector((0, 0, 1)), rx * k, ry * k) for z, rx, ry, back in
                  ((neck.z - .06, .088, .056, .0), (neck.z - .035, .066, .052, .0), (neck.z + .0, .053, .05, 0), (head.z - .05, .049, .05, .002), (head.z + .0, .05, .053, .006), (head.z + .04, .053, .056, .012), (head.z + .075, .05, .05, .016))], 32)
        # The two muscles that run from behind the ears to the collarbone.
        for v in bm.verts:
            a = math.atan2(v.co.x, -(v.co.y - y(v.co.z)))
            t = (v.co.z - neck.z) / (head.z - neck.z)
            ridge = math.exp(-((abs(a) - .35 - .9 * max(0, min(1, t))) / .22) ** 2)
            out = Vector((math.sin(a), -math.cos(a), 0))
            v.co += out * .004 * ridge + (Vector((0, -.004, 0)) * math.exp(-(a / .25) ** 2) * math.exp(-((t - .45) / .2) ** 2) if self.role in ("ba", "bac-ba") else Vector())
        self.skin_piece("throat", bm)

    def over_head(self, limit, tilt_front, tilt_back, lift, rows=18, sides=60, puff=0, ears=0):
        """A grid lying on the upper head, from the crown down to a slanted edge. Angles are above the horizon."""
        head = self.at["Head"]
        center = Vector((head.x, head.y + .008, head.z + .105))
        bvh = BVHTree.FromPolygons([v.co for v in self.body.data.vertices], [p.vertices for p in self.body.data.polygons])
        edge = [math.radians(tilt_front + (tilt_back - tilt_front) * (1 - math.cos(2 * math.pi * k / sides)) / 2 - ears * math.sin(2 * math.pi * k / sides) ** 2) for k in range(sides)]
        size, ways = np.zeros((rows + 1, sides)), []
        for j in range(rows + 1):
            line = []
            for k in range(sides):
                turn, up = 2 * math.pi * k / sides, math.pi / 2 + (edge[k] - math.pi / 2) * max(j, .02) / rows
                way = Vector((math.sin(turn) * math.cos(up), -math.cos(turn) * math.cos(up), math.sin(up)))
                hit = bvh.ray_cast(center + way * .4, -way, .4)
                size[j, k] = min((hit[0] - center).length if hit[0] else .1, limit)
                line.append(way)
            ways.append(line)
        flat = size.copy()
        for _ in range(4):
            padded = np.pad(np.pad(flat, ((0, 0), (1, 1)), mode="wrap"), ((1, 1), (0, 0)), mode="edge")
            flat = (padded[1:-1, 1:-1] * 2 + padded[:-2, 1:-1] + padded[2:, 1:-1] + padded[1:-1, :-2] + padded[1:-1, 2:]) / 6
        if puff:
            # Cloth over a bun: a soft swelling high at the back, and slack folds running to the knot.
            for j in range(rows + 1):
                for k in range(sides):
                    way = ways[j][k]
                    bun = max(0, way.dot(Vector((0, .86, .5)).normalized()))
                    flat[j, k] += puff * bun ** 9 + .0035 * (j / rows) ** 2 * math.sin(k * 1.35 + j * .35)
        flat = np.maximum(flat, size * .985) + lift
        return center, ways, flat, edge

    def hide_under(self, center, edge, margin):
        """Removes hair that a cloth on the head covers, so nothing pokes through."""
        sides = len(edge)
        bm = bmesh.new()
        bm.from_mesh(self.body.data)
        def covered(v):
            d = v.co - center
            k = int(round(math.atan2(d.x, -d.y) / (2 * math.pi) * sides)) % sides
            return d.length > .05 and math.asin(max(-1, min(1, d.z / d.length))) > edge[k] + margin
        gone = [f for f in bm.faces if all(covered(v) for v in f.verts)]
        bmesh.ops.delete(bm, geom=gone, context="FACES")
        bm.to_mesh(self.body.data)
        bm.free()

    def hair_cap(self):
        """Smooth hair combed back from the forehead into the ponytail."""
        center, ways, size, edge = self.over_head(.108, 19, -44, .007, ears=24)
        rows, sides = len(ways) - 1, len(edge)
        head = self.at["Head"]
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        grid = [[bm.verts.new(center + way * (size[j, k] * (1 - .035 * (j / rows) ** 8) + .0012 * math.sin(k * 2.3))) for k, way in enumerate(ways[j])] for j in range(rows + 1)]
        knot = Vector((head.x, center.y + .1, center.z - .05))
        for j in range(rows):
            for k in range(sides):
                corners = ((j, k), (j + 1, k), (j + 1, k + 1), (j, k + 1))
                f = bm.faces.new([grid[a][b % sides] for a, b in corners])
                for loop in f.loops:
                    # Strands run towards the knot at the back.
                    d = loop.vert.co - knot
                    loop[uv].uv = (math.atan2(d.x, d.z + .02) * 1.9, d.length * 3)
        self.hide_under(center, edge, math.radians(2))
        ob = add_object("hair cap", bm)
        size_px = 512
        rng = np.random.default_rng(12)
        fine = rng.normal(0, 1, size_px)
        fine = np.convolve(np.pad(fine, 1, mode="wrap"), [.25, .5, .25], "valid") + np.repeat(rng.normal(0, .7, size_px // 16), 16)
        strands = np.repeat(fine[None], size_px, 0) + rng.normal(0, .12, (size_px, size_px))
        pixels = srgb("#1a1411") * np.clip(1.25 + .42 * strands, .35, 2.6)[..., None]
        ob.data.materials.append(material("hair cap", picture("hair cap", pixels), roughness=.62))
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        self.parts.append(ob)

    def headscarf(self):
        """Khăn rằn over the hair, tied at the nape: how women wear it in the garden."""
        center, ways, size, edge = self.over_head(.124, 11, -42, .012, puff=.034)
        rows, sides = len(ways) - 1, len(edge)
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        grid = []
        for j in range(rows + 1):
            fold = .0022 * (j / rows)
            grid.append([bm.verts.new(center + way * (size[j, k] + fold * math.sin(k * 1.9 + j * .7))) for k, way in enumerate(ways[j])])
        def face(corners):
            f = bm.faces.new([grid[j][k % sides] for j, k in corners])
            for loop, (j, k) in zip(f.loops, corners):
                # Lay the checks out flat, as on a cloth spread over the head.
                a = 2 * math.pi * k / sides
                loop[uv].uv = (math.sin(a) * j / rows * .95, math.cos(a) * j / rows * .95)
        for j in range(rows):
            for k in range(sides):
                face(((j, k), (j + 1, k), (j + 1, k + 1), (j, k + 1)))
        back = grid[rows][sides // 2].co.copy()
        for s in (-1, 1):
            start = back + Vector((s * .004, .012, .004))
            last = None
            for i in range(9):
                t = i / 8
                p = start + Vector((s * (.01 + .035 * t), .012 + .012 * math.sin(t * 3), -.15 * t))
                w = .008 + .026 * smooth(0, .6, t)
                row = [bm.verts.new(p + Vector((q * w, .006 * (1 - q * q) + .003 * math.sin(q * 5 + i), 0))) for q in (-1, -.5, 0, .5, 1)]
                if last:
                    for q in range(4):
                        f = bm.faces.new((last[q], last[q + 1], row[q + 1], row[q]))
                        for loop, c in zip(f.loops, ((q, i - 1), (q + 1, i - 1), (q + 1, i), (q, i))):
                            loop[uv].uv = (c[0] * w / 2 / .2, c[1] * .019 / .2)
                last = row
        knot = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1, matrix=Matrix.Translation(back + Vector((0, .014, .002))) @ Matrix.Diagonal((.024, .013, .014, 1)))
        for v in knot["verts"]:
            for loop in v.link_loops:
                loop[uv].uv = (v.co.x / .2, v.co.z / .2)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.hide_under(center, edge, math.radians(1))
        self.checked("headscarf", bm)

    def checked(self, name, bm):
        ob = add_object(name, bm)
        ob.data.materials.append(material(name, cloth_picture("khan-ran", srgb("#ffffff"), "check"), roughness=.9))
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        self.parts.append(ob)

    def cloth_hat(self):
        """Nón tai bèo: a soft cotton hat with a short drooping brim."""
        center, ways, size, edge = self.over_head(.125, 22, 2, .019)
        rows, sides = len(ways) - 1, len(edge)
        bm = bmesh.new()
        grid = []
        for j in range(rows + 1):
            grid.append([])
            for k, way in enumerate(ways[j]):
                p = center + way * size[j, k]
                # A flat top and upright sides, not a skull cap.
                p.z = min(p.z + .018 * math.sin(math.pi * min(j / rows, 1)) + .012, center.z + .125 - .0008 * k % .002)
                grid[-1].append(bm.verts.new(p))
        for i, (out, down) in enumerate(((.004, .006), (.03, .016), (.055, .03), (.068, .041))):
            row = []
            for k in range(sides):
                a = 2 * math.pi * k / sides
                base = grid[rows][k].co
                row.append(bm.verts.new(base + Vector((math.sin(a) * out, -math.cos(a) * out, -down + .004 * i * math.sin(3 * a + 1)))))
            grid.append(row)
        for j in range(len(grid) - 1):
            for k in range(sides):
                bm.faces.new((grid[j][k], grid[j + 1][k], grid[j + 1][(k + 1) % sides], grid[j][(k + 1) % sides]))
        self.hide_under(center, edge, math.radians(1))
        self.finish(add_object("cloth hat", bm), material("cloth hat", cloth_picture("kaki", srgb("#77765c"), "plain"), roughness=.95), .3, 10 ** 6)

    def pouch(self):
        """The money belt of somebody who buys and sells on the river."""
        cloth = next(p for p in self.parts if p.name.startswith("shirt"))
        bvh = BVHTree.FromPolygons([v.co for v in cloth.data.vertices], [p.vertices for p in cloth.data.polygons])
        hips = self.at["Hips"]
        level = hips.z + .035
        belt, bag = bmesh.new(), bmesh.new()
        last = None
        rows = []
        for k in range(48):
            a = 2 * math.pi * k / 48
            way = Vector((math.sin(a), -math.cos(a), 0))
            reach = 0
            for dz in (-.016, 0, .016):
                c = Vector((0, hips.y, level + dz))
                hit = bvh.ray_cast(c + way * .4, -way, .4)
                reach = max(reach, (hit[0] - c).length if hit[0] else .15)
            rows.append((way, reach))
        sizes = np.array([x[1] for x in rows])
        sizes = np.maximum(sizes, np.convolve(np.pad(sizes, 3, mode="wrap"), np.ones(7) / 7, "valid")) + .005
        ring = [[belt.verts.new(Vector((0, hips.y, level + dz)) + way * (size + bulge)) for dz, bulge in ((-.017, 0), (0, .003), (.017, 0))] for (way, _), size in zip(rows, sizes)]
        for k in range(48):
            for j in range(2):
                belt.faces.new((ring[k - 1][j], ring[k][j], ring[k][j + 1], ring[k - 1][j + 1]))
        grid = []
        for j in range(13):
            v = j / 12 * 2 - 1
            row = []
            for i in range(17):
                u = i / 16 * 2 - 1
                x, z = .012 + u * .1, level - .018 + v * .062
                hit = bvh.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
                y = hit[0].y if hit[0] else hips.y - .13
                full = max(0, 1 - abs(u) ** 3.5) ** .5 * max(0, 1 - abs(v) ** 3.5) ** .5
                row.append(bag.verts.new((x, y - .004 - .052 * full, z)))
            grid.append(row)
        for j in range(12):
            for i in range(16):
                bag.faces.new((grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]))
        line = [grid[8][i].co + Vector((0, -.0025, 0)) for i in range(2, 15)]
        black = material("pouch", cloth_picture("nylon", srgb("#26262a"), "plain"), roughness=.6)
        self.finish(add_object("belt", belt), black, .3, 10 ** 6)
        self.finish(add_object("bag", bag), black, .3, 10 ** 6)
        zip_ = bmesh.new()
        for a, b in zip(line, line[1:]):
            zip_.faces.new([zip_.verts.new(p) for p in (a, b, b + Vector((0, -.0005, .005)), a + Vector((0, -.0005, .005)))])
        self.finish(add_object("zip", zip_), material("zip", color=srgb("#a9a79f"), roughness=.35), .3, 10 ** 6)

    def shirt_collar(self):
        """The turned-down collar of a plain shirt, open at the throat."""
        neck = self.at["Neck"]
        k = max(self.spec["width"], .94)
        bm = bmesh.new()
        rows = []
        for i in range(33):
            a = math.radians(24 + (360 - 48) * i / 32)
            way = Vector((math.sin(a), -math.cos(a), 0))
            front = .5 + .5 * math.cos(a)
            middle = Vector((0, neck.y - .006, neck.z - .012 - .026 * front))
            row = []
            for out, up in ((.062, -.012), (.061, .02), (.066, .031), (.079, .022), (.093 + .012 * front ** 4, -.008 - .018 * front ** 4)):
                row.append(bm.verts.new(middle + Vector((way.x * out * k, way.y * out * k * .95, up))))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for j in range(4):
                bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
        cloth = next(p for p in self.parts if p.name.startswith("shirt"))
        self.finish(add_object("collar", bm), cloth.data.materials[0], .3, 10 ** 6)

    def ponytail(self):
        """Hair tied low, hanging down the back over the shirt."""
        head, neck = self.at["Head"], self.at["Neck"]
        cloth = next(p for p in self.parts if p.name.startswith("shirt"))
        shirt = BVHTree.FromPolygons([v.co for v in cloth.data.vertices], [p.vertices for p in cloth.data.polygons])
        behind = max(v.co.y for p in self.parts if p.name.startswith(("hair cap", self.body.name)) for v in p.data.vertices if abs(v.co.x - head.x) < .02 and head.z + .03 < v.co.z < head.z + .07)
        start = Vector((head.x, behind - .016, head.z + .05))
        rings = []
        for i in range(13):
            t = i / 12
            z = start.z - .38 * t
            on = shirt.ray_cast(Vector((head.x, 1, z)), Vector((0, -1, 0)))
            y = max(start.y + .02 * math.sin(min(t * 4, 1) * math.pi) - .03 * t, (on[0].y if on[0] else -1) + .018)
            wide = (.014 + .02 * smooth(0, .25, t)) * (1 - smooth(.6, 1.02, t) * .9)
            rings.append((Vector((head.x + .006 * math.sin(t * 5), y, z)), Vector((0, 0, -1)), wide * 1.25, wide))
        bm = bmesh.new()
        tube(bm, rings, 22)
        size = 256
        rng = np.random.default_rng(2)
        strand = np.repeat(np.convolve(np.pad(rng.normal(0, 1, size), 1, mode="wrap"), [.3, .4, .3], "valid")[None], size, 0)
        hair = srgb(self.spec["hair"]) * (1.15 + .5 * strand)[..., None]
        ob = self.finish(add_object("ponytail", bm), material("ponytail", picture("hair", hair), roughness=.9), .3, 10 ** 6)
        for loop in ob.data.loops:
            p = ob.data.vertices[loop.vertex_index].co
            center = min(rings, key=lambda ring: abs(ring[0].z - p.z))[0]
            ob.data.uv_layers[0].data[loop.index].uv = (math.atan2(p.x - center.x, p.y - center.y) / (2 * math.pi) % 1, p.z * 2)
        tie = bmesh.new()
        tube(tie, [(start + Vector((0, .008 + .004 * k, -.016 - .012 * k)), Vector((0, .3, -1)), .021, .018) for k in range(2)], 16)
        self.finish(add_object("ponytail tie", tie), material("tie", color=srgb("#7a3b46"), roughness=.8), .3, 10 ** 6)

    def leaf_hat(self):
        head = self.at["Head"]
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new("UVMap")
        sides, rows = 56, 8
        for inside in (0, 1):
            radius, height = .245 - inside * .003, .175 - inside * .004
            grid = []
            for j in range(rows + 1):
                t = j / rows
                r = radius * (t ** 1.02) + .0006
                grid.append([bm.verts.new((math.cos(a) * r, math.sin(a) * r, height * (1 - t) + .004 * math.sin(math.pi * t)))
                             for a in (2 * math.pi * k / sides for k in range(sides))])
            for j in range(rows):
                for k in range(sides):
                    q = (k + 1) % sides
                    ring = (grid[j][k], grid[j + 1][k], grid[j + 1][q], grid[j][q])
                    f = bm.faces.new(ring if not inside else ring[::-1])
                    at = ((k, j), (k, j + 1), (k + 1, j + 1), (k + 1, j))
                    for loop, (u, v) in zip(f.loops, at if not inside else at[::-1]):
                        loop[uv].uv = (u / sides, 1 - v / rows)
        ob = add_object("leaf hat", bm)
        top = max(v.co.z for p in self.parts for v in p.data.vertices if p.name.startswith(("hair cap", self.body.name)) and math.hypot(v.co.x - head.x, v.co.y - head.y) < .05)
        ob.data.transform(Matrix.Translation((head.x, head.y - .012, top - .084)) @ Matrix.Rotation(math.radians(-3), 4, "X"))
        ob.data.materials.append(material("hat", leaf_hat_picture(), roughness=.7))
        ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
        self.parts.append(ob)
        # Quai nón: a soft ribbon under the chin.
        bvh = BVHTree.FromPolygons([v.co for v in self.body.data.vertices], [p.vertices for p in self.body.data.polygons])
        bm = bmesh.new()
        last = None
        reach = []
        for i in range(33):
            a = math.pi * i / 32
            way = Vector((math.cos(a), -.16 * math.sin(a), -math.sin(a))).normalized()
            center = Vector((head.x, head.y - .052, head.z + .075))
            hit = bvh.ray_cast(center + way * .3, -way, .29)
            reach.append((min((hit[0] - center).length if hit[0] else .1, .125), center, way))
        # Under the chin the ribbon hangs free.
        sizes = np.array([max(x[0], .11 * smooth(.3, .8, -x[2].z)) for x in reach])
        for _ in range(5):
            sizes = np.maximum(sizes, np.convolve(np.pad(sizes, 1, mode="edge"), [.25, .5, .25], "valid"))
        for (_, center, way), r in zip(reach, np.convolve(np.pad(sizes, 2, mode="edge"), [.2] * 5, "valid")):
            p = center + way * (r + .0015)
            pair = [bm.verts.new(p + Vector((0, s * .0045, 0))) for s in (-1, 1)]
            if last:
                bm.faces.new((last[0], last[1], pair[1], pair[0]))
            last = pair
        color = "#5b3f4c"
        ribbon = self.finish(add_object("ribbon", bm), material("ribbon", color=srgb(color), roughness=.7), .3, 10 ** 6)
        return [ob, ribbon]

    # --- joining -------------------------------------------------------------------------------------------

    def weigh(self, source):
        """Every new piece follows the bones the way the original clothes at the same place did."""
        tree = kdtree.KDTree(len(source.data.vertices))
        for v in source.data.vertices:
            tree.insert(v.co, v.index)
        tree.balance()
        names = [g.name for g in source.vertex_groups]
        for ob in self.parts:
            if ob is self.body or ob.vertex_groups:
                continue
            for name in names:
                ob.vertex_groups.new(name=name)
            rigid = ob.name.startswith(HEADWEAR)
            weights = np.zeros((len(ob.data.vertices), len(names)))
            skip = [i for i, n in enumerate(names) if any(x in n for x in ("Index", "Middle", "Ring", "Pinky", "Thumb", "Toe"))]
            for v in ob.data.vertices:
                if rigid:
                    weights[v.index, names.index(P + "Head")] = 1
                    continue
                if ob.name.startswith(("ponytail", "throat")):
                    share = smooth(self.at["Neck"].z - .05, self.at["Head"].z, v.co.z)
                    weights[v.index, names.index(P + "Head")] = share
                    weights[v.index, names.index(P + "Spine2")] = 1 - share
                    continue
                for _, index, d in tree.find_n(v.co, 10):
                    for g in source.data.vertices[index].groups:
                        weights[v.index, g.group] += g.weight / (d + .004)
            if not rigid:
                weights[:, skip] = 0
                hands = [names.index(P + s + "Hand") for s in ("Left", "Right")]
                body = np.array([abs(v.co.x) < .2 for v in ob.data.vertices])
                for h, s in zip(hands, ("Left", "Right")):
                    weights[np.ix_(body, [h, names.index(P + s + "ForeArm")])] = 0
                if not ob.name.startswith(("scarf", "ponytail", "throat")):
                    weights[:, names.index(P + "Head")] = 0
                if ob.name.startswith("trousers"):
                    for n in names:
                        if not any(x in n for x in ("Hips", "Leg", "Foot", "Spine")) or n.endswith(("Spine1", "Spine2")):
                            weights[:, names.index(n)] = 0
                empty = weights.sum(1) == 0
                weights[empty, names.index(P + "Hips")] = 1
                weights /= weights.sum(1, keepdims=True)
                a, b = np.array([e.vertices[:] for e in ob.data.edges]).T
                for _ in range(14):
                    total, count = weights.copy(), np.ones(len(weights))
                    np.add.at(total, a, weights[b]); np.add.at(total, b, weights[a]); np.add.at(count, a, 1); np.add.at(count, b, 1)
                    weights = total / count[:, None]
            order = np.argsort(-weights, axis=1)[:, :4]
            for i, row in enumerate(order):
                total = weights[i, row].sum()
                for g in row:
                    if weights[i, g] > .01:
                        ob.vertex_groups[int(g)].add([i], weights[i, g] / total, "REPLACE")

    def settle_head(self):
        """Lets the head sit in the collar; a child's head is also larger for its size."""
        grow, sink = self.spec.get("head", 1), self.spec["sink"]
        neck = self.at["Neck"]
        for ob in self.parts:
            if ob is not self.body and not ob.name.startswith(HEADWEAR + ("throat", "ponytail")):
                continue
            for v in ob.data.vertices:
                if abs(v.co.x) > .3 or v.co.z < neck.z - .3 or (ob is self.body and abs(v.co.x) > .17):
                    continue
                share = smooth(neck.z - .02, neck.z + .07, v.co.z)
                if ob.name.startswith("throat"):
                    v.co.z -= sink * share
                    continue
                v.co = neck + (v.co - neck) * (1 + (grow - 1) * share)
                v.co.z -= sink * share

    def save(self):
        self.settle_head()
        for ob in self.parts:
            ob.data.transform(self.rig.matrix_world.inverted())
            ob.parent = self.rig
            ob.matrix_parent_inverse = Matrix()
            ob.matrix_basis = Matrix()
            m = ob.modifiers.new("Armature", "ARMATURE")
            m.object = self.rig
        self.rig.scale = self.rig.scale * self.spec["size"]
        keep = {self.rig, *self.parts}
        for o in [o for o in bpy.data.objects if o not in keep]:
            bpy.data.objects.remove(o)
        os.makedirs(OUT, exist_ok=True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, self.role + ".glb"), export_format="GLB", export_animations=False, export_yup=True, export_image_format="AUTO")
        json.dump({"sink": self.spec["sink"]}, open(os.path.join(OUT, self.role + ".json"), "w"))
        print("DRESSED", self.role, {o.name: len(o.data.polygons) for o in self.parts})

    def run(self):
        original = self.body.copy()
        original.data = self.body.data.copy()
        original.name = "original"
        self.undress()
        self.flatten_headwear()
        self.repaint()
        self.helpers = [self.mannequin()]
        self.trousers()
        shirt = self.shirt()
        self.details(shirt)
        self.throat()
        self.limbs()
        self.feet()
        if self.spec["shirt"][1] == "shirt":
            self.shirt_collar()
        for name in self.spec["wear"]:
            getattr(self, name)()
        for o in self.helpers:
            bpy.data.objects.remove(o)
        self.weigh(original)
        self.save()


def smooth(a, b, v):
    t = max(0, min(1, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def pixels_of(image):
    w, h = image.size
    flat = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(flat)
    return flat.reshape(h, w, 4)[..., :3].copy()


def with_alpha(px):
    return np.concatenate([np.clip(px, 0, 1), np.ones((*px.shape[:2], 1), np.float32)], 2).astype(np.float32)


if __name__ == "__main__":
    for role in sys.argv[sys.argv.index("--") + 1:] or CAST:
        Tailor(role).run()
