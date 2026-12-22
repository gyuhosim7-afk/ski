// 눈사태의 모습: 구르는 눈덩이들과 피어오르는 눈구름. 위치는 avalanche.js가 정한다.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { centerX, groundY } from './track.js';
import { rng } from './random.js';

const BALLS = 26, PUFFS = 120, WIDE = 17;

// 가장자리는 가운데보다 앞서 내려와서, 바짝 쫓기면 화면 양옆으로 먼저 보인다
// 가까울수록(reach) 더 길게 뻗는다
const lead = (u, reach) => reach * Math.min(1, (Math.abs(u) / 13) ** 3) - 1;

export class Slide {
  constructor(scene, world, props, material) {
    this.world = world;
    const R = this.R = rng(99);
    this.group = new THREE.Group();
    scene.add(this.group);
    this.balls = ['a', 'b', 'c'].map((k) => {
      const g = props['snowball_' + k].body.clone();
      g.computeBoundingBox();
      const h = (g.boundingBox.max.y + g.boundingBox.min.y) / 2;
      g.translate(0, -h, 0); // 가운데를 중심으로 굴린다
      const mesh = new THREE.InstancedMesh(g, material, BALLS);
      const items = Array.from({ length: BALLS }, () => ({ u: (R() * 2 - 1) * WIDE, back: R() * 13, size: 0.8 + R() * 1.7, hop: R() * 6, spin: R() * 6, rate: 0.8 + R() * 0.5, h }));
      return { mesh, items };
    });
    let puff = new THREE.IcosahedronGeometry(1, 2);
    puff.deleteAttribute('normal');
    puff.deleteAttribute('uv');
    puff = mergeVertices(puff); // 꼭짓점을 이어 구름처럼 둥글게
    const p = puff.attributes.position;
    for (let i = 0; i < p.count; i++) { // 살짝 울퉁불퉁한 구름 덩어리
      const k = 1 + 0.16 * Math.sin(p.getX(i) * 4.1 + p.getY(i) * 5.3) * Math.cos(p.getZ(i) * 4.6);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    puff.computeVertexNormals();
    this.cloud = new THREE.InstancedMesh(puff, new THREE.MeshLambertMaterial({ color: '#e9e3fb', emissive: '#b9aeec', emissiveIntensity: 0.3 }), PUFFS);
    this.puffs = Array.from({ length: PUFFS }, () => this.spawn({}, R()));
    for (const m of [this.cloud, ...this.balls.map((b) => b.mesh)]) { m.frustumCulled = false; this.group.add(m); }
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.v = new THREE.Vector3(); this.k = new THREE.Vector3();
    this.axis = new THREE.Vector3(1, 0, 0.25).normalize();
  }

  spawn(o, age = 0) {
    const R = this.R;
    o.u = (R() * 2 - 1) * (WIDE + 5);
    o.off = -1 - R() * 11;      // 앞면에서 뒤로 떨어진 거리
    o.life = 1.0 + R() * 1.3;
    o.age = age * o.life;
    o.size = 1.3 + R() * 2.4;
    o.up = 1.5 + R() * 5;
    o.turn = R() * 6;
    return o;
  }

  // visible이 아니면(멀어서 카메라에 안 잡히면) 계산도 그리기도 건너뛴다
  update(dt, a, camera, visible, chasing) {
    this.group.visible = visible;
    if (!visible) return;
    const { m, q, v, k, axis, world } = this;
    const reach = 10 + (chasing ? 17 * THREE.MathUtils.clamp(1 - a.gap / 26, 0, 1) : 0);
    for (const { mesh, items } of this.balls) {
      items.forEach((b, i) => {
        b.spin += a.speed * dt / (b.size * b.h) * b.rate;
        b.hop += dt * (5 + b.rate * 3);
        const s = a.s - b.back + lead(b.u, reach), x = centerX(s) + b.u;
        const y = groundY(x, s) + b.h * b.size * 0.85 + Math.abs(Math.sin(b.hop)) * 0.9 * Math.min(1, 0.15 + a.speed / 12);
        q.setFromAxisAngle(axis, -b.spin);
        mesh.setMatrixAt(i, m.compose(world.toScene(x, y, s, v), q, k.setScalar(b.size)));
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    const lively = 0.35 + Math.min(1, a.speed / 14) * 0.65;
    this.puffs.forEach((b, i) => {
      b.age += dt * lively;
      if (b.age >= b.life) this.spawn(b);
      const t = b.age / b.life, s = a.s + b.off + lead(b.u, reach) - t * 3, x = centerX(s) + b.u;
      const y = groundY(x, s) + 0.5 + b.up * t;
      world.toScene(x, y, s, v);
      const near = THREE.MathUtils.clamp((v.distanceTo(camera.position) - 3) / 4, 0, 1); // 카메라를 통째로 가리지는 않게
      const r = b.size * (0.45 + 1.1 * t) * Math.min(1, (1 - t) * 3.2) * near;
      q.setFromAxisAngle(axis, b.turn + t);
      this.cloud.setMatrixAt(i, m.compose(v, q, k.setScalar(Math.max(r, 1e-4))));
    });
    this.cloud.instanceMatrix.needsUpdate = true;
  }
}
