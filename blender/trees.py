"""눈 덮인 침엽수 3종 -> assets/models/tree_{tall,small,old}.glb
멀리 있는 나무용 저폴리 버전은 assets/models/lod/ 에 같이 나온다.

실행:  python blender/trees.py            (pip install bpy)
  또는 blender -b -P blender/trees.py     (블렌더 설치판)
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c  # bpy를 먼저 불러와야 mathutils를 쓸 수 있다
from mathutils import Matrix, Vector

SNOW = ("Snow", "#f4f6ff")
TRUNK = ("Trunk", "#6b4a3f")


def skirt(name, frame, radius, height, segs, mat_leaf, mat_snow, rng,
          plump=0.0, snow_cover=0.5, droop=0.13, detail=1):
    """가지 한 층. 둥글게 말린 치맛자락 모양 + 위에 도톰한 눈 이불.
    detail이면 점 3개가 가지 하나(뭉툭한 끝 2 + 홈 1)라서 끝이 둥글고, lod는 2개로 줄인다."""
    assert segs % (3 if detail else 2) == 0
    phase = rng.random() * math.tau
    wob = [rng.uniform(-1, 1) for _ in range(segs)]

    def ring(r, z, lobe, drop, grow=0.0):
        out = []
        for i in range(segs):
            t = phase + i / segs * math.tau
            tip = (-1.35 if i % 3 == 0 else 0.6) if detail else (1 if i % 2 == 0 else -1)
            rr = r * radius * (1 + lobe * tip + 0.05 * wob[i] * min(r * 1.5, 1)) + grow
            zz = z * height - drop * height * tip + 0.03 * wob[i] * height * r
            out.append(Vector((math.cos(t) * rr, math.sin(t) * rr, zz)))
        return out

    p = plump
    if detail:
        green = [ring(0.45, 0.16, 0.0, 0.0),
                 ring(0.88, -0.03, 0.08, droop),
                 ring(1.00, 0.08, 0.09, droop),
                 ring(0.94, 0.20, 0.08, droop * 0.8),
                 ring(0.72 + 0.10 * p, 0.44 + 0.04 * p, 0.03, droop * 0.2),
                 ring(0.36 + 0.18 * p, 0.76 + 0.04 * p, 0.0, 0.0)]
    else:
        green = [ring(0.42, 0.14, 0.0, 0.0),
                 ring(1.00, 0.04, 0.09, droop),
                 ring(0.50 + 0.18 * p, 0.60, 0.0, 0.0)]
    tops = [Vector((0, 0, height))]
    leaf = c.lathe(name + "_leaf", green, mat_leaf, close_bottom=False, close_top=False)
    leaf.data.transform(Matrix.Identity(4))
    objs = [cap(leaf, len(green), segs, tops[0], frame)]

    # 눈: 잎 표면보다 살짝 바깥, 아래 끝은 물결치며 잎 안으로 말려 들어간다
    k = snow_cover
    lo, hi = 0.40 - 0.5 * (k - 0.5), 0.56 - 0.4 * (k - 0.5)
    r_lo = 0.70 + 0.10 * p + 0.45 * (k - 0.5)
    th = 0.045 * radius + 0.03
    if detail:
        snow = [ring(r_lo - 0.08, lo - 0.05, 0.08, 0.10),
                ring(r_lo + 0.06, lo + 0.01, 0.08, 0.10, th),
                ring(r_lo + 0.02, lo + 0.10, 0.07, 0.08, th * 1.3),
                ring(0.52 + 0.18 * p, hi + 0.09 + 0.05 * p, 0.02, 0.01, th * 1.3),
                ring(0.26 + 0.18 * p, 0.85 + 0.05 * p, 0.0, 0.0, th)]
    else:
        snow = [ring(r_lo, lo, 0.10, 0.10, th * 0.6),
                ring(0.34 + 0.20 * p, 0.76, 0.0, 0.0, th * 1.2)]
    s = c.lathe(name + "_snow", snow, mat_snow, close_top=False)
    objs.append(cap(s, len(snow), segs, Vector((0, 0, height * 1.0 + th * 1.3)), frame))
    return objs


def cap(obj, nrings, segs, tip, frame):
    """맨 위 고리를 꼭짓점 하나로 모아 닫고 frame으로 옮긴다."""
    verts = [v.co.copy() for v in obj.data.vertices] + [tip]
    faces = [tuple(p.vertices) for p in obj.data.polygons]
    b, t = (nrings - 1) * segs, len(verts) - 1
    faces += [(b + i, b + (i + 1) % segs, t) for i in range(segs)]
    mat, name = obj.data.materials[0], obj.name
    c.bpy.data.objects.remove(obj)
    return c.mesh_object(name, [frame @ v for v in verts], faces, mat)


def mound(name, radius, height, segs, mat, rng, center=Vector()):
    """나무 밑동에 쌓인 눈더미"""
    def ring(r, z):
        return [center + Vector((math.cos(t) * r * radius * w, math.sin(t) * r * radius * w, z * height))
                for t, w in ((i / segs * math.tau, wob[i]) for i in range(segs))]
    wob = [rng.uniform(0.88, 1.12) for _ in range(segs)]
    return c.lathe(name, [ring(1, 0), ring(0.82, 0.55), ring(0.42, 0.95)], mat)


def tall(detail=1):
    """크고 뾰족한 침엽수, 약 8.2m"""
    rng = random.Random(7)
    leaf, snow, trunk = c.material("LeafTall", "#2c6a63"), c.material(*SNOW), c.material(*TRUNK)
    segs = 15 if detail else 6
    objs = [c.tube("trunk", [Vector((0, 0, 0)), Vector((0, 0, 0.5)), Vector((0, 0, 2.4))],
                   [0.36, 0.25, 0.20], 8 if detail else 4, trunk, cap=False)]
    tiers = ([(1.10, 2.00, 2.35), (2.45, 1.68, 2.20), (3.75, 1.34, 2.05), (4.95, 1.00, 1.85), (6.05, 0.64, 2.05)]
             if detail else [(1.10, 1.98, 3.0), (3.05, 1.50, 2.8), (5.15, 0.95, 2.95)])
    for i, (z, r, h) in enumerate(tiers):
        f = Matrix.Translation((rng.uniform(-.05, .05), rng.uniform(-.05, .05), z)) @ \
            Matrix.Rotation(rng.uniform(-.05, .05), 4, "X")
        objs += skirt(f"t{i}", f, r, h, segs - (3 if detail and i >= 2 else 0), leaf, snow, rng,
                      snow_cover=0.52 + 0.04 * i, detail=detail)
    objs.append(mound("mound", 0.95, 0.30, 9 if detail else 5, snow, rng))
    return c.join(objs, "tree_tall")


def small(detail=1):
    """작고 통통한 침엽수, 약 2.6m"""
    rng = random.Random(21)
    leaf, snow, trunk = c.material("LeafSmall", "#3f8f72"), c.material(*SNOW), c.material(*TRUNK)
    segs = 15 if detail else 6
    objs = [c.tube("trunk", [Vector((0, 0, 0)), Vector((0, 0, 0.7))],
                   [0.22, 0.17], 7 if detail else 4, trunk, cap=False)]
    tiers = ([(0.34, 1.26, 1.10), (1.04, 0.98, 0.98), (1.66, 0.64, 0.86)]
             if detail else [(0.34, 1.24, 1.40), (1.20, 0.86, 1.28)])
    for i, (z, r, h) in enumerate(tiers):
        f = Matrix.Translation((rng.uniform(-.03, .03), rng.uniform(-.03, .03), z)) @ \
            Matrix.Rotation(rng.uniform(-.07, .07), 4, "Y")
        objs += skirt(f"t{i}", f, r, h, segs - (3 if detail and i == 2 else 0), leaf, snow, rng,
                      plump=1.0, snow_cover=0.62 + 0.03 * i, droop=0.09, detail=detail)
    objs.append(mound("mound", 0.72, 0.20, 9 if detail else 5, snow, rng))
    return c.join(objs, "tree_small")


def old(detail=1):
    """기울어진 고목, 약 5.6m. 굵고 휜 줄기, 듬성한 가지, 부러진 꼭대기"""
    rng = random.Random(5)
    leaf, snow, trunk = c.material("LeafOld", "#55786a"), c.material(*SNOW), c.material("TrunkOld", "#75594f")

    def spine(t):  # 바닥은 원점, 위로 갈수록 +X로 기운다
        return Vector((2.05 * t ** 1.25 - 0.25 * math.sin(t * math.pi), 0.22 * math.sin(t * 4.2), 5.1 * t))

    def frame(t):
        a, b = spine(max(t - .03, 0)), spine(min(t + .03, 1))
        return Matrix.Translation(spine(t)) @ (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()

    n = 7 if detail else 3
    ts = [i / n for i in range(n + 1)]
    r0 = [0.62, 0.40, 0.36, 0.32, 0.27, 0.23, 0.18, 0.13] if detail else [0.55, 0.36, 0.26, 0.13]
    side = 8 if detail else 4
    objs = [c.tube("trunk", [spine(t) for t in ts], r0, side, trunk)]

    # 부러진 가지 그루터기와 그 위에 쌓인 눈
    stubs = [(0.27, 2.5, 0.95, 0.35), (0.40, -0.5, 1.15, 0.45), (0.60, 3.6, 0.85, 0.35)]
    for i, (t, ang, ln, rise) in enumerate(stubs if detail else stubs[:2]):
        p, d = spine(t), Vector((math.cos(ang), math.sin(ang), 0))
        pts = [p, p + d * ln * 0.55 + Vector((0, 0, rise * 0.25)), p + d * ln + Vector((0, 0, rise))]
        objs.append(c.tube(f"stub{i}", pts, [0.13, 0.095, 0.05], 5 if detail else 3, trunk))
        if detail:
            up = Vector((0, 0, 0.075))
            objs.append(c.tube(f"stubsnow{i}", [p.lerp(pts[1], .45) + up, pts[1] + up * 1.25, pts[1].lerp(pts[2], .8) + up],
                               [0.05, 0.105, 0.04], 6, snow))

    segs = 12 if detail else 6
    # (줄기 위치, 반지름, 높이, 옆으로 치우침)
    tiers = [(0.47, 1.42, 1.25, -0.16), (0.68, 1.16, 1.15, 0.14), (0.86, 0.80, 1.15, -0.04)]
    for i, (t, r, h, off) in enumerate(tiers):
        f = frame(t) @ Matrix.Translation((off, off * .5, 0)) @ Matrix.Rotation(rng.uniform(-.14, .14), 4, "Y")
        objs += skirt(f"t{i}", f, r, h, segs, leaf, snow, rng, plump=0.45,
                      snow_cover=0.60, droop=0.20, detail=detail)
    objs.append(mound("mound", 1.15, 0.34, 10 if detail else 5, snow, rng))
    return c.join(objs, "tree_old")


if __name__ == "__main__":
    for build in (tall, small, old):
        for detail, folder in ((1, ""), (0, "lod/")):
            c.reset()
            obj = build(detail)
            d = obj.dimensions
            c.export_glb([obj], f"{folder}{obj.name}.glb")
            print(f"[tree] {folder}{obj.name}: {c.tri_count(obj)} tris, 높이 {d.z:.2f}m, 폭 {d.x:.2f}x{d.y:.2f}m")
