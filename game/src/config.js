// Ember Banner — global tuning: logical screen size, board geometry and palette.
// The whole game is drawn on a fixed 1280x800 stage and scaled to the window,
// so every rule and layout number below is resolution independent.

export const VIEW = { width: 1280, height: 800 };

export const BOARD = {
  cols: 12,
  rows: 9,
  tileW: 88,          // tile width on screen
  tileH: 49,          // tile height on screen (the 3/4 squash)
  shear: 13,          // each row slides right by this much: the angled battlefield
  originX: 96,
  originY: 140,
  elevStep: 15,       // pixels a raised tile (hill / ruin) lifts its top face
};

/** Screen position of a tile's top-left corner, before elevation lift. */
export function tileOrigin(gx, gy) {
  return {
    x: BOARD.originX + gx * BOARD.tileW + gy * BOARD.shear,
    y: BOARD.originY + gy * BOARD.tileH,
  };
}

/** Screen centre of a tile's top face, lifted by its elevation. */
export function tileCenter(gx, gy, elev = 0) {
  const o = tileOrigin(gx, gy);
  return {
    x: o.x + BOARD.tileW / 2 + BOARD.shear / 2,
    y: o.y + BOARD.tileH / 2 - elev * BOARD.elevStep,
  };
}

/** Inverse of tileOrigin for mouse picking (elevation ignored; units are picked first). */
export function screenToTile(px, py) {
  const gy = Math.floor((py - BOARD.originY) / BOARD.tileH);
  const gx = Math.floor((px - BOARD.originX - gy * BOARD.shear) / BOARD.tileW);
  return { gx, gy };
}

export const PALETTE = {
  ink: '#171221',
  panel: 'rgba(24,18,38,0.96)',
  panelEdge: '#e8b34b',
  panelEdgeSoft: 'rgba(232,179,75,0.45)',
  text: '#f6ecd7',
  muted: '#c9b995',
  gold: '#e8b34b',
  ember: '#ff7a3c',
  heroBlue: '#3f8cff',
  heroBlueSoft: 'rgba(63,140,255,0.20)',
  foeRed: '#ff4d4d',
  foeRedSoft: 'rgba(255,77,77,0.18)',
  healGreen: '#52e08a',
  skyTop: '#2b1d4e',
  skyMid: '#6e3560',
  skyLow: '#e08a4c',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
export const FONT_DISPLAY = '"Arial Black", "Trebuchet MS", system-ui, sans-serif';

/** Deterministic RNG (mulberry32) so ?seed=N replays a battle exactly. */
export function createRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
