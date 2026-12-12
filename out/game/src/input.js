// Keyboard and mouse state. Tracks held keys for movement, queues one-shot actions (confirm,
// pause, restart) and pointer clicks for flare throws. All coordinates the game sees are logical
// (1280x720); the canvas's letterbox rect converts client pixels.

export const ACT = { CONFIRM: 1, PAUSE: 2, RESTART: 4, MUTE: 8 };

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
]);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  const clicks = [];
  const pointer = { x: -1, y: -1 };

  const toLogical = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.logicalWidth,
      y: ((clientY - rect.top) / rect.height) * canvas.logicalHeight,
    };
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) {
      if (MOVE_KEYS.has(e.code)) e.preventDefault();
      return;
    }
    held.add(e.code);
    if (e.code === 'Escape') actions |= ACT.PAUSE;
    else if (e.code === 'KeyM') actions |= ACT.MUTE;
    else if (e.code === 'KeyR') actions |= ACT.RESTART | ACT.CONFIRM;
    else actions |= ACT.CONFIRM;
    if (MOVE_KEYS.has(e.code) || e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointermove', (e) => {
    const p = toLogical(e.clientX, e.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const p = toLogical(e.clientX, e.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
    clicks.push(p);
    actions |= ACT.CONFIRM;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    /** Movement axes in -1..1 from WASD and arrow keys. */
    axes() {
      const x = (held.has('KeyD') || held.has('ArrowRight') ? 1 : 0) - (held.has('KeyA') || held.has('ArrowLeft') ? 1 : 0);
      const y = (held.has('KeyS') || held.has('ArrowDown') ? 1 : 0) - (held.has('KeyW') || held.has('ArrowUp') ? 1 : 0);
      return { x, y };
    },
    sprint: () => held.has('ShiftLeft') || held.has('ShiftRight'),
    pointer: () => pointer,
    /** Queued ACT bits since the last call. */
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    /** Clicked logical points since the last call (flare throws / screen advance). */
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
  };
}
