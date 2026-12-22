// 스키 타는 사람의 물리. 화면과 무관하게 계산만 한다.
//   x, s, y: 위치   heading: 진행 방향(0 = 곧장 아래로, + = 오른쪽)   speed: 눈 위를 미끄러지는 빠르기(m/s)
import { centerX, halfWidth, surfaceY } from './track.js';

const G = 9.8;
const PULL = 1.75;                            // 내리막 힘을 실제보다 키워 시원하게 달린다
const FRICTION = 0.030;                       // 눈과의 마찰
const DRAG = 0.0080, DRAG_TUCK = 0.00325;      // 공기 저항. 웅크리면 크게 줄어 가속된다
const TURN_RATE = 1.9, TURN_TUCK = 1.25;      // 초당 도는 각도(rad)
const COUNTER = 1.5;                          // 반대쪽으로 뒤집을 때는 더 빨리 돈다
const STRAIGHTEN = 3.4;                       // 키를 놓으면 트랙 방향으로 펴지는 빠르기
const MAX_ANGLE = 0.95;                       // 트랙 방향에서 이 이상은 돌지 않는다
const DRIFT_TURN = 2.7;                       // 드리프트 중 초당 도는 각도(rad)
const DRIFT_SLIP = 0.72;                      // 진행 방향보다 스키가 더 돌아간 각도(rad)
const DRIFT_FULL = 0.9;                       // 게이지가 가득 차는 시간(초)
const DRIFT_READY = 0.3;                      // 이만큼은 차야 부스터가 나간다
const BOOST_TIME = 1.1, BOOST_PUSH = 13;      // 가득 찼을 때 부스터 시간(초)과 미는 힘(m/s²)
const TOP_SPEED = 42;
const STEP = 1 / 120;

const trackAngle = (s) => Math.atan((centerX(s + 2) - centerX(s - 2)) / 4);
const approach = (v, goal, rate, dt) => goal + (v - goal) * Math.exp(-rate * dt);

export class Player {
  constructor(s = 0) { this.reset(s); }

  reset(s = 0) {
    this.s = s;
    this.x = centerX(s);
    this.y = surfaceY(this.x, s);
    this.heading = trackAngle(s);
    this.speed = 0;
    this.slip = 0;        // 드리프트로 스키가 옆으로 틀어진 각도 (+ = 오른쪽)
    this.drifting = false;
    this.charge = 0;      // 드리프트 게이지 0~1
    this.boost = 0;       // 남은 부스터 시간(초)
    this.turnRate = 0;    // 지금 실제로 돌고 있는 빠르기
    this.vy = 0;          // 공중에서의 세로 속도
    this.airborne = false;
    this.airTime = 0;
    this.landed = 0;      // 방금 끝난 체공 시간. 읽은 쪽에서 0으로 되돌린다
    this.slope = 0;       // 진행 방향 경사 (내리막이 +)
    this.moving = false;
  }

  // obstacles: [{x, s, r}] 지나갈 수 없는 것들. 지금은 옆으로 비껴 미끄러지기만 한다
  update(dt, input, obstacles = []) {
    if (!this.moving) return;
    // 프레임 시간을 남김없이 나눠 쓴다. 자투리를 다음 프레임으로 넘기면 화면이 떨린다
    const n = Math.ceil(dt / STEP - 1e-6);
    for (let i = 0; i < n; i++) this.step(dt / n, input, obstacles);
  }

