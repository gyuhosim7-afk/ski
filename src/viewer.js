// 캐릭터와 동작을 게임과 같은 하늘/빛 아래에서 돌려 보는 화면
import './dusk.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSky } from './dusk.js';
import { createMountains } from './mountains.js';
import { loadCharacter } from './character.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#d9b0d4', 12, 90);
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 2600);
const sky = createSky(), mountains = createMountains();
scene.add(sky, mountains, new THREE.HemisphereLight('#b3abec', '#bfa6d2', 2.7));
const sun = new THREE.DirectionalLight('#ffe4b0', 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 20 });
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const floor = new THREE.Mesh(new THREE.CircleGeometry(120, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#f7f5ff' }));
floor.receiveShadow = true;
scene.add(floor);

const hero = await loadCharacter();
scene.add(hero.root);

// 버튼마다 보여 줄 순서: [동작, 초]. 초가 없으면 동작이 끝날 때까지
const MOVES = {
  all: ['이어서 보기', [['idle', 2.5], ['ski', 1.8], ['turn_left', 1.4], ['ski', 0.5], ['turn_right', 1.4], ['ski', 0.6], ['tuck', 1.6], ['jump'], ['air', 0.4], ['trick_spin'],
    ['air', 0.3], ['land'], ['ski', 1.0], ['jump'], ['air', 0.3], ['trick_flip'], ['air', 0.3], ['land'], ['ski', 1.2], ['crash'], ['crash', 1.0], ['getup'], ['ski', 1.2]]],
  idle: ['대기', [['idle', 60]]],
  ski: ['활강', [['ski', 60]]],
  turn_left: ['왼쪽 턴', [['ski', 0.7], ['turn_left', 1.6]]],
  turn_right: ['오른쪽 턴', [['ski', 0.7], ['turn_right', 1.6]]],
  tuck: ['웅크리기', [['tuck', 60]]],
  jump: ['점프', [['ski', 0.8], ['jump'], ['air', 0.5], ['land']]],
  air: ['공중', [['air', 60]]],
  trick_spin: ['스핀', [['air', 0.5], ['trick_spin']]],
  trick_flip: ['공중제비', [['air', 0.5], ['trick_flip']]],
  land: ['착지', [['air', 0.7], ['land'], ['ski', 0.6]]],
  crash: ['넘어지기', [['ski', 0.8], ['crash'], ['crash', 1.2]]],
  getup: ['일어나기', [['crash', 0.8], ['getup'], ['ski', 0.8]]],
};
let steps = [], at = 0, spent = 0, height = 0;
const flying = (name) => name === 'air' || name.startsWith('trick');
function enter(i) {
  at = i % steps.length;
  spent = 0;
  const [name] = steps[at];
  if (name === 'crash' && hero.name !== 'ski') { if (hero.name !== 'crash') hero.pose('crash', 9); } // 넘어진 채로 기다리기
  else hero.play(name);
}
function advance(dt) {
  const [name, seconds] = steps[at];
  spent += dt;
  if (seconds ? spent >= seconds : hero.done) enter(at + 1);
  hero.update(dt);
  // 동작은 제자리라서 뜨는 높이는 여기서 준다 (게임에서는 물리가 맡는다)
  const t = hero.time, smooth = THREE.MathUtils.smoothstep;
  height = flying(hero.name) ? 0.8 : hero.name === 'jump' ? 0.8 * smooth(t, 0.24, 0.5) : hero.name === 'land' ? 0.8 * (1 - Math.min(1, t / 0.1) ** 2) : 0;
  hero.root.position.y += (height - hero.root.position.y) * (hero.name === 'land' ? 1 : Math.min(1, dt * 18));
}
const moves = document.getElementById('moves');
for (const [id, [label, list]] of Object.entries(MOVES)) {
  const b = document.createElement('button');
  b.textContent = label;
  b.dataset.move = id;
  b.addEventListener('click', () => {
    for (const x of moves.children) x.setAttribute('aria-pressed', String(x === b));
    steps = list;
    enter(0);
  });
  moves.append(b);
}
moves.querySelector(`[data-move="${new URLSearchParams(location.search).get('move') || 'all'}"]`).click();

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 2;
controls.maxDistance = 9;
controls.maxPolarAngle = 1.54;
controls.target.set(0, 0.78, 0);

const buttons = [...document.querySelectorAll('#view button')];
let mode = 'spin', goal = null;
const angle = () => Math.atan2(camera.position.x, camera.position.z);
function place(a) {
  const r = 6.2 * Math.max(1, 0.95 / camera.aspect);
  camera.position.set(Math.sin(a) * r, 1.45, Math.cos(a) * r);
}
function select(b) {
  mode = b ? b.id : null;
  goal = b?.dataset.deg ? THREE.MathUtils.degToRad(Number(b.dataset.deg)) : null;
  for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
}
for (const b of buttons) b.addEventListener('click', () => select(b));
controls.addEventListener('start', () => select(null));

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', () => { resize(); place(angle()); });
resize();
const start = document.getElementById(location.hash.slice(1)) || document.getElementById(matchMedia('(prefers-reduced-motion: reduce)').matches ? 'front' : 'spin');
select(start);
place(goal ?? 0.5);

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  if (mode === 'spin') place(angle() + dt * 0.6);
  else if (goal !== null) {
    const d = Math.atan2(Math.sin(goal - angle()), Math.cos(goal - angle()));
    place(angle() + d * Math.min(1, dt * 7));
  }
  if (window.frozen) return; // 확인용 연속 장면을 찍는 동안
  advance(dt);
  controls.update();
  // 빛은 늘 보는 쪽 왼쪽 위에서: 어느 방향이든 잘 보이게
  const a = angle() - 0.75;
  sun.position.set(Math.sin(a) * 7, 6, Math.cos(a) * 7);
  sky.position.copy(camera.position);
  mountains.position.copy(camera.position);
  renderer.render(scene, camera);
  window.ready = true;
});
window.viewer = { hero, camera, renderer, scene, sun, sky, mountains };
