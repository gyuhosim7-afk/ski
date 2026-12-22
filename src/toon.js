// 캐릭터용 툰 재질: 3단으로 뚝 끊기는 명암 + 굵은 외곽선. 배경 재질에는 영향을 주지 않는다.
import * as THREE from 'three';

const INK = new THREE.Color('#1c1230');

// 장면의 빛 색과 상관없이 [그늘, 중간, 양지] 세 가지 색만 쓰도록 툰 조명식을 바꾼다
function toonMaterial(source) {
  const mat = new THREE.MeshToonMaterial({ color: source.color, side: source.side });
  mat.onBeforeCompile = (sh) => {
    const pars = THREE.ShaderChunk.lights_toon_pars_fragment
      .replace(/vec3 irradiance = getGradientIrradiance[^;]*;/, /* glsl */ `
        float tN = dot(geometryNormal, directLight.direction);
        float tS = smoothstep(.3, .7, directLight.color.g / max(directionalLights[0].color.g, 1e-4));
        float tW = fwidth(tN) * .7 + 1e-4;
        float mid = smoothstep(.02 - tW, .02 + tW, tN) * tS;
        float lit = smoothstep(.50 - tW, .50 + tW, tN) * tS;
        vec3 irradiance = PI * mix(mix(vec3(.57, .46, .70), vec3(.80, .75, .88), mid), vec3(1.08, 1.05, 1.), lit);`)
      .replace('reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', '');
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_toon_pars_fragment>', pars);
  };
  return mat;
}

// 외곽선: 같은 모양을 법선 쪽으로 살짝 부풀려 뒷면만 검게 그린다
function inkMaterial(width) {
  const mat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWidth = { value: width };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 inkNormal; uniform float uWidth;')
      // 멀어져도 선이 사라지지 않게 거리에 따라 조금 굵게. 뼈대 변형보다 먼저 부풀린다
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        float inkD = -(modelViewMatrix * vec4(position, 1.)).z;
        transformed += inkNormal * uWidth * clamp(inkD / 5., .55, 3.);`);
  };
  return mat;
}

// 같은 자리에 겹친 꼭짓점의 법선을 평균 내서 모서리나 색 경계에서 외곽선이 갈라지지 않게 한다
// onGround: 바닥에 닿는 물건은 선이 눈 속으로 묻히지 않게 아래로는 부풀리지 않는다
function addInkNormals(meshes, onGround) {
  const sum = new Map();
  const key = (p, i) => `${Math.round(p.getX(i) * 5000)},${Math.round(p.getY(i) * 5000)},${Math.round(p.getZ(i) * 5000)}`;
  for (const { geometry: g } of meshes) {
    const { position: p, normal: n } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      const k = key(p, i), s = sum.get(k) || new THREE.Vector3();
      s.x += n.getX(i); s.y += n.getY(i); s.z += n.getZ(i);
      sum.set(k, s);
    }
  }
  for (const { geometry: g } of meshes) {
    const p = g.attributes.position, out = new Float32Array(p.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.copy(sum.get(key(p, i))).normalize();
      if (onGround) { v.y = Math.max(v.y, 0.35); v.normalize(); }
      v.toArray(out, i * 3);
    }
    g.setAttribute('inkNormal', new THREE.BufferAttribute(out, 3));
  }
}

// root 아래 모델에 툰을 입힌다. 돌려준 함수에 true/false를 넣어 켜고 끈다
export function toonify(root, { width = 0.013 } = {}) {
  const groups = new Map(), swaps = [], lines = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const owner = o.parent === root ? o : o.parent; // 재질별로 쪼개진 조각은 부모가 같은 오브젝트
    groups.set(owner, [...(groups.get(owner) || []), o]);
  });
  const inks = new Map();
  for (const [owner, meshes] of groups) {
    addInkNormals(meshes, /^Ski/.test(owner.name));
    const w = /^Pole/.test(owner.name) ? width * 0.5 : /^Ski/.test(owner.name) ? width * 0.8 : width; // 가는 물건은 가는 선
    if (!inks.has(w)) inks.set(w, inkMaterial(w));
    for (const m of meshes) {
      const toon = toonMaterial(m.material);
      swaps.push([m, m.material, toon]);
      const line = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, inks.get(w)) : new THREE.Mesh(m.geometry, inks.get(w));
      if (m.isSkinnedMesh) line.bind(m.skeleton, m.bindMatrix);
      line.position.copy(m.position); line.quaternion.copy(m.quaternion); line.scale.copy(m.scale);
      m.parent.add(line);
      lines.push(line);
    }
  }
  const set = (on) => {
    for (const [m, plain, toon] of swaps) m.material = on ? toon : plain;
    for (const l of lines) l.visible = on;
  };
  set(true);
  return set;
}
