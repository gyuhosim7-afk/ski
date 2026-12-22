// 끝없는 트랙: 40m짜리 눈밭 조각을 앞에 깔고, 지나간 조각은 앞으로 옮겨 다시 쓴다.
import * as THREE from 'three';
import { baseY, centerX, groundY, halfWidth } from './track.js';
import { decorate, PropField } from './props.js';
import { makeLane, obstaclesIn } from './course.js';
import { noise2, rng } from './random.js';

export const CHUNK = 40;
const AHEAD = 10, BEHIND = 3;       // 앞뒤로 유지할 조각 수
const LOD_AT = 2;                   // 이만큼 앞의 조각부터 저폴리 나무
const ROWS = 32;
const TREE_R = { small: 0.75, tall: 0.55, old: 0.6 };
const KINDS = ['tall', 'small', 'old'];
const CAPACITY = { tall: 130, small: 70, old: 24 };

// 트랙 안은 촘촘하고 숲으로 갈수록 성긴 가로 격자
const COLS = (() => {
  const half = [0];
  for (let u = 0, step = 1.2; u < 165;) {
    if (u > 17) step *= 1.24;
    half.push((u += step));
  }
  return [...half.slice(1).reverse().map((v) => -v), ...half];
})();

// 눈밭은 1.2m 격자라서 실제 그려진 면은 groundY와 몇 cm 어긋난다. 그 차이(그려진 높이 - groundY)
export function groundError(x, s) {
  const dz = CHUNK / ROWS, r = Math.floor(s / dz), t = s / dz - r;
  const c0 = centerX(r * dz), c1 = centerX((r + 1) * dz), u = x - c0 - (c1 - c0) * t;
  let i = 0;
  while (i < COLS.length - 2 && COLS[i + 1] < u) i++;
  const f = (u - COLS[i]) / (COLS[i + 1] - COLS[i]);
  const h = (c, k) => groundY((k ? c1 : c0) + COLS[i + c], (r + k) * dz);
  const b = h(1, 0), d = h(0, 1); // 사각형을 나누는 대각선의 양 끝
  const y = f + t < 1 ? (1 - f - t) * h(0, 0) + f * b + t * d : (f + t - 1) * h(1, 1) + (1 - t) * b + (1 - f) * d;
  return y - groundY(x, s);
}

function snowMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: '#f7f5ff', vertexColors: true });
  // 가까운 눈에만 살짝 반짝임
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal;')
      .replace('#include <opaque_fragment>', /* glsl */ `
        vec2 gp = vLocal.xz * 9.; vec2 gi = floor(gp);
        float gh = fract(sin(dot(gi, vec2(127.1, 311.7))) * 43758.5453);
        float glint = step(.985, gh) * smoothstep(.32, .05, length(fract(gp) - .5));
        outgoingLight += glint * .35 * smoothstep(22., 5., length(vViewPosition));
        #include <opaque_fragment>`);
  };
  return mat;
}

// 소품이 막는 자리를 원으로 나타낸다 (통나무는 원 여러 개)
function propSolids(p) {
  if (!p.solid) return [];
  const one = (r, h, dx = 0, ds = 0) => ({ x: p.x + dx, s: p.s + ds, r: r * p.scale, top: p.y + h * p.scale, kind: p.kind });
  if (p.kind === 'rock_a') return [one(0.95, 1.2)];
  if (p.kind === 'rock_b') return [one(0.95, 1.6)];
  const c = Math.cos(p.turn) * p.scale, n = Math.sin(p.turn) * p.scale;
  return [-1.4, -0.7, 0, 0.7, 1.4].map((t) => one(0.42, 0.75, c * t, n * t));
}

