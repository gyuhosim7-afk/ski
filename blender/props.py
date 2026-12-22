"""배경 소품 -> assets/models/{rock_a,rock_b,log,ramp,flag_red,flag_blue,fence,cabin,snowball_a,snowball_b,snowball_c}.glb

원점은 전부 바닥 중앙. 블렌더의 +Y가 게임에서 미끄러져 내려가는 방향이다 (점프대는 +Y 쪽이 높다).
실행:  python blender/props.py
"""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as c
from mathutils import Matrix, Vector, noise

V = Vector
COLORS = {
    "Snow": "#f4f6ff", "SnowShade": "#dfe4fb", "Rock": "#8391b8", "RockDark": "#6c79a3",
    "Bark": "#7a5344", "BarkDark": "#5f3f36", "WoodCut": "#d9a877", "WoodRing": "#b98355", "Wood": "#8f6148", "WoodLight": "#a97653",
    "FlagRed": "#ee3b4a", "FlagBlue": "#2f7df0", "Pole": "#f3ecf7", "PoleTip": "#ffcf33",
    "Door": "#b8433f", "Frame": "#5b3b33", "Stone": "#7f88a8", "Iron": "#3a3d52",
}


def M(name):
    return c.material(name, COLORS[name])


def glow(name, color, strength=1.0):
    """스스로 빛나는 재질 (창문)"""
    mat = c.material(name, color)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Emission Color"].default_value = c.srgb(color)
    bsdf.inputs["Emission Strength"].default_value = strength
    return mat


def block(name, lo, hi, mat, frame=None, soft=0.12):
    """모서리를 살짝 깎은 상자. lo, hi는 양쪽 끝점"""
    lo, hi = V(lo), V(hi)
    ctr, h = (lo + hi) / 2, (hi - lo) / 2
    b = min(h) * soft * 2
    rings = []
    for z, k in ((-h.z, b), (-h.z + b, 0), (h.z - b, 0), (h.z, b)):
        x, y = h.x - k, h.y - k
        rings.append([V((x, -y + b, z)), V((x, y - b, z)), V((x - b, y, z)), V((-x + b, y, z)),
                      V((-x, y - b, z)), V((-x, -y + b, z)), V((-x + b, -y, z)), V((x - b, -y, z))])
    f = (frame if frame is not None else Matrix()) @ Matrix.Translation(ctr)
    return c.lathe(name, rings, mat, frame=f, close_bottom=True, smooth=False)


# ── 바위와 눈덩이: 방향마다 반지름이 다른 덩어리 ────────────────────
def lump(name, ctr, size, mat, seed, segs=11, rings=7, rough=0.22, scale=1.3, smooth=False, floor=0.0):
    """울퉁불퉁한 덩어리. (오브젝트, 표면 함수)를 돌려준다"""
    off = V((seed * 7.3, seed * 3.1, seed * 5.7))

    def surf(az, el, grow=0.0):
        d = V((math.cos(el) * math.cos(az), math.cos(el) * math.sin(az), math.sin(el)))
        r = 1 + rough * noise.noise(d * scale + off) * 1.8
        p = V((d.x * size[0], d.y * size[1], d.z * size[2])) * r + d * grow + V(ctr)
        p.z = max(p.z, floor)
        return p
    layers = [[surf(i / segs * math.tau + (k % 2) * math.pi / segs, -math.pi / 2 + k / rings * math.pi) for i in range(segs)] for k in range(1, rings)]
    return c.lathe(name, layers, mat, close_bottom=True, smooth=smooth), surf


def snowcap(name, surf, seed, low=0.55, wave=0.20, thick=0.07, segs=14):
    """덩어리 윗면에 소복이 쌓인 눈. 아래 끝은 물결치며 안으로 말려 들어간다"""
    rng = random.Random(seed)
    ph = rng.random() * 6
    edge = [low + wave * (0.6 * math.sin(3 * i / segs * math.tau + ph) + 0.4 * math.sin(5 * i / segs * math.tau + ph * 2)) for i in range(segs)]
    layers = []
    for k, grow in ((-0.12, -0.03), (0.0, thick * 0.9), (0.18, thick * 1.25), (0.5, thick * 1.4), (0.78, thick * 1.3)):
        layers.append([surf(i / segs * math.tau, edge[i] + (math.pi / 2 - edge[i]) * max(k, 0) + min(k, 0), grow) for i in range(segs)])
    return c.lathe(name, layers, M("Snow"))


