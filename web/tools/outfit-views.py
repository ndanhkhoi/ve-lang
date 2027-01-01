"""Pictures of each dressed body from the front and the back, for Gemini to repaint as real cloth.

Run: blender -b --factory-startup -P tools/outfit-views.py -- [role ...]
Reads art/characters/dressed, writes art/characters/outfits/<role>_{front,back}.png and <role>.json (the camera).
"""
import json
import math
import os
import sys

import bpy

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../art/characters"))
roles = sys.argv[sys.argv.index("--") + 1:] or ["player", "ma", "ba", "bac-ba", "ti"]
for role in roles:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "dressed", role + ".glb"))
    scene = bpy.context.scene
    points = []
    for ob in scene.objects:
        if ob.type == "MESH":
            if not ob.find_armature():
                ob.hide_render = True
                continue
            points += [ob.matrix_world @ v.co for v in ob.data.vertices]
    low = min(p.z for p in points)
    high = max(p.z for p in points)
    size = (high - low) * 1.04
    middle = (high + low) / 2
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .75
    camera = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = size
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 48
    scene.render.resolution_x = scene.render.resolution_y = 1536
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    # A head lamp, so folds read without a direction of light.
    lamp = bpy.data.objects.new("l", bpy.data.lights.new("l", "SUN"))
    lamp.data.energy = .9
    scene.collection.objects.link(lamp)
    for name, turn in (("front", 0), ("back", math.pi)):
        camera.location = (3 * math.sin(turn), -3 * math.cos(turn), middle)
        camera.rotation_euler = lamp.rotation_euler = (math.pi / 2, 0, turn)
        scene.render.filepath = os.path.join(ROOT, "outfits", f"{role}_{name}.png")
        bpy.ops.render.render(write_still=True)
    sink = json.load(open(os.path.join(ROOT, "dressed", role + ".json")))["sink"]
    json.dump({"middle": middle, "size": size, "sink": sink}, open(os.path.join(ROOT, "outfits", role + ".json"), "w"))
    print("VIEWS", role)
