"""캐릭터 동작 12개. 전부 제자리 동작이고 30fps.

자세는 바꿀 값만 적는다. 좌우가 있는 값은 '바깥쪽이 +'라서 한 번 적으면 양쪽에 대칭으로 들어간다.
  rp rr rw : 몸 전체 숙임/기울임/돌기 (높이 pz를 중심으로)      x y z : 몸 전체 이동
  hx hy hz hp hr hw : 골반 이동/회전    sp sr sw : 허리    np nr nw nf : 머리 (nf는 앞으로 내밀기)
  f : 발 위치 (바깥, 뒤, 위)    q : 발 회전 (앞코 내림, 바깥 기울임, 앞코 벌림)
  a : 손 위치 (가슴 기준)      A : 손 위치 (바닥 기준, aw=1일 때)    d : 폴이 향하는 방향    e : 팔꿈치 방향
  gw gz : 1이면 몸의 가장 낮은 곳을 높이 gz에 맞춘다 (눈 위를 구를 때)
한쪽만 바꾸려면 fL, aR 처럼 쓴다.
"""
import math

import numpy as np

from rig import FPS

CENTER = dict(rp=0, rr=0, rw=0, x=0, y=0, z=0, pz=0.72, hx=0, hy=0, hz=0, hp=0, hr=0, hw=0,
              sp=0, sr=0, sw=0, np=0, nr=0, nw=0, nf=0, gw=0, gz=0)
SIDE = dict(f=(0, 0, 0), q=(0, 0, 0), a=(0, 0, 0), A=(0.468, -0.205, 0.600), aw=(0,), d=(0.116, 0.353, -0.914), e=(0.5, 0.8, -0.2))


def P(base=None, **kw):
    out = dict(base) if base else {**CENTER, **{k + s: v for k, v in SIDE.items() for s in "LR"}}
    for k, v in kw.items():
        if k in SIDE:
            v = (v,) if not isinstance(v, tuple) else v
            out[k + "L"] = out[k + "R"] = v
        else:
            assert k in out, k
            out[k] = (v,) if k[:2] == "aw" and not isinstance(v, tuple) else v
    return out


def mirror(p):
    out = dict(p)
    for k in ("rr", "rw", "x", "hx", "hr", "hw", "sr", "sw", "nr", "nw"):
        out[k] = -p[k]
    for k in SIDE:
        out[k + "L"], out[k + "R"] = p[k + "R"], p[k + "L"]
    return out


def add(p, **kw):
    """지금 자세에 조금 더하기 (출렁임, 흔들림)"""
    out = dict(p)
    for k, v in kw.items():
        for key in ([k + "L", k + "R"] if k in SIDE else [k]):
            out[key] = tuple(np.add(out[key], v)) if isinstance(v, tuple) else out[key] + v
    return out


def path(keys, frames):
    """(시간, 자세) 열쇠 사이를 부드럽게 잇는다. 값이 튀어 넘치지 않는 3차 곡선"""
    ts = np.array([k[0] for k in keys], float)
    out = [dict() for _ in range(frames + 1)]
    for name in keys[0][1]:
        ys = np.array([np.atleast_1d(k[1][name]) for k in keys], float)
        h = np.diff(ts)[:, None]
        s = np.diff(ys, axis=0) / h
        m = np.zeros_like(ys)
        for i in range(1, len(ts) - 1):
            ok = s[i - 1] * s[i] > 0
            m[i][ok] = 2 * s[i - 1][ok] * s[i][ok] / (s[i - 1][ok] + s[i][ok])
        for f in range(frames + 1):
            t = min(f / FPS, ts[-1])
            i = min(int(np.searchsorted(ts, t, side="right")) - 1, len(ts) - 2)
            u = (t - ts[i]) / (ts[i + 1] - ts[i])
            v = (ys[i] * (1 + 2 * u) * (1 - u) ** 2 + m[i] * (ts[i + 1] - ts[i]) * u * (1 - u) ** 2
                 + ys[i + 1] * u * u * (3 - 2 * u) + m[i + 1] * (ts[i + 1] - ts[i]) * u * u * (u - 1))
            out[f][name] = float(v[0]) if name in CENTER else tuple(v)
    return out


