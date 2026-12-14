// Ember Banner — input: mouse and keyboard, translated into logical
// 1280x800 stage coordinates so the game logic never sees window pixels.
import { VIEW } from './config.js';

export function createInput(canvas, handlers) {
  function toStage(event) {
    // The stage is letterboxed inside the window; undo that transform.
    const rect = canvas.getBoundingClientRect();
    const scale = Math.min(rect.width / VIEW.width, rect.height / VIEW.height);
    const offsetX = (rect.width - VIEW.width * scale) / 2;
    const offsetY = (rect.height - VIEW.height * scale) / 2;
    return {
      x: (event.clientX - rect.left - offsetX) / scale,
      y: (event.clientY - rect.top - offsetY) / scale,
    };
  }

  canvas.addEventListener('mousemove', (event) => {
    const p = toStage(event);
    handlers.onMove(p.x, p.y);
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = toStage(event);
    handlers.onClick(p.x, p.y, event.button);
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', ' '].includes(event.key)) {
      event.preventDefault();
    }
    handlers.onKey(event.key);
  });
}
