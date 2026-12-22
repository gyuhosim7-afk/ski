// 물리 상태(Player)를 보고 주인공의 위치와 동작을 정하고, 카메라가 뒤에서 따라가게 한다.
import * as THREE from 'three';
import { centerX, surfaceY } from './track.js';
import { CRASH_TIME, GETUP_TIME } from './player.js';
import { groundError } from './world.js';

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const { clamp } = THREE.MathUtils;

export class Rider {
  constructor(scene, hero, world) {
    this.hero = hero;
    this.world = world;
    this.root = hero.root;
    this.root.rotation.order = 'YXZ';
    scene.add(this.root);
    hero.play('idle');
    this.settled = false;
    this.pitch = this.roll = this.lean = this.lift = 0;
  }

  reset() {
    this.settled = false;
    this.pitch = this.roll = this.lean = this.lift = 0;
    this.squash = 0; // 날이 눈을 무는 순간 몸이 눌렸다 펴진다 0~1
  }

  // 지금 보여 줄 동작: [이름, 재생 방법]
  chooseAction(p, input) {
    const { hero } = this;
    if (!p.moving) return ['idle'];
    if (p.state === 'crash') return ['crash', { time: CRASH_TIME }];
    if (p.state === 'getup') return ['getup', { time: GETUP_TIME }];
    if (p.state === 'buried') return ['crash', { time: 1.1 }];
    if (p.trick) return ['trick_' + p.trick.name, { time: p.trick.time, reverse: p.trick.dir > 0 && p.trick.name === 'spin' }];
    if (p.airborne) {
      if (p.jumped && p.airTime < 0.28) return ['jump', { time: 0.3 }];
      return [p.airTime > 0.06 || hero.name === 'air' ? 'air' : hero.name];
    }
    if (p.landed > 0) {
      const big = p.landed > 0.3;
      p.landed = 0;
      if (big) return ['land'];
    }
    // 착지 동작은 끝까지. 다만 바로 방향을 틀면 중간에 넘어간다
    if (hero.name === 'land' && !hero.done && (hero.time < 0.35 || (!input.turn && !input.tuck))) return ['land'];
    if (input.tuck && !p.drifting) return ['tuck'];
    if (p.drifting && Math.abs(p.slip) > 0.2) return [p.slip < 0 ? 'turn_left' : 'turn_right'];
    if (input.turn) return [input.turn < 0 ? 'turn_left' : 'turn_right'];
    return ['ski'];
  }

  update(dt, p, input) {
    if (!this.settled) { this.settled = true; for (let i = 0; i < 40; i++) this.update(0.05, p, input); } // 처음부터 경사에 맞춰 서 있게
    const [action, how] = this.chooseAction(p, input);
    // 같은 묘기를 연달아 하면 처음부터 다시 재생한다
    if (action !== this.hero.name || (p.trick && p.trick !== this.trick)) this.hero.play(action, undefined, how);
    this.trick = p.trick;
    this.hero.update(dt);

    // 스키 앞뒤, 양옆의 눈 높이로 몸을 경사에 맞춘다
    const body = p.heading + p.slip; // 드리프트 중에는 몸이 진행 방향보다 더 돌아가 있다
    const sin = Math.sin(body), cos = Math.cos(body);
    const at = (fwd, side) => surfaceY(p.x + sin * fwd + cos * side, p.s + cos * fwd - sin * side);
    let pitch = Math.atan((at(-0.7, 0) - at(0.7, 0)) / 1.4), roll = Math.atan((at(0, -0.3) - at(0, 0.3)) / 0.6) * 0.7;
    if (p.airborne) { pitch = clamp(-p.vy / Math.max(8, p.speed), -0.3, 0.45); roll = 0; }
    this.pitch += (clamp(pitch, -0.6, 0.8) - this.pitch) * ease(p.airborne ? 4 : 16, dt);
    this.roll += (clamp(roll, -0.4, 0.4) - this.roll) * ease(10, dt);
    this.lean += ((Math.abs(p.slip) > 0.05 && !p.airborne ? p.slip * 0.4 : input.tuck && p.state === 'ride' ? p.turnRate * 0.35 : 0) - this.lean) * ease(p.drifting || Math.abs(p.slip) > 0.05 ? 22 : 9, dt); // 웅크린 채 돌 때는 몸째 기울인다
    // 스키 앞코, 뒤꿈치, 옆날이 눈 속에 묻히지 않을 만큼만 들어 올린다
    let lift = 0;
    if (!p.airborne) {
      for (const fwd of [-0.6, 0, 0.75]) {
        for (const side of [-0.22, 0.22]) {
          const x = p.x + sin * fwd + cos * side, s = p.s + cos * fwd - sin * side;
          const ski = p.y - Math.tan(this.pitch) * fwd - Math.tan(this.roll) * side;
          lift = Math.max(lift, surfaceY(x, s) + groundError(x, s) - ski);
        }
      }
    }
    this.lift += (Math.min(lift, 0.3) - this.lift) * ease(lift > this.lift ? 40 : 10, dt);
    this.world.toScene(p.x, p.y + this.lift, p.s, this.root.position);
    this.root.rotation.set(this.pitch, Math.PI - body, this.roll + this.lean);
    this.squash *= Math.exp(-9 * dt);
    this.root.scale.set(1 + this.squash * 0.07, 1 - this.squash * 0.15, 1 + this.squash * 0.07);
  }
}