def cycle(seconds, fn):
    n = round(seconds * FPS)
    return [fn(i / n * math.tau) for i in range(n + 1)]


sin, cos = math.sin, math.cos

# ── 기준 자세 ──
IDLE = P(hz=-0.018, sp=5, np=-2, aw=1, f=(0.0, 0, 0))
SKI = P(hz=-0.070, hy=0.045, hp=10, sp=22, np=-19, nf=0.01, a=(0.03, -0.03, 0.07), d=(0.20, 0.86, -0.40),
        fL=(0, -0.03, 0), fR=(0, 0.03, 0))
TUCK = P(hz=-0.155, hy=0.130, hp=34, sp=50, np=-56, nf=0.07, aw=1, A=(0.235, -0.430, 0.560), d=(0.10, 1.0, 0.05), e=(0.9, 0.5, -0.6))
LEFT = P(hx=0.165, hz=-0.120, hy=0.03, hp=10, hr=16, hw=8, sp=20, sr=12, sw=4, np=-14, nr=-16, nw=6,
         fL=(-0.02, -0.07, 0), qL=(0, 24, 9), fR=(0.105, 0.05, 0.012), qR=(0, -26, -9),
         aL=(0.02, -0.06, 0.02), dL=(0.45, 0.85, -0.10), aR=(0.09, -0.05, 0.16), dR=(0.45, 0.80, -0.35))
AIR = P(hz=0.0, hy=0.03, hp=18, sp=24, np=-24, f=(0.02, -0.05, 0.135), q=(-10, 4, 4),
        a=(0.10, 0.05, 0.19), d=(0.55, 0.75, -0.30))
# 눈에 머리부터 처박혀 다리와 스키가 V자로 하늘을 향한 자세
STUCK = P(rp=360 + 142, hp=-12, sp=8, np=22, gw=1, gz=-0.36, hz=0.01, fL=(0.13, -0.02, 0.03), fR=(0.10, 0.06, 0.06),
          qL=(16, 26, 26), qR=(-6, 30, 34), a=(0.14, 0.02, 0.20), d=(0.85, 0.25, 0.25), e=(0.3, 0.9, 0.2))


def ski(t):
    b = (1 - cos(2 * t)) / 2  # 한 바퀴에 두 번 출렁
    lag = (1 - cos(2 * t - 0.9)) / 2 - (1 - cos(-0.9)) / 2
    return add(SKI, hz=-0.040 * b, hy=0.012 * b, sp=6 * b, np=-5 * b, hx=0.010 * sin(t), sr=2.0 * sin(t), nr=-1.5 * sin(t),
               a=(0.008 * lag, 0, -0.030 * lag), d=(0, 0, 0.10 * lag))


def idle(t):
    br = sin(2 * t)  # 숨
    return add(IDLE, hz=0.007 * br, sp=-2.0 * br, np=1.2 * br, hx=0.016 * sin(t), hr=1.6 * sin(t), sr=-1.0 * sin(t),
               nw=7 * sin(t - 0.6), nr=2.5 * sin(t - 0.4))


def tuck(t):
    b = (1 - cos(t)) / 2
    return add(TUCK, hz=-0.012 * b, sp=2 * b, np=-1.5 * b, A=(0, 0, -0.012 * b), hx=0.006 * sin(t))


def air(t):
    return add(AIR, hz=0.012 * sin(t), sr=2.5 * sin(t), nr=-2 * sin(t), a=(0, 0, 0.035 * sin(t)),
               f=(0, 0, 0.012 * sin(t)), q=(4 * sin(t), 0, 0), fL=(0, 0.015 * sin(t), 0), fR=(0, -0.015 * sin(t), 0))


HOLD = 12  # 턴은 이 프레임부터 끝까지가 기운 채로 버티는 반복 구간


def turn(lean_pose):
    lean = path([(0, SKI), (HOLD / FPS, lean_pose)], HOLD)
    hold = []
    for i in range(1, 37):
        t = i / 36 * math.tau
        b = (1 - cos(3 * t)) / 2
        hold.append(add(lean_pose, hz=-0.012 * b, sp=2.5 * b, a=(0, 0, -0.018 * b)))
    return lean + hold


