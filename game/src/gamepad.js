// Ember Banner — gamepad support.
//
// Tactics on a pad is a solved problem: d-pad walks the cursor, A
// confirms, B backs out, bumpers cycle heroes, Y toggles the danger
// overlay, Start ends the turn. This module polls the first connected
// pad and translates button edges into the same key names the
// keyboard path already understands, so main.js needs no second input
// language and every pad action inherits the keyboard's behaviour —
// including its guards against acting during animations.
//
// Axes get a dead zone and a repeat delay: a held stick should walk
// the cursor at a readable pace, not teleport it across the board.
// Buttons are edge-triggered, so holding A never double-confirms a
// strike the player only meant to preview.
const BUTTON_KEYS = new Map([
  [0, 'Enter'], // A / Cross — confirm
  [1, 'Escape'], // B / Circle — back out
  [2, 'h'], // X / Square — help
  [3, 't'], // Y / Triangle — danger overlay
  [4, 'Tab'], // LB — previous hero (cycles like Tab)
  [5, 'Tab'], // RB — next hero
  [9, 'e'], // Start — end turn
  [12, 'ArrowUp'],
  [13, 'ArrowDown'],
  [14, 'ArrowLeft'],
  [15, 'ArrowRight'],
]);

const STICK_DEAD_ZONE = 0.55;
const STICK_REPEAT_MS = 190;

export function createGamepad(onKey) {
  let previousButtons = [];
  let stickReadyAt = 0;
  let announced = false;

  function poll(now) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = [...pads].find((p) => p && p.connected);
    if (!pad) {
      previousButtons = [];
      requestAnimationFrame(poll);
      return;
    }
    if (!announced) {
      announced = true;
      onKey('__gamepad_connected__');
    }
    pad.buttons.forEach((button, index) => {
      const wasPressed = previousButtons[index] === true;
      if (button.pressed && !wasPressed && BUTTON_KEYS.has(index)) {
        onKey(BUTTON_KEYS.get(index));
      }
      previousButtons[index] = button.pressed;
    });
    // Left stick as a second d-pad, rate-limited.
    if (now >= stickReadyAt) {
      const [ax = 0, ay = 0] = pad.axes;
      let key = null;
      if (ax < -STICK_DEAD_ZONE) key = 'ArrowLeft';
      else if (ax > STICK_DEAD_ZONE) key = 'ArrowRight';
      else if (ay < -STICK_DEAD_ZONE) key = 'ArrowUp';
      else if (ay > STICK_DEAD_ZONE) key = 'ArrowDown';
      if (key) {
        onKey(key);
        stickReadyAt = now + STICK_REPEAT_MS;
      }
    }
    requestAnimationFrame(poll);
  }

  requestAnimationFrame(poll);
  return {
    // Exposed for the help panel and tests: the mapping in words.
    describe() {
      return 'Pad: d-pad/stick cursor, A confirm, B back, bumpers cycle heroes, '
        + 'Y danger overlay, X help, Start end turn.';
    },
  };
}
