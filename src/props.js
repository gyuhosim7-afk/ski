// 배경 소품: 트랙 조각마다 어디에 무엇을 놓을지 정하고(decorate), 종류별로 한 번에 그린다(PropField).
import * as THREE from 'three';
import { loadProp } from './models.js';
import { cabinAt, centerX, groundY, halfWidth, rampAt, rampZone } from './track.js';
import { hash2, rng } from './random.js';

const files = import.meta.glob(['../assets/models/*.glb', '!../assets/models/tree_*.glb', '!../assets/models/character.glb'], { query: '?url', import: 'default', eager: true });

export async function loadProps() {
  const entries = Object.entries(files).map(async ([path, url]) => [path.match(/([^/]+)\.glb$/)[1], await loadProp(url)]);
  return Object.fromEntries(await Promise.all(entries));
}

const heading = (s) => Math.atan(centerX(s + 0.5) - centerX(s - 0.5));

// 조각 하나(index번째, 길이 size)에 놓을 소품 목록.
//   x, s: 위치, turn: 돌린 각도, scale: 크기, clear: 이 반경 안에는 나무를 심지 않는다
//   follow: 바닥 경사를 따라 눕힌다 (세로는 그대로 세운 채)
//   obstacles: course.js가 정한 트랙 안의 장애물. 바위와 통나무는 여기서, 나무는 world.js에서 심는다
export function decorate(index, size, obstacles) {
  const out = [], R = rng(index + 5000);
  const s0 = index * size;
  const put = (kind, x, s, turn, clear, more) => out.push({ kind, x, s, turn, clear, scale: 1, sink: 0.06, follow: false, ...more });
  const inside = (s) => s >= s0 && s < s0 + size;
  if (index < 0) return out;

  // 코스 깃발: 왼쪽 빨강, 오른쪽 파랑
  for (let s = s0 + 10; s < s0 + size; s += 20) {
    const w = halfWidth(s) - 0.5, c = centerX(s);
    put('flag_red', c - w, s, -heading(s) + 0.25, 1.6);
    put('flag_blue', c + w, s, -heading(s) - 0.15, 1.6);
  }
  // 울타리: 다섯 조각 중 두 조각, 이어서 한쪽에만
  if (index % 5 === 1 || index % 5 === 2) {
    const side = hash2(Math.floor(index / 5), 51) < 0.5 ? -1 : 1;
    for (let s = s0 + 1.6; s < s0 + size; s += 3.05) {
      put('fence', centerX(s) + side * (halfWidth(s) + 0.9), s, -heading(s), 2.3, { follow: true, flip: side });
    }
  }
  // 점프대와 오두막
  for (let k = Math.floor(s0 / 240) - 1; k <= Math.floor(s0 / 240) + 1; k++) {
    const r = rampAt(k);
    if (r && inside(r.s)) put('ramp', r.x, r.s, -r.angle, 6, { follow: true, sink: 0.02 });
  }
  for (let k = Math.floor(s0 / 420) - 1; k <= Math.floor(s0 / 420) + 1; k++) {
    const c = cabinAt(k);
    if (c && inside(c.s)) put('cabin', c.x, c.s, -c.side * 0.85, 8.5, { sink: 0.15 });
  }
  // 트랙 안의 장애물
  for (const o of obstacles) {
    if (o.kind === 'log') put('log', o.x, o.s, -heading(o.s) + (hash2(index, Math.floor(o.s * 10)) - 0.5) * 0.7, 2.4, { scale: o.scale, sink: 0.12, follow: true, solid: true });
    else if (o.kind.startsWith('rock')) put(o.kind, o.x, o.s, hash2(index, Math.floor(o.s * 10)) * 6.28, 2.4, { scale: o.scale, sink: 0.12, solid: true });
  }
  // 트랙 바깥 장식: 바위와 눈덩이
  const free = (x, s) => rampZone(x, s) === 0 && !out.some((p) => Math.hypot(p.x - x, p.s - s) < 2.6);
  const scatter = (kind, s, u, more) => {
    const x = centerX(s) + u;
    if (free(x, s)) put(kind, x, s, R() * Math.PI * 2, 2.4, { scale: 0.8 + 0.45 * R(), sink: 0.12, ...more });
  };
  if (index > 0) {
    for (let i = 0; i < 3; i++) {
      const s = s0 + (i + R()) * size / 3, side = R() < 0.5 ? -1 : 1, roll = R(), depth = R();
      const u = side * (halfWidth(s) + 1.7 + depth * 2.6);
      if (roll < 0.62) scatter(roll < 0.36 ? 'rock_a' : 'rock_b', s, u);
      else if (roll < 0.80) scatter('snowball_' + 'abc'[Math.floor(R() * 3)], s, side * (halfWidth(s) + 1.0 + depth), { scale: 0.55 + 0.4 * R() });
    }
  }
  for (const p of out) p.y = groundY(p.x, p.s) - p.sink;
  return out;
}

const CAPACITY = { fence: 130, flag_red: 40, flag_blue: 40, rock_a: 90, rock_b: 80, log: 70 };

export class PropField {
  constructor(scene, models, material) {
    this.kinds = {};
    this.dirty = true;
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    for (const [name, { body, glow: light }] of Object.entries(models)) {
      const meshes = [[body, material], [light, glow]].filter(([g]) => g).map(([g, m]) => {
        const mesh = new THREE.InstancedMesh(g, m, CAPACITY[name] ?? 24);
        mesh.castShadow = mesh.receiveShadow = m === material;
        mesh.frustumCulled = false; // 트랙 전체에 흩어져 있어 늘 화면에 걸린다
        scene.add(mesh);
        return mesh;
      });
      this.kinds[name] = meshes;
    }
  }

  // 트랙 조각이 바뀌었을 때만 위치를 다시 채운다
  refresh(world) {
    if (!this.dirty) return;
    this.dirty = false;
    const m = new THREE.Matrix4(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3(), at = new THREE.Vector3();
    const count = {};
    for (const chunk of world.chunks) {
      if (chunk.index === null) continue;
      for (const p of chunk.props) {
        const [first] = this.kinds[p.kind], i = count[p.kind] ?? 0;
        if (i >= first.instanceMatrix.count) continue;
        const c = Math.cos(p.turn), s = Math.sin(p.turn);
        x.set(c, 0, -s); y.set(0, 1, 0); z.set(s, 0, c);
        if (p.follow) { // 가로축과 세로축을 실제 바닥 높이 차이만큼 기울인다
          const slope = (v) => (groundY(p.x + v.x, p.s - v.z) - groundY(p.x - v.x, p.s + v.z)) / 2;
          x.y = p.kind === 'fence' ? 0 : slope(x);
          z.y = slope(z);
        }
        if (p.flip === -1) x.negate(), z.negate(); // 가로대가 트랙 쪽을 보게 돌린다
        m.makeBasis(x, y, z).scale(at.setScalar(p.scale));
        m.setPosition(world.toScene(p.x, p.y, p.s, at));
        for (const mesh of this.kinds[p.kind]) mesh.setMatrixAt(i, m);
        count[p.kind] = i + 1;
      }
    }
    for (const [name, meshes] of Object.entries(this.kinds)) {
      for (const mesh of meshes) {
        mesh.count = count[name] ?? 0;
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
