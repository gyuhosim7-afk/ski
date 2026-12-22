// 스키가 긁어 올린 눈가루. 작은 눈 조각을 한 번에 그린다(그리기 호출 1번).
import * as THREE from 'three';
import { surfaceY } from './track.js';

const MAX = 220;

export class Spray {
  constructor(scene, world) {
    this.world = world;
    this.bits = [];
    this.debt = 0;
    this.pow = 0;
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#8f86c8', emissiveIntensity: 0.35 }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
    this.m = new THREE.Matrix4();
    this.v = new THREE.Vector3();
  }

  // 넘어지거나 착지할 때 한꺼번에 튄다
  burst(p, count) { this.debt += count; this.pow = Math.min(1, count / 50); }

  update(dt, p) {
    const { bits, m, v } = this;
    // 옆으로 미끄러질수록, 부스터 중일수록 많이 튄다
    const slide = Math.abs(p.slip) * Math.min(1, p.speed / 14);
    const carve = Math.min(1, Math.abs(p.turnRate) / 1.9) * Math.min(1, p.speed / 20); // 그냥 돌 때도 조금
    const rate = p.airborne || !p.moving ? 0 : slide * 230 + carve * 60 + (p.boosting ? 70 : 0);
    this.debt = Math.min(this.debt + rate * dt, 90);
    const body = p.heading + p.slip, fs = Math.sin(body), fc = Math.cos(body);
    const go = p.speed * 0.45, out = -Math.sign(Math.abs(p.slip) > 0.08 ? p.slip : p.turnRate); // 회전 바깥쪽으로 뿌린다
    while (this.debt >= 1) {
      this.debt -= 1;
      if (bits.length >= MAX) bits.shift();
      const along = Math.random() * 1.5 - 0.7, side = out * (0.15 + Math.random() * 0.2) + (slide > 0.1 ? 0 : (Math.random() - 0.5) * 0.4);
      const x = p.x + fs * along + fc * side, s = p.s + fc * along - fs * side;
      const kick = Math.max(slide, carve * 0.35, this.pow) * (2 + Math.random() * 5) * (this.pow ? Math.sign(Math.random() - 0.5) * out || 1 : 1), life = 0.35 + Math.random() * 0.4;
      bits.push({
        x, s, y: surfaceY(x, s) + 0.05,
        vx: Math.sin(p.heading) * go + fc * out * kick + (Math.random() - 0.5) * 1.5,
        vs: Math.cos(p.heading) * go - fs * out * kick + (Math.random() - 0.5) * 1.5,
        vy: 1.2 + Math.random() * (1.5 + Math.max(slide, this.pow) * 4) - p.slope * go,
        size: 0.035 + Math.random() * 0.085, life, age: 0,
      });
    }
    this.pow = 0;
    let n = 0;
    for (const b of bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      b.vy -= 9 * dt;
      b.x += b.vx * dt; b.s += b.vs * dt; b.y += b.vy * dt;
      bits[n] = b;
      const r = b.size * Math.sin(Math.PI * Math.min(1, 0.25 + 0.75 * b.age / b.life));
      this.world.toScene(b.x, b.y, b.s, v);
      this.mesh.setMatrixAt(n++, m.makeScale(r, r, r).setPosition(v));
    }
    bits.length = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