class Chunk {
  constructor(world) {
    this.world = world;
    this.index = null;
    this.group = new THREE.Group();
    const nc = COLS.length, nv = nc * (ROWS + 1);
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) {
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    }
    const idx = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < nc - 1; c++) {
        const a = r * nc + c, b = a + 1, d = a + nc, e = d + 1;
        // 대각선 방향을 번갈아서 결이 한쪽으로 쏠리지 않게
        if ((r + c) & 1) idx.push(a, b, d, b, e, d);
        else idx.push(a, b, e, a, e, d);
      }
    }
    g.setIndex(idx);
    this.ground = new THREE.Mesh(g, world.snowMat);
    this.ground.receiveShadow = true;
    this.group.add(this.ground);
    this.trees = {};
    this.shade = {};
    for (const k of KINDS) {
      const m = new THREE.InstancedMesh(world.models[k].high, world.treeMat, CAPACITY[k]);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.receiveShadow = true;
      this.trees[k] = m;
      // 그림자는 저폴리 나무로만 드리운다. 화면에는 거의 같아 보이고 그릴 양은 크게 준다
      const shade = new THREE.InstancedMesh(world.models[k].low, world.shadeMat, CAPACITY[k]);
      shade.instanceMatrix = m.instanceMatrix;
      shade.castShadow = true;
      this.shade[k] = shade;
      this.group.add(m, shade);
    }
  }

  // 한 프레임에 몰리지 않게 두 번에 나눠 만든다: 눈밭 먼저, 다음 프레임에 나무와 소품
  build(index) {
    this.index = index;
    this.ready = false;
    this.props = this.solids = [];
    for (const k of KINDS) { this.trees[k].count = 0; this.trees[k].visible = false; this.shade[k].visible = false; }
    this.buildGround();
  }

  fill() {
    this.ready = true;
    this.obstacles = obstaclesIn(this.index, CHUNK, this.world.course);
    this.props = decorate(this.index, CHUNK, this.obstacles);
    this.plantTrees();
    this.world.props.dirty = true;
  }

  buildGround() {
    const s0 = this.index * CHUNK, nc = COLS.length, dz = CHUNK / ROWS;
    const { position, normal, color } = this.ground.geometry.attributes;
    // 이웃 조각과 법선이 이어지도록 앞뒤로 한 줄씩 더 계산한다
    const X = [], Y = [];
    for (let r = -1; r <= ROWS + 1; r++) {
      const s = s0 + r * dz, cx = centerX(s);
      for (const u of COLS) { X.push(cx + u); Y.push(groundY(cx + u, s)); }
    }
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (let r = 0; r <= ROWS; r++) {
      const s = s0 + r * dz, w = halfWidth(s);
      for (let c = 0; c < nc; c++) {
        const i = r * nc + c, j = i + nc;
        const l = c ? j - 1 : j, m = c < nc - 1 ? j + 1 : j;
        position.setXYZ(i, X[j], Y[j], -r * dz);
        e1.set(X[m] - X[l], Y[m] - Y[l], 0);
        e2.set(X[j + nc] - X[j - nc], Y[j + nc] - Y[j - nc], -2 * dz);
        e1.cross(e2).normalize();
        normal.setXYZ(i, e1.x, e1.y, e1.z);
        // 숲 쪽 눈은 아주 살짝 푸르게 해서 트랙이 눈에 들어오게
        const f = THREE.MathUtils.smoothstep(Math.abs(COLS[c]) - w, -1, 5);
        color.setXYZ(i, 1 - 0.10 * f, 1 - 0.09 * f, 1 - 0.01 * f);
      }
    }
    position.needsUpdate = normal.needsUpdate = color.needsUpdate = true;
    this.ground.geometry.computeBoundingSphere();
  }

  plantTrees() {
    const s0 = this.index * CHUNK, R = rng(this.index + 1000);
    for (const k of KINDS) this.trees[k].count = 0;
    this.solids = this.props.flatMap(propSolids);

    // 가장자리 숲: 트랙에서 멀어질수록 간격이 넓어진다
    for (const side of [-1, 1]) {
      for (let d = 2.6, gap = 4.1; d < 80; d += gap, gap *= 1.13) {
        const n = Math.round(CHUNK / gap);
        for (let i = 0; i < n; i++) {
          const s = s0 + ((i + 0.5 + (R() - 0.5) * 0.8) / n) * CHUNK;
          const dd = d + (R() - 0.3) * gap * 0.7;
          const x = centerX(s) + side * (halfWidth(s) + dd);
          const roll = R(), big = R();
          if (noise2(x / 15, s / 15) < -0.55) continue; // 군데군데 빈터
          const kind = d < 8 ? (roll < 0.42 ? 'small' : roll < 0.52 ? 'old' : 'tall')
            : roll < 0.16 ? 'small' : roll < 0.19 ? 'old' : 'tall';
          this.plant(kind, x, s, 0.78 + 0.5 * big, R, this.blocked(x, s));
        }
      }
    }
    // 트랙 안의 나무
    for (const o of this.obstacles) if (TREE_R[o.kind]) this.plant(o.kind, o.x, o.s, o.scale, R, false, true);
  }

  // 소품이 놓인 자리에는 나무를 심지 않는다
  blocked(x, s) {
    return this.props.some((p) => Math.hypot(p.x - x, p.s - s) < p.clear
      || (p.kind === 'cabin' && Math.hypot((p.x + centerX(p.s)) / 2 - x, p.s - 9 - s) < 9)); // 오두막은 내려오며 보이게 앞을 틔운다
  }

  plant(kind, x, s, size, R, skip, solid) {
    const mesh = this.trees[kind], i = mesh.count;
    if (skip || i >= CAPACITY[kind]) { R(); R(); return; } // 난수 순서를 지켜 다른 나무 자리가 바뀌지 않게
    const { m, p, q, v, c, up } = this.world.tmp;
    p.set(x, groundY(x, s) - 0.1, -(s - this.index * CHUNK));
    q.setFromAxisAngle(up, R() * Math.PI * 2);
    v.set(size, size * (0.92 + 0.2 * R()), size);
    mesh.setMatrixAt(i, m.compose(p, q, v));
    const t = 0.88 + 0.12 * R();
    mesh.setColorAt(i, c.setRGB(t, t, t + (1 - t) * 0.4));
    if (solid) this.solids.push({ x, s, r: TREE_R[kind] * size, top: groundY(x, s) + 2.2 * size, kind: 'tree' });
    mesh.count = i + 1;
  }

  finish(lod) {
    for (const k of KINDS) {
      const m = this.trees[k];
      m.geometry = this.world.models[k][lod ? 'low' : 'high'];
      m.visible = m.count > 0;
      m.castShadow = lod;
      const shade = this.shade[k];
      shade.count = m.count;
      shade.visible = m.visible && !lod;
      if (!m.visible) continue;
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      shade.boundingSphere = m.boundingSphere;
    }
    this.lod = lod;
  }
}