def skirt(name, rx, ry, seed, segs=14, height=0.12, ctr=(0, 0)):
    """밑동에 밀려 쌓인 눈"""
    rng = random.Random(seed)
    w = [rng.uniform(0.92, 1.12) for _ in range(segs)]
    at = lambda k, z: [V((ctr[0] + math.cos(i / segs * math.tau) * rx * k * w[i], ctr[1] + math.sin(i / segs * math.tau) * ry * k * w[i], z)) for i in range(segs)]
    return c.lathe(name, [at(1.0, 0), at(0.88, height * 0.7), at(0.66, height)], M("Snow"))


def rock_a():
    """넓적하고 둥근 바위, 폭 2.2m"""
    body, surf = lump("rock", (0, 0, 0.42), (1.02, 0.86, 0.78), M("Rock"), 3)
    return [body, snowcap("cap", surf, 4, 0.62, 0.20, 0.08), skirt("skirt", 1.25, 1.08, 5)]


def rock_b():
    """뾰족하게 선 바위와 곁의 작은 바위, 높이 1.7m"""
    big, s1 = lump("rock", (-0.18, 0.05, 0.62), (0.70, 0.66, 1.06), M("RockDark"), 8, rough=0.26)
    low, s2 = lump("rock2", (0.72, -0.18, 0.26), (0.50, 0.46, 0.46), M("Rock"), 12, 9, 6)
    return [big, low, snowcap("cap", s1, 6, 0.80, 0.16, 0.07), snowcap("cap2", s2, 9, 0.62, 0.18, 0.06, 10), skirt("skirt", 1.22, 0.92, 7, ctr=(0.12, 0))]


def log():
    """가로로 쓰러진 통나무, 길이 3.6m"""
    n, segs, R = 7, 10, 0.34
    pts = [V((-1.8 + 3.6 * i / n, 0.05 * math.sin(i * 1.3), R + 0.02 * math.sin(i * 2.1))) for i in range(n + 1)]
    rad = [R * (1.10 - 0.030 * i + 0.03 * math.sin(i * 2.4)) for i in range(n + 1)]
    objs = [c.tube("trunk", pts, rad, segs, M("Bark"), cap=False)]
    for i, sx in ((0, -1), (n, 1)):  # 잘린 면과 나이테
        for r, col, out in ((rad[i], "WoodCut", 0.0), (rad[i] * 0.62, "WoodRing", 0.006), (rad[i] * 0.40, "WoodCut", 0.012)):
            ring = [pts[i] + V((sx * out, math.cos(k / segs * math.tau) * r, math.sin(k / segs * math.tau) * r)) for k in range(segs)]
            f = [tuple(range(segs)) if sx > 0 else tuple(range(segs))[::-1]]
            objs.append(c.mesh_object("cut", ring, f, M(col), smooth=False))
    for x, d, ln in ((-0.75, V((-0.25, -0.75, 0.62)), 0.42), (0.55, V((0.3, 0.55, 0.8)), 0.58), (1.15, V((0.35, -0.9, 0.25)), 0.34)):
        a = V((x, 0, R)) + d.normalized() * R * 0.7
        b = a + d.normalized() * ln
        objs += [c.tube("stub", [a, a.lerp(b, 0.6), b], [0.10, 0.075, 0.062], 6, M("BarkDark"), cap=False),
                 c.ball("stubsnow", b, (0.085, 0.085, 0.06), M("Snow"), 7, 4)]
    # 윗면을 따라 쌓인 눈
    rows, m = [], 12
    for i in range(m + 1):
        t = i / m
        x = -1.66 + 3.3 * t
        z = R + 0.02 * math.sin(t * n * 2.1)
        y0 = 0.05 * math.sin(t * n * 1.3)
        r = R * (1.10 - 0.21 * t)
        half = (0.95 + 0.22 * math.sin(i * 1.9)) * (math.sin(math.pi * min(1, max(0.0, t * 6 + 0.06, )) / 2) if t < 0.5 else math.sin(math.pi * min(1, (1 - t) * 6 + 0.06) / 2))
        th = 0.10 * min(1, half)
        rows.append([V((x, y0 + math.sin(a * half) * (r + g), z + math.cos(a * half) * (r + g))) for a, g in
                     ((-1.05, -0.03), (-1.0, th * 0.6), (-0.5, th), (0.0, th * 1.2), (0.5, th), (1.0, th * 0.6), (1.05, -0.03))])
    k = 7
    verts = [v for r in rows for v in r]
    faces = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(m) for j in range(k - 1)]
    faces += [tuple(range(k))[::-1], tuple(m * k + j for j in range(k))]
    objs.append(c.mesh_object("snow", verts, [f[::-1] for f in faces], M("Snow")))
    objs.append(skirt("skirt", 2.0, 0.55, 3, 16, 0.10))
    return objs


