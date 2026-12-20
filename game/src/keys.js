// Keyboard + mouse input. Arrows (or WASD) fly the plane, Shift/Ctrl work the
// throttle, dragging the mouse steers like a stick, and P / M / R / Enter run
// pause, mute, restart and start. Keys are tracked as a live set so holding a
// key steers continuously; edge presses (pause, restart) are consumed once.
export function makeInput(canvas) {
  const down = new Set();
  const pressed = new Set();
  let dragX = 0; // -1..1 from the current mouse drag
  let dragY = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    if (!e.repeat) pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    down.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  });
  window.addEventListener('keyup', (e) => {
    down.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
  });
  window.addEventListener('blur', () => {
    down.clear();
    dragging = false;
    dragX = 0;
    dragY = 0;
  });

  canvas.addEventListener('mousedown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    dragX = Math.max(-1, Math.min(1, dragX + (e.clientX - lastX) / 160));
    dragY = Math.max(-1, Math.min(1, dragY + (e.clientY - lastY) / 160));
    lastX = e.clientX;
    lastY = e.clientY;
  });
  window.addEventListener('mouseup', () => {
    dragging = false;
    dragX = 0;
    dragY = 0;
  });

  const has = (...keys) => keys.some((k) => down.has(k));

  return {
    // -1..1 bank command: positive banks right. Mouse drag adds to the keys.
    bank() {
      let b = 0;
      if (has('ArrowLeft', 'a')) b -= 1;
      if (has('ArrowRight', 'd')) b += 1;
      return Math.max(-1, Math.min(1, b + dragX));
    },
    // -1..1 pitch command: positive climbs. Dragging down pulls the nose up.
    pitch() {
      let p = 0;
      if (has('ArrowUp', 'w')) p += 1;
      if (has('ArrowDown', 's')) p -= 1;
      return Math.max(-1, Math.min(1, p - dragY));
    },
    // -1, 0 or 1 throttle command: Shift up, Control down.
    throttle() {
      if (has('Shift')) return 1;
      if (has('Control')) return -1;
      return 0;
    },
    // True once per physical press; the caller clears it by reading.
    wasPressed(key) {
      return pressed.has(key);
    },
    endFrame() {
      pressed.clear();
    },
  };
}
