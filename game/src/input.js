// Ember Banner — input translation.
//
// The game thinks in a fixed 1280x800 stage; the player's window is
// whatever shape it happens to be. This module is the only place that
// knows about window pixels: it undoes the letterbox transform for
// mouse and touch alike, and forwards keyboard events with the keys
// the game owns kept away from the browser's own scrolling.
//
// Touch deserves care. A tap is a click, but a finger has no hover,
// so the first touch on a tile also moves the hover there — previews
// and intent telegraphs stay reachable on a tablet. A long press is
// the right-click: back out one step, the gesture every tactics
// player reaches for when a move was a mistake.
import { VIEW } from './config.js';

const LONG_PRESS_MS = 480;
const GAME_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', ' ',
]);

export function createInput(canvas, handlers) {
  function toStage(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / VIEW.width, rect.height / VIEW.height);
    const offsetX = (rect.width - VIEW.width * scale) / 2;
    const offsetY = (rect.height - VIEW.height * scale) / 2;
    return {
      x: (clientX - rect.left - offsetX) / scale,
      y: (clientY - rect.top - offsetY) / scale,
    };
  }

  canvas.addEventListener('mousemove', (event) => {
    const p = toStage(event.clientX, event.clientY);
    handlers.onMove(p.x, p.y);
  });

  canvas.addEventListener('mousedown', (event) => {
    const p = toStage(event.clientX, event.clientY);
    handlers.onClick(p.x, p.y, event.button);
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  let longPressTimer = null;
  let longPressFired = false;

  canvas.addEventListener('touchstart', (event) => {
    event.preventDefault();
    const touch = event.changedTouches[0];
    const p = toStage(touch.clientX, touch.clientY);
    handlers.onMove(p.x, p.y);
    longPressFired = false;
    longPressTimer = setTimeout(() => {
      longPressFired = true;
      handlers.onClick(p.x, p.y, 2); // long press = right-click
    }, LONG_PRESS_MS);
  }, { passive: false });

  canvas.addEventListener('touchmove', (event) => {
    event.preventDefault();
    const touch = event.changedTouches[0];
    const p = toStage(touch.clientX, touch.clientY);
    handlers.onMove(p.x, p.y);
  }, { passive: false });

  canvas.addEventListener('touchend', (event) => {
    event.preventDefault();
    if (longPressTimer) clearTimeout(longPressTimer);
    if (longPressFired) return;
    const touch = event.changedTouches[0];
    const p = toStage(touch.clientX, touch.clientY);
    handlers.onClick(p.x, p.y, 0);
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.key)) event.preventDefault();
    handlers.onKey(event.key);
  });
}
