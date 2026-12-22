"""내보낸 소품 glb를 다시 불러와 주인공과 나란히 렌더 -> docs/props.png
인자로 이름과 각도를 주면 그 소품 하나만 크게 렌더한다: preview_props.py cabin 30 out.png"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c
import bpy
from mathutils import Vector

args = sys.argv[1:]
c.reset()
scene = bpy.context.scene


def load(name, x, y, deg):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(c.MODEL_DIR, name + ".glb"))
    pivot = bpy.data.objects.new("pivot", None)
    scene.collection.objects.link(pivot)
    for o in set(bpy.data.objects) - before - {pivot}:
        if o.parent is None:
            o.parent = pivot
    pivot.location = (x, y, 0)
    pivot.rotation_euler.z = math.radians(deg)


if args:
    load(args[0], 0, 0, float(args[1]))
    size = max(o.dimensions.length for o in bpy.data.objects if o.type == "MESH")
    eye, target, lens, res = Vector((0, -2.3 * size, 0.95 * size)), Vector((0, 0, 0.24 * size)), 50, (800, 640)
    out = os.path.abspath(args[2])
else:
    for item in (("cabin", -6.6, 5.2, 24), ("ramp", 0.6, 3.6, 150), ("fence", 5.4, 5.0, 72), ("fence", 8.25, 5.95, 72), ("character", 3.7, 0.6, 20), ("rock_a", -7.4, -1.2, 20),
                 ("rock_b", -4.5, -1.2, 0), ("log", -0.9, -1.4, 14), ("flag_red", 5.6, 0.8, 10), ("flag_blue", 6.9, 0.8, 10),
                 ("snowball_a", 3.6, -2.6, 0), ("snowball_b", 5.7, -2.4, 0), ("snowball_c", 7.7, -2.4, 0)):
        load(*item)
    eye, target, lens, res = Vector((0.4, -21, 8.5)), Vector((0.4, 0.6, 1.5)), 42, (1600, 900)
    out = os.path.join(c.ROOT, "docs", "props.png")
bpy.ops.mesh.primitive_plane_add(size=300)
bpy.context.object.data.materials.append(c.material("Ground", "#eef0fb"))
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.color, sun.data.angle = 3.0, (1, .86, .72), 0.05
sun.rotation_euler = (math.radians(52), 0, math.radians(-44))
scene.collection.objects.link(sun)
world = scene.world = bpy.data.worlds.new("w")
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value, bg.inputs[1].default_value = c.srgb("#a9b0ee"), 0.75
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
cam.location = eye
cam.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = lens
scene.camera = cam
scene.render.engine = "CYCLES"
scene.cycles.samples = 10
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = res
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
