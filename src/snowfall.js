// 약하게 내리는 눈. 카메라 주위 상자 안에서만 돌려 쓰므로 어디로 가든 개수가 같다.
import * as THREE from 'three';

const BOX = new THREE.Vector3(46, 26, 46);

export function createSnowfall(count = 850) {
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
  const u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uScale: { value: 800 } };
  const mat = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 seed; uniform float uTime, uScale; uniform vec3 uCam; varying float vA;
      const vec3 BOX = vec3(${BOX.x}., ${BOX.y}., ${BOX.z}.);
      void main(){
        vec3 p = seed.xyz * BOX;
        p.y -= uTime * (1.0 + seed.w * .9);
        p.x += uTime * .55 + sin(uTime * .9 + seed.w * 40.) * .5;
        p.z += cos(uTime * .7 + seed.w * 30.) * .4;
        p = mod(p - uCam, BOX) - .5 * BOX;           // 카메라 기준 위치
        vec4 mv = viewMatrix * vec4(p, 0.); mv.w = 1.;
        gl_Position = projectionMatrix * mv;
        float d = length(p);
        vA = smoothstep(23., 14., d) * smoothstep(1., 3.5, d) * .9;
        gl_PointSize = min((.045 + .05 * seed.w) * uScale / max(-mv.z, .1), 26.);
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){
        float a = smoothstep(.5, .28, length(gl_PointCoord - .5)) * vA;
        if (a < .01) discard;
        gl_FragColor = vec4(1., .98, 1., a);
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  return {
    points,
    // x, y, s: 원점 이동과 무관한 실제 위치
    update(time, x, y, s, pixelsPerUnit) {
      u.uTime.value = time;
      const m = (v, b) => ((v % b) + b) % b;
      u.uCam.value.set(m(x, BOX.x), m(y, BOX.y), m(-s, BOX.z));
      u.uScale.value = pixelsPerUnit;
    },
  };
}