export class World {
  // models: { tall: {high, low}, small: ..., old: ... }, props: { rock_a: {body, glow}, ... }
  constructor(scene, models, props) {
    this.scene = scene;
    this.models = models;
    this.snowMat = snowMaterial();
    this.treeMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.shadeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); // 화면에는 안 보이고 그림자만
    this.setCourse(0);
    this.tmp = {
      m: new THREE.Matrix4(), p: new THREE.Vector3(), q: new THREE.Quaternion(),
      v: new THREE.Vector3(), c: new THREE.Color(), up: new THREE.Vector3(0, 1, 0),
    };
    this.origin = 0; // 화면 좌표의 z=0, y=0에 해당하는 거리 s
    this.originY = 0;
    this.props = new PropField(scene, props, this.treeMat);
    this.chunks = [];
    this.near = [];
    for (let i = 0; i < AHEAD + BEHIND + 1; i++) {
      const c = new Chunk(this);
      this.chunks.push(c);
      scene.add(c.group);
    }
  }

  // 판마다 장애물을 새로 섞는다. lane을 주면 그 길을 비운다
  setCourse(seed, lane = makeLane(seed)) {
    this.course = { seed, lane };
    for (const c of this.chunks ?? []) c.index = null;
  }

  // s 근처의 막는 것들
  obstacles(s) {
    const near = this.near;
    near.length = 0;
    for (const c of this.chunks) {
      if (c.index === null || (c.index + 1) * CHUNK < s - 5 || c.index * CHUNK > s + 8) continue;
      for (const o of c.solids) if (o.s > s - 5 && o.s < s + 8) near.push(o);
    }
    return near;
  }

  // 실제 위치(x, y, s) -> 화면 좌표. 아주 멀리 가도 숫자가 커지지 않아 떨림이 없다.
  toScene(x, y, s, out) { return out.set(x, y - this.originY, -(s - this.origin)); }

  update(s, budget = 1) {
    const cur = Math.floor(s / CHUNK);
    const first = cur - BEHIND, last = cur + AHEAD;
    const have = new Set(this.chunks.map((c) => c.index));
    const free = this.chunks.filter((c) => c.index === null || c.index < first || c.index > last);
    for (const c of this.chunks) {
      if (budget <= 0) break;
      if (c.index === null || c.ready || free.includes(c)) continue;
      c.fill();
      c.finish(c.index - cur >= LOD_AT);
      budget--;
    }
    for (let i = first; i <= last && budget > 0 && free.length; i++) {
      if (have.has(i)) continue;
      const c = free.pop();
      c.build(i);
      if (budget === Infinity) { c.fill(); c.finish(i - cur >= LOD_AT); }
      budget--;
    }
    const o = Math.floor(s / 400) * 400;
    if (o !== this.origin) { this.origin = o; this.originY = baseY(o); this.props.dirty = true; }
    for (const c of this.chunks) {
      c.group.visible = c.index !== null;
      if (c.index === null) continue;
      c.group.position.set(0, -this.originY, -(c.index * CHUNK - this.origin));
      const lod = c.index - cur >= LOD_AT;
      if (c.ready && lod !== c.lod) c.finish(lod);
    }
    this.props.refresh(this);
  }
}