def jump():
    crouch = P(SKI, hz=-0.150, hy=0.10, hp=26, sp=40, np=-42, nf=0.03, a=(0.02, 0.20, 0.10), d=(0.25, 0.95, 0.05))
    up = P(SKI, hz=0.050, hy=0, hp=-2, sp=-4, np=-8, f=(0, 0.01, 0.045), q=(5, 0, 0), a=(0.06, -0.10, 0.36), d=(0.45, 0.70, -0.55))
    return path([(0, SKI), (0.15, crouch), (0.28, up), (0.50, AIR)], 15)


def land():
    reach = P(AIR, hz=0.030, hp=6, sp=10, np=-14, f=(0.015, -0.02, 0.0), q=(0, 0, 0), a=(0.12, 0.02, 0.30), d=(0.65, 0.65, -0.40))
    deep = P(SKI, hz=-0.180, hy=0.115, hp=30, sp=42, np=-40, nf=0.04, f=(0.035, 0, 0), a=(0.10, 0.02, 0.10), d=(0.60, 0.80, -0.08))
    rise = P(SKI, hz=-0.035, hy=0.02, hp=5, sp=13, np=-12, a=(0.05, -0.02, 0.13), d=(0.35, 0.85, -0.38))
    return path([(0, AIR), (0.10, reach), (0.23, deep), (0.32, P(deep, hz=-0.17)), (0.52, rise), (0.70, SKI)], 21)


def spin():
    wind = P(AIR, rw=-22, sw=-14, a=(0.06, 0.0, 0.16))
    wide = dict(hz=0.02, hp=6, sp=6, np=-6, f=(-0.015, 0, 0.06), q=(4, 0, 0), a=(0.175, 0.185, 0.330), d=(0.95, 0.22, -0.18), e=(0.2, 0.7, -0.5))
    return path([(0, AIR), (0.12, wind), (0.27, P(AIR, rw=70, sw=8, **wide)), (0.42, P(AIR, rw=180, sw=6, **wide)),
                 (0.58, P(AIR, rw=292, sw=2, **wide)), (0.72, P(AIR, rw=352, a=(0.13, 0.10, 0.25))), (0.83, P(AIR, rw=360))], 25)


def flip():
    throw = P(AIR, rp=6, hz=0.03, hp=0, sp=-10, np=-10, f=(0, 0, 0.03), a=(0.05, -0.12, 0.40), d=(0.40, 0.75, -0.55))
    ball = dict(hz=-0.02, hp=26, sp=40, np=14, f=(0.03, -0.12, 0.170), q=(-16, 6, 8), a=(-0.02, -0.02, 0.05), d=(0.55, 0.80, 0.0))
    return path([(0, AIR), (0.13, throw), (0.27, P(AIR, rp=-62, **ball)), (0.45, P(AIR, rp=-178, **ball)), (0.62, P(AIR, rp=-288, **ball)),
                 (0.77, P(AIR, rp=-350, sp=14, f=(0.02, -0.02, 0.09))), (0.90, P(AIR, rp=-360))], 27)


def crash():
    trip = P(SKI, rp=24, y=-0.05, hz=-0.02, hp=8, sp=6, np=-24, gw=0, f=(0.04, 0.02, 0.03), qL=(-4, 6, -10), qR=(6, 8, 14),
             a=(0.14, -0.12, 0.34), d=(0.75, 0.55, -0.20))
    loose = dict(gw=1, e=(0.3, 0.9, 0.2))
    keys = [
        (0.00, P(SKI, gz=0.028)), (0.16, trip),
        (0.36, P(SKI, rp=98, hp=18, sp=30, np=20, gz=-0.10, f=(0.09, -0.02, 0.06), qL=(20, 18, 14), qR=(4, 22, 26), a=(0.10, -0.08, 0.30), d=(0.80, 0.50, 0.10), **loose)),
        (0.54, P(SKI, rp=190, hp=26, sp=42, np=28, gz=-0.12, f=(0.12, -0.08, 0.10), qL=(-10, 24, 30), qR=(14, 20, 12), a=(0.14, 0.0, 0.24), d=(0.90, 0.30, 0.20), **loose)),
        (0.72, P(SKI, rp=292, hp=24, sp=38, np=20, gz=-0.06, f=(0.10, -0.06, 0.08), qL=(6, 20, 16), qR=(-14, 26, 30), a=(0.15, 0.05, 0.22), d=(0.90, 0.35, -0.05), **loose)),
        (0.90, P(SKI, rp=388, hp=6, sp=8, np=-14, gz=0.0, hz=-0.02, f=(0.08, 0.0, 0.03), qL=(0, 14, 20), qR=(8, 16, 24), a=(0.15, -0.06, 0.38), d=(0.85, 0.40, -0.10), **loose)),
        (1.10, P(STUCK, rp=360 + 118, gz=-0.22, sp=16)),
        (1.22, P(STUCK, rp=360 + 150, gz=-0.38)),
        (1.36, P(STUCK, rp=360 + 138, qL=(6, 20, 20), qR=(4, 24, 28))),
        (1.52, P(STUCK, rp=360 + 144, qL=(18, 28, 28), qR=(-8, 32, 36))),
        (1.70, STUCK)]
    return path(keys, 51)


