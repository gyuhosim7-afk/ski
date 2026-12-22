// 멀리 보이는 설산 3겹. 카메라를 따라다녀서 아무리 내려가도 가까워지지 않는다.
import * as THREE from 'three';
import { rng } from './random.js';
import { DUSK_GLSL, LIGHT_DIR } from './dusk.js';

// 높이는 '수평선 기준 기울기(tan)'로 적는다. fade가 클수록 옅은 파랑.
const LAYERS = [
  { dist: 900, count: 34, low: 0.015, high: 0.085, fade: 0.0, snow: 0.70, seed: 3 },
  { dist: 1300, count: 29, low: 0.08, high: 0.155, fade: 0.42, snow: 0.64, seed: 8 },
  { dist: 1800, count: 25, low: 0.14, high: 0.235, fade: 0.76, snow: 0.58, seed: 14 },
];
const BOTTOM = -0.24;

const C = (h) => new THREE.Color(h);
const ROCK_LIT = C('#6579c6'), ROCK_DARK = C('#4153a3');
const SNOW_LIT = C('#ffeceb'), SNOW_DARK = C('#a9b5ee');
const PALE = C('#b7c8f4');

function buildLayer({ dist, count, low, high, fade, snow, seed }) {
  const R = rng(seed);
  const pos = [], col = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const color = new THREE.Color();
  const face = (p, q, r, snowLine) => {
    n.crossVectors(a.subVectors(q, p), b.subVectors(r, p)).normalize();
    const lit = THREE.MathUtils.smoothstep(n.dot(LIGHT_DIR), -0.15, 0.5);
    const snowy = (p.y + q.y + r.y) / 3 > snowLine + (R() - 0.5) * 0.045 * dist;
    color.lerpColors(snowy ? SNOW_DARK : ROCK_DARK, snowy ? SNOW_LIT : ROCK_LIT, lit).lerp(PALE, fade);
    for (const v of [p, q, r]) { pos.push(v.x, v.y, v.z); col.push(color.r, color.g, color.b); }
  };
  for (let i = 0; i < count; i++) {
    const ang = ((i + 0.7 * (R() - 0.5)) / count) * Math.PI * 2;
    const top = (low + (high - low) * R()) * dist;
    const bottom = BOTTOM * dist;
    const h = top - bottom;
    const radius = h * (0.78 + 0.3 * R());
    const cx = Math.sin(ang) * dist, cz = -Math.cos(ang) * dist;
    const seg = 11, levels = [0, 0.32, 0.52, 0.66, 0.78, 0.89];
    const spin = R() * 6.28;
    const ridge = Array.from({ length: seg }, (_, k) => (k % 2 ? 0.74 : 1.14) + 0.26 * (R() - 0.5));
    const rings = levels.map((t) => ridge.map((w, k) => {
      const th = spin + ((k + 0.35 * (R() - 0.5)) / seg) * Math.PI * 2;
      const rr = radius * (1 - t) ** 1.12 * w * (1 + 0.16 * (R() - 0.5));
      return new THREE.Vector3(cx + Math.cos(th) * rr, bottom + h * (t + 0.075 * (R() - 0.5) * (t > 0)), cz - Math.sin(th) * rr);
    }));
    const tip = new THREE.Vector3(cx, top, cz);
    const line = bottom + h * (snow + 0.06 * (R() - 0.5));
    for (let l = 0; l < rings.length; l++) {
      for (let k = 0; k < seg; k++) {
        const k2 = (k + 1) % seg, A = rings[l][k], B = rings[l][k2];
        if (l === rings.length - 1) { face(A, B, tip, line); continue; }
        const D = rings[l + 1][k], E = rings[l + 1][k2];
        face(A, B, E, line); face(A, E, D, line);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export function createMountains() {
  const group = new THREE.Group();
  for (const layer of LAYERS) {
    const mat = new THREE.ShaderMaterial({
      vertexColors: true, fog: false,
      uniforms: { uTop: { value: layer.low } },
      vertexShader: 'varying vec3 vCol, vDir; void main(){ vCol = color; vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */ `
        varying vec3 vCol, vDir; uniform float uTop;
        ${DUSK_GLSL}
        void main(){
          float e = vDir.y / length(vDir.xz);
          vec3 c = mix(hazeColor(vDir), vCol, smoothstep(-.17, uTop - .01, e) * .96);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    const m = new THREE.Mesh(buildLayer(layer), mat);
    m.frustumCulled = false;
    group.add(m);
  }
  return group;
}
