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

export function groundY(x, s) {
  const u = x - centerX(s);
  const out = Math.abs(u) - halfWidth(s); // 트랙 가장자리에서 바깥으로 나간 거리
  let y = baseY(s) + mounds(u, s) + 0.42 * noise2(x / 8, s / 11);
  y += 0.55 * Math.exp(-(((out - 0.8) / 1.9) ** 2)); // 가장자리에 밀려 쌓인 눈
  if (out > 0) {
    y += 6.5 * smooth(out / 34) + 9 * smooth((out - 25) / 110);
    y += smooth(out / 12) * 1.5 * noise2(x / 17 + 40, s / 21);
  }
  return y;
}

// 구경용 카메라가 지나는 길 (트랙 안 나무는 이 길을 비켜서 놓는다)
export const tourX = (s) => centerX(s) + 4.2 * Math.sin(s * 0.021 + 0.5);
