// 효과음. 소리 파일 없이 브라우저가 바로 만들어 낸다. 첫 입력 뒤에만 소리를 낼 수 있어 start()를 그때 부른다.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) return;
    try {
      const ctx = this.ctx = new Ctx();
      this.out = ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      const squash = ctx.createDynamicsCompressor();
      this.out.connect(squash).connect(ctx.destination);
      const n = ctx.sampleRate * 2, buf = this.noise = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.wind = this.hiss('bandpass', 500, 0.7);     // 바람
      this.snow = this.hiss('highpass', 2600, 0.5);    // 눈을 긁는 소리
      this.rumble = this.hiss('lowpass', 95, 1.2);     // 눈사태
      ctx.resume?.();
    } catch (err) { this.ctx = null; console.warn('소리를 켤 수 없어요', err); }
  }

  // 계속 이어지는 소음 한 줄기. 크기와 높이만 바꿔 쓴다
  hiss(type, freq, q) {
    const { ctx } = this, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = this.noise; src.loop = true;
    filter.type = type; filter.frequency.value = freq; filter.Q.value = q;
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(this.out);
    src.start(0, Math.random() * 1.5);
    return { filter, gain };
  }

  set(line, volume, freq) {
    const t = this.ctx.currentTime;
    line.gain.gain.setTargetAtTime(volume, t, 0.08);
    if (freq) line.filter.frequency.setTargetAtTime(freq, t, 0.1);
  }

  mute(on) {
    this.muted = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  update(p, gap, playing) {
    if (!this.ctx) return;
    const v = playing ? Math.min(1, p.speed / 36) : 0, ground = p.airborne || !playing ? 0 : 1;
    this.set(this.wind, 0.02 + v * v * 0.34 + (p.boosting ? 0.12 : 0), 320 + v * 1100 + (p.boosting ? 500 : 0));
    const scrape = Math.min(1, Math.abs(p.turnRate) * 0.28 + Math.abs(p.slip) * 1.1 + (p.state === 'crash' ? 0.7 : 0));
    this.set(this.snow, ground * v * (0.035 + scrape * 0.22), 3600 - scrape * 1700);
    this.set(this.rumble, playing ? Math.max(0, 1 - gap / 75) ** 1.6 * 1.5 : 0.05, 80 + Math.max(0, 1 - gap / 40) * 120);
  }

  tone(freq, to, time, volume, { type = 'sine', delay = 0 } = {}) {
    if (!this.ctx) return;
    const { ctx } = this, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(this.out);
    o.start(t); o.stop(t + time + 0.02);
  }

  burst(type, freq, to, time, volume, delay = 0) {
    if (!this.ctx) return;
    const { ctx } = this, t = ctx.currentTime + delay, src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noise;
    f.type = type; f.Q.value = 0.8;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + time);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random()); src.stop(t + time + 0.02);
  }

  play(name, power = 1) {
    if (name === 'jump') { this.burst('bandpass', 500, 1700, 0.28, 0.35); this.tone(210, 420, 0.18, 0.12); }
    if (name === 'drift') { this.burst('bandpass', 2600, 900, 0.16, 0.4); this.tone(260, 130, 0.09, 0.14, { type: 'triangle' }); }
    if (name === 'full') this.tone(988, 1319, 0.1, 0.1, { type: 'triangle' });
    // 착: 짧고 단단한 소리 뒤에 바람이 터진다
    if (name === 'grab') {
      this.tone(210, 62, 0.09, 0.5);
      this.burst('highpass', 3200, 1400, 0.06, 0.45);
      if (power) { this.burst('bandpass', 500, 2600, 0.45, 0.5 * power, 0.03); this.tone(240, 620, 0.28, 0.13 * power, { type: 'triangle', delay: 0.03 }); }
    }
    if (name === 'spin') this.burst('bandpass', 700, 2600, 0.45, 0.3);
    if (name === 'land') { this.tone(120, 48, 0.2, 0.4 * power); this.burst('lowpass', 1600, 300, 0.3, 0.35 * power); }
    if (name === 'crash') { this.tone(150, 38, 0.4, 0.6); this.burst('lowpass', 2200, 160, 0.7, 0.7); this.burst('highpass', 1800, 900, 0.5, 0.2, 0.25); }
    if (name === 'boost') { this.burst('bandpass', 300, 3000, 0.7, 0.5); this.tone(160, 520, 0.5, 0.14, { type: 'triangle' }); }
    if (name === 'trick') [523, 659, 784, 1047].slice(0, 2 + Math.min(2, power)).forEach((f, i) => this.tone(f, f, 0.28, 0.16, { type: 'triangle', delay: i * 0.08 }));
    if (name === 'go') [392, 587].forEach((f, i) => this.tone(f, f, 0.22, 0.16, { type: 'triangle', delay: i * 0.1 }));
    if (name === 'over') { [392, 330, 262].forEach((f, i) => this.tone(f, f * 0.98, 0.4, 0.15, { type: 'triangle', delay: 0.25 + i * 0.2 })); this.burst('lowpass', 700, 90, 1.8, 0.9); }
    if (name === 'record') [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, f, 0.35, 0.15, { type: 'triangle', delay: 0.9 + i * 0.1 }));
  }
}
