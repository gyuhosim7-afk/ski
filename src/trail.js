// 스키 자국: 두 줄로 눈에 남는 얇은 띠. 오래된 칸부터 다시 쓴다(그리기 호출 1번).
import * as THREE from 'three';
import { onRamp, surfaceY } from './track.js';
import { groundError } from './world.js';

const MAX = 240, STEP = 0.45;

export class Trail {
  constructor(scene, world) {
    this.world = world;
    const g = this.g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(MAX * 8 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    const up = new Float32Array(MAX * 8 * 3), idx = [];
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    for (let i = 0; i < MAX * 2; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#d6cdf3', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.reset();
  }

  reset() {
    this.pos.array.fill(0);
    this.pos.needsUpdate = true;
    this.next = 0;
    this.last = null;
  }

  // 지금 두 스키의 왼쪽, 오른쪽 가장자리 네 점
  edge(p) {
    const body = p.heading + p.slip, sin = Math.sin(body), cos = Math.cos(body);
    const wide = 0.055 + Math.abs(Math.sin(p.slip)) * 0.3; // 옆으로 미끄러지면 넓게 긁힌다
    const travel = [Math.cos(p.heading), -Math.sin(p.heading)];
    return [-0.17, 0.17].flatMap((side) => [-wide, wide].flatMap((w) => {
      const x = p.x + cos * side + travel[0] * w - sin * 0.35, s = p.s - sin * side + travel[1] * w - cos * 0.35;
      return [x, surfaceY(x, s) + (onRamp(x, s) ? 0 : groundError(x, s)) + 0.018, -s];
    }));
  }

  update(p) {
    const { world, mesh, pos } = this;
    mesh.position.set(0, -world.originY, world.origin);
    if (p.airborne || !p.moving || p.state === 'getup') { this.last = null; return; }
    if (this.last && Math.hypot(p.x - this.at[0], p.s - this.at[1]) < STEP) return;
    const now = this.edge(p);
    if (this.last) {
      const a = pos.array, base = this.next * 24;
      for (let ski = 0; ski < 2; ski++) {
        a.set(this.last.slice(ski * 6, ski * 6 + 6), base + ski * 12);
        a.set(now.slice(ski * 6, ski * 6 + 6), base + ski * 12 + 6);
      }
      pos.addUpdateRange(base, 24);
      pos.needsUpdate = true;
      this.next = (this.next + 1) % MAX;
    }
    this.last = now;
    this.at = [p.x, p.s];
  }
}
