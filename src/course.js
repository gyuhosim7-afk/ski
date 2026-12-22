// 장애물 배치. 판마다 다른 seed로 섞되, 언제나 지나갈 수 있는 길(lane)을 비워 둔다. 화면과 무관한 순수 함수.
import { centerX, halfWidth, rampZone } from './track.js';
import { noise2, rng, smooth } from './random.js';

export const LANE_HALF = 2.5; // 비워 두는 길의 반폭(m)

// 트랙을 완만하게 오가는 빈 길의 좌우 위치
export const makeLane = (seed) => (s) =>
  centerX(s) + noise2(s / 72, (seed % 9973) + 0.5) * (halfWidth(s) - 3.5) * smooth(s / 90);

// 막는 반지름(m)은 크기 1일 때. 나무는 밑동과 낮은 가지까지
const KINDS = [
  ['small', 0.24, 0.75], ['tall', 0.17, 0.55], ['old', 0.09, 0.6],
  ['rock_a', 0.19, 0.95], ['rock_b', 0.15, 0.95], ['log', 0.16, 1.9],
];
const pick = (roll) => { for (const k of KINDS) if ((roll -= k[1]) < 0) return k; return KINDS[0]; };

// 트랙 조각 하나(index번째, 길이 size)의 장애물: [{kind, x, s, scale, r}]
export function obstaclesIn(index, size, { seed, lane }) {
  const out = [], s0 = index * size;
  if (index < 1) return out;
  const R = rng(index * 7919 + seed * 31 + 77);
  const hard = Math.min(1, s0 / 2600);          // 멀리 갈수록 빽빽해진다
  const gap = 21 - 10 * hard;
  for (let s = s0 + R() * gap; s < s0 + size; s += gap * (0.75 + 0.5 * R())) {
    const n = 1 + (R() < 0.35 + 0.45 * hard ? 1 : 0) + (R() < 0.4 * hard ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const at = s + (R() - 0.5) * 5, scale = 0.85 + 0.35 * R();
      const [kind, , radius] = pick(R());
      const r = radius * scale, keep = r + LANE_HALF;
      const near = R() < 0.45, side = R() < 0.5 ? -1 : 1, roll = R();
      const c = centerX(at), w = halfWidth(at) - 1.4, way = lane(at);
      const x = near ? way + side * (keep + 0.2 + roll * 3) : c + (roll * 2 - 1) * w; // 절반쯤은 길 가까이에 놓아 긴장감을 준다
      if (at < 75 || at < s0 || at >= s0 + size || Math.abs(x - c) > w) continue;
      if (Math.abs(x - way) < keep || rampZone(x, at) > 0) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.s - at) < o.r + r + 0.8)) continue;
      out.push({ kind, x, s: at, scale, r });
    }
  }
  return out;
}
