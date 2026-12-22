// 스키 타는 사람의 물리. 화면과 무관하게 계산만 한다.
//   x, s, y: 위치   heading: 진행 방향(0 = 곧장 아래로, + = 오른쪽)   speed: 눈 위를 미끄러지는 빠르기(m/s)
import { centerX, halfWidth, surfaceY } from './track.js';

const G = 9.8;
const FRICTION = 0.030;                       // 눈과의 마찰
const DRAG = 0.0105, DRAG_TUCK = 0.0040;      // 공기 저항. 웅크리면 크게 줄어 가속된다
const TURN_RATE = 1.75, TURN_TUCK = 0.95;     // 초당 도는 각도(rad)
const MAX_ANGLE = 1.05;                       // 트랙 방향에서 이 이상은 돌지 않는다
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
    this.turnRate = 0;    // 지금 실제로 돌고 있는 빠르기
    this.vy = 0;          // 공중에서의 세로 속도
    this.airborne = false;
    this.airTime = 0;
    this.landed = 0;      // 방금 끝난 체공 시간. 읽은 쪽에서 0으로 되돌린다
    this.slope = 0;       // 진행 방향 경사 (내리막이 +)
    this.moving = false;
    this.rest = 0;
  }

  // obstacles: [{x, s, r}] 지나갈 수 없는 것들. 지금은 옆으로 비껴 미끄러지기만 한다
  update(dt, input, obstacles = []) {
    if (!this.moving) return;
    this.rest += dt;
    while (this.rest >= STEP) { this.step(STEP, input, obstacles); this.rest -= STEP; }
  }

  step(dt, input, obstacles) {
    const track = trackAngle(this.s);
    const tuck = input.tuck;

    // 방향: 누르면 돌고, 놓으면 천천히 트랙 방향으로 돌아온다
    const grip = this.airborne ? 0.25 : Math.min(1, 0.35 + this.speed / 8);
    let want = input.turn * (tuck ? TURN_TUCK : TURN_RATE) * grip;
    const off = this.heading - track;
    if (!input.turn && !this.airborne) want = -off * 1.5;
    if (off * want > 0) want *= Math.max(0, 1 - (Math.abs(off) / MAX_ANGLE) ** 3);
    this.turnRate = approach(this.turnRate, want, 9, dt);
    this.heading += this.turnRate * dt;

    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const here = surfaceY(this.x, this.s);
    this.slope = (surfaceY(this.x - sin * 0.8, this.s - cos * 0.8) - surfaceY(this.x + sin * 0.8, this.s + cos * 0.8)) / 1.6;

    if (!this.airborne) {
      const incline = this.slope / Math.hypot(1, this.slope);
      const carve = 0.55 * Math.abs(this.turnRate) * Math.min(1, this.speed / 10); // 날을 세우면 조금 느려진다
      let a = G * incline - G * FRICTION - (tuck ? DRAG_TUCK : DRAG) * this.speed ** 2 - carve;
      if (this.speed < 9) a = Math.max(a, (9 - this.speed) * 0.9); // 출발할 때와 둔덕에서는 폴로 민다
      this.speed = Math.max(0, this.speed + a * dt);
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
      this.vy -= G * 1.35 * dt;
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
