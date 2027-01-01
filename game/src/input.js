// Keyboard and pointer input. Held state (lane steering, the power/sweep key) is read every
// frame; one-shot presses (curl direction, pause, confirm) are queued so a tap between frames
// is never lost. Holding the confirm key after a screen change is suppressed until released,
// so the press that starts a match never also starts charging the first stone.

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CURL_UP = new Set(['ArrowLeft', 'KeyA']);
const CURL_DOWN = new Set(['ArrowRight', 'KeyD']);
const PAUSE = new Set(['KeyP', 'Escape']);
const HOLD = new Set(['Space', 'Enter']);

export function createInput(target) {
  let up = false;
  let down = false;
  let held = false;
  let suppressed = false;
  let curl = 0;
  let pause = false;
  let confirm = false;
  let pointerY = null;
  let pointerAt = 0;

  window.addEventListener('keydown', (event) => {
    if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (CURL_UP.has(event.code)) {
      if (!event.repeat) curl = -1;
    } else if (CURL_DOWN.has(event.code)) {
      if (!event.repeat) curl = 1;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) pause = true;
    } else if (HOLD.has(event.code)) {
      if (!event.repeat) confirm = true;
      if (!suppressed) held = true;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
    else if (HOLD.has(event.code)) {
      held = false;
      suppressed = false;
    }
  });
  window.addEventListener('blur', () => {
    up = false;
    down = false;
    held = false;
    suppressed = false;
  });
  target.addEventListener('pointermove', (event) => {
    pointerY = event.clientY;
    pointerAt = performance.now();
  });
  target.addEventListener('pointerdown', (event) => {
    confirm = true;
    if (!suppressed) held = true;
    event.preventDefault();
  });
  window.addEventListener('pointerup', () => {
    held = false;
    suppressed = false;
  });
  target.addEventListener('pointerleave', () => {
    pointerY = null;
  });

  return {
    /** Movement along the lane: +1 down the sheet, -1 up. */
    move() {
      return (down ? 1 : 0) - (up ? 1 : 0);
    },
    /** Whether the power / sweep key is held right now. */
    space() {
      return held;
    },
    /** Client y of the pointer while it is aimed with the mouse, or null when the mouse is idle. */
    pointerY() {
      if (pointerY === null) return null;
      if (held || performance.now() - pointerAt < 4000) return pointerY;
      return null;
    },
    /** Take the queued curl request (-1 up, 1 down, 0 none). */
    takeCurl() {
      const value = curl;
      curl = 0;
      return value;
    },
    takePause() {
      const value = pause;
      pause = false;
      return value;
    },
    takeConfirm() {
      const value = confirm;
      confirm = false;
      return value;
    },
    /** After a confirm starts a match: wait for the key/pointer to be released before holding. */
    suppressHold() {
      suppressed = true;
      held = false;
    },
    /** Forget any held state (used when leaving a screen). */
    releaseAll() {
      held = false;
      up = false;
      down = false;
    },
  };
}
