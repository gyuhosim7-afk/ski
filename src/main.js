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
import { createInput } from './input.js';
import { Player } from './player.js';
import { ChaseCamera, Rider } from './rider.js';
import { Spray } from './spray.js';
import { baseY, centerX, groundY, tourX } from './track.js';
import tallUrl from '../assets/models/tree_tall.glb?url';
import smallUrl from '../assets/models/tree_small.glb?url';
import oldUrl from '../assets/models/tree_old.glb?url';
import tallLod from '../assets/models/lod/tree_tall.glb?url';
import smallLod from '../assets/models/lod/tree_small.glb?url';
import oldLod from '../assets/models/lod/tree_old.glb?url';

const cover = document.getElementById('cover');
const params = new URLSearchParams(location.search); // ?tour는 구경용 카메라. 확인용: ?s=500&freeze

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
  const HALF = 80, SIZE = 2048;
  sun.castShadow = true;
  sun.shadow.mapSize.set(SIZE, SIZE);
  Object.assign(sun.shadow.camera, { left: -HALF, right: HALF, top: HALF, bottom: -HALF, near: 1, far: 320 });
  sun.shadow.normalBias = 0.12;
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  // 그림자 영역을 카메라 앞으로 옮기되, 그림자맵 한 칸 단위로만 움직여 가장자리가 떨리지 않게
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), LIGHT_DIR).normalize();
  const up = new THREE.Vector3().crossVectors(LIGHT_DIR, right);
  const texel = (2 * HALF) / SIZE, c = new THREE.Vector3();
  return (focus) => {
    const snap = (axis) => Math.round(focus.dot(axis) / texel) * texel;
    c.set(0, 0, 0).addScaledVector(right, snap(right)).addScaledVector(up, snap(up))
      .addScaledVector(LIGHT_DIR, focus.dot(LIGHT_DIR));
    sun.target.position.copy(c);
    sun.position.copy(c).addScaledVector(LIGHT_DIR, 160);
  };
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
  const moveSun = setupLights(scene);
  const world = new World(scene, { tall, small, old }, props);

  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    // 세로 화면에서도 트랙 양옆이 보이도록 가로 시야각을 최소 52도로
    const minH = Math.tan(THREE.MathUtils.degToRad(26)) / camera.aspect;
    camera.fov = Math.min(THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(Math.tan(Math.PI / 6), minH))), 88);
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

  // ── 내려가기 ─────────────────────────────────
  function startPlay(hero) {
    const player = new Player(s0), input = createInput();
    const rider = new Rider(scene, hero, world), chase = new ChaseCamera(camera, world), spray = new Spray(scene, world);
    addEventListener('resize', () => { chase.baseFov = camera.fov; });
    const gauge = document.getElementById('gauge');
    const speedText = document.getElementById('speed'), hint = document.getElementById('hint');
    document.body.classList.add('playing');
    const go = () => { player.moving = true; hint.classList.add('done'); };
    input.onFirst = go;
    addEventListener('keydown', (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); go(); } });
    renderer.domElement.addEventListener('pointerdown', go);
    Object.assign(state, { player, input, rider, chase, go });
    let shown = -1, filled = -1;
    world.update(player.s, Infinity);
    return (dt) => {
      player.update(dt, input, world.obstacles(player.s));
      world.update(player.s);
      rider.update(dt, player, input);
      chase.update(dt, player);
      spray.update(dt, player);
      settle(chase.at.x, chase.at.y, chase.at.s);
      const kmh = Math.round(player.speed * 3.6);
      if (kmh !== shown) speedText.textContent = shown = kmh;
      const fill = player.boost > 0 ? player.boost / 1.1 : player.charge;
      if (fill !== filled) {
        gauge.style.transform = `scaleX(${filled = fill})`;
        gauge.classList.toggle('ready', player.boost > 0 || fill >= 0.3);
      }
    };
  }

  // ── 구경용 카메라 (?tour) ─────────────────────────
  function startTour() {
    state.s = s0;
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

  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = state.frozen ? 0 : Math.min((now - last) / 1000, 0.05); // 탭을 떠났다 와도 순간이동하지 않게
    last = now;
    state.time += dt;
    frame(dt);
    renderer.render(scene, camera);
    cover.classList.add('done');
  });
  window.ski = { state, frame, world, renderer, scene, camera, track };
}

start().catch((err) => {
  console.error(err);
  cover.textContent = '3D 화면을 시작하지 못했어요. 브라우저의 하드웨어 가속(WebGL)이 켜져 있는지 확인해 주세요.';
});
