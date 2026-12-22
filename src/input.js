// 키보드와 터치 버튼을 하나의 상태로 모은다.
//   누르고 있는 것: turn(-1 왼쪽 ~ 1 오른쪽), tuck, drift, boost, back(뒤 보기)
//   새로 누른 것: taps에 이름이 쌓인다 (left, right, up, jump ...). 물리 쪽에서 읽고 비운다
const KEYS = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'tuck', KeyS: 'tuck', ArrowUp: 'up', KeyW: 'up',
  Space: 'jump', KeyZ: 'drift', KeyX: 'drift', KeyK: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyC: 'back',
};

export function createInput() {
  const held = {};
  for (const n of ['left', 'right', 'up', 'tuck', 'jump', 'drift', 'boost', 'back']) held[n] = new Set();
  const input = {
    taps: new Set(),
    enabled: false, // 시작 화면에서는 받지 않는다
    get turn() { return (held.right.size ? 1 : 0) - (held.left.size ? 1 : 0); },
    get tuck() { return held.tuck.size > 0; },
    get drift() { return held.drift.size > 0; },
    get boost() { return held.boost.size > 0; },
    get back() { return held.back.size > 0; },
    clear() { for (const s of Object.values(held)) s.clear(); input.taps.clear(); },
  };
  const press = (name, id) => {
    if (!held[name].size && input.enabled) input.taps.add(name);
    held[name].add(id);
  };

  addEventListener('keydown', (e) => {
    const name = KEYS[e.code];
    if (!name || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!input.enabled) return;
    e.preventDefault(); // 방향키로 화면이 밀리지 않게
    if (!e.repeat) press(name, e.code);
  });
  addEventListener('keyup', (e) => { const name = KEYS[e.code]; if (name) held[name].delete(e.code); });
  addEventListener('blur', input.clear); // 창을 벗어난 사이 뗀 키가 눌린 채로 남지 않게

  for (const b of document.querySelectorAll('[data-key]')) {
    // 점프 버튼은 'jump up'처럼 두 역할을 갖는다: 땅에서는 점프, 공중에서는 공중제비
    const names = b.dataset.key.split(' ');
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      for (const n of names) press(n, 'p' + e.pointerId);
      b.classList.add('on');
    });
    const up = (e) => { for (const n of names) held[n].delete('p' + e.pointerId); b.classList.remove('on'); };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  return input;
}
