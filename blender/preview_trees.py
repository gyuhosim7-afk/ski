"""내보낸 glb를 다시 불러와 1.7m 기준 인형과 나란히 렌더 -> docs/trees.png"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector

import common as c

lod = "lod" in sys.argv
c.reset()
scene = bpy.context.scene
for name, x in (("tree_tall", -4.4), ("tree_small", -1.0), ("tree_old", 2.4)):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(c.MODEL_DIR, "lod" if lod else "", name + ".glb"))
    for o in set(bpy.data.objects) - before:
        if o.parent is None:
            o.location.x += x
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.5, segments=16, ring_count=10, location=(0.95, -0.6, 0.85))
doll = bpy.context.object
doll.scale = (0.5, 0.5, 1.7)
doll.data.materials.append(c.material("Doll", "#ff8a3d"))
bpy.ops.mesh.primitive_plane_add(size=200)
bpy.context.object.data.materials.append(c.material("Ground", "#eef0fb"))

sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.color, sun.data.angle = 3.2, (1, .84, .68), 0.05
sun.rotation_euler = (math.radians(52), 0, math.radians(-48))
scene.collection.objects.link(sun)
world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = c.srgb("#a9b0ee")
bg.inputs[1].default_value = 0.75

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
cam.location = (-0.2, -17, 4.6)
cam.rotation_euler = (Vector((-0.2, 0, 3.7)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = 46
scene.camera = cam
scene.render.engine = "CYCLES"
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = 1200, 860
scene.render.filepath = os.path.join(c.ROOT, "docs", "trees_lod.png" if lod else "trees.png")
bpy.ops.render.render(write_still=True)
