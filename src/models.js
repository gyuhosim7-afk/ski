import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const loader = new GLTFLoader();

export function loadGLTF(url) {
  if (!url.startsWith('data:')) return loader.loadAsync(url);
  const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  return loader.parseAsync(bytes.buffer, '');
}

// 단색 재질들을 꼭짓점 색으로 구워 지오메트리 하나로 합친다 -> 종류당 그리기 호출 1번
export async function loadBaked(url) {
  return bake((await loadGLTF(url)).scene, () => true);
}

// 스스로 빛나는 부분(창문)은 따로 돌려준다
export async function loadProp(url) {
  const { scene } = await loadGLTF(url);
  const shines = (m) => m.emissive && m.emissive.r > 0;
  return { body: bake(scene, (m) => !shines(m)), glow: bake(scene, shines) };
}

function bake(scene, wanted) {
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((o) => {
    if (!o.isMesh || !wanted(o.material)) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    const { r, g: gg, b } = o.material.color;
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([r, gg, b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    parts.push(g);
  });
  if (!parts.length) return null;
  const merged = mergeGeometries(parts);
  merged.computeBoundingSphere();
  return merged;
}
