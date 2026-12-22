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


def join_keep(objs, name):
    """위치를 바꾸지 않고 하나로 합친다 (꼭짓점 그룹은 유지)"""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = obj.data.name = name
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


def curve_points(points, n):
    """몇 개의 기준점을 지나는 매끈한 곡선을 n+1개의 점으로 나눈다 (Catmull-Rom)"""
    p = [Vector(q) for q in points]
    p = [2 * p[0] - p[1], *p, 2 * p[-1] - p[-2]]
    out, spans = [], len(p) - 3
    for i in range(n + 1):
        t = i / n * spans
        k = min(int(t), spans - 1)
        t -= k
        a, b, c, d = p[k:k + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def loop(rx, ry, z, n, power=2.0, cx=0.0, cy=0.0, spin=0.0):
    """둥근 네모꼴 고리. power가 2면 타원, 클수록 네모에 가깝다"""
    out = []
    for i in range(n):
        t = spin + i / n * math.tau
        ct, st = math.cos(t), math.sin(t)
        out.append(Vector((cx + math.copysign(abs(ct) ** (2 / power), ct) * rx,
                           cy + math.copysign(abs(st) ** (2 / power), st) * ry, z)))
    return out


def ball(name, center, radius, mat, segs=10, rings=6, frame=None):
    """타원 공. radius는 숫자 또는 (x, y, z)"""
    rx, ry, rz = radius if isinstance(radius, (tuple, list)) else (radius,) * 3
    layers = []
    for i in range(1, rings):
        a = -math.pi / 2 + i / rings * math.pi
        layers.append([Vector((v.x, v.y, math.sin(a) * rz)) for v in loop(math.cos(a) * rx, math.cos(a) * ry, 0, segs)])
    n = len(layers)
    verts = [v for r in layers for v in r] + [Vector((0, 0, -rz)), Vector((0, 0, rz))]
    faces = []
    for r in range(n - 1):
        for i in range(segs):
            j = (i + 1) % segs
            faces.append((r * segs + i, r * segs + j, (r + 1) * segs + j, (r + 1) * segs + i))
    bot, top, b = n * segs, n * segs + 1, (n - 1) * segs
    for i in range(segs):
        j = (i + 1) % segs
        faces += [(bot, j, i), (b + i, b + j, top)]
    m = Matrix.Translation(center) @ (frame if frame is not None else Matrix())
    return mesh_object(name, [m @ v for v in verts], faces, mat)


def weigh(obj, fn):
    """꼭짓점마다 fn(번호, 위치) -> {뼈: 비중} 으로 여러 뼈를 섞어 따라가게 한다"""
    for v in obj.data.vertices:
        w = {k: x for k, x in fn(v.index, v.co).items() if x > 1e-4}
        total = sum(w.values())
        for k, x in w.items():
            g = obj.vertex_groups.get(k) or obj.vertex_groups.new(name=k)
            g.add([v.index], x / total, "REPLACE")
    return obj


def ramp(x, points):
    """[(위치, 값), ...] 사이를 직선으로 잇는다"""
    if x <= points[0][0]:
        return points[0][1]
    for (a, u), (b, v) in zip(points, points[1:]):
        if x <= b:
            return u + (v - u) * (x - a) / (b - a)
    return points[-1][1]


def tag(obj, group):
    """이 부품이 어느 뼈를 따라갈지 적어 둔다"""
    obj.vertex_groups.new(name=group).add(range(len(obj.data.vertices)), 1.0, "REPLACE")
    return obj