# ── 깃발 ─────────────────────────────────────────────
def banner(at, color, width, height, top, pole_r=0.028, flip=1, seed=1.0):
    """깃대 + 바람에 살짝 물결치는 깃발"""
    x0, y0 = at
    objs = [c.tube("pole", [V((x0, y0, 0)), V((x0, y0, top))], [pole_r * 1.15, pole_r], 7, M("Pole")),
            c.ball("tip", V((x0, y0, top + pole_r)), pole_r * 1.9, M("PoleTip"), 8, 5)]
    n, rows = 6, []
    for side in (1, -1):
        for z in (0.0, 0.5, 1.0):
            rows.append([V((x0 + flip * (pole_r * 0.5 + width * i / n), y0 + 0.07 * math.sin(i / n * 5.0 + seed + z) * i / n + side * 0.007,
                            top - 0.05 - height + height * z - 0.05 * height * (i / n) * (1 if z > 0.5 else -0.6 if z < 0.5 else 0))) for i in range(n + 1)])
    for k, rev in ((0, flip > 0), (3, flip < 0)):  # 앞면과 뒷면
        v = [p for r in rows[k:k + 3] for p in r]
        f = [(a * (n + 1) + i, a * (n + 1) + i + 1, (a + 1) * (n + 1) + i + 1, (a + 1) * (n + 1) + i) for a in range(2) for i in range(n)]
        objs.append(c.mesh_object("cloth", v, [q[::-1] for q in f] if rev else f, M(color)))
    return objs


def flag(color):
    objs = banner((0, 0), color, 0.62, 0.46, 1.75)
    objs += [c.tube("band", [V((0, 0, 0.62)), V((0, 0, 0.80))], [0.036, 0.036], 7, M(color), cap=False), skirt("skirt", 0.26, 0.24, 2, 9, 0.12)]
    return objs


# ── 점프대: 옆에서 본 높이가 매끈하게 휘어 올라간다. src/track.js의 RAMP와 같은 식 ────────
RAMP_LEN, RAMP_HALF, RAMP_H = 6.0, 2.3, 1.35


def ramp_z(t):
    return RAMP_H * (0.35 * t + 0.65 * t * t)


