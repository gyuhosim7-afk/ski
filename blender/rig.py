"""캐릭터 뼈대, 자세 계산(팔다리 IK), 목도리 흔들림 계산, 액션 굽기.

모든 회전은 캐릭터 기준 축을 쓴다 (X = 왼쪽, -Y = 앞, Z = 위, 단위 도):
  pitch + 앞으로 숙임   roll + 왼쪽으로 기울임   yaw + 왼쪽으로 돎
각 뼈의 움직임은 '기본 자세에서 얼마나 옮겨졌나'를 나타내는 행렬 D로 계산한다.
"""
import math

import common as c
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector

V = Vector
FPS = 30

# 이름: (부모, 시작점). character.py의 원본 좌표
JOINTS = {
    "root": (None, (0, 0, 0)),
    "hips": ("root", (0, 0.0, 0.455)),
    "spine": ("hips", (0, 0.0, 0.560)),
    "chest": ("spine", (0, 0.0, 0.720)),
    "head": ("chest", (0, 0.01, 0.990)),
    "scarf_1": ("chest", None), "scarf_2": ("scarf_1", None), "scarf_3": ("scarf_2", None),
}
for _s, _n in ((1, "L"), (-1, "R")):
    JOINTS |= {
        f"upperarm_{_n}": ("chest", (0.190 * _s, 0.0, 0.885)),
        f"forearm_{_n}": (f"upperarm_{_n}", (0.400 * _s, -0.030, 0.715)),
        f"hand_{_n}": (f"forearm_{_n}", (0.468 * _s, -0.205, 0.600)),
        f"pole_{_n}": (f"hand_{_n}", (0.468 * _s, -0.205, 0.600)),
        f"thigh_{_n}": ("hips", (0.135 * _s, 0.004, 0.455)),
        f"shin_{_n}": (f"thigh_{_n}", (0.135 * _s, -0.016, 0.318)),
        f"foot_{_n}": (f"shin_{_n}", (0.135 * _s, 0.006, 0.185)),
        f"ski_{_n}": (f"foot_{_n}", (0.135 * _s, 0.0, 0.030)),
    }
TAILS = {"root": (0, 0.2, 0), "head": (0, 0, 0.5), "hand": (0, -0.08, 0), "pole": (0, 0.05, -0.5), "foot": (0, -0.1, -0.08), "ski": (0, -0.5, 0),
         "hips": (0, 0, 0.1), "spine": (0, 0, 0.15), "chest": (0, 0, 0.25), "upperarm": (0.1, 0, -0.1), "forearm": (0, -0.1, -0.1), "thigh": (0, 0, -0.1), "shin": (0, 0, -0.1)}


def rot(pitch=0.0, roll=0.0, yaw=0.0):
    r = math.radians
    return Matrix.Rotation(r(yaw), 4, "Z") @ Matrix.Rotation(r(pitch), 4, "X") @ Matrix.Rotation(r(roll), 4, "Y")


def about(point, m):
    return Matrix.Translation(point) @ m @ Matrix.Translation(-point)


def hinge(d, bend):
    """d 방향으로 뻗고 bend 쪽으로 굽는 관절의 방향틀"""
    z = d.normalized()
    x = z.cross(bend).normalized()
    return Matrix((x, z.cross(x), z)).transposed()


def two_bone(p, t, l1, l2, hint):
    """p에서 t까지 두 마디로 잇는다. 닿지 않으면 만화처럼 조금 늘어난다"""
    d = t - p
    ln = max(d.length, 1e-4)
    s = max(1.0, ln / ((l1 + l2) * 0.998))
    l1, l2 = l1 * s, l2 * s
    d = d / ln
    h = (hint - d * hint.dot(d)).normalized()
    ca = max(-1, min(1, (l1 * l1 + ln * ln - l2 * l2) / (2 * l1 * ln)))
    return p + d * l1 * ca + h * l1 * math.sqrt(1 - ca * ca), h, s


