// 버벅임을 줄인다: 화면이 느리면 해상도를 한 단계씩 낮추고, 낮춰도 빨라지지 않으면 되돌린다.
const WINDOW = 50; // 이만큼의 프레임을 모아 판단한다

export class Quality {
  constructor(renderer, setShadow, onChange) {
    const top = Math.min(devicePixelRatio || 1, 2);
    this.levels = [top, 1.5, 1.2, 1, 0.8].filter((r, i) => i === 0 || r < top - 0.05);
    this.level = 0;
    this.apply = () => {
      renderer.setPixelRatio(this.levels[this.level]);
      setShadow(this.level >= 2 ? 1024 : 2048);
      onChange();
    };
    this.times = [];
    this.before = 0;  // 낮추기 직전의 프레임 시간
    this.done = this.levels.length < 2;
  }

  // ms: 바로 앞 프레임과의 간격
  tick(ms) {
    if (this.done || ms > 250) return; // 탭을 떠났던 시간은 세지 않는다
    this.times.push(ms);
    if (this.times.length < WINDOW) return;
    const mid = this.times.sort((a, b) => a - b)[WINDOW >> 1];
    this.times = [];
    if (this.before && mid > this.before * 0.93) { // 해상도 탓이 아니었다 (절전 모드의 30fps 등)
      this.level--;
      this.done = true;
      this.apply();
    } else if (mid > 21 && this.level < this.levels.length - 1) {
      this.before = mid;
      this.level++;
      this.apply();
    } else this.before = 0;
  }
}
