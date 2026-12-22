"""character.glb를 다시 불러와 앞/옆/뒤/비스듬한 뒤 모습을 한 장에 렌더 -> docs/character.png
인자로 숫자를 주면 그 각도 하나만 크게 렌더한다 (확인용): preview_character.py 180 out.png"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c
import bpy
from mathutils import Matrix, Vector

args = [a for a in sys.argv[1:] if not a.startswith("-")]
single = len(args) == 2
c.reset()
scene = bpy.context.scene
angles = [float(args[0])] if single else [0, 90, 180, 215]
for i, deg in enumerate(angles):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(c.MODEL_DIR, "character.glb"))
    pivot = bpy.data.objects.new("pivot", None)
    scene.collection.objects.link(pivot)
    for o in set(bpy.data.objects) - before - {pivot}:
        if o.parent is None:
            o.parent = pivot
    # 옆모습은 스키와 목도리가 길어서 자리를 더 준다
    pivot.location.x = 0 if single else (-2.75, -1.05, 0.85, 2.35)[i]
    pivot.rotation_euler.z = math.radians(deg)
bpy.ops.mesh.primitive_plane_add(size=200)
bpy.context.object.data.materials.append(c.material("Ground", "#eef0fb"))

sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy, sun.data.color, sun.data.angle = 3.0, (1, .90, .78), 0.06
sun.rotation_euler = (math.radians(48), 0, math.radians(-38))
scene.collection.objects.link(sun)
world = scene.world = bpy.data.worlds.new("w")
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value, bg.inputs[1].default_value = c.srgb("#b9bdf2"), 0.85

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
target = Vector((0, 0, 0.84))
cam.location = (0, -8, 1.9)
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = 130 if single else 44
scene.camera = cam
scene.render.engine = "CYCLES"
scene.cycles.samples = 10
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "Standard"
scene.render.resolution_x, scene.render.resolution_y = (800, 800) if single else (1800, 760)
scene.render.filepath = os.path.abspath(args[1]) if single else os.path.join(c.ROOT, "docs", "character.png")
bpy.ops.render.render(write_still=True)
