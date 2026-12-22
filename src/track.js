// 트랙의 모양. 화면과 무관한 순수 함수라서 이후 물리/장애물/눈사태도 여기를 기준으로 삼는다.
//   s: 출발점부터 내려온 거리(m), x: 좌우 위치(m), y: 높이(m)
import { hash2, noise2, smooth } from './random.js';

// 트랙 중심선: 완만한 좌우 굽이
export const centerX = (s) =>
  26 * Math.sin(s * 0.0072) + 11 * Math.sin(s * 0.0171 + 1.3) - 11 * Math.sin(1.3);

// 트랙 반폭 (약 10~13m)
export const halfWidth = (s) => 11.5 + 1.4 * Math.sin(s * 0.013 + 0.6);

// 큰 경사: 평균 24%, 구간에 따라 13~35%로 변한다
export const baseY = (s) =>
  -0.24 * s + 3.6 * Math.sin(s * 0.019) + 1.9 * Math.sin(s * 0.022 + 2.1);

// 트랙 위에 드문드문 솟은 둥근 눈 언덕
const CELL = 17;
function mounds(u, s) {
  let y = 0;
  const c = Math.floor(s / CELL);
  for (let i = c - 1; i <= c + 1; i++) {
    if (hash2(i, 11) > 0.8) continue;
    const ms = (i + hash2(i, 12)) * CELL;
    const mu = (hash2(i, 13) * 2 - 1) * 9;
    const r = 4.2 + hash2(i, 14) * 3.2;
    const du = (u - mu) / (r * 1.25), ds = (s - ms) / r;
    const q = 1 - du * du - ds * ds;
    if (q > 0) y += q * q * (1.0 + hash2(i, 15) * 0.9);
  }
  return y;
}

function bareGround(x, s) {
  const u = x - centerX(s);
  const out = Math.abs(u) - halfWidth(s); // 트랙 가장자리에서 바깥으로 나간 거리
  const bumpy = 1 - rampZone(x, s); // 점프대 앞뒤는 평평하게 다져 둔다
  let y = baseY(s) + bumpy * (mounds(u, s) + 0.42 * noise2(x / 8, s / 11));
  y += 0.55 * Math.exp(-(((out - 0.8) / 1.9) ** 2)); // 가장자리에 밀려 쌓인 눈
  if (out > 0) {
    y += 6.5 * smooth(out / 34) + 9 * smooth((out - 25) / 110);
    y += smooth(out / 12) * 1.5 * noise2(x / 17 + 40, s / 21);
  }
  return y;
}

export function groundY(x, s) {
  const y = bareGround(x, s);
  const c = cabinNear(s);
  if (!c) return y;
  const d = Math.hypot(x - c.x, s - c.s); // 오두막 터는 평평하게
  return d > 10.5 ? y : y + (c.y - y) * smooth((10.5 - d) / 5.5);
}

// ── 점프대 ─────────────────────────────────────
// 크기와 옆모습은 blender/props.py의 ramp()와 같다
export const RAMP = { len: 6, half: 2.3, height: 1.35 };
const RAMP_CELL = 240;
const slopeX = (s) => (centerX(s + 0.5) - centerX(s - 0.5));

const memo = (fn) => {
  const cache = new Map();
  return (k) => {
    if (!cache.has(k)) { if (cache.size > 64) cache.clear(); cache.set(k, fn(k)); }
    return cache.get(k);
  };
};
export const rampAt = memo((k) => {
  if (k < 0) return null;
  const s = k * RAMP_CELL + 150 + hash2(k, 31) * 60;
  const x = centerX(s) + (hash2(k, 32) * 2 - 1) * 5;
  const angle = Math.atan(slopeX(s)); // 트랙 방향으로 놓는다
  return { s, x, angle, sin: Math.sin(angle), cos: Math.cos(angle) };
});
const rampNear = (s) => rampAt(Math.floor((s - 90) / RAMP_CELL));
// 점프대 기준 좌표: along은 진행 방향(가운데가 0), across는 옆
function rampLocal(r, x, s) {
  const dx = x - r.x, ds = s - r.s;
  return [ds * r.cos + dx * r.sin, dx * r.cos - ds * r.sin];
}
// 1이면 점프대 구역 한가운데, 0이면 밖. 뛰기 전 20m와 착지할 30m까지 포함
export function rampZone(x, s) {
  const r = rampNear(s);
  if (!r) return 0;
  const [a, c] = rampLocal(r, x, s);
  return smooth((a + 24) / 8) * smooth((40 - a) / 10) * smooth((8 - Math.abs(c)) / 3.5);
}
// 점프대 위인지
export function onRamp(x, s) {
  const r = rampNear(s);
  if (!r) return false;
  const [a, c] = rampLocal(r, x, s);
  return a > -RAMP.len / 2 && a < RAMP.len / 2 + 1.5 && Math.abs(c) < RAMP.half + 0.6;
}
// 스키가 실제로 닿는 면: 눈밭 + 점프대
export function surfaceY(x, s) {
  const y = groundY(x, s), r = rampNear(s);
  if (!r) return y;
  const [a, c] = rampLocal(r, x, s);
  const t = a / RAMP.len + 0.5;
  if (t < 0 || t > 1) return y;
  const wall = 0.9 * (0.25 + 0.75 * t);
  return y + RAMP.height * (0.35 * t + 0.65 * t * t) * smooth((RAMP.half + wall - Math.abs(c)) / wall);
}

// ── 오두막 ─────────────────────────────────────
const CABIN_CELL = 420;
export const cabinAt = memo((k) => {
  if (k < 0) return null;
  const s = k * CABIN_CELL + 62 + hash2(k, 41) * 30;
  const side = k % 2 ? 1 : -1;
  const x = centerX(s) + side * (halfWidth(s) + 10.5);
  return { s, x, side, y: bareGround(x, s) - 0.4 };
});
const cabinNear = (s) => {
  const c = cabinAt(Math.round((s - 77) / CABIN_CELL));
  return c && Math.abs(c.s - s) < 10.5 ? c : null;
};

// 구경용 카메라가 지나는 길 (트랙 안 나무는 이 길을 비켜서 놓는다)
export const tourX = (s) => centerX(s) + 4.2 * Math.sin(s * 0.021 + 0.5);
