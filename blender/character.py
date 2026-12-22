"""스키 게임 주인공 -> assets/models/character.glb

키 1.7m, 약 2.5등신. 앞이 -Y(내보내면 three.js의 +Z), 원점은 두 발 사이 바닥.
오브젝트: Body / Goggles / Ski_L, Ski_R / Pole_L, Pole_R   (L은 캐릭터 기준 왼쪽 = +X)
뼈대는 rig.py, 동작 12개는 actions.py

실행:  python blender/character.py
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c  # bpy를 먼저 불러와야 mathutils를 쓸 수 있다
from mathutils import Matrix, Vector
import actions
from rig import FPS, Rig

V = Vector
COLORS = {
    "Jacket": "#ff7a1f", "White": "#fbfaff", "Pants": "#24377f", "Glove": "#23242f",
    "Skin": "#ffcba0", "Blush": "#ff9e8c", "Nose": "#ff8672", "Mouth": "#7d2238",
    "Hair": "#7b4a30", "Beanie": "#55d9b6", "BeanieFold": "#86efd2", "Lens": "#ffd22e", "Frame": "#2c2f4a",
    "Scarf": "#ffcf33", "ScarfEnd": "#f5a81c", "Pack": "#5a63d6", "PackDark": "#3e45a8", "Roll": "#f3e2c4",
    "Boot": "#cfd6e8", "Sole": "#3a3d52", "Ski": "#e8313f", "Silver": "#b9c2d3",
}


def M(name):
    return c.material(name, COLORS[name], 0.35 if name in ("Lens", "Silver") else 0.85)


# ── 머리 표면: 얼굴 부품을 전부 이 식 위에 얹는다 ───────────────
HEAD_Z, HEAD_H, HEAD_RX, HEAD_RY = 1.255, 0.288, 0.312, 0.288


def head_pt(az, z, off=0.0):
    """az: 정면이 0, 캐릭터 왼쪽(+X)이 양수. z 높이에서 머리 표면 위의 점"""
    t = max(-1, min(1, (z - HEAD_Z) / HEAD_H))
    r = (1 - abs(t) ** 2.6) ** (1 / 2.5)
    chub = 1 + 0.05 * math.exp(-((t + 0.38) / 0.32) ** 2)  # 통통한 볼
    return V(((HEAD_RX * r * chub + off) * math.sin(az), -(HEAD_RY * r * chub + off) * math.cos(az), z))


def patch(name, rows, mat, group):
    """머리 앞면에 얹는 조각. rows: 위에서 아래로, 각 줄은 캐릭터 오른쪽에서 왼쪽으로"""
    n = len(rows[0])
    verts = [v for r in rows for v in r]
    faces = [(r * n + i, (r + 1) * n + i, (r + 1) * n + i + 1, r * n + i + 1)
             for r in range(len(rows) - 1) for i in range(n - 1)]
    return c.tag(c.mesh_object(name, verts, faces, mat), group)


def head():
    objs = []
    segs, zs = 18, [-0.97, -0.84, -0.62, -0.34, 0.0, 0.34, 0.64, 0.86]
    rings = [[head_pt(math.pi / 2 + i / segs * math.tau, HEAD_Z + t * HEAD_H) for i in range(segs)] for t in zs]
    objs.append(c.tag(c.lathe("head", rings, M("Skin"), close_bottom=True), "head"))

    # 코와 볼
    objs.append(c.tag(c.ball("nose", head_pt(0, 1.142, 0.012), (0.038, 0.034, 0.032), M("Nose"), 10, 6), "head"))
    for s in (-1, 1):
        ctr = (0.62 * s, 1.118)
        rows = []
        verts = [head_pt(*ctr, 0.012)]
        for i in range(12):
            a = i / 12 * math.tau
            verts.append(head_pt(ctr[0] + math.cos(a) * 0.155, ctr[1] + math.sin(a) * 0.032, 0.005))
        faces = [(0, 1 + i, 1 + (i + 1) % 12) for i in range(12)]
        objs.append(c.tag(c.mesh_object(f"cheek{s}", verts, faces, M("Blush")), "head"))

    # 씩 웃는 입: 초승달 모양 입 + 윗니
    n, half = 10, 0.37
    us = [-1 + 2 * i / n for i in range(n + 1)]
    top = lambda u: 1.082 + 0.022 * u * u
    low = lambda u: top(u) - 0.050 * (1 - abs(u) ** 2.2) - 0.002
    objs.append(patch("mouth", [[head_pt(u * half, z(u), 0.007) for u in us] for z in
                                (top, lambda u: (top(u) + low(u)) / 2, low)], M("Mouth"), "head"))
    tu = [u * 0.86 for u in us]
    objs.append(patch("teeth", [[head_pt(u * half, z(u), 0.012) for u in tu] for z in
                                (lambda u: top(u) - 0.003, lambda u: top(u) - 0.003 - 0.40 * (top(u) - low(u)))],
                      M("White"), "head"))
    # 비니 아래로 보이는 뒷머리. 끝이 삐죽삐죽하다
    m = 14
    azs = [1.18 + (math.tau - 2.36) * i / m for i in range(m + 1)]
    rows = [[head_pt(a, z(i), off) for i, a in enumerate(azs)] for z, off in
            ((lambda i: 1.27, 0.012), (lambda i: 1.16, 0.030), (lambda i: 1.075 if i % 2 else 1.115, 0.016))]
    objs.append(patch("hair", rows, M("Hair"), "head"))
    return objs


TOP_Z = 1.615


def brim(az):
    """비니 밑단 높이. 앞은 높고 뒤는 푹 눌러쓴 모양"""
    return 1.268 + 0.098 * math.cos(az)


def dome(az, z, off=0.0):
    """비니 겉면 위의 점"""
    t = max(0.0, min(1.0, (z - 1.20) / (TOP_Z - 1.20)))
    r = (1 - t ** 2.3) ** (1 / 1.9)
    return V(((0.345 * r + off) * math.sin(az), -(0.322 * r + off) * math.cos(az), z))


def beanie():
    segs = 18
    azs = [math.pi / 2 + i / segs * math.tau for i in range(segs)]
    rib = lambda i: 0.006 if i % 2 else -0.004
    fold = [[dome(a, brim(a) + dz, off + (rib(i) if out else 0)) for i, a in enumerate(azs)]
            for dz, off, out in ((0.012, -0.03, 0), (-0.006, 0.012, 1), (0.018, 0.034, 1), (0.066, 0.034, 1), (0.088, 0.012, 1), (0.084, -0.02, 0))]
    objs = [c.tag(c.lathe("fold", fold, M("BeanieFold"), close_top=False), "head")]
    cap = []
    for k in (0.0, 0.25, 0.48, 0.70, 0.88):
        cap.append([dome(a, brim(a) + 0.07 + (TOP_Z - 0.008 - brim(a) - 0.07) * k) for a in azs])
    objs.append(c.tag(c.lathe("cap", cap, M("Beanie")), "head"))
    # 방울: 울퉁불퉁한 털실 공
    pom = c.ball("pom", V((0, 0.012, 1.622)), 0.078, M("White"), 12, 8)
    for v in pom.data.vertices:
        d = v.co - V((0, 0.012, 1.622))
        v.co += d * (0.06 if (v.index + v.index // 12) % 2 else -0.05)
    objs.append(c.tag(pom, "head"))
    return objs


def goggles():
    """얼굴 절반을 덮는 고글. 머리 곡면을 따라 휘어 있고 코 위가 파여 있다."""
    n, az_half, z_mid, z_half = 28, 1.02, 1.268, 0.098

    def ring(scale_u, scale_v, off):
        out = []
        for i in range(n):
            t = i / n * math.tau
            ct, st = math.cos(t), math.sin(t)
            u = math.copysign(abs(ct) ** 0.62, ct) * scale_u
            v = math.copysign(abs(st) ** 0.72, st) * scale_v
            if v < 0:
                v *= 1 - 0.36 * math.exp(-(u / 0.17) ** 2)  # 코 자리
            out.append(head_pt(u * az_half, z_mid + v * z_half, off))
        return out

    objs = [c.lathe("frame", [ring(1.0, 1.0, -0.01), ring(1.02, 1.03, 0.022), ring(0.99, 0.98, 0.046), ring(0.90, 0.82, 0.050)],
                    M("Frame"), close_top=False),
            c.lathe("lens", [ring(0.90, 0.82, 0.048), ring(0.66, 0.58, 0.062), ring(0.33, 0.28, 0.068)], M("Lens"))]
    # 렌즈에 비친 빛 두 줄
    for u0, w in ((0.36, 0.10), (0.53, 0.045)):
        rows = [[head_pt((u + k * -0.055) * az_half, z_mid + v * z_half, 0.070 - 0.004 * (u0 > .5)) for u in (u0, u0 + w)]
                for k, v in ((0, 0.44), (1, 0.12), (2, -0.20))]
        objs.append(patch("glint", rows, M("White"), "head"))
    # 뒤로 두른 끈: 비니 위를 지난다
    m = 18
    rows = []
    for z, extra in ((-0.034, 0.0), (-0.030, 0.012), (0.030, 0.012), (0.034, 0.0)):
        row = []
        for i in range(m + 1):
            az = az_half * 0.94 + (math.tau - 2 * az_half * 0.94) * i / m
            back = (1 - math.cos(az)) / 2
            zc = z_mid + 0.020 * back
            flat = lambda p: math.hypot(p.x, p.y)
            # 비니와 머리 중 더 바깥쪽 표면에 딱 붙인다
            hat = 0.036 if zc - 0.03 < brim(az) + 0.088 else 0.0
            r = max(flat(head_pt(az, zc)) + 0.010, flat(dome(az, zc, hat)) + 0.002 if zc + 0.03 > brim(az) else 0)
            r += extra
            row.append(V((math.sin(az) * r, -math.cos(az) * r * 0.965, zc + z)))
        rows.append(row)
    objs.append(patch("strap", rows[::-1], M("Frame"), "head"))
    for o in objs:
        if not o.vertex_groups:
            c.tag(o, "head")
    return c.join_keep(objs, "Goggles")


# ── 몸통 ─────────────────────────────────────────────
TORSO = [  # (높이, 좌우 반지름, 앞뒤 반지름) 누빔 홈 3줄로 나뉜 볼록한 4칸
    (0.485, 0.200, 0.172), (0.500, 0.240, 0.206), (0.555, 0.272, 0.236), (0.608, 0.254, 0.220),
    (0.622, 0.240, 0.207),
    (0.640, 0.257, 0.222), (0.690, 0.274, 0.237), (0.738, 0.253, 0.219), (0.752, 0.238, 0.206),
    (0.770, 0.253, 0.218), (0.818, 0.264, 0.227), (0.862, 0.240, 0.207), (0.876, 0.225, 0.195),
    (0.892, 0.234, 0.201), (0.935, 0.222, 0.190), (0.985, 0.168, 0.152),
]


def bend(_, co):
    """재킷과 어깨끈: 아래는 골반, 위로 갈수록 허리와 가슴을 따라간다"""
    hips, chest = c.ramp(co.z, [(0.49, 0.75), (0.62, 0.0)]), c.ramp(co.z, [(0.62, 0.0), (0.80, 1.0)])
    return {"hips": hips, "chest": chest, "spine": 1 - hips - chest}


def torso():
    segs = 16
    rings = [c.loop(rx, ry, z, segs, 2.25) for z, rx, ry in TORSO]
    objs = [c.weigh(c.lathe("jacket", rings, M("Jacket"), close_bottom=True), bend)]
    # 지퍼
    front = [V((0, -ry, z)) for z, rx, ry in TORSO[1:]]
    left, right = [], []
    for p in front:
        left.append(p + V((0.017, -0.010, 0)))
        right.append(p + V((-0.017, -0.010, 0)))
    n = len(front)
    verts = [*[p + V((0.024, 0.012, 0)) for p in front], *left, *right, *[p + V((-0.024, 0.012, 0)) for p in front]]
    faces = [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i) for k in range(3) for i in range(n - 1)]
    objs.append(c.weigh(c.mesh_object("zip", verts, faces, M("White")), bend))
    objs.append(c.tag(c.ball("pull", V((0, -0.222, 0.905)), (0.015, 0.012, 0.024), M("Silver"), 6, 4), "chest"))
    # 골반
    rings = [c.loop(rx, ry, z, 14, 2.3) for z, rx, ry in
             ((0.385, 0.13, 0.11), (0.41, 0.205, 0.155), (0.46, 0.228, 0.186), (0.52, 0.215, 0.180))]
    objs.append(c.tag(c.lathe("hips", rings, M("Pants"), close_bottom=True), "hips"))
    return objs


def leg(s):
    side = "L" if s > 0 else "R"
    x = 0.135 * s
    pts = [V((x, 0.005, z)) for z in (0.195, 0.205, 0.245, 0.285, 0.300, 0.35, 0.42, 0.48)]
    rad = [0.075, 0.104, 0.117, 0.112, 0.106, 0.117, 0.118, 0.100]
    
    def knee(_, co):
        hips = c.ramp(co.z, [(0.40, 0.0), (0.48, 0.35)])
        foot = c.ramp(co.z, [(0.195, 0.6), (0.25, 0.0)])
        shin = c.ramp(co.z, [(0.27, 1.0), (0.37, 0.0)]) - foot
        return {"hips": hips, f"foot_{side}": foot, f"shin_{side}": shin, f"thigh_{side}": 1 - hips - foot - shin}
    objs = [c.weigh(c.tube(f"leg{side}", pts, rad, 12, M("Pants")), knee)]
    # 부츠: 앞코가 둥글고 발목이 굵은 스키 부츠
    rings = [c.loop(rx, ry, z, 12, 2.6, x, cy) for z, rx, ry, cy in
             ((0.052, 0.082, 0.158, -0.032), (0.095, 0.090, 0.160, -0.032), (0.135, 0.084, 0.128, -0.012),
              (0.175, 0.080, 0.094, 0.008), (0.235, 0.088, 0.096, 0.010))]
    objs.append(c.tag(c.lathe(f"boot{side}", rings, M("Boot")), f"foot_{side}"))
    rings = [c.loop(rx, ry, z, 12, 2.8, x, -0.032) for z, rx, ry in ((0.028, 0.080, 0.158), (0.036, 0.090, 0.170), (0.062, 0.088, 0.167))]
    objs.append(c.tag(c.lathe(f"sole{side}", rings, M("Sole"), close_bottom=True), f"foot_{side}"))
    # 버클
    for z, y in ((0.128, -0.126), (0.182, -0.084)):
        objs.append(c.tag(box(f"buckle{side}", V((x, y, z)), (0.058, 0.018, 0.011), M("Sole")), f"foot_{side}"))
    return objs


def box(name, ctr, half, mat, power=5.0, segs=8, frame=None):
    """모서리가 둥근 작은 상자"""
    hx, hy, hz = half
    f = frame if frame is not None else Matrix.Translation(ctr)
    rings = [c.loop(hx * k, hy * k, z, segs, power, spin=math.pi / segs) for z, k in
             ((-hz, 0.82), (-hz * 0.6, 1), (hz * 0.6, 1), (hz, 0.82))]
    return c.lathe(name, rings, mat, frame=f, close_bottom=True)


# ── 팔: 폴을 쥐고 살짝 굽힌 자세 ─────────────────────────
def hand_pos(s):
    return V((0.468 * s, -0.205, 0.600))


def arm(s):
    side = "L" if s > 0 else "R"
    line = [V((0.175 * s, 0.0, 0.895)), V((0.300 * s, 0.005, 0.830)), V((0.400 * s, -0.030, 0.715)), V((0.452 * s, -0.150, 0.632))]
    pts = c.curve_points(line, 13)
    rad = [0.066, 0.086, 0.094, 0.093, 0.079, 0.093, 0.097, 0.093, 0.078, 0.090, 0.092, 0.088, 0.077, 0.058]

    def elbow(i, _):  # 고리 번호: 0 = 어깨, 8.7 = 팔꿈치, 13 = 손목
        k = min(i // 12, 13)
        chest, fore = c.ramp(k, [(0, 0.75), (2.5, 0.0)]), c.ramp(k, [(7, 0.0), (10.4, 1.0)])
        return {"chest": chest, f"forearm_{side}": fore, f"upperarm_{side}": 1 - chest - fore}
    objs = [c.weigh(c.tube(f"arm{side}", pts, rad, 12, M("Jacket")), elbow)]
    d = (pts[-1] - pts[-3]).normalized()
    h = hand_pos(s)
    objs.append(c.tag(c.tube(f"cuff{side}", [pts[-2] - d * 0.004, pts[-2] + d * 0.012, pts[-2] + d * 0.045, pts[-2] + d * 0.058],
                             [0.066, 0.079, 0.080, 0.062], 12, M("Glove")), f"forearm_{side}"))
    # 주먹 + 폴을 감싼 손가락 마디 + 엄지
    fist = c.ball(f"fist{side}", h, (0.070, 0.078, 0.066), M("Glove"), 12, 7)
    objs.append(c.tag(fist, f"hand_{side}"))
    for k in range(3):
        objs.append(c.tag(c.ball(f"finger{side}{k}", h + V((-0.004 * s, -0.056, 0.036 - 0.035 * k)), (0.052, 0.034, 0.021), M("Glove"), 6, 4), f"hand_{side}"))
    objs.append(c.tag(c.ball(f"thumb{side}", h + V((-0.052 * s, -0.030, 0.040)), (0.026, 0.046, 0.027), M("Glove"), 8, 5), f"hand_{side}"))
    return objs


# ── 목도리 ───────────────────────────────────────────
SCARF_LINE = [(0.085, 0.215, 0.980), (0.120, 0.360, 1.045), (0.105, 0.560, 1.030), (0.150, 0.780, 1.075), (0.125, 1.020, 1.035)]


def scarf():
    objs = []
    # 목에 두 번 감긴 고리
    for k, (z, r, th, tilt) in enumerate(((0.945, 0.208, 0.050, 0.09), (0.992, 0.202, 0.044, -0.06))):
        rings, segs, side = [], 16, 8
        verts, faces = [], []
        for i in range(segs):
            a = i / segs * math.tau
            for j in range(side):
                b = j / side * math.tau
                rr = r + math.cos(b) * th * 1.1
                verts.append(V((math.cos(a) * rr * 1.06, math.sin(a) * rr, z + math.sin(b) * th + math.cos(a) * r * tilt)))
        for i in range(segs):
            for j in range(side):
                i2, j2 = (i + 1) % segs, (j + 1) % side
                faces.append((i * side + j, i2 * side + j, i2 * side + j2, i * side + j2))
        objs.append(c.weigh(c.mesh_object(f"wrap{k}", verts, faces, M("Scarf")), lambda i, co, h=(0.35, 0.6)[k]: {"head": h, "chest": 1 - h}))
    # 뒤로 날리는 긴 자락. 뼈 3개(scarf_1~3)가 움직일 수 있게 촘촘히 나눈다
    n = 12
    pts = c.curve_points(SCARF_LINE, n)
    groups = {}
    verts, faces = [], []
    for i, p in enumerate(pts):
        t = i / n
        fwd = (pts[min(i + 1, n)] - pts[max(i - 1, 0)]).normalized()
        roll = 0.55 - 0.35 * t + 0.30 * math.sin(t * 5.5)  # 펄럭이며 비틀린 모양
        side = fwd.cross(V((0, 0, 1))).normalized()
        up = side.cross(fwd)
        w = side * math.cos(roll) + up * math.sin(roll)
        nrm = w.cross(fwd).normalized()
        half, th = 0.058 + 0.030 * min(1, t * 2.2), 0.017
        for a, b in ((1, 0), (0.86, 1), (-0.86, 1), (-1, 0), (-0.86, -1), (0.86, -1)):
            verts.append(p + w * half * a + nrm * th * b)
        groups[i] = t
    m = 6
    for i in range(n):
        for j in range(m):
            j2 = (j + 1) % m
            faces.append((i * m + j, (i + 1) * m + j, (i + 1) * m + j2, i * m + j2))
    cut = 10 * m  # 끝부분은 진한 색 띠
    for name, fs, mat in (("tail", [f for f in faces if min(f) < cut], "Scarf"), ("tailend", [f for f in faces if min(f) >= cut], "ScarfEnd")):
        used = sorted({i for f in fs for i in f})
        at = {v: k for k, v in enumerate(used)}
        o = c.mesh_object(name, [verts[i] for i in used], [tuple(at[i] for i in f) for f in fs], M(mat))
        weigh_tail(o, [groups[i // m] for i in used])
        objs.append(o)
    # 술
    last = verts[n * m:]
    fwd = (pts[-1] - pts[-2]).normalized()
    for k in range(4):
        a = last[0].lerp(last[3], (k + 0.5) / 4)
        o = c.tube(f"fringe{k}", [a - fwd * 0.02, a + fwd * 0.05, a + fwd * 0.085], [0.017, 0.019, 0.006], 5, M("ScarfEnd"))
        weigh_tail(o, [1.0] * len(o.data.vertices))
        objs.append(o)
    # 매듭
    objs.append(c.tag(c.ball("knot", V((0.082, 0.224, 0.975)), (0.062, 0.046, 0.056), M("Scarf"), 10, 6), "chest"))
    return objs


def weigh_tail(obj, ts):
    g = [obj.vertex_groups.new(name=f"scarf_{i}") for i in (1, 2, 3)]
    for i, t in enumerate(ts):
        x = max(0.0, min(2.0, t * 3 - 0.5))
        k = min(int(x), 1)
        f = x - k
        g[k].add([i], 1 - f, "REPLACE")
        g[k + 1].add([i], f, "REPLACE")


# ── 배낭 ─────────────────────────────────────────────
def backpack():
    objs = []
    # 등에 붙는 둥근 상자. 고리를 세로로 쌓는다
    body = [(0.555, 0.120, 0.060), (0.570, 0.158, 0.084), (0.640, 0.176, 0.100), (0.760, 0.176, 0.102), (0.850, 0.165, 0.094), (0.885, 0.135, 0.072)]
    objs.append(c.lathe("pack", [c.loop(rx, ry, z, 16, 3.4, 0, 0.290) for z, rx, ry in body], M("Pack"), close_bottom=True))
    lid = [(0.800, 0.182, 0.106), (0.812, 0.190, 0.114), (0.862, 0.184, 0.110), (0.908, 0.140, 0.080)]
    objs.append(c.lathe("lid", [c.loop(rx, ry, z, 16, 3.2, 0, 0.292) for z, rx, ry in lid], M("PackDark"), close_bottom=True))
    # 앞주머니와 버클 끈
    objs.append(box("pocket", V((0, 0.392, 0.672)), (0.108, 0.034, 0.066), M("PackDark"), 4.0, 12))
    objs.append(box("pocketflap", V((0, 0.400, 0.722)), (0.114, 0.036, 0.020), M("Pack"), 4.0, 12))
    objs.append(c.ball("button", V((0, 0.440, 0.716)), (0.015, 0.010, 0.015), M("White"), 8, 4))
    for s in (-1, 1):
        objs.append(box("strapback", V((0.088 * s, 0.402, 0.812)), (0.016, 0.010, 0.056), M("White")))
        objs.append(box("bucklepack", V((0.088 * s, 0.410, 0.766)), (0.025, 0.011, 0.017), M("Silver")))
        # 어깨끈: 배낭 위에서 어깨를 넘어 앞으로, 겨드랑이 아래로 되돌아온다
        pts = c.curve_points([(0.118 * s, 0.225, 0.900), (0.140 * s, 0.10, 0.975), (0.146 * s, -0.09, 0.950), (0.152 * s, -0.198, 0.850),
                              (0.176 * s, -0.196, 0.740), (0.232 * s, -0.110, 0.660), (0.250 * s, 0.060, 0.625), (0.165 * s, 0.225, 0.610)], 14)
        objs.append(c.weigh(ribbon("strap", pts, 0.024, 0.013, M("PackDark"), V((0, 0.01, 0.80))), bend))
    # 아래에 매단 돌돌 만 담요
    roll = [V((x, 0.302, 0.522)) for x in (-0.205, -0.198, 0.198, 0.205)]
    objs.append(c.tube("roll", roll, [0.042, 0.056, 0.056, 0.042], 10, M("Roll")))
    objs.append(c.mesh_object("rollend", *disc(V((-0.206, 0.302, 0.522)), 0.042, 10), M("Roll")))
    for x in (-0.105, 0.105):
        objs.append(c.tube("rollstrap", [V((x + d, 0.302, 0.522)) for d in (-0.014, -0.013, 0.013, 0.014)], [0.050, 0.062, 0.062, 0.050], 10, M("PackDark"), cap=False))
    return [o if o.vertex_groups else c.tag(o, "chest") for o in objs]


def disc(ctr, r, n):
    verts = [ctr] + [ctr + V((0, math.cos(i / n * math.tau) * r, math.sin(i / n * math.tau) * r)) for i in range(n)]
    return verts, [(0, 1 + (i + 1) % n, 1 + i) for i in range(n)]


def ribbon(name, pts, half, th, mat, center):
    """몸을 감싸는 납작한 끈. center에서 바깥쪽이 겉면"""
    verts, faces, n = [], [], len(pts)
    for i, p in enumerate(pts):
        fwd = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        out = p - center
        out = (out - fwd * out.dot(fwd)).normalized()
        w = fwd.cross(out)
        verts += [p - w * half - out * th, p - w * half * 0.8 + out * th, p + w * half * 0.8 + out * th, p + w * half - out * th]
    for i in range(n - 1):
        for j in range(3):
            faces.append((i * 4 + j, i * 4 + j + 1, (i + 1) * 4 + j + 1, (i + 1) * 4 + j))
    return c.mesh_object(name, verts, faces, mat)


# ── 스키와 폴 ──────────────────────────────────────────
def ski(s):
    side = "L" if s > 0 else "R"
    x = 0.135 * s

    def shape(y):  # y가 음수일수록 앞. (반폭, 바닥 높이)
        lift = 0.150 * max(0, (-y - 0.60) / 0.30) ** 1.9 + 0.020 * max(0, (y - 0.56) / 0.12) ** 2
        w = 0.058 + 0.008 * min(1, abs(y + 0.05) / 0.6)
        if y < -0.70:
            w *= math.sqrt(max(0, 1 - ((-y - 0.70) / 0.215) ** 2))
        if y > 0.60:
            w *= math.sqrt(max(0, 1 - ((y - 0.60) / 0.12) ** 2))
        return w, lift
    ys = [-0.905, -0.885, -0.84, -0.77, -0.70, -0.60, -0.40, -0.15, 0.15, 0.40, 0.56, 0.62, 0.68, 0.712]
    verts, faces, th = [], [], 0.026
    for y in ys:
        w, z = shape(y)
        verts += [V((x - w, y, z)), V((x + w, y, z)), V((x + w, y, z + th * 0.7)), V((x + w * 0.86, y, z + th)), V((x - w * 0.86, y, z + th)), V((x - w, y, z + th * 0.7))]
    m, n = 6, len(ys)
    for i in range(n - 1):
        for j in range(m):
            j2 = (j + 1) % m
            faces.append((i * m + j, (i + 1) * m + j, (i + 1) * m + j2, i * m + j2))
    faces += [tuple(range(m)), tuple((n - 1) * m + j for j in range(m))[::-1]]
    objs = [c.mesh_object("ski", verts, faces, M("Ski"), smooth=False)]

    # 흰 줄무늬: 앞코의 가로줄 3개와 뒤쪽 가로줄 2개, 가운데 세로줄
    def stripe(y0, y1, f0=-0.86, f1=0.86, cuts=1):
        rows = []
        for k in range(cuts + 1):
            y = y0 + (y1 - y0) * k / cuts
            # 구부러진 앞코 위에서도 뜨지 않도록 스키의 꺾인 면을 그대로 따른다
            a = max(i for i in range(n - 1) if ys[i] <= y + 1e-6)
            t = (y - ys[a]) / (ys[a + 1] - ys[a])
            (w0, z0), (w1, z1) = shape(ys[a]), shape(ys[a + 1])
            w, z = w0 + (w1 - w0) * t, z0 + (z1 - z0) * t + th + 0.0025
            rows.append([V((x + w * f0, y, z)), V((x + w * f1, y, z))])
        v = [p for r in rows for p in r]
        return c.mesh_object("stripe", v, [(2 * k, 2 * k + 1, 2 * k + 3, 2 * k + 2) for k in range(cuts)], M("White"), smooth=False)
    objs += [stripe(-0.765, -0.725), stripe(-0.695, -0.655), stripe(-0.595, -0.565),
             stripe(-0.54, -0.21, -0.20, 0.20, 1), stripe(0.17, 0.39, -0.20, 0.20, 1), stripe(0.42, 0.45), stripe(0.48, 0.54)]
    # 바인딩
    objs.append(box("toe", V((x, -0.205, 0.045)), (0.046, 0.030, 0.026), M("Sole")))
    objs.append(box("heel", V((x, 0.148, 0.055)), (0.042, 0.028, 0.036), M("Sole")))
    return c.tag(c.join_keep(objs, f"Ski_{side}"), f"ski_{side}")


def pole(s):
    side = "L" if s > 0 else "R"
    h = hand_pos(s)
    top, tip = h + V((-0.012 * s, -0.022, 0.105)), V((0.545 * s, 0.045, 0.0))
    d = (tip - top).normalized()
    ln = (tip - top).length
    at = lambda k: top + d * k
    objs = [c.tube("shaft", [at(0.03), at(ln - 0.035), tip], [0.0135, 0.0125, 0.003], 7, M("Silver")),
            c.tube("grip", [at(-0.022), at(-0.012), at(0.006), at(0.03), at(0.15), at(0.165)], [0.012, 0.024, 0.026, 0.019, 0.019, 0.014], 8, M("Glove"), cap=False),
            c.ball("knob", at(-0.012), (0.025, 0.025, 0.018), M("Glove"), 8, 4),
            c.tube("basket", [at(ln - 0.088), at(ln - 0.080), at(ln - 0.070), at(ln - 0.064)], [0.012, 0.050, 0.050, 0.012], 10, M("Glove"), cap=False),
            c.tube("band", [at(0.27), at(0.272), at(0.318), at(0.32)], [0.012, 0.0165, 0.0165, 0.012], 7, M("Ski"), cap=False)]
    return c.tag(c.join_keep(objs, f"Pole_{side}"), f"pole_{side}")


def build():
    """전체를 만들어 (오브젝트 목록, 크기 맞춤 행렬)을 돌려준다"""
    parts = head() + beanie() + torso() + scarf() + backpack()
    for s in (1, -1):
        parts += leg(s) + arm(s)
    objs = [c.join_keep(parts, "Body"), goggles(), ski(1), ski(-1), pole(1), pole(-1)]
    # 정확히 1.7m, 바닥 0에 맞춘다
    low = min(v.co.z for o in objs for v in o.data.vertices)
    high = max(v.co.z for o in objs for v in o.data.vertices)
    k = 1.7 / (high - low)
    fit = Matrix.Scale(k, 4) @ Matrix.Translation((0, 0, -low))
    for o in objs:
        o.data.transform(fit)
    return objs, fit


def animate(rig):
    """동작 12개를 계산해 액션으로 굽고, 확인용으로 프레임별 뼈 행렬을 돌려준다"""
    done, scarf = {}, {}
    for name, (poses, loop, wind, flutter, before, after) in actions.all_actions().items():
        frames = [rig.solve(p) for p in poses]
        start = scarf[before][-1] if before else None
        nodes = rig.blow(frames, loop, wind, flutter, start=start, end=scarf[after][0] if after else None,
                         hold=actions.HOLD if name.startswith("turn") else None)
        for D, pts in zip(frames, nodes):
            rig.add_scarf(D, pts)
        done[name], scarf[name] = frames, nodes
        rig.bake(name, frames)
    return done


if __name__ == "__main__":
    c.reset()
    objs, fit = build()
    total = 0
    for o in objs:
        t = c.tri_count(o)
        total += t
        print(f"[char] {o.name}: {t} tris")
    zs = [v.co.z for o in objs for v in o.data.vertices]
    assert total <= 8000, total
    print(f"[char] 합계 {total} tris, 키 {max(zs) - min(zs):.3f}m, 바닥 z={min(zs):.4f}")
    c.bpy.context.scene.render.fps = FPS
    rig = Rig(objs, fit, SCARF_LINE)
    for name, frames in animate(rig).items():
        print(f"[char] {name}: {(len(frames) - 1) / FPS:.2f}초")
    c.export_glb([rig.obj, *objs], "character.glb", export_animations=True, export_animation_mode="NLA_TRACKS",
                 export_force_sampling=True, export_optimize_animation_size=True, export_skins=True)