// 주인공 앞에서 산 위쪽을 바라보는 카메라 (시작 화면과 끝난 화면). 뒤로 눈사태가 보인다
const aimAt = new THREE.Vector3();
export function frontView(camera, world, p, { dist, height, angle, aim, side, fov }, at) {
  const a = Math.atan((centerX(p.s + 9) - centerX(p.s)) / 9) + angle;
  at.x = p.x + Math.sin(a) * dist;
  at.s = p.s + Math.cos(a) * dist;
  at.y = Math.max(p.y + height - 0.1 * dist, surfaceY(at.x, at.s) + 0.9);
  world.toScene(at.x, at.y, at.s, camera.position);
  // 가로로 넓은 화면에서는 주인공을 오른쪽에 두어 왼쪽에 글자 자리를 낸다
  const shift = side && camera.aspect > 1.15 ? 0.21 * dist * Math.min(camera.aspect, 2) * Math.tan(fov * Math.PI / 360) * 2 : 0;
  const low = side && camera.aspect <= 1.15 ? -0.75 : 0; // 세로 화면에서는 위쪽에
  world.toScene(p.x + Math.cos(a) * shift, p.y + aim + low, p.s - Math.sin(a) * shift, aimAt);
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(aimAt);
  camera.updateMatrixWorld();
}

// 뒤쪽 위에서 부드럽게 따라가는 카메라
export class ChaseCamera {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.ready = false;
    this.baseFov = camera.fov; // 화면 비율에 맞춘 기본 시야. 빠를수록 여기서 더 넓어진다
    this.wide = 0;
    this.shake = 0; // 눈사태가 가까울 때의 떨림(m)
    this.kick = 0;  // 넘어지거나 착지한 순간의 충격 0~1
    this.punch = 0; // 드리프트를 놓고 튀어 나가는 순간 시야가 확 벌어진다 0~1
    this.time = 0;
    this.look = new THREE.Vector3();
    this.at = { x: 0, y: 0, s: 0 };
  }

  // gap: 눈사태까지의 거리. back: 뒤를 돌아본다
  update(dt, p, gap = 99, back = false) {
    const track = Math.atan((centerX(p.s + 9) - centerX(p.s + 3)) / 6);
    const angle = track + (p.heading - track) * 0.55 + p.slip * 0.16; // 드리프트하면 도는 안쪽을 먼저 본다
    const slope = clamp((surfaceY(centerX(p.s), p.s) - surfaceY(centerX(p.s + 12), p.s + 12)) / 12, 0.05, 0.4);
    if (!this.ready) { this.ready = true; this.angle = angle; this.slope = slope; this.y = p.y; this.back = 6; this.bank = 0; }
    this.angle += (angle - this.angle) * ease(p.drifting ? 4.6 : 3.2, dt);
    this.slope += (slope - this.slope) * ease(2, dt);
    // 작은 울퉁불퉁함은 걸러 내되 내리막을 따라 내려가는 만큼은 바로 따라간다
    this.y += -this.slope * p.speed * Math.cos(p.heading) * (p.moving ? dt : 0);
    this.y += (p.y - this.y) * ease(p.airborne ? 3.5 : 6, dt);
    this.back += (5.7 + p.speed * 0.03 + (p.boosting ? 0.9 : 0) - this.back) * ease(2, dt);
    this.bank += (p.turnRate * -0.028 - p.slip * 0.05 - this.bank) * ease(p.drifting ? 8 : 4, dt);

    const sin = Math.sin(this.angle), cos = Math.cos(this.angle), { at } = this;
    const behind = back ? -6 : Math.min(this.back, Math.max(4.4, gap - 2)); // 눈사태 속에 카메라가 들어가지 않게
    at.x = p.x - sin * behind;
    at.s = p.s - cos * behind;
    at.y = Math.max(this.y + 2.75 + this.slope * behind * 0.55, surfaceY(at.x, at.s) + 1.2);
    this.world.toScene(at.x, at.y, at.s, this.camera.position);
    const far = back ? -14 : 9;
    this.world.toScene(p.x + sin * far, this.y + (back ? -0.6 : 1.15 - Math.max(0, this.back - behind) * 0.45) - this.slope * far * 0.8, p.s + cos * far, this.look);
    const wide = clamp((p.speed - 10) / 24, 0, 1) * 15 + (p.boosting ? 7 : 0);
    this.wide += (wide - this.wide) * ease(p.boosting ? 7 : 2.5, dt);
    this.punch *= Math.exp(-4.5 * dt);
    this.camera.fov = Math.min(this.baseFov + this.wide + this.punch * 9, 104);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.look);
    this.camera.rotateZ(back ? 0 : this.bank);
    this.time += dt;
    this.kick *= Math.exp(-5 * dt);
    const amp = this.shake + this.kick * 0.22, t = this.time * 31;
    if (amp > 0.002) {
      this.camera.translateX(amp * (Math.sin(t) + 0.6 * Math.sin(t * 1.73 + 1)) * 0.6);
      this.camera.translateY(amp * (Math.sin(t * 1.21 + 2) + 0.6 * Math.sin(t * 2.11)) * 0.6);
      this.camera.rotateZ(amp * 0.05 * Math.sin(t * 0.83));
    }
    this.camera.updateMatrixWorld();
  }
}
