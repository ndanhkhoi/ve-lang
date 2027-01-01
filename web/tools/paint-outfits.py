"""Puts Gemini's repainted clothes on the dressed characters.

Everything but the face is wrapped with the front and back pictures, melted into one picture per character.
Run: blender -b --factory-startup -P tools/paint-outfits.py -- [role ...]
Reads art/characters/dressed and outfits, writes art/characters/painted. None of these may be published.
"""
import json
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../art/characters"))
SIZE = 2048


def smooth(a, b, v):
    t = max(0, min(1, (v - a) / (b - a)))
    return t * t * (3 - 2 * t)


def without_background(path):
    """Spreads the colours of the figure over the plain background, so a slightly larger body finds no grey at its edge."""
    image = bpy.data.images.load(path)
    w, h = image.size
    flat = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(flat)
    px = flat.reshape(h, w, 4)[..., :3]
    step = max(1, w // 1024)
    px = px[::step, ::step].copy()
    border = np.concatenate([px[:20].reshape(-1, 3), px[-4:].reshape(-1, 3), px[:, :20].reshape(-1, 3), px[:, -20:].reshape(-1, 3)])
    figure = np.abs(px - np.median(border, axis=0)).max(2) > .07
    # Close pinholes, then draw back from the outline, where the figure and the background are mixed.
    for shrink in (False, False, True, True, True, True, True):
        near = [np.roll(figure, d, a) for a in (0, 1) for d in (-1, 1)]
        figure = np.logical_and.reduce([figure, *near]) if shrink else np.logical_or.reduce([figure, *near])
    color, known = px * figure[..., None], figure.astype(np.float32)
    levels = [(color, known)]
    while min(levels[-1][1].shape) > 4:
        c, k = levels[-1]
        c, k = c[:c.shape[0] // 2 * 2, :c.shape[1] // 2 * 2], k[:k.shape[0] // 2 * 2, :k.shape[1] // 2 * 2]
        levels.append((sum(c[i::2, j::2] for i in (0, 1) for j in (0, 1)), sum(k[i::2, j::2] for i in (0, 1) for j in (0, 1))))
    out = levels[-1][0] / np.maximum(levels[-1][1], 1e-4)[..., None]
    for c, k in levels[-2::-1]:
        big = np.repeat(np.repeat(out, 2, 0), 2, 1)
        big = np.pad(big, ((0, k.shape[0] - big.shape[0]), (0, k.shape[1] - big.shape[1]), (0, 0)), mode="edge")
        share = np.minimum(k, 1)[..., None]
        out = np.where(k[..., None] > 0, c / np.maximum(k, 1e-4)[..., None], big) * share + big * (1 - share)
    h, w, _ = out.shape
    made = bpy.data.images.new(os.path.basename(path), w, h)
    made.pixels.foreach_set(np.concatenate([np.clip(out, 0, 1), np.ones((h, w, 1))], 2).astype(np.float32).ravel())
    made.pack()
    return made


def paint(role):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "dressed", role + ".glb"))
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    parts = [o for o in bpy.data.objects if o.type == "MESH" and o.find_armature()]
    for o in [o for o in bpy.data.objects if o.type == "MESH" and o not in parts]:
        bpy.data.objects.remove(o)
    body = max(parts, key=lambda o: any("skin" in (n.image.name if n.type == "TEX_IMAGE" and n.image else "") for m in o.data.materials for n in m.node_tree.nodes))
    head = (rig.matrix_world @ rig.data.bones["mixamorig:Head"].head_local)
    for o in parts:
        for layer in o.data.uv_layers:
            layer.name = "own"
        if "own" not in o.data.uv_layers:
            o.data.uv_layers.new(name="own")
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    face_slots = {i for i, _ in enumerate(body.data.materials)}
    # Hair and the thin ribbon are finer than the picture can show: they keep their own look.
    kept = [o.data.materials[0].name for o in parts if o.data.materials and o.data.materials[0].name.split(".")[0] in ("hair cap", "ponytail", "ribbon", "headscarf", "scarf")]
    bpy.ops.object.join()
    mesh = body.data
    world = body.matrix_world
    turn = world.to_3x3().normalized()
    where = [world @ v.co for v in mesh.vertices]
    normals = [(turn @ v.normal).normalized() for v in mesh.vertices]

    # The face keeps its own finer picture; hands and everything worn get the new one.
    cloth = []
    for poly in mesh.polygons:
        c = sum((where[i] for i in poly.vertices), Vector()) / len(poly.vertices)
        if mesh.materials[poly.material_index].name in kept:
            continue
        if not (poly.material_index in face_slots and abs(c.x) < .25 and c.z > head.z - .14):
            cloth.append(poly.index)

    info = json.load(open(os.path.join(ROOT, "outfits", role + ".json")))
    size, middle = info["size"], info["middle"]
    for name in ("front", "back", "atlas"):
        mesh.uv_layers.new(name=name)
    # Blender may move the layers whenever one is added or the mode changes, so always ask for them by name.
    neck = {i for poly in mesh.polygons if mesh.materials[poly.material_index].name.startswith("throat") for i in poly.vertices}
    worn_on_head = {i for poly in mesh.polygons if mesh.materials[poly.material_index].name.startswith(("hat", "cloth hat")) for i in poly.vertices}
    lower = json.load(open(os.path.join(ROOT, "dressed", role + ".json")))["sink"] - info["sink"]
    for name, flip in (("front", 1), ("back", -1)):
        layer = mesh.uv_layers[name]
        for loop in mesh.loops:
            p = where[loop.vertex_index]
            # The pictures may have been made with the head a little higher or lower than it sits now.
            z = p.z + lower * (smooth(head.z - .16, head.z - .06, p.z) if loop.vertex_index in worn_on_head else 0)
            layer.data[loop.index].uv = (flip * p.x / size + .5, (z - middle) / size + .5)
    mesh.uv_layers.active = mesh.uv_layers["atlas"]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="DESELECT")
    bpy.ops.object.mode_set(mode="OBJECT")
    chosen = set(cloth)
    for poly in mesh.polygons:
        poly.select = poly.index in chosen
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(70), island_margin=.003, area_weight=.3)
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh = body.data
    atlas = mesh.uv_layers["atlas"]
    for poly in mesh.polygons:
        if poly.index not in chosen:
            for i in poly.loop_indices:
                atlas.data[i].uv = (-1, -1)

    tree = BVHTree.FromPolygons(where, [p.vertices for p in mesh.polygons])
    weights = mesh.color_attributes.new("share", "FLOAT_COLOR", "POINT")
    values = np.zeros((len(where), 2))
    for i, (p, n) in enumerate(zip(where, normals)):
        seen = []
        for way in (-1, 1):
            out = Vector((0, way, 0))
            # Layers of clothing lie a centimetre apart; only something clearly in front hides a point.
            hidden = tree.ray_cast(p + out * .035 + n * .003, out, 1)[0] is not None
            seen.append(not hidden)
        front = smooth(.22, -.22, n.y)
        if seen[0] != seen[1]:
            front = front if (front > .5) == seen[0] else (.5 if abs(n.y) < .5 else front)
        facing = seen[0] if front > .5 else seen[1]
        values[i] = (front, 1 if facing else 0)
    a, b = np.array([e.vertices[:] for e in mesh.edges]).T
    for _ in range(3):
        total, count = values.copy(), np.ones(len(values))
        np.add.at(total, a, values[b]); np.add.at(total, b, values[a]); np.add.at(count, a, 1); np.add.at(count, b, 1)
        values = total / count[:, None]
    # In the pictures the neck is crossed by straps, hair and shade, so it keeps its plain skin.
    for i in neck:
        values[i] = (1, 0)
    for d, (front, seen) in zip(weights.data, values):
        d.color = (front, seen, 0, 1)

    target = bpy.data.images.new(role + "-outfit", SIZE, SIZE)
    pictures = {side: without_background(os.path.join(ROOT, "outfits", f"{role}_{side}_cloth.png")) for side in ("front", "back")}
    restore = []
    for m in mesh.materials:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        bsdf = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
        out = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
        made = []
        add = lambda kind: made.append(nodes.new(kind)) or made[-1]
        base = bsdf.inputs["Base Color"]
        own = None
        if base.links:
            own = base.links[0].from_socket
            mapped = add("ShaderNodeUVMap"); mapped.uv_map = "own"
            links.new(mapped.outputs[0], own.node.inputs["Vector"])
        else:
            plain = add("ShaderNodeRGB"); plain.outputs[0].default_value = base.default_value; own = plain.outputs[0]
        colors = []
        for side in ("back", "front"):
            uv = add("ShaderNodeUVMap"); uv.uv_map = side
            t = add("ShaderNodeTexImage"); t.image = pictures[side]; t.extension = "EXTEND"
            links.new(uv.outputs[0], t.inputs["Vector"])
            colors.append(t.outputs["Color"])
        share = add("ShaderNodeVertexColor"); share.layer_name = "share"
        split = add("ShaderNodeSeparateColor"); links.new(share.outputs["Color"], split.inputs[0])
        def mix(factor, x, y):
            n = add("ShaderNodeMix"); n.data_type = "RGBA"
            links.new(factor, n.inputs["Factor"]); links.new(x, n.inputs["A"]); links.new(y, n.inputs["B"])
            return n.outputs["Result"]
        both = mix(split.outputs[0], colors[0], colors[1])
        light = add("ShaderNodeEmission"); links.new(mix(split.outputs[1], own, both), light.inputs[0]); links.new(light.outputs[0], out.inputs[0])
        aim = add("ShaderNodeTexImage"); aim.image = target; nodes.active = aim
        uv = add("ShaderNodeUVMap"); uv.uv_map = "atlas"; links.new(uv.outputs[0], aim.inputs["Vector"])
        restore.append((nodes, links, bsdf, out, made))
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 4
    scene.render.bake.margin = 6
    mesh.uv_layers.active = mesh.uv_layers["atlas"]
    mesh.uv_layers["atlas"].active_render = True
    bpy.ops.object.bake(type="EMIT")
    target.pack()
    for nodes, links, bsdf, out, made in restore:
        links.new(bsdf.outputs[0], out.inputs[0])
        for n in made:
            nodes.remove(n)

    # One uv set for the whole figure: the atlas where it is used, the face's own elsewhere.
    own, atlas = mesh.uv_layers["own"], mesh.uv_layers["atlas"]
    for index in cloth:
        for i in mesh.polygons[index].loop_indices:
            own.data[i].uv = atlas.data[i].uv
    for name in ("front", "back", "atlas"):
        mesh.uv_layers.remove(mesh.uv_layers[name])
    mesh.color_attributes.remove(mesh.color_attributes["share"])
    mesh.uv_layers["own"].active_render = True
    worn = bpy.data.materials.new("outfit")
    worn.use_nodes = True
    bsdf = worn.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = .92
    t = worn.node_tree.nodes.new("ShaderNodeTexImage")
    t.image = target
    worn.node_tree.links.new(t.outputs["Color"], bsdf.inputs["Base Color"])
    worn.use_backface_culling = False
    first = min(face_slots)
    slots = [mesh.materials[first], worn] + [bpy.data.materials[name] for name in kept]
    index = {mesh.materials[i].name: slots.index(mesh.materials[i]) for i in range(len(mesh.materials)) if mesh.materials[i] in slots}
    wanted = [1 if p.index in chosen else index.get(mesh.materials[p.material_index].name, 0) for p in mesh.polygons]
    mesh.materials.clear()
    for m in slots:
        mesh.materials.append(m)
    mesh.polygons.foreach_set("material_index", wanted)
    os.makedirs(os.path.join(ROOT, "painted"), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT, "painted", role + ".glb"), export_format="GLB", export_animations=False, export_image_format="AUTO")
    print("PAINTED", role, len(mesh.polygons), len(cloth))


for role in sys.argv[sys.argv.index("--") + 1:] or ["player", "ma", "ba", "bac-ba", "ti"]:
    paint(role)