def ramp():
    n = 10
    ts = [i / n for i in range(n + 1)]
    y = lambda t: -RAMP_LEN / 2 + RAMP_LEN * t
    objs = []
    # 몸통: 위는 다진 눈, 옆은 비스듬히 퍼지는 눈벽
    cols = ((-1.18, 0.0, 0), (-1.05, 0.62, 0), (-1.0, 0.97, 0), (-0.93, 1.0, 1), (0.93, 1.0, 1), (1.0, 0.97, 0), (1.05, 0.62, 0), (1.18, 0.0, 0))
    rows = []
    for t in ts:
        spread = 0.25 + 0.75 * t
        rows.append([V(((RAMP_HALF if abs(k) <= 1 else RAMP_HALF * (1 + (abs(k) - 1) * 2.2 * spread)) * (k if abs(k) <= 1 else math.copysign(1, k)), y(t), ramp_z(t) * h)) for k, h, _ in cols])
    m = len(cols)
    verts = [v for r in rows for v in r]
    quad = lambda i, j: (i * m + j, i * m + j + 1, (i + 1) * m + j + 1, (i + 1) * m + j)
    objs.append(c.mesh_object("side", verts, [quad(i, j) for i in range(n) for j in range(m - 1) if j != 3], M("SnowShade")))
    objs.append(c.mesh_object("top", verts, [quad(i, 3) for i in range(n)], M("Snow")))
    # 앞 절벽 면: 층층이 다진 눈
    last = rows[-1]
    bot = [V((p.x, y(1) + 0.28 * min(1, p.z * 2), 0)) for p in last]
    mid = [V((p.x, y(1) + 0.16 * min(1, p.z * 2), p.z * 0.5)) for p in last]
    v = last + mid + bot
    objs.append(c.mesh_object("face", v, [((a - 1) * m + j, a * m + j, a * m + j + 1, (a - 1) * m + j + 1) for a in (1, 2) for j in range(m - 1)],
                              M("SnowShade"), smooth=False))
    # 다진 자국(세로 골)과 출발선, 끝선
    for x in (-1.55, -0.93, -0.31, 0.31, 0.93, 1.55):
        strip = [V((x + d, y(t), ramp_z(t) + 0.012)) for t in ts[1:] for d in (-0.05, 0.05)]
        objs.append(c.mesh_object("groove", strip, [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(n - 1)], M("SnowShade")))
    for t0, t1 in ((0.935, 0.985),):
        strip = [V((x, y(t), ramp_z(t) + 0.02)) for t in (t0, t1) for x in (-RAMP_HALF * 0.93, RAMP_HALF * 0.93)]
        objs.append(c.mesh_object("lip", strip, [(0, 1, 3, 2)], M("FlagBlue")))
    for s in (-1, 1):
        fl = banner((0, 0), "FlagBlue", 0.80, 0.56, 2.05, 0.035, flip=s, seed=1 + s)
        for o in fl:
            o.data.transform(Matrix.Translation((s * (RAMP_HALF + 0.28), y(0.90), ramp_z(0.9) * 0.45)))
        objs += fl
    return objs


def fence():
    """길이 3m 나무 울타리 한 칸. Y 방향으로 이어 붙인다"""
    rng = random.Random(4)
    objs = []
    for y, top, tilt in ((-1.5, 1.02, 0.02),):
        f = Matrix.Translation((0, y, 0)) @ Matrix.Rotation(tilt, 4, "Y")
        objs.append(c.tube("post", [f @ V((0, 0, z)) for z in (0, top * 0.5, top)], [0.095, 0.085, 0.080], 7, M("Wood")))
        objs.append(c.ball("postsnow", f @ V((0, 0, top + 0.02)), (0.13, 0.13, 0.085), M("Snow"), 9, 5))
        objs.append(skirt("skirt", 0.28, 0.28, 3, 8, 0.12, ctr=(0, y)))
    for z0, z1 in ((0.78, 0.74), (0.42, 0.46)):
        x = 0.075
        a, b = V((x, -1.72, z0)), V((x, 1.62, z1))
        objs.append(c.tube("rail", [a, a.lerp(b, 0.5) + V((0.01, 0, -0.015)), b], [0.062, 0.070, 0.060], 6, M("WoodLight")))
        up = V((0, 0, 0.055))
        k = 6
        pts = [a.lerp(b, 0.05 + 0.90 * i / k) + up + V((0, 0, -0.015 * math.sin(math.pi * i / k))) for i in range(k + 1)]
        objs.append(c.tube("railsnow", pts, [0.03] + [0.060 + 0.018 * rng.random() for _ in range(k - 1)] + [0.03], 6, M("Snow")))
    return objs