  step(dt, input, obstacles) {
    const track = trackAngle(this.s);
    const tuck = input.tuck;

    // 방향: 누르면 돌고, 놓으면 곧 트랙 방향으로 펴진다
    const grip = this.airborne ? 0.25 : Math.min(1, 0.35 + this.speed / 8);
    this.drift(dt, input);
    const { drifting } = this;
    let want = input.turn * (drifting ? DRIFT_TURN : tuck ? TURN_TUCK : TURN_RATE) * grip;
    const off = this.heading - track;
    if (off * want < 0) want *= COUNTER;
    if (!input.turn && !this.airborne) want = Math.max(-TURN_RATE, Math.min(TURN_RATE, -off * STRAIGHTEN));
    if (off * want > 0) want *= Math.max(0, 1 - (Math.abs(off) / MAX_ANGLE) ** 3);
    this.turnRate = approach(this.turnRate, want, 13, dt);
    this.heading += this.turnRate * dt;

    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const here = surfaceY(this.x, this.s);
    this.slope = (surfaceY(this.x - sin * 0.8, this.s - cos * 0.8) - surfaceY(this.x + sin * 0.8, this.s + cos * 0.8)) / 1.6;

    if (!this.airborne) {
      // 비스듬히 가도 내리막 힘을 절반은 살린다. 좌우로 피한다고 속도가 뚝 떨어지면 답답하다
      const down = (surfaceY(this.x, this.s - 0.8) - surfaceY(this.x, this.s + 0.8)) / 1.6;
      const fall = this.slope + 0.5 * Math.max(0, down - this.slope);
      const incline = fall / Math.hypot(1, fall);
      const carve = 0.25 * Math.abs(this.turnRate) * Math.min(1, this.speed / 10); // 날을 세우면 조금 느려진다
      let a = PULL * G * incline - G * FRICTION - (tuck && !drifting ? DRAG_TUCK : DRAG) * this.speed ** 2 - carve;
      if (drifting) a -= 1.5 * Math.abs(this.slip);
      if (this.speed < 15) a = Math.max(a, (15 - this.speed) * 0.7); // 출발할 때와 둔덕에서는 폴로 민다
      if (this.boost > 0) a += BOOST_PUSH;
      this.speed = Math.min(TOP_SPEED, Math.max(0, this.speed + a * dt));
    } else {
      this.speed -= 0.0015 * this.speed ** 2 * dt;
    }

    const flat = this.airborne ? this.speed : this.speed / Math.hypot(1, this.slope);
    this.x += sin * flat * dt;
    this.s += cos * flat * dt;
    this.stayOnTrack(dt, track);
    for (const o of obstacles) this.pushOut(o);

    // 높이: 바닥이 발밑에서 더 빨리 꺼지면 뜬다
    const ground = surfaceY(this.x, this.s);
    if (this.airborne) {
      this.vy -= G * 1.7 * dt;
      this.y += this.vy * dt;
      this.airTime += dt;
      if (this.y <= ground) {
        this.y = ground;
        this.airborne = false;
        this.landed = this.airTime;
      }
    } else {
      const climb = (ground - here) / dt;
      const fall = this.y + this.vy * dt - 0.5 * G * dt * dt - ground;
      if (fall > 0.10 && this.speed > 6) { // 점프대 끝
        this.airborne = true;
        this.airTime = 0;
        this.y += this.vy * dt;
      } else {
        this.y = ground;
        this.vy = approach(this.vy, climb, 40, dt);
      }
    }
  }

  // 드리프트: 키를 누른 채 방향을 틀면 스키가 옆으로 미끄러진다. 끌수록 게이지가 차고, 놓으면 튀어 나간다
  drift(dt, input) {
    this.boost = Math.max(0, this.boost - dt);
    const on = input.drift && !this.airborne && this.speed > 5;
    this.drifting = on && (input.turn !== 0 || Math.abs(this.slip) > 0.25);
    const goal = on ? input.turn * DRIFT_SLIP : 0;
    this.slip = approach(this.slip, goal, on ? 9 : 7, dt);
    if (on && input.turn) this.charge = Math.min(1, this.charge + (Math.abs(this.slip) / DRIFT_SLIP) * dt / DRIFT_FULL);
    if (!input.drift && this.charge > 0) {
      if (this.airborne) return; // 뛰어오른 동안에는 착지할 때까지 아껴 둔다
      if (this.charge >= DRIFT_READY) this.boost = BOOST_TIME * this.charge;
      this.charge = 0;
    }
  }

  // 트랙 밖 깊은 눈: 안쪽으로 밀리고 느려진다
  stayOnTrack(dt, track) {
    const u = this.x - centerX(this.s), edge = halfWidth(this.s) - 1.1, over = Math.abs(u) - edge;
    if (over <= 0) return;
    const side = Math.sign(u);
    const depth = Math.min(1, over / 1.2);
    if (!this.airborne) this.speed -= this.speed * 0.9 * depth * dt;
    if ((this.heading - track) * side > -0.12) this.heading -= side * 3.2 * depth * dt;
    if (over > 1.2) this.x = centerX(this.s) + side * (edge + 1.2);
  }

  pushOut(o) {
    const dx = this.x - o.x, ds = this.s - o.s, r = o.r + 0.4, d = Math.hypot(dx, ds);
    if (d >= r) return;
    if (this.y - o.top > 0) return; // 위로 넘어간다
    const side = Math.sign(dx || 1);
    this.x += side * Math.min(0.12, r - d);
    this.speed *= 0.985;
  }
}
