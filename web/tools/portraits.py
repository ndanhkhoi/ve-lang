"""Bust pictures of the villagers for the talk board, on a clear background.

Run: blender -b --factory-startup -P tools/portraits.py
Reads art/characters/painted, writes art/ui/portraits/<role>.png (then cut-pictures.py packs them).
"""
import math
import os

import bpy
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../art"))
os.makedirs(os.path.join(ROOT, "ui/portraits"), exist_ok=True)
for role in ("ma", "ba", "ti", "bac-ba"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "characters/painted", role + ".glb"))
    scene = bpy.context.scene
    for o in scene.objects:
        if o.type == "MESH" and not o.find_armature():
            o.hide_render = True
    rig = next(o for o in scene.objects if o.type == "ARMATURE")
    # Arms down, head a little to one side: a person, not a tailor's dummy.
    for side, sign in (("Left", 1), ("Right", -1)):
        bone = rig.pose.bones[f"mixamorig:{side}Arm"]
        bone.rotation_mode = "XYZ"
        world = (rig.matrix_world @ bone.matrix).to_3x3()
        turn = world.inverted() @ (Vector((0, 1, 0)) * sign)
        bone.matrix_basis = bone.matrix_basis @ __import__("mathutils").Matrix.Rotation(math.radians(34), 4, turn.normalized())
    bpy.context.view_layer.update()
    head = rig.matrix_world @ rig.data.bones["mixamorig:Head"].head_local
    scale = {"ti": .78}.get(role, 1)
    look = head + Vector((0, 0, .03 * scale))
    camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.lens = 85
    camera.location = look + Vector((.52, -1.45, .04)) * scale * 1.06
    camera.rotation_euler = (look - camera.location).to_track_quat("-Z", "Y").to_euler()
    for name, energy, spin, color in (("key", 3.2, (.75, 0, .95), (1, .93, .82)), ("rim", 2.2, (1.2, 0, -2.5), (1, .9, .7)), ("fill", 1.1, (1.1, 0, -.5), (.85, .92, 1))):
        lamp = bpy.data.objects.new(name, bpy.data.lights.new(name, "SUN"))
        lamp.data.energy, lamp.data.color, lamp.data.angle = energy, color, .3
        lamp.rotation_euler = spin
        scene.collection.objects.link(lamp)
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.8, .86, .9, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .55
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.render.film_transparent = True
    scene.render.resolution_x, scene.render.resolution_y = 444, 516
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = os.path.join(ROOT, "ui/portraits", role + ".png")
    bpy.ops.render.render(write_still=True)
    print("PORTRAIT", role)