# ── 오두막 ────────────────────────────────────────────
def cabin():
    """앞(문과 창)이 -Y. 폭 6m, 깊이 5m, 통나무 벽"""
    W, D, H, F = 3.0, 2.4, 2.5, 0.45  # 반폭, 반깊이, 벽 높이, 기단 높이
    apex = 2.35  # 벽 위로 지붕이 솟는 높이
    objs = [block("base", (-W - 0.15, -D - 0.15, 0), (W + 0.15, D + 0.15, F), M("Stone"), soft=0.2)]
    n = 7  # 통나무를 층층이
    r = (H / n) / 2
    for i in range(n):
        z = F + r + i * 2 * r
        mat = M("Wood") if i % 2 else M("WoodLight")
        for y in (-D, D):
            objs.append(c.tube("logx", [V((-W - 0.28, y, z)), V((W + 0.28, y, z))], [r * 1.08] * 2, 6, mat, cap=False))
            for sx in (-1, 1):
                objs.append(c.mesh_object("end", [V((sx * (W + 0.28), y + math.cos(k / 6 * math.tau) * r * 1.08, z + math.sin(k / 6 * math.tau) * r * 1.08)) for k in range(6)],
                                          [tuple(range(6)) if sx > 0 else tuple(range(6))[::-1]], M("WoodCut"), smooth=False))
        for x in (-W, W):
            objs.append(c.tube("logy", [V((x, -D - 0.22, z)), V((x, D + 0.22, z))], [r * 1.02] * 2, 6, mat, cap=False))
    top = F + H
    # 박공 벽
    for y, s in ((-D - 0.05, -1), (D + 0.05, 1)):
        tri = [V((-W, y, top - 0.1)), V((W, y, top - 0.1)), V((0, y, top + apex * 0.94))]
        objs.append(c.mesh_object("gable", tri, [(0, 1, 2) if s < 0 else (2, 1, 0)], M("Wood"), smooth=False))
        for k in range(1, 4):  # 널빤지 줄
            zz, hw = top + apex * 0.94 * k / 4 - 0.06, W * (1 - k / 4)
            objs.append(block("plank", (-hw, y - 0.03, zz - 0.03), (hw, y + 0.03, zz + 0.03), M("Frame")))
    # 지붕: 나무판 위에 두툼한 눈
    slope = math.atan2(apex, W)
    ln = math.hypot(W, apex) + 0.62
    for s in (-1, 1):
        f = Matrix.Translation((0, 0, top + apex + 0.02)) @ Matrix.Rotation(s * slope, 4, "Y")
        x = lambda a, b: (min(s * a, s * b), max(s * a, s * b))
        x0, x1 = x(-0.02, ln)
        objs.append(block("roof", (x0, -D - 0.55, -0.12), (x1, D + 0.55, 0.0), M("Frame"), f))
        m, k = 8, 6
        rows = []
        for i in range(m + 1):  # 가장자리가 둥글고 물결치는 눈 이불
            y = -D - 0.66 + (2 * D + 1.32) * i / m
            endy = min(1, 0.30 + 3.2 * min(i, m - i) / m)
            over = ln + 0.10 + 0.10 * math.sin(i * 1.7 + s)
            prof = ((-0.02, 0.38), (over * 0.35, 0.36), (over * 0.7, 0.34), (over * 0.93, 0.27), (over, 0.10), (over - 0.05, -0.06))
            rows.append([f @ V((s * a, y, b * endy if b > 0 else b)) for a, b in prof])
        verts = [v for q in rows for v in q]
        faces = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(m) for j in range(k - 1)]
        verts += [f @ V((s * a, y, 0)) for y in (-D - 0.60, D + 0.60) for a in (-0.02, ln)]
        b = (m + 1) * k
        faces += [(b, b + 1, 4, 3, 2, 1, 0)[::-1], (b + 2, b + 3, m * k + 4, m * k + 3, m * k + 2, m * k + 1, m * k)]
        objs.append(c.mesh_object("roofsnow", verts, faces if s > 0 else [q[::-1] for q in faces], M("Snow"), smooth=True))
    # 용마루를 덮는 눈
    m = 8
    ridge = [V((0, -D - 0.70 + (2 * D + 1.40) * i / m, top + apex + 0.16 + 0.05 * math.sin(i * 2.1))) for i in range(m + 1)]
    objs.append(c.tube("ridge", ridge, [0.12] + [0.40 + 0.03 * math.sin(i * 1.7) for i in range(1, m)] + [0.12], 9, M("Snow")))
    objs.append(c.ball("ridgeend", ridge[0], (0.17, 0.10, 0.17), M("Snow"), 9, 5))
    # 문
    yf = -D - r * 1.05
    objs += [block("doorframe", (-0.62, yf - 0.10, F), (0.62, yf + 0.1, F + 1.95), M("Frame")),
             block("door", (-0.50, yf - 0.14, F + 0.02), (0.50, yf, F + 1.83), M("Door")),
             c.ball("knob", V((0.36, yf - 0.17, F + 0.92)), 0.05, M("PoleTip"), 8, 5),
             block("step", (-0.9, -D - 0.95, 0), (0.9, -D - 0.1, F * 0.55), M("Stone"), soft=0.2),
             block("awning", (-0.95, yf - 0.62, F + 2.02), (0.95, yf + 0.1, F + 2.10), M("Frame")),
             c.ball("awningsnow", V((0, yf - 0.27, F + 2.12)), (0.98, 0.42, 0.16), M("Snow"), 12, 5)]
    # 노란 불빛 창문
    warm = glow("WindowGlow", "#ffc94d")

    def window(f, w=0.52, h=0.50):
        out = [block("wframe", (-w - 0.10, -0.12, -h - 0.10), (w + 0.10, 0.10, h + 0.10), M("Frame"), f),
               c.mesh_object("glass", [f @ V((x, -0.125, z)) for x, z in ((-w, -h), (w, -h), (w, h), (-w, h))], [(0, 1, 2, 3)], warm, smooth=False),
               block("barv", (-0.035, -0.16, -h), (0.035, -0.10, h), M("Frame"), f), block("barh", (-w, -0.16, -0.035), (w, -0.10, 0.035), M("Frame"), f),
               block("sill", (-w - 0.18, -0.26, -h - 0.17), (w + 0.18, 0.05, -h - 0.08), M("WoodLight"), f)]
        s = c.ball("sillsnow", V((0, 0, 0)), (w + 0.14, 0.12, 0.075), M("Snow"), 10, 4)
        s.data.transform(f @ Matrix.Translation((0, -0.14, -h - 0.07)))
        return out + [s]
    zc = F + 1.28
    for x in (-1.75, 1.75):
        objs += window(Matrix.Translation((x, yf, zc)))
    for s in (-1, 1):
        for y in ((0.0,) if s > 0 else (0.9, -0.9)):
            objs += window(Matrix.Translation((s * (W + r), y, zc)) @ Matrix.Rotation(s * math.pi / 2, 4, "Z"))
    # 다락의 둥근 창
    ctr = V((0, -D - 0.10, top + 0.78))
    disc = lambda r_, y: [ctr + V((math.cos(k / 12 * math.tau) * r_, y, math.sin(k / 12 * math.tau) * r_)) for k in range(12)]
    objs += [c.mesh_object("round", disc(0.44, -0.02) + disc(0.44, 0.08), [tuple(range(12))] + [(k, k + 12, (k + 1) % 12 + 12, (k + 1) % 12) for k in range(12)], M("Frame"), smooth=False),
             c.mesh_object("roundglass", disc(0.34, -0.035), [tuple(range(12))], warm, smooth=False),
             block("rb1", (-0.03, ctr.y - 0.07, ctr.z - 0.34), (0.03, ctr.y - 0.03, ctr.z + 0.34), M("Frame")),
             block("rb2", (-0.34, ctr.y - 0.07, ctr.z - 0.03), (0.34, ctr.y - 0.03, ctr.z + 0.03), M("Frame"))]
    # 굴뚝
    cx, cy = 1.55, 0.95
    objs += [block("chimney", (cx - 0.36, cy - 0.36, top + 0.5), (cx + 0.36, cy + 0.36, top + apex + 0.62), M("Stone")),
             block("chimtop", (cx - 0.46, cy - 0.46, top + apex + 0.60), (cx + 0.46, cy + 0.46, top + apex + 0.78), M("RockDark")),
             c.ball("chimsnow", V((cx, cy, top + apex + 0.78)), (0.46, 0.46, 0.17), M("Snow"), 10, 5),
             c.tube("flue", [V((cx, cy, top + apex + 0.8)), V((cx, cy, top + apex + 1.12))], [0.15, 0.15], 8, M("Iron"))]
    # 벽 둘레에 쌓인 눈
    ring = lambda k, z: [V((p.x, p.y, z)) for p in c.loop((W + 0.35) * k, (D + 0.35) * k, 0, 20, 5)]
    rng = random.Random(2)
    lo, hi = ring(1.22, 0), ring(1.0, 0.36)
    for p in hi:
        p.z += rng.uniform(-0.10, 0.10)
        if abs(p.x) < 1.3 and p.y < 0:
            p.z = 0.10
    objs.append(c.lathe("drift", [lo, hi, ring(0.9, 0.40)], M("Snow"), close_top=False))
    return objs


