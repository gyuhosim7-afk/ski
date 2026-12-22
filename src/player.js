// 스키 타는 사람의 물리. 화면과 무관하게 계산만 한다.
//   x, s, y: 위치   heading: 진행 방향(0 = 곧장 아래로, + = 오른쪽)   speed: 눈 위를 미끄러지는 빠르기(m/s)
import { centerX, halfWidth, onRamp, surfaceY } from './track.js';

const G = 9.8;
const PULL = 1.75;                            // 내리막 힘을 실제보다 키워 시원하게 달린다
const FRICTION = 0.030;                       // 눈과의 마찰
const DRAG = 0.0080, DRAG_TUCK = 0.00325;      // 공기 저항. 웅크리면 크게 줄어 가속된다
const TURN_RATE = 1.9, TURN_TUCK = 1.25;      // 초당 도는 각도(rad)
const COUNTER = 1.5;                          // 반대쪽으로 뒤집을 때는 더 빨리 돈다
const STRAIGHTEN = 3.4;                       // 키를 놓으면 트랙 방향으로 펴지는 빠르기
const MAX_ANGLE = 0.95;                       // 트랙 방향에서 이 이상은 돌지 않는다
const DRIFT_TURN = 3.0;                       // 드리프트 중 초당 도는 각도(rad)
const DRIFT_SLIP = 0.80;                      // 진행 방향보다 스키가 더 돌아간 각도(rad)
const DRIFT_MIN = 0.26;                       // 톡 눌러도 이만큼은 미끄러진다(초)
const DRIFT_FULL = 0.75;                      // 게이지가 가득 차는 시간(초)
const DRIFT_FUEL = 0.15;                      // 드리프트 1초에 차는 부스터 연료
export const DRIFT_READY = 0.22;                     // 이만큼은 차야 부스터가 나간다
const BOOST_KICK = 3.6;                       // 드리프트를 놓는 순간 붙는 속도(m/s)
const BOOST_TIME = 0.8, BOOST_PUSH = 13;      // 그 뒤로 미는 시간(초)과 힘(m/s²)
const TOP_SPEED = 42;
const FALL = G * 1.7;                         // 공중에서 떨어지는 빠르기
const JUMP = 8.6;                             // 스페이스 점프로 솟는 속도(m/s)
export const TRICKS = { spin: { time: 0.68, fuel: 0.34 }, flip: { time: 0.76, fuel: 0.45 } };
const TRICK_OK = 0.86;                        // 이만큼 돌았으면 착지를 봐준다
const FUEL_TIME = 2.4;                        // 부스터 게이지가 가득일 때 쓸 수 있는 시간(초)
export const CRASH_TIME = 1.35, GETUP_TIME = 1.5;
const SAFE_TIME = 1.6;                        // 일어난 직후 부딪히지 않는 시간(초)
const HANDS_OFF = { turn: 0, tuck: false, drift: false, boost: false };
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
    this.slipRate = 0;
    this.drifting = false;
    this.driftDir = 0;
    this.driftTime = 0;
    this.wantDrift = 0;
    this.charge = 0;      // 드리프트 게이지 0~1
    this.boost = 0;       // 남은 부스터 시간(초)
    this.turnRate = 0;    // 지금 실제로 돌고 있는 빠르기
    this.vy = 0;          // 공중에서의 세로 속도
    this.airborne = false;
    this.airTime = 0;
    this.landed = 0;      // 방금 끝난 체공 시간. 읽은 쪽에서 0으로 되돌린다
    this.slope = 0;       // 진행 방향 경사 (내리막이 +)
    this.moving = false;
    this.state = 'ride';  // ride, crash(넘어짐), getup(일어남), buried(눈사태에 묻힘)
    this.timer = 0;
    this.safe = 0;
    this.big = false;     // 점프나 점프대로 뜬 것. 이때만 묘기를 부린다
    this.jumped = false;
    this.wantJump = 0;
    this.trick = null;    // { name, dir, t, time }
    this.tricks = [];     // 이번 공중에서 성공한 묘기들
    this.fuel = 0;        // 부스터 게이지 0~1
    this.burning = false;
    this.events = [];     // 소리와 글자로 알릴 일들. 읽은 쪽에서 비운다
  }

  get boosting() { return this.boost > 0 || this.burning; }

  // obstacles: [{x, s, r, top}] 부딪히면 넘어지는 것들
  // input.taps: 이번 프레임에 새로 누른 키들 (jump, up, left, right)
  update(dt, input, obstacles = []) {
    const { taps } = input;
    if (!this.moving) { taps?.clear(); return; }
    if (taps?.size) {
      if (taps.has('up')) this.startTrick('flip', 1);
      else if (taps.has('left')) this.startTrick('spin', -1);
      else if (taps.has('right')) this.startTrick('spin', 1);
      if (taps.has('drift')) this.wantDrift = 0.15; // 아주 짧게 톡 눌러도 놓치지 않게
      if (taps.has('jump')) this.wantJump = 0.15; // 착지 직전에 눌러도 먹히게
      taps.clear();
    }
    // 프레임 시간을 남김없이 나눠 쓴다. 자투리를 다음 프레임으로 넘기면 화면이 떨린다
    const n = Math.ceil(dt / STEP - 1e-6);
    for (let i = 0; i < n; i++) this.step(dt / n, input, obstacles);
  }

  step(dt, keys, obstacles) {
    this.stand(dt);
    const input = this.state === 'ride' ? keys : HANDS_OFF;
    if (this.state !== 'ride') this.speed *= Math.exp(-(this.state === 'getup' ? 6 : 2) * dt);
    this.wantJump -= dt;
    if (this.wantJump > 0 && this.state === 'ride' && (!this.airborne || (!this.big && this.airTime < 0.2))) this.jump();
    this.burn(dt, input);
    const track = trackAngle(this.s);
    const tuck = input.tuck;

    // 방향: 누르면 돌고, 놓으면 곧 트랙 방향으로 펴진다
    const grip = this.airborne ? 0.4 : Math.min(1, 0.35 + this.speed / 8);
    this.drift(dt, input);
    const { drifting } = this;
    let want = input.turn * (tuck ? TURN_TUCK : TURN_RATE) * grip;
    if (drifting) want = this.driftDir * (input.turn === this.driftDir ? DRIFT_TURN : 0.4) * grip;
    const off = this.heading - track;
    if (off * want < 0) want *= COUNTER;
    if (!input.turn && !this.airborne && !drifting) want = Math.max(-TURN_RATE, Math.min(TURN_RATE, -off * STRAIGHTEN));
    if (off * want > 0) want *= Math.max(0, 1 - (Math.abs(off) / MAX_ANGLE) ** 3);
    this.turnRate = approach(this.turnRate, want, drifting ? 18 : 13, dt);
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
      if (this.state === 'ride' && this.speed < 15) a = Math.max(a, (15 - this.speed) * 0.7); // 출발할 때와 둔덕에서는 폴로 민다
      if (this.boosting) a += BOOST_PUSH;
      if (this.state !== 'ride') a = Math.min(a, 0);
      this.speed = Math.min(TOP_SPEED, Math.max(0, this.speed + a * dt));
    } else {
      this.speed -= 0.0015 * this.speed ** 2 * dt;
    }

    const flat = this.airborne ? this.speed : this.speed / Math.hypot(1, this.slope);
    this.x += sin * flat * dt;
    this.s += cos * flat * dt;
    this.stayOnTrack(dt, track);
    for (const o of obstacles) this.touch(o);

    // 높이: 바닥이 발밑에서 더 빨리 꺼지면 뜬다
    const ground = surfaceY(this.x, this.s);
    if (this.airborne) {
      this.vy -= FALL * dt;
      this.y += this.vy * dt;
      this.airTime += dt;
      const { trick } = this;
      if (trick && (trick.t += dt) >= trick.time) { this.tricks.push(trick.name); this.trick = null; }
      if (this.y <= ground) {
        this.y = ground;
        this.airborne = false;
        this.land();
      }
    } else {
      const climb = (ground - here) / dt;
      const fall = this.y + this.vy * dt - 0.5 * G * dt * dt - ground;
      if (fall > 0.10 && this.speed > 6) { // 점프대 끝
        this.airborne = true;
        this.airTime = 0;
        this.big = onRamp(this.x, this.s);
        this.jumped = false;
        this.y += this.vy * dt;
      } else {
        this.y = ground;
        this.vy = approach(this.vy, climb, 40, dt);
      }
    }
  }

  jump() {
    this.wantJump = 0;
    this.airborne = this.big = this.jumped = true;
    this.airTime = 0;
    this.vy = Math.min(this.vy, 5) + JUMP; // 달리던 경사의 오르내림에 더해 솟는다
    for (let i = 0; i < 12 && this.timeToLand() < 0.95; i++) this.vy += 0.6; // 앞이 둔덕이어도 묘기 한 번 할 만큼은 뜨게
    this.events.push({ type: 'jump' });
  }

  // 지금 속도로 날면 몇 초 뒤에 땅에 닿나
  timeToLand() {
    const sin = Math.sin(this.heading) * this.speed, cos = Math.cos(this.heading) * this.speed;
    for (let t = 0.05; t < 2.5; t += 0.05) {
      if (this.y + this.vy * t - 0.5 * FALL * t * t <= surfaceY(this.x + sin * t, this.s + cos * t)) return t;
    }
    return 2.5;
  }

  startTrick(name, dir) {
    if (this.state !== 'ride' || !this.airborne || !this.big || this.trick) return;
    if (this.timeToLand() < 0.3) return; // 이미 땅에 닿기 직전이면 무시한다
    this.trick = { name, dir, t: 0, time: TRICKS[name].time };
    this.events.push({ type: 'spin' });
  }

  land() {
    const { trick, tricks } = this;
    this.trick = null;
    this.tricks = [];
    if (this.state !== 'ride') return;
    if (trick) {
      if (trick.t < trick.time * TRICK_OK) return this.crash('trick'); // 다 돌기 전에 땅에 닿았다
      tricks.push(trick.name);
    }
    this.landed = this.airTime;
    if (this.airTime > 0.3) this.events.push({ type: 'land', air: this.airTime });
    if (tricks.length) {
      const gain = tricks.reduce((sum, name) => sum + TRICKS[name].fuel, 0) * (1 + 0.25 * (tricks.length - 1));
      this.fuel = Math.min(1, this.fuel + gain);
      this.events.push({ type: 'trick', tricks });
    }
  }

  crash(why) {
    if (this.state !== 'ride') return;
    this.state = 'crash';
    this.timer = CRASH_TIME;
    this.trick = null;
    this.tricks = [];
    this.boost = this.charge = this.wantDrift = 0;
    this.drifting = false;
    this.events.push({ type: 'crash', why });
  }

  bury() {
    this.state = 'buried';
    this.trick = null;
    this.boost = this.charge = this.wantDrift = 0;
    this.burning = this.drifting = false;
  }

  // 넘어짐 -> 일어남 -> 다시 출발
  stand(dt) {
    this.safe -= dt;
    if (this.state !== 'crash' && this.state !== 'getup') return;
    if ((this.timer -= dt) > 0) return;
    if (this.state === 'crash') {
      this.state = 'getup';
      this.timer = GETUP_TIME;
    } else {
      this.state = 'ride';
      this.speed = Math.max(this.speed, 5);
      this.heading = trackAngle(this.s);
      this.safe = SAFE_TIME;
    }
  }

  burn(dt, input) {
    const was = this.burning;
    this.burning = !!input.boost && this.fuel > (was ? 0 : 0.05);
    if (!this.burning) return;
    if (!was) this.events.push({ type: 'boost' });
    this.fuel = Math.max(0, this.fuel - dt / FUEL_TIME);
  }

  // 드리프트. 누르면 앞코가 홱 꺾이고(kick), 끄는 동안 각도를 버티고, 놓으면 앞코 쪽으로 착 붙는다(grab)
  drift(dt, input) {
    this.boost = Math.max(0, this.boost - dt);
    this.wantDrift -= dt;
    const can = this.speed > 5 && !(this.airborne && this.airTime > 0.15); // 잔둔덕에서 살짝 뜬 것은 끊지 않는다
    if (this.drifting) {
      this.driftTime += dt;
      if (!can) this.drifting = false; // 뛰어올랐다. 게이지는 착지할 때까지 아껴 둔다
      else if (input.drift && input.turn && input.turn !== this.driftDir) this.kick(input.turn); // 반대로 휙 뒤집기
      else if (!input.drift && this.driftTime >= DRIFT_MIN) this.grab(input);
    } else if (can && !this.airborne) {
      if ((input.drift || this.wantDrift > 0) && input.turn) this.kick(input.turn);
      else if (!input.drift && this.charge > 0) this.grab(input);
    }

    // 각도는 용수철처럼 움직인다: 빠르게 꺾여 살짝 지나쳤다가 자리를 잡는다
    const { drifting } = this;
    const goal = drifting ? this.driftDir * (input.turn === this.driftDir ? DRIFT_SLIP : DRIFT_SLIP * 0.7) : 0;
    const w = drifting ? 19 : 25, damp = drifting ? 0.7 : 0.62;
    this.slipRate += (w * w * (goal - this.slip) - 2 * damp * w * this.slipRate) * dt;
    this.slip += this.slipRate * dt;

    if (drifting && !this.airborne) {
      const slide = Math.min(1, Math.abs(this.slip) / DRIFT_SLIP), was = this.charge;
      this.charge = Math.min(1, was + slide * dt / DRIFT_FULL);
      this.fuel = Math.min(1, this.fuel + slide * dt * DRIFT_FUEL);
      if (was < 1 && this.charge === 1) this.events.push({ type: 'full' });
    }
  }

  kick(dir) {
    this.drifting = true;
    this.driftDir = dir;
    this.driftTime = 0;
    this.wantDrift = 0;
    this.events.push({ type: 'drift' });
  }

  // 날이 눈을 무는 순간: 진행 방향이 앞코 쪽으로 단번에 옮겨 가고, 모은 만큼 튀어 나간다
  grab(input) {
    this.drifting = false;
    const off = this.heading - trackAngle(this.s);
    if (input.turn !== -Math.sign(this.slip)) { // 반대로 꺾으며 놓으면 곧게 빠져나온다
      const room = off * this.slip > 0 ? Math.max(0, 1 - Math.abs(off) / MAX_ANGLE) : 1;
      const bite = this.slip * 0.45 * room;
      this.heading += bite;
      this.slip -= bite;
    }
    const power = this.charge >= DRIFT_READY ? this.charge : 0;
    this.charge = 0;
    this.speed = Math.min(TOP_SPEED, this.speed + BOOST_KICK * power);
    this.boost = Math.max(this.boost, BOOST_TIME * power);
    this.events.push({ type: 'grab', power });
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

  // 부딪힘. 넘어져 있거나 막 일어났을 때는 옆으로 비켜 지나간다
  touch(o) {
    const dx = this.x - o.x, ds = this.s - o.s, r = o.r + 0.3, d = Math.hypot(dx, ds);
    if (d >= r) return;
    if (this.y - o.top > 0) return; // 위로 넘어간다
    if (this.state === 'ride' && this.safe <= 0) this.crash('hit');
    this.x += Math.sign(dx || 1) * Math.min(0.1, r - d);
  }
}
