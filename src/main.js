import './dusk.js'; // 안개 셰이더를 다른 재질보다 먼저 바꿔 둔다
import * as THREE from 'three';
import { createSky, LIGHT_DIR } from './dusk.js';
import { createMountains } from './mountains.js';
import { createSnowfall } from './snowfall.js';
import { loadBaked } from './models.js';
import { loadProps } from './props.js';
import { World } from './world.js';
import * as track from './track.js';
import { loadCharacter } from './character.js';
import { createGame } from './game.js';
import { Quality } from './quality.js';
import { baseY, centerX, groundY, tourX } from './track.js';
import tallUrl from '../assets/models/tree_tall.glb?url';
import smallUrl from '../assets/models/tree_small.glb?url';
import oldUrl from '../assets/models/tree_old.glb?url';
import tallLod from '../assets/models/lod/tree_tall.glb?url';
import smallLod from '../assets/models/lod/tree_small.glb?url';
import oldLod from '../assets/models/lod/tree_old.glb?url';

const cover = document.getElementById('cover');
const params = new URLSearchParams(location.search); // ?tour는 구경용 카메라. 확인용: ?s=500&freeze&seed=7

function setupRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  document.body.prepend(renderer.domElement);
  return renderer;
}

function setupLights(scene) {
  // 하늘빛이 연보라라서 해가 닿지 않는 눈은 저절로 연보라 그림자가 된다
  scene.add(new THREE.HemisphereLight('#a79ee6', '#b59ccf', 2.75));
  const sun = new THREE.DirectionalLight('#ffe4a6', 5.0);
  const HALF = 80;
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: 320 });
  sun.shadow.normalBias = 0.12;
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // 그림자 영역을 카메라 앞으로 옮기되, 그림자맵 한 칸 단위로만 움직여 가장자리가 떨리지 않게
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), LIGHT_DIR).normalize();
  const up = new THREE.Vector3().crossVectors(LIGHT_DIR, right);
  const c = new THREE.Vector3();
  const moveSun = (focus) => {
    const texel = (2 * HALF) / sun.shadow.mapSize.x;
    const snap = (axis) => Math.round(focus.dot(axis) / texel) * texel;
    c.set(0, 0, 0).addScaledVector(right, snap(right)).addScaledVector(up, snap(up))
      .addScaledVector(LIGHT_DIR, focus.dot(LIGHT_DIR));
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(LIGHT_DIR, 160);
  };
  const setShadow = (size) => {
    if (sun.shadow.mapSize.x === size) return;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  };
  return { moveSun, setShadow };
}

async function start() {
  const renderer = setupRenderer();
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#d9b0d4', 40, 395);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 2600);

  const pair = async (hi, lo) => {
    const [high, low] = await Promise.all([loadBaked(hi), loadBaked(lo)]);
    return { high, low };
  };
  const heroLoading = params.has('tour') ? null : loadCharacter();
  const [tall, small, old, props] = await Promise.all([pair(tallUrl, tallLod), pair(smallUrl, smallLod), pair(oldUrl, oldLod), loadProps()]);

  const sky = createSky(), mountains = createMountains(), snow = createSnowfall();
  scene.add(sky, mountains, snow.points);
  const { moveSun, setShadow } = setupLights(scene);
  const world = new World(scene, { tall, small, old }, props);

  let baseFov = 60;
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    // 세로 화면에서도 트랙 양옆이 보이도록 가로 시야각을 최소 52도로
    const minH = Math.tan(THREE.MathUtils.degToRad(26)) / camera.aspect;
    baseFov = camera.fov = Math.min(THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(Math.tan(Math.PI / 6), minH))), 88);
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const s0 = Number(params.get('s')) || 0;
  const state = { time: 0, frozen: params.has('freeze') };
  // 카메라가 자리를 잡은 뒤: 하늘과 산, 내리는 눈, 그림자 영역을 따라 옮긴다
  const focus = new THREE.Vector3();
  const settle = (x, y, s) => {
    sky.position.copy(camera.position);
    mountains.position.copy(camera.position);
    snow.update(state.time, x, y, s, renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
    moveSun(world.toScene(centerX(s + 55), baseY(s + 55), s + 55, focus));
  };
  const frame = params.has('tour') ? startTour() : startPlay(await heroLoading);

  function startPlay(hero) {
    const seed = params.has('seed') ? Number(params.get('seed')) : undefined;
    const step = createGame({ scene, camera, world, hero, props, state, s0, seed });
    addEventListener('resize', () => { state.chase.baseFov = baseFov; });
    return (dt) => {
      const at = step(dt);
      settle(at.x, at.y, at.s);
    };
  }

  // ── 구경용 카메라 (?tour) ─────────────────────────
  function startTour() {
    state.s = s0;
    world.setCourse(0, tourX);
    const smoothY = (s) => { // 눈 언덕은 부드럽게 넘고, 땅속으로는 들어가지 않게
      let y = 0;
      for (let k = -2; k <= 5; k++) y += groundY(tourX(s + k * 2), s + k * 2);
      return Math.max(y / 8, groundY(tourX(s), s) - 0.8);
    };
    const look = new THREE.Vector3();
    world.update(state.s, Infinity);
    return (dt) => {
      state.s += 13 * dt;
      world.update(state.s);
      const { s, time } = state;
      const x = tourX(s), y = smoothY(s) + 3.1 + 0.08 * Math.sin(time * 1.1);
      world.toScene(x, y, s, camera.position);
      const a = s + 30;
      world.toScene(tourX(a) * 0.75 + tourX(s + 60) * 0.25, y + (baseY(a) - baseY(s)) * 0.5, a, look);
      camera.lookAt(look);
      camera.rotateZ((tourX(s + 14) - 2 * tourX(s) + tourX(s - 14)) * -0.035); // 굽이에서 살짝 기울기
      camera.updateMatrixWorld();
      settle(x, y, s);
    };
  }

  const quality = new Quality(renderer, setShadow, resize);
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = state.frozen ? 0 : Math.min((now - last) / 1000, 0.05); // 탭을 떠났다 와도 순간이동하지 않게
    const before = last;
    last = now;
    if (!state.frozen) quality.tick(now - before);
    state.time += dt;
    frame(dt);
    renderer.render(scene, camera);
    cover.classList.add('done');
  });
  window.ski = { state, frame, world, renderer, scene, camera, track, quality };
}

start().catch((err) => {
  console.error(err);
  cover.textContent = '3D 화면을 시작하지 못했어요. 브라우저의 하드웨어 가속(WebGL)이 켜져 있는지 확인해 주세요.';
});