# ── 눈사태용 눈덩이 ───────────────────────────────────────
def snowball(kind):
    if kind == "a":  # 둥근 덩어리, 지름 1.2m
        return [lump("ball", (0, 0, 0.60), (0.60, 0.60, 0.60), M("Snow"), 2, 11, 7, 0.10, 1.6, floor=-9)[0]]
    if kind == "b":  # 여러 개가 뭉친 큰 덩어리
        objs = [lump("ball", (0, 0, 0.82), (0.80, 0.74, 0.78), M("Snow"), 5, 11, 7, 0.16, 1.5, floor=-9)[0]]
        for i, (x, y, z, r, col) in enumerate(((0.62, 0.22, 0.62, 0.42, "SnowShade"), (-0.52, -0.38, 0.95, 0.40, "Snow"), (0.10, -0.62, 0.45, 0.36, "SnowShade"), (-0.34, 0.50, 0.50, 0.38, "Snow"))):
            objs.append(lump("bit", (x, y, z), (r, r, r), M(col), 20 + i, 8, 5, 0.12, floor=-9)[0])
        return objs
    # c: 얼음 조각과 부러진 가지가 박힌 덩어리
    objs = [lump("ball", (0, 0, 0.55), (0.66, 0.54, 0.54), M("SnowShade"), 9, 9, 6, 0.24, 1.8, floor=-9)[0],
            lump("bit", (0.38, -0.12, 0.86), (0.32, 0.30, 0.28), M("Snow"), 31, 8, 5, 0.2, floor=-9)[0]]
    for a, d, ln in ((V((-0.25, 0.1, 0.8)), V((-0.6, 0.2, 0.75)), 0.72), (V((0.2, 0.3, 0.4)), V((0.5, 0.8, 0.1)), 0.55)):
        d.normalize()
        objs.append(c.tube("twig", [a, a + d * ln * 0.6, a + d * ln], [0.055, 0.045, 0.022], 5, M("Bark")))
    e = V((-0.50, 0.26, 1.10))
    objs.append(c.tube("twig2", [e, e + V((0.05, 0.10, 0.22))], [0.03, 0.012], 5, M("Bark")))
    return objs


PROPS = {"rock_a": rock_a, "rock_b": rock_b, "log": log, "ramp": ramp, "flag_red": lambda: flag("FlagRed"), "flag_blue": lambda: flag("FlagBlue"),
         "fence": fence, "cabin": cabin, "snowball_a": lambda: snowball("a"), "snowball_b": lambda: snowball("b"), "snowball_c": lambda: snowball("c")}

if __name__ == "__main__":
    for name, make in PROPS.items():
        c.reset()
        obj = c.join(make(), name)
        co = [v.co for v in obj.data.vertices]
        size = [max(p[i] for p in co) - min(p[i] for p in co) for i in range(3)]
        print(f"[prop] {name}: {c.tri_count(obj)} tris, {size[0]:.2f} x {size[1]:.2f} x {size[2]:.2f}m, 바닥 {min(p.z for p in co):.3f}")
        c.export_glb([obj], name + ".glb")