def getup():
    s0 = P(STUCK, rp=142)
    tug = P(s0, rp=134, gz=-0.33, hp=-4, fL=(0.10, 0, 0.0), fR=(0.12, 0.02, 0.0), qL=(-6, 20, 14), qR=(10, 22, 20), A=(0.36, -0.55, 0.95), a=(0.05, -0.10, 0.34))
    sit = P(SKI, rp=0, gw=1, gz=0.028, hz=-0.185, hy=0.120, hp=20, sp=34, np=16, f=(0.05, 0, 0), q=(0, 0, 6),
            a=(0.06, 0.0, 0.05), d=(0.65, 0.75, -0.02))
    pop = P(sit, rp=62, gz=-0.02, hz=-0.10, sp=10, np=-24, f=(0.07, 0.02, 0.04), q=(-14, 10, 12), a=(0.14, -0.10, 0.34), d=(0.85, 0.45, 0.0))
    shake = lambda w, r=0: P(sit, np=2, nw=w, nr=r, sp=26, sw=w * 0.12)
    keys = [(0, s0), (0.16, P(tug, rp=146, gz=-0.38)), (0.32, tug), (0.42, P(tug, rp=140, gz=-0.37)), (0.66, pop), (0.90, sit),
            (1.04, shake(30, -6)), (1.17, shake(-32, 6)), (1.30, shake(30, -6)), (1.43, shake(-26, 5)), (1.56, shake(12)),
            (1.72, P(sit, np=-10, sp=30)), (1.98, P(SKI, gw=1, gz=0.028, hz=-0.030, hp=4, sp=12, np=-10, a=(0.04, -0.03, 0.12))),
            (2.20, P(SKI, gz=0.028))]
    return path(keys, 66)


WIND = (0, 8.5, 0)
# 이름: (자세들, 반복?, 바람, (펄럭임 횟수/초, 세기), 앞 동작, 뒤 동작)
def all_actions():
    return {
        "idle": (cycle(4.0, idle), True, (0.25, 0.9, 0), (0.5, 0.9), None, None),
        "ski": (cycle(1.2, ski), True, WIND, (2.5, 8), None, None),
        "air": (cycle(1.2, air), True, (0, 7.0, 0.8), (2.5, 11), None, None),
        "tuck": (cycle(0.8, tuck), True, (0, 12, 0), (3.75, 14), None, None),
        "turn_left": (turn(LEFT), False, WIND, (2.5, 8), "ski", None),
        "turn_right": (turn(mirror(LEFT)), False, WIND, (2.5, 8), "ski", None),
        "jump": (jump(), False, WIND, (2.5, 8), "ski", "air"),
        "trick_spin": (spin(), False, (0, 6, 0.5), (2.5, 9), "air", "air"),
        "trick_flip": (flip(), False, (0, 6, 0.5), (2.5, 9), "air", "air"),
        "land": (land(), False, WIND, (2.5, 8), "air", "ski"),
        "crash": (crash(), False, (0, 2.0, 0), (1.0, 3), "ski", None),
        "getup": (getup(), False, (0, 1.5, 0), (1.0, 3), "crash", "ski"),
    }
