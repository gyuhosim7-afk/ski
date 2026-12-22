// 주인공: character.glb를 불러오고 동작을 부드럽게 이어 재생한다 (앞이 +Z)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadGLTF } from './models.js';
import url from '../assets/models/character.glb?url';

// loop: 계속 반복. hold: 이 시각(초)까지 한 번 재생한 뒤 거기부터 끝까지를 반복 (턴은 기운 채로 버틴다)
// fade: 이 동작으로 넘어올 때 섞는 시간(초)
export const ACTIONS = {
  idle: { loop: true, fade: 0.35 },
  ski: { loop: true, fade: 0.25 },
  turn_left: { hold: 0.4, fade: 0.15 },
  turn_right: { hold: 0.4, fade: 0.15 },
  tuck: { loop: true, fade: 0.22 },
  jump: { fade: 0.08 },
  air: { loop: true, fade: 0.15 },
  trick_spin: { fade: 0.08 },
  trick_flip: { fade: 0.08 },
  land: { fade: 0.08 },
  crash: { fade: 0.08 },
  getup: { fade: 0.1 },
};

// 같은 뼈대를 쓰는 조각들을 꼭짓점 색으로 합쳐 한 번에 그린다 (재질 22개 -> 그리기 호출 1번)
function mergeSkin(root) {
  const parts = [];
  root.traverse((o) => { if (o.isSkinnedMesh) parts.push(o); });
  const [first] = parts;
  const geos = parts.map((o) => {
    const g = o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(name)) g.deleteAttribute(name);
    const n = g.attributes.position.count, col = new Float32Array(n * 3), { r, g: gg, b } = o.material.color;
    for (let i = 0; i < n; i++) col.set([r, gg, b], i * 3);
    return g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  });
  const mesh = new THREE.SkinnedMesh(mergeGeometries(geos), new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'Hero';
  first.parent.add(mesh);
  mesh.bind(first.skeleton, first.bindMatrix);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false; // 뼈로 움직이면 원래 크기 상자를 벗어난다
  for (const o of parts) o.removeFromParent();
}

export async function loadCharacter() {
  const { scene: root, animations } = await loadGLTF(url);
  mergeSkin(root);
  const mixer = new THREE.AnimationMixer(root);
  const tracks = {};
  for (const clip of animations) {
    const action = mixer.clipAction(clip);
    const info = ACTIONS[clip.name];
    action.setLoop(info.loop ? THREE.LoopRepeat : THREE.LoopOnce);
    action.clampWhenFinished = true;
    tracks[clip.name] = { action, clip, info, weight: 0 };
  }
  let current = null, fade = 0;

  const hero = {
    root,
    mixer,
    get name() { return current?.clip.name; },
    get time() { return current?.action.time ?? 0; },
    // 한 번짜리 동작이 끝까지 갔는지
    get done() {
      if (!current || current.info.loop || current.info.hold) return false;
      return current.action.timeScale < 0 ? current.action.time <= 1e-3 : current.action.time >= current.clip.duration - 1e-3;
    },
    duration: (name) => tracks[name].clip.duration,

    // time: 이 시간(초)에 맞춰 빠르기를 바꾼다. reverse: 거꾸로 (스핀을 반대쪽으로)
    play(name, seconds = ACTIONS[name].fade, { time, reverse } = {}) {
      const next = tracks[name];
      if (next === current && (next.info.loop || next.info.hold)) return;
      // 아직 섞여 있는 반복 동작으로 되돌아올 때는 이어서 재생해야 튀지 않는다
      if (!(next.weight > 0 && (next.info.loop || next.info.hold))) {
        next.action.reset().play();
        next.action.timeScale = (time ? next.clip.duration / time : 1) * (reverse ? -1 : 1);
        if (reverse) next.action.time = next.clip.duration;
      }
      if (!current) next.weight = 1;
      current = next;
      fade = seconds;
    },

    update(dt) {
      // 비중을 직접 옮겨서 합이 늘 1이 되게 한다. 섞는 도중에 또 바뀌어도 튀지 않는다
      const old = current.weight;
      const now = fade > 0 ? Math.min(1, old + dt / fade) : 1;
      for (const t of Object.values(tracks)) {
        if (t === current) t.weight = now;
        else if (t.weight > 0) t.weight = old < 1 ? t.weight * (1 - now) / (1 - old) : 0;
        if (t !== current && t.weight < 1e-3) { t.weight = 0; if (t.action.isRunning() || t.action.paused) t.action.stop(); }
        t.action.setEffectiveWeight(t.weight);
        const { hold } = t.info;
        if (hold && t.weight > 0 && t.action.time + dt >= t.clip.duration) t.action.time -= t.clip.duration - hold;
      }
      mixer.update(dt);
    },

    // 섞지 않고 정해진 순간의 자세로 (확인용)
    pose(name, time) {
      for (const t of Object.values(tracks)) { t.action.stop(); t.weight = 0; }
      current = tracks[name];
      current.weight = 1;
      current.action.reset().play().setEffectiveWeight(1);
      current.action.time = Math.min(time, current.clip.duration - 1e-4);
      mixer.update(0);
    },
  };
  return hero;
}
