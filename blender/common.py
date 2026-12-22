"""블렌더 스크립트 공용 도구. 좌표는 블렌더 기준(Z가 위, 단위 m)."""
import math
import os

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_DIR = os.path.join(ROOT, "assets", "models")


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb(hex_color):
    """'#rrggbb' -> 블렌더가 쓰는 선형 RGBA"""
    h = hex_color.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


def material(name, hex_color, roughness=0.9):
    """텍스처 없는 단색 재질 (이름이 같으면 재사용)"""
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = srgb(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    mat.diffuse_color = srgb(hex_color)
    return mat


def mesh_object(name, verts, faces, mat, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.materials.append(mat)
    mesh.validate()
    for p in mesh.polygons:
        p.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def lathe(name, rings, mat, frame=None, close_bottom=False, close_top=True, smooth=True):
    """rings: [[Vector, ...], ...] 아래에서 위로. 같은 개수의 점을 가진 고리를 이어 붙인다.
    frame 행렬을 주면 전체를 그 위치/방향으로 옮긴다."""
    n = len(rings[0])
    verts = [v for ring in rings for v in ring]
    faces = []
    for r in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    if close_bottom:
        verts.append(sum(rings[0], Vector()) / n)
        c = len(verts) - 1
        faces += [(c, (i + 1) % n, i) for i in range(n)]
    if close_top:
        verts.append(sum(rings[-1], Vector()) / n)
        c, b = len(verts) - 1, (len(rings) - 1) * n
        faces += [(b + i, b + (i + 1) % n, c) for i in range(n)]
    if frame is not None:
        verts = [frame @ v for v in verts]
    return mesh_object(name, verts, faces, mat, smooth)


def tube(name, points, radii, segs, mat, cap=True):
    """points를 따라가는 굵기가 변하는 관 (줄기, 가지)"""
    rings = []
    for i, p in enumerate(points):
        a, b = points[max(i - 1, 0)], points[min(i + 1, len(points) - 1)]
        q = (b - a).to_track_quat("Z", "Y")
        rings.append([p + q @ Vector((math.cos(t) * radii[i], math.sin(t) * radii[i], 0))
                      for t in (k / segs * math.tau for k in range(segs))])
    return lathe(name, rings, mat, close_top=cap)


def join(objs, name):
    """여러 오브젝트를 원점이 (0,0,0)=바닥 중앙인 하나로 합친다."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
    low = min(v.co.z for v in obj.data.vertices)
    obj.data.transform(Matrix.Translation((0, 0, -low)))
    return obj


def tri_count(obj):
    return sum(len(p.vertices) - 2 for p in obj.data.polygons)


def export_glb(objs, filename, **extra):
    path = os.path.join(MODEL_DIR, filename)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True,
                              export_yup=True, export_apply=True, **extra)
    return path
