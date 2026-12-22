// 게임 한 판의 흐름: 시작 화면 -> 타기 -> 눈사태에 묻히면 끝 -> 다시. 화면 글자와 소리도 여기서 맡는다.
import * as THREE from 'three';
import { createInput } from './input.js';
import { DRIFT_READY, Player } from './player.js';
import { Avalanche } from './avalanche.js';
import { ChaseCamera, Rider, frontView } from './rider.js';
import { Slide } from './slide.js';
import { Sound } from './sound.js';
import { Spray } from './spray.js';
import { Trail } from './trail.js';

const BEST_KEY = 'ski.best';
const $ = (id) => document.getElementById(id);
// 저장이 막힌 브라우저에서도 게임은 돌아가야 한다
const loadBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
const saveBest = (m) => { try { localStorage.setItem(BEST_KEY, m); } catch { /* 이번 판에서만 기억한다 */ } };
const meters = (m) => m.toLocaleString('ko-KR') + 'm';

export function createGame({ scene, camera, world, hero, props, state, s0, seed }) {
  const player = new Player(s0), avalanche = new Avalanche(s0), input = createInput(), sound = new Sound();
  const rider = new Rider(scene, hero, world), chase = new ChaseCamera(camera, world);
  const spray = new Spray(scene, world), trail = new Trail(scene, world), slide = new Slide(scene, world, props, world.treeMat);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let phase = 'title', since = 0, best = loadBest(), blend = 1, toastLeft = 0;
  const from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 60 };

  const setPhase = (name) => {
    phase = name;
    since = 0;
    document.body.dataset.phase = name;
    input.enabled = name === 'ride';
    input.clear();
  };
  // 지금 카메라 자리에서 새 자리로 부드럽게 넘어간다
  const cut = () => { from.pos.copy(camera.position); from.quat.copy(camera.quaternion); from.fov = camera.fov; from.origin = world.origin; blend = 0; };

  const fresh = () => {
    world.setCourse(seed ?? Math.floor(Math.random() * 1e6));
    player.reset(s0);
    avalanche.reset(s0);
    trail.reset();
    rider.reset();
    world.update(player.s, Infinity);
  };
  const begin = () => {
    sound.start();
    sound.play('go');
    if (phase === 'over') { fresh(); chase.ready = false; blend = 1; } else cut();
    setPhase('ride');
    player.moving = true;
    $('toast').className = 'hud';
  };
  const finish = () => {
    const run = Math.max(0, Math.floor(player.s - s0)), record = run > best;
    if (record) saveBest(best = run);
    player.bury();
    sound.play('over');
    if (record) sound.play('record');
    $('result').textContent = meters(run);
    $('record').textContent = record ? '새 최고 기록!' : `최고 기록 ${meters(best)}`;
    $('record').classList.toggle('new', record);
    cut();
    setPhase('over');
  };
  const toast = (text, bad) => {
    $('toast').textContent = text;
    $('toast').className = 'hud show' + (bad ? ' bad' : '');
    toastLeft = 1.3;
  };

  const handle = (e) => {
    const { type } = e;
    if (type === 'trick') {
      const spins = e.tricks.filter((t) => t === 'spin').length, flips = e.tricks.length - spins;
      const names = [spins && (spins > 1 ? `스핀 ${spins}번` : '스핀'), flips && (flips > 1 ? `공중제비 ${flips}번` : '공중제비')].filter(Boolean);
      toast(names.join(' + ') + ' 성공!');
      sound.play('trick', e.tricks.length);
    } else if (type === 'crash') {
      toast(e.why === 'trick' ? '다 돌기 전에 착지했어요' : '꽈당!', true);
      sound.play('crash');
      spray.burst(player, 70);
      chase.kick = 1;
    } else if (type === 'land') {
      sound.play('land', Math.min(1, e.air));
      spray.burst(player, 14 + e.air * 22);
      chase.kick = Math.max(chase.kick, Math.min(0.4, e.air * 0.3));
    } else if (type === 'grab') {
      sound.play('grab', e.power);
      rider.squash = 0.45 + 0.55 * e.power;
      chase.punch = e.power;
      spray.burst(player, 10 + e.power * 26);
    } else sound.play(type);
  };

  // ── 화면 글자: 바뀐 것만 고친다 ────────────────────
  const shown = {};
  const set = (key, value, write) => { if (shown[key] !== value) write(shown[key] = value); };
  const hud = () => {
    set('kmh', Math.round(player.speed * 3.6), (v) => { $('speed').textContent = v; });
    set('run', Math.max(0, Math.floor(player.s - s0)), (v) => { $('distance').textContent = meters(v); });
    set('best', best, (v) => { $('best').textContent = v ? `최고 ${meters(v)}` : ''; });
    set('gap', Math.max(0, Math.round(avalanche.gap - 2)), (v) => { $('gap').textContent = `${v}m`; });
    set('near', avalanche.gap < 30, (v) => $('chaser').classList.toggle('near', v));
    set('fuel', Math.round(player.fuel * 100), (v) => { $('fuel').style.transform = `scaleX(${v / 100})`; });
    set('burn', player.burning, (v) => $('fuel').classList.toggle('burn', v));
    set('charge', Math.round(player.charge * 50), (v) => { $('charge').style.transform = `scaleX(${v / 50})`; });
    set('ready', player.charge >= DRIFT_READY, (v) => $('charge').classList.toggle('ready', v));
  };

  const setMute = (on) => { sound.mute(on); $('mute').textContent = on ? '소리 켜기' : '소리 끄기'; };
  $('mute').addEventListener('click', () => { sound.start(); setMute(!sound.muted); $('mute').blur(); });
  $('start').addEventListener('click', begin);
  $('again').addEventListener('click', begin);
  addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyM') { sound.start(); setMute(!sound.muted); return; }
    if (e.code === 'KeyR' && phase !== 'title') { if (phase === 'ride') setPhase('over'); begin(); return; }
    const go = e.code === 'Space' || e.code === 'Enter';
    if (!go || phase === 'ride' || e.target.closest?.('button')) return; // 버튼 위의 스페이스는 버튼이 처리한다
    e.preventDefault();
    if (phase === 'title' || since > 0.7) begin(); // 점프를 연타하다 결과 화면을 바로 넘기지 않게
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) sound.ctx?.suspend(); else if (phase !== 'title') sound.ctx?.resume(); });

  fresh();
  setPhase('title');
  Object.assign(state, { player, avalanche, input, rider, chase, trail, slide, sound, begin, finish });
  Object.defineProperties(state, { phase: { get: () => phase }, best: { get: () => best } });

  const here = new THREE.Vector3(), quat = new THREE.Quaternion();
  return (dt) => {
    since += dt;
    if (phase !== 'title') player.update(dt, input, world.obstacles(player.s));
    if (phase === 'ride') avalanche.update(dt, player);
    else if (phase === 'over') { // 주인공을 덮고 멈춘다
      avalanche.speed = Math.max(0, Math.min(avalanche.speed, (player.s + 0.5 - avalanche.s) * 3));
      avalanche.s += avalanche.speed * dt;
    }
    world.update(player.s);
    for (const e of player.events) handle(e);
    player.events.length = 0;
    if (phase === 'ride' && avalanche.caught) finish();

    rider.update(dt, player, input);
    trail.update(player);
    spray.update(dt, player);

    // 카메라
    const danger = phase === 'ride' ? Math.max(0, 1 - avalanche.gap / 42) : 0;
    chase.shake = calm ? 0 : danger ** 2 * 0.24;
    if (phase === 'ride') chase.update(dt, player, avalanche.gap, input.back);
    else if (phase === 'title') frontView(camera, world, player, { dist: camera.aspect > 1.15 ? 4.7 : 6.4, height: 1.35, angle: 0.42 + 0.16 * Math.sin(state.time * 0.35), aim: 1.0, side: true, fov: chase.baseFov * 0.72 }, chase.at);
    else frontView(camera, world, player, { dist: 18, height: 6, angle: 0.22 + since * 0.02, aim: 1.2, fov: chase.baseFov }, chase.at);
    if (blend < 1) {
      blend = Math.min(1, blend + dt / 1.1);
      const k = blend * blend * (3 - 2 * blend);
      here.copy(camera.position); quat.copy(camera.quaternion);
      if (from.origin === world.origin) {
        camera.position.lerpVectors(from.pos, here, k);
        camera.quaternion.slerpQuaternions(from.quat, quat, k);
        camera.fov = from.fov + (camera.fov - from.fov) * k;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      }
    }
    slide.update(dt, avalanche, camera, phase !== 'ride' || input.back || blend < 1 || avalanche.gap < 34, phase === 'ride' && !input.back);
    sound.update(player, avalanche.gap, phase === 'ride');
    if (toastLeft > 0 && (toastLeft -= dt) <= 0) $('toast').className = 'hud';
    if (phase === 'ride') hud();
    return chase.at;
  };
}
