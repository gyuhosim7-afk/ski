// 키보드와 터치 버튼을 하나의 상태로 모은다: turn(-1 왼쪽 ~ 1 오른쪽), tuck, drift
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'tuck', KeyS: 'tuck', KeyZ: 'drift', KeyX: 'drift', KeyK: 'drift' };

export function createInput() {
  const held = { left: new Set(), right: new Set(), tuck: new Set(), drift: new Set() };
  const input = {
    get turn() { return (held.right.size ? 1 : 0) - (held.left.size ? 1 : 0); },
    get tuck() { return held.tuck.size > 0; },
    get drift() { return held.drift.size > 0; },
    onFirst: null, // 처음 누른 순간 한 번
  };
  const press = (name, id) => {
    held[name].add(id);
    input.onFirst?.();
    input.onFirst = null;
  };
  const clear = () => { for (const s of Object.values(held)) s.clear(); };

  addEventListener('keydown', (e) => {
    const name = KEYS[e.code];
    if (!name || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); // 방향키로 화면이 밀리지 않게
    press(name, e.code);
  });
  addEventListener('keyup', (e) => { const name = KEYS[e.code]; if (name) held[name].delete(e.code); });
  addEventListener('blur', clear); // 창을 벗어난 사이 뗀 키가 눌린 채로 남지 않게

  for (const b of document.querySelectorAll('[data-key]')) {
    const name = b.dataset.key;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      press(name, 'p' + e.pointerId);
      b.classList.add('on');
    });
    const up = (e) => { held[name].delete('p' + e.pointerId); b.classList.remove('on'); };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(type, up);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  return input;
}
