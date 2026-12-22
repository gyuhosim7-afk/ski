// 뒤쫓아 오는 눈사태의 위치와 빠르기. 그리는 일은 slide.js가 맡는다.
const START = 58;          // 출발할 때 떨어진 거리(m)
const FAR = 95;            // 이보다 멀어지면 따라붙는다. 늘 뒤에 있다는 느낌이 들게
export const REACH = 2.5;  // 이만큼 가까워지면 묻힌다

export class Avalanche {
  constructor(s = 0) { this.reset(s); }

  reset(s) {
    this.start = s;
    this.s = s - START;
    this.speed = 0;
    this.gap = START;
    this.time = 0;
  }

  update(dt, p) {
    if (!p.moving) return;
    this.time += dt;
    const run = Math.max(0, p.s - this.start);
    let v = 15 + 11.5 * (1 - Math.exp(-run / 2600)); // 갈수록 빨라져서 나중에는 웅크리기와 부스터가 필요하다
    if (this.gap > FAR) v = Math.max(v, p.speed) + (this.gap - FAR) * 0.3;
    if (p.state === 'crash' || p.state === 'getup') v *= 0.72; // 넘어진 동안은 조금 봐준다
    v *= Math.min(1, this.time / 2.5);
    this.speed += (v - this.speed) * (1 - Math.exp(-2.5 * dt));
    this.s += this.speed * dt;
    this.gap = p.s - this.s;
  }

  get caught() { return this.gap < REACH; }
}
