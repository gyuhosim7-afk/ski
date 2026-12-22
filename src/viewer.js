// 캐릭터를 게임과 같은 하늘/빛 아래에서 돌려 보는 화면
import './dusk.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSky } from './dusk.js';
import { createMountains } from './mountains.js';
import { loadGLTF } from './models.js';
import { toonify } from './toon.js';
import url from '../assets/models/character.glb?url';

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

const { scene: hero } = await loadGLTF(url);
hero.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
scene.add(hero);
const setToon = toonify(hero);
const style = document.getElementById('toon');
style.addEventListener('click', () => {
  const on = style.getAttribute('aria-pressed') !== 'true';
  style.setAttribute('aria-pressed', String(on));
  setToon(on);
});

const controls = new OrbitControls(camera, renderer.domElement);
controls.enablePan = false;
controls.enableDamping = true;
controls.minDistance = 2;
controls.maxDistance = 9;
controls.maxPolarAngle = 1.54;
controls.target.set(0, 0.84, 0);

const buttons = [...document.querySelectorAll('nav button')];
let mode = 'spin', goal = null;
const angle = () => Math.atan2(camera.position.x, camera.position.z);
function place(a) {
  const r = 4.9 * Math.max(1, 0.95 / camera.aspect);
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
  controls.update();
  // 빛은 늘 보는 쪽 왼쪽 위에서: 어느 방향이든 잘 보이게
  const a = angle() - 0.75;
  sun.position.set(Math.sin(a) * 7, 6, Math.cos(a) * 7);
  sky.position.copy(camera.position);
  mountains.position.copy(camera.position);
  renderer.render(scene, camera);
  window.ready = true;
});