class Rig:
    def __init__(self, objs, fit, scarf_line):
        self.names = list(JOINTS)
        self.fit = fit
        pts = [fit @ p for p in c.curve_points(scarf_line, 3)]
        self.scarf = pts
        self.J = {n: (fit @ V(p) if p is not None else pts[int(n[-1]) - 1]) for n, (_, p) in JOINTS.items()}
        self.pole0 = (fit @ V((0.545, 0.045, 0.0)) - fit @ V((0.456, -0.227, 0.705))).normalized()  # 왼쪽 폴 방향
        self._armature(objs)
        self._skin(objs)

    # ── 뼈대 만들기 ──
    def _armature(self, objs):
        arm = bpy.data.armatures.new("Rig")
        self.obj = bpy.data.objects.new("Hero", arm)
        bpy.context.scene.collection.objects.link(self.obj)
        bpy.context.view_layer.objects.active = self.obj
        bpy.ops.object.mode_set(mode="EDIT")
        for n, (parent, _) in JOINTS.items():
            b = arm.edit_bones.new(n)
            b.head = self.J[n]
            b.tail = self.scarf[int(n[-1])] if n.startswith("scarf") else self.J[n] + V(TAILS[n.split("_")[0]])
            if parent:
                b.parent = arm.edit_bones[parent]
        bpy.ops.object.mode_set(mode="OBJECT")
        self.rest = {n: arm.bones[n].matrix_local.copy() for n in self.names}
        for pb in self.obj.pose.bones:
            pb.rotation_mode = "QUATERNION"
        for o in objs:
            o.parent = self.obj
            o.modifiers.new("Rig", "ARMATURE").object = self.obj

    def _skin(self, objs):
        """확인용: 몸 꼭짓점과 뼈 가중치를 배열로 갖고 있는다"""
        self.parts = {}
        for o in objs:
            idx = {g.index: self.names.index(g.name) for g in o.vertex_groups}
            co = np.array([(*v.co, 1.0) for v in o.data.vertices])
            w = np.zeros((len(co), len(self.names)))
            for v in o.data.vertices:
                for g in v.groups:
                    w[v.index, idx[g.group]] += g.weight
            assert np.allclose(w.sum(1), 1, atol=1e-4), (o.name, w.sum(1).min(), w.sum(1).max())
            if o.name == "Body":
                keep = w[:, [self.names.index(f"scarf_{i}") for i in (1, 2, 3)]].sum(1) == 0
                co, w = co[keep], w[keep]
            self.parts[o.name] = (co, w)

    def skin(self, part, D):
        co, w = self.parts[part]
        m = np.array([D.get(n, D["chest"]) for n in self.names])
        return np.einsum("vb,bij,vj->vi", w, m, co)[:, :3]

    # ── 자세 하나 계산 ──
    def solve(self, p):
        J, D = self.J, {}
        self.stretch = {}
        D["root"] = Matrix.Translation((p["x"], p["y"], p["z"])) @ about(V((0, 0, p["pz"])), rot(p["rp"], p["rr"], p["rw"]))
        D["hips"] = D["root"] @ Matrix.Translation((p["hx"], p["hy"], p["hz"])) @ about(J["hips"], rot(p["hp"], p["hr"], p["hw"]))
        half = rot(p["sp"] / 2, p["sr"] / 2, p["sw"] / 2)
        D["spine"] = D["hips"] @ about(J["spine"], half)
        D["chest"] = D["spine"] @ about(J["chest"], half)
        D["head"] = D["chest"] @ Matrix.Translation((0, -p["nf"], 0)) @ about(J["head"], rot(p["np"], p["nr"], p["nw"]))
        for s, n in ((1, "L"), (-1, "R")):
            out = lambda v: V((v[0] * s, v[1], v[2]))
            # 다리: 스키 바닥을 기준으로 발을 놓고, 골반까지 IK로 잇는다
            q = p["q" + n]
            base = V((J["foot_" + n].x, 0, 0))
            D["foot_" + n] = D["root"] @ Matrix.Translation(out(p["f" + n])) @ about(base, rot(q[0], q[1] * s, q[2] * s))
            D["ski_" + n] = D["foot_" + n]
            fwd = lambda b: D[b].to_3x3() @ V((0, -1, 0))
            knee = fwd("foot_" + n) + fwd("hips") * 1.5 + D["hips"].to_3x3() @ V((0.35 * s, 0, 0))
            self._limb(D, "hips", ("thigh_" + n, "shin_" + n, "foot_" + n), D["foot_" + n] @ J["foot_" + n], knee)
            # 팔: 손 위치는 가슴 기준(a) 또는 바닥 기준(A)
            h = J["hand_" + n]
            t = (D["chest"] @ (h + out(p["a" + n]))).lerp(D["root"] @ out(p["A" + n]), p["aw" + n][0])
            elbow = D["chest"].to_3x3() @ out(p["e" + n])
            self._limb(D, "chest", ("upperarm_" + n, "forearm_" + n, "hand_" + n), t, elbow)
            turn = out(self.pole0).rotation_difference(out(p["d" + n]).normalized()).to_matrix().to_4x4()
            r = D["root"].to_3x3().to_4x4() @ turn
            D["hand_" + n] = Matrix.Translation(t) @ r @ Matrix.Translation(-h)
            D["pole_" + n] = D["hand_" + n]
        if p["gw"] > 0:  # 몸에서 가장 낮은 곳을 눈 표면 높이에 맞춘다 (구를 때)
            low = self.skin("Body", D)[:, 2].min()
            up = Matrix.Translation((0, 0, (p["gz"] - low) * p["gw"]))
            D = {k: up @ m for k, m in D.items()}
        return D

    def _limb(self, D, base, names, target, hint):
        a, b, e = (self.J[n] for n in names)
        start = D[base] @ a
        mid, bend, s = two_bone(start, target, (b - a).length, (e - b).length, hint)
        self.stretch[names[0]] = s
        d0 = (e - a).normalized()
        bend0 = ((b - a) - d0 * (b - a).dot(d0)).normalized()
        for n, p0, q0, p1, q1 in ((names[0], a, b, start, mid), (names[1], b, e, mid, target)):
            r = hinge(q1 - p1, bend) @ hinge(q0 - p0, bend0).transposed()
            D[n] = Matrix.Translation(p1) @ r.to_4x4() @ Matrix.Translation(-p0)

    # ── 목도리: 마디 3개짜리 줄을 바람과 중력으로 흔든다 ──
    BALLS = [("head", (0, 0.0, 1.26), 0.36), ("chest", (0, 0.29, 0.80), 0.205), ("chest", (0.09, 0.29, 0.66), 0.19), ("chest", (-0.09, 0.29, 0.66), 0.19)]

    def blow(self, frames, loop, wind, flutter, gravity=6.0, start=None, end=None, hold=None):
        """frames의 각 자세에 대해 목도리 마디 위치를 가슴 기준 좌표로 돌려준다"""
        n = len(frames)
        ln = [(self.scarf[i + 1] - self.scarf[i]).length for i in range(3)]
        inv = [f["chest"].inverted() for f in frames]
        pos = [frames[0]["chest"] @ p for p in self.scarf]
        vel = [V((0, 0, 0)) for _ in pos]
        sub, dt = 8, 1 / FPS / 8
        period = n - 1
        warm = period * max(3, math.ceil(90 / period)) if loop else 60
        out = [None] * n
        for step in range(-warm, n):
            i = step % period if loop else max(0, step)
            now = frames[i]
            before = frames[(i - 1) % period if loop else max(0, i - 1)]
            for k in range(sub):
                mix = (k + 1) / sub
                m = lambda b: (lambda q: before[b] @ q * (1 - mix) + now[b] @ q * mix)
                old = [p.copy() for p in pos]
                pos[0] = m("chest")(self.scarf[0])
                time = (step - 1 + mix) / FPS
                for j in (1, 2, 3):
                    ph = math.tau * flutter[0] * time - j * 1.25
                    push = V((math.sin(ph) * flutter[1], 0, math.sin(ph * 1.0 + 1.1) * flutter[1] * 0.6)) * (0.35 + 0.35 * j)
                    acc = push + V((0, 0, -gravity)) + (V(wind) - vel[j]) * 6.0
                    vel[j] += acc * dt
                    pos[j] += vel[j] * dt
                for _ in range(4):
                    for b, ctr, r in self.BALLS:
                        o = m(b)(self.fit @ V(ctr))
                        for j in (1, 2, 3):
                            d = pos[j] - o
                            if d.length < r:
                                pos[j] = o + d.normalized() * r
                    # 첫 마디는 목 뒤에서 너무 꺾이지 않게
                    d0 = (m("chest")(self.scarf[1]) - pos[0]).normalized()
                    lead = d0
                    for j in (1, 2, 3):
                        d = (pos[j] - pos[j - 1]).normalized()
                        cos = max(-1, min(1, d.dot(lead)))
                        limit = math.radians((62, 60, 60)[j - 1])
                        if math.acos(cos) > limit:
                            side = (d - lead * cos)
                            side = side.normalized() if side.length > 1e-5 else V((1, 0, 0))
                            d = lead * math.cos(limit) + side * math.sin(limit)
                        pos[j] = pos[j - 1] + d * ln[j - 1]
                        if pos[j].z < 0.03 and pos[j - 1].z > 0.0:
                            pos[j].z = 0.03
                        lead = d
                for j in range(4):
                    vel[j] = (pos[j] - old[j]) / dt
                    if vel[j].length > 10:
                        vel[j] = vel[j].normalized() * 10
            if step >= 0:
                out[step] = [inv[i] @ p for p in pos]
        for _ in range(0 if loop else 2):  # 한 번짜리는 급하게 튀는 순간을 앞뒤 프레임과 섞어 누그러뜨린다
            soft = [[a.lerp(b, 0.5).lerp(m, 0.5) for a, m, b in zip(out[max(i - 1, 0)], out[i], out[min(i + 1, n - 1)])] for i in range(n)]
            for pts in soft:
                for j in (1, 2, 3):
                    pts[j] = pts[j - 1] + (pts[j] - pts[j - 1]).normalized() * ln[j - 1]
            out = soft
        # 이음매: 반복 동작은 처음과 끝을, 한 번짜리는 앞뒤 동작과 맞춘다
        def pull(i, goal, w):
            pts = [out[i][j].lerp(goal[j], w) for j in range(4)]
            for j in (1, 2, 3):
                pts[j] = pts[j - 1] + (pts[j] - pts[j - 1]).normalized() * ln[j - 1]
            out[i] = pts
        smooth = lambda x: x * x * (3 - 2 * x)
        if loop:
            end = out[0]
        if hold:
            end = out[hold]
        k = min(8, n // 3)
        for i in range(k + 1):
            if start:
                pull(i, start, smooth(1 - i / k))
            if end:
                pull(n - 1 - i, end, smooth(1 - i / k))
        return out

    def add_scarf(self, D, nodes):
        r = Matrix.Identity(3)
        for i in (1, 2, 3):
            p0, d0 = self.scarf[i - 1], (self.scarf[i] - self.scarf[i - 1]).normalized()
            d = (nodes[i] - nodes[i - 1]).normalized()
            r = (r @ d0).rotation_difference(d).to_matrix() @ r
            D[f"scarf_{i}"] = D["chest"] @ Matrix.Translation(nodes[i - 1]) @ r.to_4x4() @ Matrix.Translation(-p0)

    # ── 블렌더 액션으로 굽기 ──
    def bake(self, name, frames):
        action = bpy.data.actions.new(name)
        slot = action.slots.new("OBJECT", "Hero")
        bag = action.layers.new("base").strips.new(type="KEYFRAME").channelbag(slot, ensure=True)
        n = len(frames)
        for b in self.names:
            parent = JOINTS[b][0]
            rest = self.rest[b]
            loc, quat, last = np.zeros((n, 3)), np.zeros((n, 4)), None
            for i, D in enumerate(frames):
                local = rest.inverted() @ (D[parent].inverted() if parent else Matrix()) @ D[b] @ rest
                q = local.to_quaternion()
                if last is not None and q.dot(last) < 0:
                    q.negate()
                last = q
                loc[i], quat[i] = local.to_translation(), q
            loc[np.abs(loc) < 1e-6] = 0
            for path, data in (("location", loc), ("rotation_quaternion", quat)):
                for k in range(data.shape[1]):
                    fc = bag.fcurves.new(f'pose.bones["{b}"].{path}', index=k)
                    fc.keyframe_points.add(n)
                    co = np.empty(n * 2)
                    co[0::2], co[1::2] = np.arange(n), data[:, k]
                    fc.keyframe_points.foreach_set("co", co)
                    fc.keyframe_points.foreach_set("interpolation", np.ones(n, dtype=np.int32))
                    fc.update()
        ad = self.obj.animation_data_create()
        track = ad.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, 0, action)
        strip.action_slot = slot
        track.mute = True
        return action
