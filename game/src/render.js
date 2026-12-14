// Ember Banner — rendering: the angled 3/4 battlefield, big unit characters
// that breathe, bound, lunge and recoil, a layered living world around the
// board (dusk sky, birds, village, animated river), textured tiles, range
// overlays that never hide the ground, a slim HUD (turn-order bar, compact
// unit strip, fading log toasts, damage preview), the title menu, and
// phase banners that slide across the field.
import { BOARD, VIEW, PALETTE, FONT, FONT_DISPLAY, tileOrigin, tileCenter } from './config.js';
import { ABILITIES, CLASSES, DIFFICULTIES, MAPS, SQUADS, TERRAIN } from './data.js';
import { terrainAt, terrainCharAt, turnOrder, livingUnits, statusLabels } from './state.js';
import { drawUnitBody, drawPortrait } from './art.js';
import { key } from './rules.js';
import { chronicleLines, commandRating, mostValuableHero } from './chronicle.js';
import { plateImage, plateMapIndex } from './plates.js';

const TILE_FILL = {
  '.': ['#5d9a4e', '#548c46'], '=': ['#b09a6d', '#a38c60'], F: ['#477d42', '#3f703b'],
  H: ['#8fa055', '#7f8f4b'], R: ['#8d84a0', '#7d7392'], W: ['#2e7fc2', '#2772ae'],
  B: ['#a08a68', '#8f7a5a'],
};

// Per-map world palettes: Ember Ford dusk, Thornwood rain-green, Ashen Keep ash.
// state.mapIndex picks the world; the title screen follows the menu choice.
const WORLD = [
  { sky: ['#241743', '#6e3560', '#e08a4c'], sun: 'rgba(255,176,102,', far: '#553a74', mid: '#3a2758',
    hill: '#46603e', groundFar: '#4a6c40', groundNear: '#2a482c', wall: '#503a5c', roof: '#7c424c',
    pine: '#2c5a38', pineHi: '#3e7d4a', tower: '#43305a' },
  { sky: ['#0f2638', '#24505a', '#7fae8e'], sun: 'rgba(190,230,210,', far: '#2a4a54', mid: '#1d3a42',
    hill: '#2a5040', groundFar: '#336248', groundNear: '#1e402c', wall: '#33504a', roof: '#41604e',
    pine: '#1e4c34', pineHi: '#2e6e4a', tower: '#29463f' },
  { sky: ['#1c1226', '#4a2438', '#b85a3c'], sun: 'rgba(255,140,90,', far: '#462a44', mid: '#33203a',
    hill: '#543a34', groundFar: '#5f4a38', groundNear: '#38291f', wall: '#4c3440', roof: '#662f2f',
    pine: '#3c4630', pineHi: '#55663c', tower: '#3e2a3a' },
];
const TILE_FILL_BY_MAP = [
  TILE_FILL,
  { ...TILE_FILL, '.': ['#4d8a52', '#447c49'], F: ['#3a7048', '#336541'], H: ['#7d945c', '#6f854f'] },
  { ...TILE_FILL, '.': ['#8a7a4e', '#7d6e45'], F: ['#5f6e42', '#54633b'], H: ['#9a8558', '#8a764c'],
    '=': ['#a08a68', '#8f7a5a'], W: ['#7a4a3a', '#6b4032'] },
];
function worldOf(ui) {
  const idx = ui && ui.screen === 'title'
    ? (ui.menu ? ui.menu.map : 0)
    : (ui && ui.state ? ui.state.mapIndex : 0);
  return WORLD[idx] || WORLD[0];
}
function tileFills(ui) {
  const idx = ui && ui.state ? ui.state.mapIndex : 0;
  return TILE_FILL_BY_MAP[idx] || TILE_FILL;
}
/** Deterministic per-tile hash: decoration never flickers between frames. */
function hash2(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Shrink font until the string fits maxW; returns the size used. */
function fitSize(ctx, str, maxW, size, bold = false, font = FONT) {
  let s = size;
  ctx.font = `${bold ? '700 ' : ''}${s}px ${font}`;
  while (s > 9 && ctx.measureText(str).width > maxW) {
    s -= 0.5;
    ctx.font = `${bold ? '700 ' : ''}${s}px ${font}`;
  }
  return s;
}
function ellipsize(ctx, str, maxW, size, bold = false) {
  ctx.font = `${bold ? '700 ' : ''}${size}px ${FONT}`;
  if (ctx.measureText(str).width <= maxW) return str;
  let out = str;
  while (out.length > 4 && ctx.measureText(out + '…').width > maxW) out = out.slice(0, -1);
  return out + '…';
}
/** Depth scale: back rows a touch smaller, front rows a touch larger (one camera). */
function depthScale(unit) {
  return 0.87 + (unit.y / Math.max(1, BOARD.rows - 1)) * 0.18;
}
function pineTree(ctx, x, y, s, w) {
  ctx.fillStyle = 'rgba(12,20,12,0.35)';
  ctx.beginPath(); ctx.ellipse(x, y + 2, 15 * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4a3220'; ctx.lineWidth = 5 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 14 * s); ctx.stroke();
  const tiers = [[20, 6, 30], [15, 22, 44], [10, 36, 58]];
  tiers.forEach(([half, base, top], i) => {
    ctx.beginPath();
    ctx.moveTo(x - half * s, y - base * s);
    ctx.lineTo(x + half * s, y - base * s);
    ctx.lineTo(x, y - top * s);
    ctx.closePath();
    ctx.fillStyle = i === 2 ? w.pineHi : w.pine;
    ctx.fill();
  });
  // Lit edge on the sun side.
  ctx.strokeStyle = 'rgba(255,205,140,0.35)'; ctx.lineWidth = 1.6 * s;
  ctx.beginPath(); ctx.moveTo(x, y - 58 * s); ctx.lineTo(x + 19 * s, y - 7 * s); ctx.stroke();
}
function villageHouse(ctx, x, baseY, wdt, hgt, w, litSeed) {
  ctx.fillStyle = w.wall;
  ctx.fillRect(x, baseY - hgt, wdt, hgt);
  ctx.fillStyle = 'rgba(255,220,180,0.10)';
  ctx.fillRect(x + wdt * 0.62, baseY - hgt, wdt * 0.38, hgt);
  // Pitched roof with a lit slope.
  ctx.beginPath();
  ctx.moveTo(x - 4, baseY - hgt);
  ctx.lineTo(x + wdt / 2, baseY - hgt - hgt * 0.62);
  ctx.lineTo(x + wdt + 4, baseY - hgt);
  ctx.closePath(); ctx.fillStyle = w.roof; ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + wdt / 2, baseY - hgt - hgt * 0.62);
  ctx.lineTo(x + wdt + 4, baseY - hgt);
  ctx.lineTo(x + wdt / 2, baseY - hgt);
  ctx.closePath(); ctx.fillStyle = 'rgba(255,190,130,0.20)'; ctx.fill();
  // Chimney + lit windows.
  ctx.fillStyle = w.wall;
  ctx.fillRect(x + wdt * 0.7, baseY - hgt - hgt * 0.55, 5, 10);
  ctx.fillStyle = 'rgba(255,198,106,0.95)';
  const cols = Math.max(1, Math.floor(wdt / 16));
  for (let i = 0; i < cols; i++) {
    if (hash2(litSeed, i, 7) > 0.25) ctx.fillRect(x + 6 + i * 15, baseY - hgt + 8, 5.5, 7);
    if (hgt > 34 && hash2(litSeed, i, 11) > 0.45) ctx.fillRect(x + 6 + i * 15, baseY - 14, 5.5, 7);
  }
  ctx.fillStyle = 'rgba(20,12,26,0.85)';
  ctx.fillRect(x + wdt / 2 - 4, baseY - 13, 8, 13);
}

export function unitScreenPos(state, unit) {
  const terr = terrainAt(state, unit.x, unit.y);
  const c = tileCenter(unit.x, unit.y, terr ? terr.elev : 0);
  return { x: c.x + unit.ox, y: c.y + 16 + unit.oy };
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, edge = PALETTE.panelEdgeSoft) {
  rr(ctx, x, y, w, h, 12);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function text(ctx, str, x, y, { size = 16, color = PALETTE.text, bold = false, align = 'left', font = FONT, shadow = true } = {}) {
  ctx.font = `${bold ? '700 ' : ''}${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  if (shadow) {
    ctx.fillStyle = 'rgba(10,6,20,0.75)';
    ctx.fillText(str, x + 2, y + 2);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function hazardStripe(ctx, x, y, w, h) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#171221'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = PALETTE.gold;
  for (let i = -2; i < w / 26 + 2; i++) {
    ctx.beginPath();
    ctx.moveTo(x + i * 26, y + h);
    ctx.lineTo(x + i * 26 + 13, y);
    ctx.lineTo(x + i * 26 + 26, y);
    ctx.lineTo(x + i * 26 + 13, y + h);
    ctx.fill();
  }
  ctx.restore();
}

function button(ctx, ui, id, x, y, w, h, label, { primary = false, enabled = true, size = 17, sub = null } = {}) {
  const hover = enabled && ui.mouse.x >= x && ui.mouse.x <= x + w && ui.mouse.y >= y && ui.mouse.y <= y + h;
  rr(ctx, x, y, w, h, 10);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (!enabled) { grad.addColorStop(0, '#3a3448'); grad.addColorStop(1, '#2a2438'); }
  else if (primary) { grad.addColorStop(0, hover ? '#ffb35c' : '#ff8a3c'); grad.addColorStop(1, hover ? '#ff7a3c' : '#e05a1e'); }
  else { grad.addColorStop(0, hover ? '#4a3d6e' : '#372c54'); grad.addColorStop(1, hover ? '#372c54' : '#281e42'); }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = primary ? '#ffd76a' : PALETTE.panelEdgeSoft;
  ctx.lineWidth = hover ? 3 : 2;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 - (sub ? 9 : 0),
    { size, bold: true, align: 'center', color: enabled ? '#fff6e0' : '#8b83a3' });
  if (sub) text(ctx, sub, x + w / 2, y + h / 2 + 13, { size: 12, align: 'center', color: '#e8d9ae' });
  if (enabled) ui.buttons.push({ id, x, y, w, h });
  return hover;
}

function statBar(ctx, x, y, w, label, value, max, color) {
  text(ctx, label, x, y, { size: 12, bold: true, color: PALETTE.muted });
  rr(ctx, x + 38, y - 6, w, 12, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
  rr(ctx, x + 38, y - 6, Math.max(8, (w * Math.min(1, value / max))), 12, 6);
  ctx.fillStyle = color; ctx.fill();
  text(ctx, String(value), x + 44 + w, y, { size: 13, bold: true });
}

function hpBar(ctx, x, y, w, unit, h = 9) {
  const frac = Math.max(0, unit.hp / unit.maxHp);
  rr(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(10,6,20,0.8)'; ctx.fill();
  if (frac > 0) {
    rr(ctx, x + 1, y + 1, Math.max(4, (w - 2) * frac), h - 2, (h - 2) / 2);
    ctx.fillStyle = frac > 0.5 ? '#52e08a' : frac > 0.25 ? '#ffd76a' : '#ff4d4d';
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// Battlefield
// ---------------------------------------------------------------------------
function drawBackdrop(ctx, t, ui) {
  const plate = plateImage(plateMapIndex(ui));
  if (plate) { ctx.drawImage(plate, 0, 0, VIEW.width, VIEW.height); return; }
  const w = worldOf(ui);
  const horizon = 132;
  const grad = ctx.createLinearGradient(0, 0, 0, horizon + 90);
  grad.addColorStop(0, w.sky[0]);
  grad.addColorStop(0.55, w.sky[1]);
  grad.addColorStop(1, w.sky[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Faint early stars in the upper sky.
  ctx.fillStyle = 'rgba(246,236,215,0.55)';
  for (let i = 0; i < 42; i++) {
    const x = hash2(i, 3, 1) * VIEW.width;
    const y = hash2(i, 5, 2) * 74;
    ctx.globalAlpha = 0.25 + hash2(i, 7, 3) * 0.6;
    ctx.fillRect(x, y, 1.7, 1.7);
  }
  ctx.globalAlpha = 1;
  // Low sun glow, upper right; every contact shadow falls lower-left of it.
  const sun = ctx.createRadialGradient(1066, 86, 8, 1066, 86, 230);
  sun.addColorStop(0, w.sun + '0.95)');
  sun.addColorStop(0.22, w.sun + '0.45)');
  sun.addColorStop(1, w.sun + '0)');
  ctx.fillStyle = sun;
  ctx.fillRect(770, 0, 510, 300);
  ctx.beginPath(); ctx.arc(1066, 86, 19, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,226,170,0.95)'; ctx.fill();
  // Slow cloud bands, translucent so the sky keeps its gradient.
  ctx.fillStyle = 'rgba(246,220,210,0.13)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 331 + t * (4 + i)) % (VIEW.width + 360)) - 180;
    const cy = 34 + i * 19;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 118 - i * 9, 10 + (i % 3) * 3, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 62, cy + 4, 76, 8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Far mountains (pale: atmospheric perspective), snow catching the sun.
  ctx.beginPath(); ctx.moveTo(0, horizon);
  const farPeaks = [[0, 108], [110, 62], [225, 104], [350, 52], [480, 100], [605, 66],
    [735, 108], [855, 58], [980, 102], [1105, 70], [1280, 106]];
  for (const [x, y] of farPeaks) ctx.lineTo(x, y);
  ctx.lineTo(VIEW.width, horizon); ctx.closePath();
  ctx.fillStyle = w.far; ctx.globalAlpha = 0.82; ctx.fill(); ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(246,236,215,0.75)';
  for (const [x, y] of farPeaks.slice(1, -1)) {
    if (y > 72) continue;
    ctx.beginPath();
    ctx.moveTo(x - 13, y + 15); ctx.lineTo(x, y); ctx.lineTo(x + 13, y + 15);
    ctx.lineTo(x + 4, y + 11); ctx.lineTo(x, y + 16); ctx.lineTo(x - 5, y + 11);
    ctx.closePath(); ctx.fill();
  }
  // Near ridge, darker, pine silhouettes along its crest.
  ctx.beginPath(); ctx.moveTo(0, horizon + 6);
  const nearPeaks = [[0, 118], [150, 88], [310, 120], [470, 92], [640, 122],
    [800, 94], [965, 120], [1120, 96], [1280, 118]];
  for (const [x, y] of nearPeaks) ctx.lineTo(x, y);
  ctx.lineTo(VIEW.width, horizon + 6); ctx.closePath();
  ctx.fillStyle = w.mid; ctx.fill();
  for (let i = 0; i < 26; i++) {
    const x = 18 + i * 50 + hash2(i, 9, 4) * 22;
    const y = 112 + Math.sin(i * 1.7) * 9;
    pineTree(ctx, x, y + 14, 0.34 + hash2(i, 4, 5) * 0.16, w);
  }
  // Rolling hills the village sits on.
  ctx.beginPath();
  ctx.moveTo(0, horizon + 16);
  ctx.quadraticCurveTo(240, horizon - 22, 520, horizon + 4);
  ctx.quadraticCurveTo(820, horizon + 26, 1060, horizon - 6);
  ctx.quadraticCurveTo(1190, horizon - 20, VIEW.width, horizon + 8);
  ctx.lineTo(VIEW.width, horizon + 60); ctx.lineTo(0, horizon + 60);
  ctx.closePath(); ctx.fillStyle = w.hill; ctx.fill();
  // Village skyline along the horizon: houses with pitched roofs and lit
  // windows, bases hidden behind the battlefield apron, roofs in the sky.
  for (let i = 0; i < 17; i++) {
    const hx = 8 + i * 76 + hash2(i, 2, 6) * 18;
    const hw = 40 + hash2(i, 6, 7) * 26;
    const hh = 30 + hash2(i, 8, 8) * 24;
    villageHouse(ctx, hx, horizon + 14, hw, hh, w, i + 1);
    if (i % 3 === 0) {
      ctx.fillStyle = 'rgba(246,236,215,0.20)';
      for (let k = 0; k < 3; k++) {
        const drift = Math.sin(t * 0.7 + i + k) * 3;
        ctx.beginPath();
        ctx.ellipse(hx + hw * 0.72 + drift + k * 4, horizon + 14 - hh * 1.55 - k * 9,
          5 + k * 3, 3.4 + k * 1.6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Clock tower landmark in the sky gap right of the turn-order bar.
  const tx = 992, tBase = horizon + 16;
  ctx.fillStyle = w.tower; ctx.fillRect(tx, tBase - 86, 30, 86);
  ctx.fillStyle = 'rgba(255,220,180,0.12)'; ctx.fillRect(tx + 19, tBase - 86, 11, 86);
  ctx.beginPath();
  ctx.moveTo(tx - 5, tBase - 86); ctx.lineTo(tx + 15, tBase - 118); ctx.lineTo(tx + 35, tBase - 86);
  ctx.closePath(); ctx.fillStyle = w.roof; ctx.fill();
  ctx.beginPath(); ctx.arc(tx + 15, tBase - 66, 9.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(246,236,215,0.97)'; ctx.fill();
  ctx.strokeStyle = '#3a2a20'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(tx + 15, tBase - 66); ctx.lineTo(tx + 15, tBase - 73);
  ctx.moveTo(tx + 15, tBase - 66); ctx.lineTo(tx + 20, tBase - 63);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,198,106,0.95)';
  ctx.fillRect(tx + 12, tBase - 40, 6, 9); ctx.fillRect(tx + 12, tBase - 20, 6, 9);
  // Ground plane around the battlefield: meadow receding to the horizon,
  // so the board sits IN a world instead of floating over a gradient.
  const ground = ctx.createLinearGradient(0, horizon, 0, VIEW.height);
  ground.addColorStop(0, w.groundFar);
  ground.addColorStop(0.55, w.groundNear);
  ground.addColorStop(1, w.groundNear);
  ctx.fillStyle = ground;
  ctx.fillRect(0, horizon + 26, VIEW.width, VIEW.height - horizon - 26);
  // Meadow texture: speckles + tufts, larger toward the camera.
  for (let i = 0; i < 130; i++) {
    const x = hash2(i, 12, 9) * VIEW.width;
    const y = horizon + 34 + hash2(i, 14, 10) * 500;
    const sc = 0.5 + (y - horizon) / 560;
    ctx.fillStyle = hash2(i, 16, 11) > 0.82
      ? 'rgba(255,170,110,0.75)' : 'rgba(16,34,18,0.35)';
    ctx.beginPath(); ctx.ellipse(x, y, 3.4 * sc, 1.5 * sc, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Side scenery in the wedges the angled board leaves open: a hamlet and
  // pines lower-left, pines upper-right, scaled by depth. All behind the
  // board slab, never over the play area.
  villageHouse(ctx, 18, 402, 58, 46, w, 31);
  villageHouse(ctx, 66, 452, 48, 38, w, 32);
  villageHouse(ctx, 8, 520, 66, 52, w, 33);
  pineTree(ctx, 96, 402, 1.05, w); pineTree(ctx, 40, 330, 0.8, w);
  pineTree(ctx, 122, 492, 1.25, w); pineTree(ctx, 58, 606, 1.5, w);
  pineTree(ctx, 1218, 252, 0.85, w); pineTree(ctx, 1252, 336, 1.1, w);
  pineTree(ctx, 1196, 196, 0.62, w);
  // Foreground strip below the slab: a dirt path to the field, fence
  // posts and flowers, framing the bottom of the world.
  ctx.beginPath();
  ctx.moveTo(596, 642); ctx.lineTo(632, 626); ctx.lineTo(704, 626); ctx.lineTo(756, 642);
  ctx.closePath(); ctx.fillStyle = 'rgba(176,154,109,0.55)'; ctx.fill();
  ctx.strokeStyle = 'rgba(90,64,40,0.9)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const [fx, fy] of [[210, 632], [286, 626], [362, 621], [438, 617],
      [880, 617], [956, 621], [1032, 626], [1108, 632]]) {
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 22); ctx.stroke();
  }
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(198, 618); ctx.lineTo(450, 604); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(868, 604); ctx.lineTo(1120, 618); ctx.stroke();
  for (let i = 0; i < 34; i++) {
    const x = 24 + hash2(i, 20, 12) * 1230;
    const y = 631 + hash2(i, 22, 13) * 9;
    ctx.fillStyle = ['rgba(255,170,110,0.9)', 'rgba(246,236,215,0.85)', 'rgba(255,120,140,0.85)'][i % 3];
    ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
  }
  // Birds crossing the dusk, two loose flocks on slow sine paths.
  ctx.strokeStyle = 'rgba(30,20,44,0.75)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let flock = 0; flock < 2; flock++) {
    const fx = ((t * (16 + flock * 7) + flock * 640) % (VIEW.width + 320)) - 160;
    const fy = 58 + flock * 34 + Math.sin(t * 0.5 + flock * 2) * 8;
    for (let i = 0; i < 5; i++) {
      const bx = fx + (i % 3) * 26 - Math.floor(i / 3) * 13;
      const by = fy + Math.abs(i - 2) * 7 + Math.sin(t * 3 + i) * 2;
      const flap = Math.sin(t * 9 + i * 1.7) * 4.5;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by - flap); ctx.quadraticCurveTo(bx - 3, by + 2, bx, by);
      ctx.quadraticCurveTo(bx + 3, by + 2, bx + 8, by - flap);
      ctx.stroke();
    }
  }
  // God rays fanning from the low sun across the village roofs.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const sway = Math.sin(t * 0.22 + i * 1.9) * 26;
    const grad = ctx.createLinearGradient(1066, 86, 300 + i * 210 + sway, 470);
    grad.addColorStop(0, 'rgba(255,186,110,0.10)');
    grad.addColorStop(1, 'rgba(255,186,110,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(1066, 86);
    ctx.lineTo(240 + i * 220 + sway, 470);
    ctx.lineTo(360 + i * 220 + sway, 470);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Foreground meadow fringe: swaying grass blades + flowers along the
  // bottom edge, in front of everything, framing the slim HUD strip.
  for (let i = 0; i < 90; i++) {
    const x = hash2(i, 31, 41) * VIEW.width;
    const hgt = 14 + hash2(i, 33, 42) * 26;
    const sway = Math.sin(t * 1.6 + i * 0.7) * 4;
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(72,128,66,0.95)' : 'rgba(38,84,44,0.95)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x, VIEW.height);
    ctx.quadraticCurveTo(x + sway * 0.4, VIEW.height - hgt * 0.6, x + sway, VIEW.height - hgt);
    ctx.stroke();
    if (i % 9 === 0) {
      ctx.fillStyle = ['#ffb35c', '#f6ecd7', '#ff8aa0'][i % 3];
      ctx.beginPath(); ctx.arc(x + sway, VIEW.height - hgt - 2, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Drifting embers over everything, sparse.
  for (let i = 0; i < 20; i++) {
    const x = (i * 173 + t * (12 + (i % 5) * 4)) % VIEW.width;
    const y = 640 - ((i * 97 + t * 22) % 560);
    ctx.fillStyle = `rgba(255,${150 + (i % 4) * 24},80,${0.3 + (i % 3) * 0.18})`;
    ctx.beginPath(); ctx.arc(x, y, 1.5 + (i % 3) * 0.8, 0, Math.PI * 2); ctx.fill();
  }
  // Gentle vignette pulls the eye to the field.
  const vig = ctx.createRadialGradient(640, 380, 420, 640, 380, 860);
  vig.addColorStop(0, 'rgba(10,6,20,0)');
  vig.addColorStop(1, 'rgba(10,6,20,0.34)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function tilePolygon(ctx, gx, gy, elev) {
  const o = tileOrigin(gx, gy);
  const lift = elev * BOARD.elevStep;
  ctx.beginPath();
  ctx.moveTo(o.x, o.y - lift);
  ctx.lineTo(o.x + BOARD.tileW, o.y - lift);
  ctx.lineTo(o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH - lift);
  ctx.lineTo(o.x + BOARD.shear, o.y + BOARD.tileH - lift);
  ctx.closePath();
  return o;
}

/** Terrain dressing drawn on the tile top, behind the row's units. */
function drawTileDecor(ctx, ui, ch, gx, gy) {
  const w = worldOf(ui);
  const terr = TERRAIN[ch];
  const c = tileCenter(gx, gy, terr.elev);
  const t = ui.time;
  const r1 = hash2(gx, gy, 21), r2 = hash2(gx, gy, 22);
  if (ch === 'F') {
    // Pines hug the back corners so the unit owns the tile centre.
    pineTree(ctx, c.x - 27, c.y + 5, 0.95, w);
    pineTree(ctx, c.x + 29, c.y + 2, 1.08, w);
    pineTree(ctx, c.x + 4, c.y - 8, 0.64, w);
  } else if (ch === 'H') {
    // Contour rings + crest rocks at the back edge.
    ctx.strokeStyle = 'rgba(70,58,36,0.45)'; ctx.lineWidth = 2;
    for (const [rx, ry] of [[34, 13], [23, 9]]) {
      ctx.beginPath(); ctx.ellipse(c.x, c.y + 4, rx, ry, 0, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    }
    ctx.fillStyle = '#8a7a63';
    ctx.beginPath();
    ctx.moveTo(c.x - 24, c.y - 2); ctx.lineTo(c.x - 10, c.y - 17); ctx.lineTo(c.x + 2, c.y - 4);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a08a6d';
    ctx.beginPath();
    ctx.moveTo(c.x - 10, c.y - 17); ctx.lineTo(c.x + 2, c.y - 4); ctx.lineTo(c.x - 6, c.y - 2);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(122,154,74,0.9)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(c.x + 14 + i * 8, c.y + 12);
      ctx.lineTo(c.x + 11 + i * 8, c.y + 3);
      ctx.stroke();
    }
  } else if (ch === 'R') {
    // Broken back wall with a gap, fallen column, rubble in front corners.
    ctx.fillStyle = 'rgba(12,10,20,0.30)';
    ctx.beginPath(); ctx.ellipse(c.x, c.y + 13, 36, 8, 0, 0, Math.PI * 2); ctx.fill();
    const blocks = [[-34, -20, 22, 26], [-11, -26, 20, 32], [16, -16, 18, 22]];
    for (const [dx, dy, bw, bh] of blocks) {
      // Jagged broken top so the wall never reads as a flat slab.
      ctx.beginPath();
      ctx.moveTo(c.x + dx, c.y + dy + bh);
      ctx.lineTo(c.x + dx, c.y + dy + 5);
      ctx.lineTo(c.x + dx + bw * 0.35, c.y + dy);
      ctx.lineTo(c.x + dx + bw * 0.62, c.y + dy + 7);
      ctx.lineTo(c.x + dx + bw, c.y + dy + 2);
      ctx.lineTo(c.x + dx + bw, c.y + dy + bh);
      ctx.closePath();
      ctx.fillStyle = '#6e6484'; ctx.fill();
      ctx.fillStyle = 'rgba(240,230,255,0.20)';
      ctx.fillRect(c.x + dx, c.y + dy + 5, bw, 4);
      ctx.fillStyle = 'rgba(23,18,33,0.35)';
      ctx.fillRect(c.x + dx, c.y + dy + bh * 0.45, bw, 2);
      ctx.fillRect(c.x + dx + bw * 0.5, c.y + dy + 6, 2, bh * 0.4);
    }
    ctx.fillStyle = '#7d7392';
    ctx.beginPath(); ctx.ellipse(c.x + 24, c.y + 10, 15, 6, -0.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9a8fa8';
    for (const [dx, dy, r] of [[-28, 12, 5], [-16, 15, 3.6], [6, 14, 4.2]]) {
      ctx.beginPath(); ctx.arc(c.x + dx, c.y + dy, r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (ch === 'W') {
    // Animated sparkle: dashes drift downstream, foam on both banks.
    ctx.strokeStyle = 'rgba(220,242,255,0.85)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const yy = c.y - 15 + i * 10;
      const drift = ((t * 26 + hash2(gx, gy + i, 23) * 60) % 56) - 28;
      const len = 12 + hash2(gx + i, gy, 24) * 14;
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 3 + i * 1.9 + gx);
      ctx.beginPath(); ctx.moveTo(c.x + drift - len / 2, yy); ctx.lineTo(c.x + drift + len / 2, yy); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(235,248,255,0.55)'; ctx.lineWidth = 2;
    for (const dy of [-21, 21]) {
      ctx.beginPath();
      ctx.moveTo(c.x - 42, c.y + dy);
      ctx.quadraticCurveTo(c.x, c.y + dy + (dy < 0 ? 4 : -4), c.x + 46, c.y + dy);
      ctx.stroke();
    }
  } else if (ch === 'B') {
    // Plank deck, back rail with posts, low front posts, stone abutments.
    ctx.strokeStyle = 'rgba(60,44,26,0.55)'; ctx.lineWidth = 2;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(c.x + i * 13 - 5, c.y - 19);
      ctx.lineTo(c.x + i * 13 + 5, c.y + 19);
      ctx.stroke();
    }
    ctx.fillStyle = '#6e5a42';
    for (const dx of [-40, -14, 14, 40]) ctx.fillRect(c.x + dx - 2.5, c.y - 34, 5, 17);
    ctx.fillStyle = '#8a7150'; ctx.fillRect(c.x - 45, c.y - 36, 92, 6);
    ctx.fillStyle = '#6e5a42';
    for (const dx of [-42, 42]) ctx.fillRect(c.x + dx - 2.5, c.y + 8, 5, 13);
    ctx.fillStyle = '#7d7468';
    ctx.beginPath(); ctx.ellipse(c.x - 44, c.y + 16, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(c.x + 46, c.y + 16, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
  } else if (ch === '=') {
    ctx.fillStyle = 'rgba(90,70,45,0.5)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.ellipse(c.x - 30 + hash2(gx, gy, 30 + i) * 62,
        c.y - 13 + hash2(gx, gy, 40 + i) * 26, 4.6, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Grass: speckles, two corner tufts, the odd ember flower.
    ctx.fillStyle = 'rgba(20,44,20,0.28)';
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.ellipse(c.x - 34 + hash2(gx, gy, 50 + i) * 70,
        c.y - 15 + hash2(gx, gy, 60 + i) * 30, 2.8, 1.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(38,96,46,0.85)'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    for (const dx of [-30 + r1 * 10, 24 + r2 * 8]) {
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(c.x + dx + i * 3, c.y + 14);
        ctx.lineTo(c.x + dx + i * 5, c.y + 5);
        ctx.stroke();
      }
    }
    if (r1 > 0.74) {
      ctx.fillStyle = '#ff9a5c';
      ctx.beginPath(); ctx.arc(c.x + (r2 - 0.5) * 44, c.y + 8, 3.1, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawBoard(ctx, ui) {
  const { state } = ui;
  if (plateImage(state.mapIndex)) {
    // Blender plate carries terrain/world; canvas adds overlays + units.
    for (let gy = 0; gy < BOARD.rows; gy++) {
      drawOverlayRow(ctx, ui, gy);
      const rowUnits = state.units
        .filter((u) => u.y === gy && (u.alive || u.fade > 0))
        .sort((a, b) => a.x - b.x);
      for (const unit of rowUnits) drawUnit(ctx, ui, unit);
    }
    drawUnitPlates(ctx, ui);
    return;
  }
  const w = worldOf(ui);
  const fills = tileFills(ui);
  // True board parallelogram (shear included) + a grass apron around it.
  const tl = tileOrigin(0, 0);
  const tr = { x: tl.x + BOARD.cols * BOARD.tileW, y: tl.y };
  const bl = tileOrigin(0, BOARD.rows);
  const br = { x: bl.x + BOARD.cols * BOARD.tileW, y: bl.y };
  const apron = [
    { x: tl.x - 20, y: tl.y - 15 }, { x: tr.x + 18, y: tr.y - 15 },
    { x: br.x + 20, y: br.y + 14 }, { x: bl.x - 18, y: bl.y + 14 },
  ];
  // Cast shadow onto the meadow, then the earth cliff under the front edge.
  ctx.beginPath();
  ctx.moveTo(apron[3].x + 8, apron[3].y + 34);
  ctx.lineTo(apron[2].x + 8, apron[2].y + 34);
  ctx.lineTo(apron[2].x, apron[2].y);
  ctx.lineTo(apron[3].x, apron[3].y);
  ctx.closePath(); ctx.fillStyle = 'rgba(8,14,10,0.42)'; ctx.fill();
  const cliff = ctx.createLinearGradient(0, apron[3].y, 0, apron[3].y + 34);
  cliff.addColorStop(0, '#6b5138'); cliff.addColorStop(0.45, '#543e2a'); cliff.addColorStop(1, '#3c2c1e');
  ctx.beginPath();
  ctx.moveTo(apron[3].x, apron[3].y);
  ctx.lineTo(apron[2].x, apron[2].y);
  ctx.lineTo(apron[2].x, apron[2].y + 32);
  ctx.lineTo(apron[3].x, apron[3].y + 32);
  ctx.closePath(); ctx.fillStyle = cliff; ctx.fill();
  ctx.strokeStyle = 'rgba(30,20,12,0.55)'; ctx.lineWidth = 2;
  for (const dy of [11, 22]) {
    ctx.beginPath();
    ctx.moveTo(apron[3].x + 6, apron[3].y + dy);
    ctx.lineTo(apron[2].x - 6, apron[2].y + dy);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(160,140,110,0.8)';
  for (let i = 0; i < 16; i++) {
    const x = apron[3].x + 30 + hash2(i, 3, 71) * (apron[2].x - apron[3].x - 60);
    ctx.beginPath();
    ctx.ellipse(x, apron[3].y + 8 + hash2(i, 5, 72) * 18, 5, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Apron top: mown grass ring with a warm rim light on the back edge.
  ctx.beginPath();
  ctx.moveTo(apron[0].x, apron[0].y);
  for (const pt of apron.slice(1)) ctx.lineTo(pt.x, pt.y);
  ctx.closePath();
  ctx.fillStyle = w.groundFar; ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,140,0.55)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(apron[0].x, apron[0].y); ctx.lineTo(apron[1].x, apron[1].y); ctx.stroke();
  ctx.strokeStyle = 'rgba(232,179,75,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(apron[0].x, apron[0].y);
  for (const pt of apron.slice(1)) ctx.lineTo(pt.x, pt.y);
  ctx.closePath(); ctx.stroke();

  for (let gy = 0; gy < BOARD.rows; gy++) {
    for (let gx = 0; gx < BOARD.cols; gx++) {
      const ch = terrainCharAt(state, gx, gy);
      const terr = TERRAIN[ch];
      const o = tileOrigin(gx, gy);
      // Raised / sunken side faces (front + right) so elevation reads in 3D.
      if (terr.elev !== 0) {
        const lift = terr.elev * BOARD.elevStep;
        const front = terr.elev > 0 ? (ch === 'R' ? '#5f5570' : '#6b5a3e') : '#1d5a8a';
        const side = terr.elev > 0 ? (ch === 'R' ? '#4c435c' : '#57482f') : '#174a73';
        ctx.beginPath();
        ctx.moveTo(o.x + BOARD.tileW, o.y - lift);
        ctx.lineTo(o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH - lift);
        ctx.lineTo(o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH);
        ctx.lineTo(o.x + BOARD.tileW, o.y);
        ctx.closePath(); ctx.fillStyle = side; ctx.fill();
        ctx.beginPath();
        ctx.moveTo(o.x + BOARD.shear, o.y + BOARD.tileH - lift);
        ctx.lineTo(o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH - lift);
        ctx.lineTo(o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH);
        ctx.lineTo(o.x + BOARD.shear, o.y + BOARD.tileH);
        ctx.closePath(); ctx.fillStyle = front; ctx.fill();
      }
      tilePolygon(ctx, gx, gy, terr.elev);
      const tc = tileCenter(gx, gy, terr.elev);
      if (ch === 'W') {
        const river = ctx.createLinearGradient(tc.x, tc.y - 26, tc.x, tc.y + 26);
        const riverCols = [['#3d96d8', '#1f639e'], ['#2e8a8a', '#1c5c66'], ['#c96a3a', '#8a3a24']];
        const rc = riverCols[state.mapIndex] || riverCols[0];
        river.addColorStop(0, rc[0]); river.addColorStop(1, rc[1]);
        ctx.fillStyle = river;
      } else {
        // Tiles do NOT glow by default (owner fix): flat terrain fill
        // only. Light-up is reserved for selection range overlays and
        // the toggled danger overlay in drawOverlayRow.
        ctx.fillStyle = fills[ch][(gx + gy) % 2];
      }
      ctx.fill();
      // Ground texture clipped inside the tile: grass flecks, dirt
      // clods, stone cracks — deterministic hash, never flickers.
      ctx.save();
      tilePolygon(ctx, gx, gy, terr.elev);
      ctx.clip();
      if (ch === '.' || ch === 'F' || ch === 'H') {
        for (let i = 0; i < 9; i++) {
          const nx = tc.x - 40 + hash2(gx, gy, 80 + i) * 82;
          const ny = tc.y - 18 + hash2(gx, gy, 90 + i) * 36;
          ctx.strokeStyle = i % 3 ? 'rgba(24,64,28,0.5)' : 'rgba(140,190,96,0.55)';
          ctx.lineWidth = 1.7;
          ctx.beginPath(); ctx.moveTo(nx, ny); ctx.lineTo(nx + 2.5, ny - 5); ctx.stroke();
        }
      } else if (ch === '=') {
        ctx.strokeStyle = 'rgba(96,74,44,0.55)'; ctx.lineWidth = 3;
        for (const dy of [-9, 9]) {
          ctx.beginPath();
          ctx.moveTo(tc.x - 46, tc.y + dy);
          ctx.quadraticCurveTo(tc.x, tc.y + dy + (hash2(gx, gy, 95) - 0.5) * 7, tc.x + 46, tc.y + dy);
          ctx.stroke();
        }
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = 'rgba(120,96,60,0.6)';
          ctx.beginPath();
          ctx.ellipse(tc.x - 36 + hash2(gx, gy, 100 + i) * 74,
            tc.y - 14 + hash2(gx, gy, 110 + i) * 28, 3.4, 1.8, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (ch === 'R') {
        ctx.strokeStyle = 'rgba(40,34,56,0.5)'; ctx.lineWidth = 1.6;
        for (let i = 0; i < 3; i++) {
          const sx = tc.x - 30 + hash2(gx, gy, 120 + i) * 56;
          ctx.beginPath();
          ctx.moveTo(sx, tc.y - 12 + i * 9);
          ctx.lineTo(sx + 12, tc.y - 6 + i * 9);
          ctx.lineTo(sx + 20, tc.y - 11 + i * 9);
          ctx.stroke();
        }
      } else if (ch === 'B') {
        ctx.fillStyle = 'rgba(255,220,170,0.10)';
        ctx.fillRect(tc.x - 46, tc.y - 24, 92, 12);
      }
      // Depth dimming: far rows recede into the dusk.
      const dim = (1 - gy / (BOARD.rows - 1)) * 0.13;
      if (dim > 0.01) {
        ctx.fillStyle = `rgba(30,22,52,${dim.toFixed(3)})`;
        ctx.fillRect(tc.x - 52, tc.y - 30, 104, 60);
      }
      ctx.restore();
      tilePolygon(ctx, gx, gy, terr.elev);
      ctx.strokeStyle = 'rgba(23,18,33,0.20)';
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    // Decoration for this row, then range overlay, then the row's units:
    // Y-sort by row (front rows last) so units overlap like one ground plane.
    for (let gx = 0; gx < BOARD.cols; gx++) {
      drawTileDecor(ctx, ui, terrainCharAt(state, gx, gy), gx, gy);
    }
    drawOverlayRow(ctx, ui, gy);
    const rowUnits = state.units
      .filter((u) => u.y === gy && (u.alive || u.fade > 0))
      .sort((a, b) => a.x - b.x);
    for (const unit of rowUnits) drawUnit(ctx, ui, unit);
  }
  // Name plates last, topmost: no body ever covers another unit's plate.
  drawUnitPlates(ctx, ui);
}

function insetTilePath(ctx, gx, gy, elev, inset) {
  const o = tileOrigin(gx, gy);
  const lift = elev * BOARD.elevStep;
  const pts = [
    [o.x, o.y - lift], [o.x + BOARD.tileW, o.y - lift],
    [o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH - lift],
    [o.x + BOARD.shear, o.y + BOARD.tileH - lift],
  ];
  const cx = pts.reduce((a, p) => a + p[0], 0) / 4;
  const cy = pts.reduce((a, p) => a + p[1], 0) / 4;
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    const px = x + (cx - x) * inset, py = y + (cy - y) * inset;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

function drawOverlayRow(ctx, ui, gy) {
  const { state } = ui;
  // Danger overlay first, under move/attack: a translucent warning tint
  // with a hatch on overlap tiles — never a red wash hiding the terrain.
  if (ui.showThreat && ui.threat) {
    for (let gx = 0; gx < BOARD.cols; gx++) {
      const entry = ui.threat.get(key(gx, gy));
      if (!entry) continue;
      const terr = terrainAt(state, gx, gy);
      insetTilePath(ctx, gx, gy, terr.elev, 0.045);
      ctx.fillStyle = entry.count >= 3 ? 'rgba(255,52,40,0.22)'
        : entry.count === 2 ? 'rgba(255,96,48,0.13)' : 'rgba(255,150,60,0.07)';
      ctx.fill();
      if (entry.count >= 2) {
        ctx.strokeStyle = entry.count >= 3 ? 'rgba(255,90,80,0.8)' : 'rgba(255,150,90,0.4)';
        ctx.lineWidth = entry.count >= 3 ? 2.2 : 1.4;
        ctx.stroke();
      }
      if (entry.count >= 3) {
        const c = tileCenter(gx, gy, terr.elev);
        text(ctx, '!', c.x + 30, c.y + 12, {
          size: 16, bold: true, align: 'center', color: '#ffe9e9',
        });
      }
    }
  }
  // Range tiles light up ONLY while a unit is selected (owner fix).
  for (let gx = 0; gx < BOARD.cols; gx++) {
    const k = key(gx, gy);
    const inMove = ui.selected && ui.moveTiles && ui.moveTiles.has(k);
    const inAttack = ui.selected && ui.attackTiles && ui.attackTiles.has(k);
    if (!inMove && !inAttack) continue;
    const terr = terrainAt(state, gx, gy);
    insetTilePath(ctx, gx, gy, terr.elev, 0.06);
    ctx.fillStyle = inMove ? 'rgba(63,140,255,0.24)' : 'rgba(255,77,77,0.15)';
    ctx.fill();
    ctx.strokeStyle = inMove ? 'rgba(150,200,255,0.85)' : 'rgba(255,140,140,0.55)';
    ctx.lineWidth = inMove ? 2 : 1.5;
    ctx.stroke();
    const c = tileCenter(gx, gy, terr.elev);
    ctx.beginPath();
    ctx.arc(c.x, c.y + 13, inMove ? 4 : 3.2, 0, Math.PI * 2);
    ctx.fillStyle = inMove ? '#d6e9ff' : '#ffd2d2';
    ctx.fill();
  }
  // Hover / keyboard cursor outlines.
  for (const [tile, color, width] of [[ui.hover, '#ffd76a', 3], [ui.cursor, '#ffffff', 2]]) {
    if (!tile || tile.gy !== gy) continue;
    if (tile.gx < 0 || tile.gy < 0 || tile.gx >= BOARD.cols || tile.gy >= BOARD.rows) continue;
    const terr = terrainAt(state, tile.gx, tile.gy);
    tilePolygon(ctx, tile.gx, tile.gy, terr.elev);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  // Path preview dots.
  if (ui.pathPreview) {
    for (const step of ui.pathPreview) {
      if (step.y !== gy) continue;
      const terr = terrainAt(state, step.x, step.y);
      const c = tileCenter(step.x, step.y, terr.elev);
      ctx.beginPath(); ctx.arc(c.x, c.y + 12, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd76a'; ctx.fill();
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 2; ctx.stroke();
    }
  }
}

function drawUnit(ctx, ui, unit) {
  const pos = unitScreenPos(ui.state, unit);
  const scale = (CLASSES[unit.cls].scale || 1) * depthScale(unit);
  const acted = unit.side === 'player' && unit.acted && ui.state.phase === 'player';
  ctx.save();
  ctx.globalAlpha = unit.fade;
  // Contact shadow: soft outer pool + darker core hugging the feet,
  // thrown lower-left by the upper-right sun. Nothing floats.
  const air = Math.max(0, Math.min(1, -(unit.oy || 0) / 18));
  const shScale = scale * (1 - air * 0.34);
  ctx.beginPath();
  ctx.ellipse(pos.x - 5, pos.y + 6, 40 * shScale, 12.5 * shScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(10,20,10,${(0.30 - air * 0.13).toFixed(3)})`;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(pos.x - 2, pos.y + 5, 30 * shScale, 9 * shScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(8,16,8,${(0.45 - air * 0.2).toFixed(3)})`;
  ctx.fill();
  // Side ring on the ground plane.
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 5, 36 * scale, 11.5 * scale, 0, 0, Math.PI * 2);
  ctx.strokeStyle = unit.side === 'player' ? 'rgba(125,180,255,0.9)' : 'rgba(255,110,110,0.9)';
  ctx.lineWidth = ui.selected === unit ? 4 : 2.5;
  ctx.stroke();
  if (ui.selected === unit) {
    const pulse = 1 + Math.sin(ui.time * 5) * 0.06;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 5, 44 * scale * pulse, 14.5 * scale * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (ui.targetable && ui.targetable.has(unit.id)) {
    const pulse = 1 + Math.sin(ui.time * 7) * 0.1;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 5, 46 * scale * pulse, 15 * scale * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff4d4d';
    ctx.lineWidth = 4;
    ctx.stroke();
    const cy = pos.y - 62 * scale;
    ctx.strokeStyle = '#ff4d4d';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(pos.x, cy, 17, 0, Math.PI * 2); ctx.stroke();
    for (const [dx, dy] of [[0, -24], [0, 24], [-24, 0], [24, 0]]) {
      ctx.beginPath();
      ctx.moveTo(pos.x + dx * 0.7, cy + dy * 0.7);
      ctx.lineTo(pos.x + dx, cy + dy);
      ctx.stroke();
    }
  }

  if (unit.wraith > 0) {
    const flick = 0.75 + Math.sin(ui.time * 9 + unit.seedPhase) * 0.25;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 5, 42 * scale, 13.5 * scale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255,122,60,${0.85 * flick})`;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y - 52 * scale, 36 * scale, 56 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,110,40,${0.16 * flick})`;
    ctx.fill();
  }
  ctx.save();
  if (acted) ctx.globalAlpha = unit.fade * 0.55;
  if (unit.wraith > 0) ctx.globalAlpha = unit.fade * 0.82;
  // Body physics, all anchored at the feet: idle breathing (slow
  // scaleY swell) + weight sway, hop/lunge squash-stretch from main.js,
  // recoil shove from hits, and a toppling fall when defeated.
  const moving = ui.movingUnitId === unit.id;
  const attacking = ui.attackingUnitId === unit.id;
  const reduced = ui.settings && ui.settings.reducedMotion;
  const breathe = reduced ? 0 : Math.sin(ui.time * 2.1 + unit.seedPhase);
  const sway = reduced ? 0 : Math.sin(ui.time * 1.35 + unit.seedPhase * 1.7) * 0.022;
  const hopBob = moving ? Math.abs(Math.sin(ui.time * 13 + unit.seedPhase)) * 3.5 : 0;
  const squash = unit.squash || 0;
  const fall = unit.alive ? 0 : (1 - unit.fade) * (unit.facing || 1) * 1.25;
  ctx.translate(
    pos.x + (unit.lungeX || 0) + (unit.recoilX || 0),
    pos.y + 4 + (unit.lungeY || 0) + (unit.recoilY || 0));
  ctx.rotate(sway + (unit.lean || 0) + fall);
  ctx.scale(1 - squash * 0.55, 1 + squash + breathe * 0.016);
  const sprite = (typeof window !== 'undefined' && window.__emberSprites)
    ? (attacking && window.__emberSprites[unit.cls + ':attack']
      ? window.__emberSprites[unit.cls + ':attack']
      : window.__emberSprites[unit.cls]) : null;
  if (sprite && sprite.width > 0) {
    const h = 205 * scale;
    const wdt = h * (sprite.width / sprite.height);
    const bob = breathe * 2.4 + hopBob;
    ctx.scale(unit.facing, 1);
    // Feet anchor at 80.21% of sprite height: plant feet on the tile.
    ctx.drawImage(sprite, -wdt / 2, -h * 0.8021 - bob, wdt, h);
  } else {
    ctx.scale(depthScale(unit), depthScale(unit));
    drawUnitBody(ctx, unit, { t: ui.time, moving, attacking });
  }
  ctx.restore();

  if (unit.flash > 0) {
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y - 58 * scale, 34 * scale, 58 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,80,60,${Math.min(0.4, unit.flash * 0.5)})`;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Name + HP plates, laid out as one set so clusters never collide:
 * priority units (selected / hovered / heroes) claim their slot first,
 * others stagger upward in lanes; crowded non-selected enemies collapse
 * to an HP bar with status dots. Selected/hovered always show in full.
 */
function drawUnitPlates(ctx, ui) {
  const units = ui.state.units.filter((u) => u.alive);
  const priority = (u) => (ui.selected === u || ui.hoverUnit === u ? 0
    : u.side === 'player' ? 1 : 2);
  const items = units.map((unit) => {
    const pos = unitScreenPos(ui.state, unit);
    const scale = (CLASSES[unit.cls].scale || 1) * depthScale(unit);
    ctx.font = `700 13px ${FONT}`;
    const nameW = ctx.measureText(unit.name).width;
    const plateW = Math.max(72, Math.min(168, nameW + 22));
    return {
      unit, pos, scale, plateW, full: true,
      baseY: pos.y - 134 * scale - 15, dy: 0, pri: priority(unit),
    };
  });
  // Greedy lane assignment against already-placed plate rects.
  const placed = [];
  const tryLanes = (item, plateW, h) => {
    for (const dy of [0, -34, -68, -102]) {
      const rect = {
        x: Math.max(6, Math.min(VIEW.width - plateW - 6, item.pos.x - plateW / 2)),
        y: item.baseY + dy, w: plateW, h,
      };
      const clash = placed.some((r) => rect.x < r.x + r.w + 4 && rect.x + rect.w + 4 > r.x
        && rect.y < r.y + r.h + 3 && rect.y + rect.h + 3 > r.y);
      if (!clash) return rect;
    }
    return null;
  };
  for (const item of [...items].sort((a, b) => a.pri - b.pri || a.baseY - b.baseY)) {
    item.rect = tryLanes(item, item.plateW, 29);
    if (!item.rect && item.pri === 2) {
      // Crowded foe with no lane for its name: HP bar + status dots only.
      item.full = false;
      item.rect = tryLanes(item, 62, 15)
        || { x: Math.max(6, item.pos.x - 31), y: item.baseY - 102, w: 62, h: 15 };
    }
    if (!item.rect) {
      item.rect = {
        x: Math.max(6, Math.min(VIEW.width - item.plateW - 6, item.pos.x - item.plateW / 2)),
        y: item.baseY - 102, w: item.plateW, h: 29,
      };
    }
    placed.push(item.rect);
  }
  // Draw back-to-front; priority plates last so they sit on top.
  for (const item of [...items].sort((a, b) => b.pri - a.pri || a.pos.y - b.pos.y)) {
    const { unit, pos, rect, full } = item;
    ctx.save();
    ctx.globalAlpha = unit.fade;
    // Leader tick from plate to head when staggered away from the unit.
    if (rect.y + rect.h < pos.y - 120 * item.scale) {
      ctx.strokeStyle = 'rgba(246,236,215,0.5)'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pos.x, rect.y + rect.h);
      ctx.lineTo(pos.x, pos.y - 118 * item.scale);
      ctx.stroke();
    }
    rr(ctx, rect.x, rect.y, rect.w, rect.h, 8);
    ctx.fillStyle = 'rgba(20,14,34,0.90)';
    ctx.fill();
    ctx.strokeStyle = unit.side === 'player' ? '#7db4ff' : '#ff8a8a';
    ctx.lineWidth = ui.selected === unit || ui.hoverUnit === unit ? 2.6 : 1.7;
    ctx.stroke();
    const badges = [];
    if (unit.status && unit.status.burning > 0) badges.push(['BURN', '#ff8a3c']);
    if (unit.status && unit.status.marked > 0) badges.push(['MARK', '#ff4dd2']);
    if (unit.status && unit.status.inspired > 0) badges.push(['INSPIRED', '#52e08a']);
    if (unit.guarding) badges.push(['SHIELD', '#7db4ff']);
    if (full) {
      const size = fitSize(ctx, unit.name, rect.w - 14, 13.5, true);
      text(ctx, unit.name, pos.x, rect.y + 9.5, { size, bold: true, align: 'center' });
      hpBar(ctx, rect.x + 7, rect.y + 18, rect.w - 14, unit, 7);
      if (badges.length) {
        ctx.font = `700 9.5px ${FONT}`;
        const widths = badges.map(([label]) => ctx.measureText(label).width + 14);
        let bx = pos.x - (widths.reduce((a, b) => a + b, 0) + (badges.length - 1) * 4) / 2;
        badges.forEach(([label, color], i) => {
          rr(ctx, bx, rect.y - 19, widths[i], 15, 7);
          ctx.fillStyle = 'rgba(20,14,34,0.92)'; ctx.fill();
          ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.stroke();
          text(ctx, label, bx + widths[i] / 2, rect.y - 8.5, {
            size: 9.5, bold: true, align: 'center', color,
          });
          bx += widths[i] + 4;
        });
      }
    } else {
      hpBar(ctx, rect.x + 6, rect.y + 4, rect.w - 12, unit, 7);
      badges.forEach(([, color], i) => {
        ctx.beginPath();
        ctx.arc(rect.x + rect.w - 4 - i * 11, rect.y - 5, 4, 0, Math.PI * 2);
        ctx.fillStyle = color; ctx.fill();
        ctx.strokeStyle = 'rgba(20,14,34,0.9)'; ctx.lineWidth = 1.4; ctx.stroke();
      });
    }
    if (ui.selected === unit) {
      const bounce = Math.sin(ui.time * 6) * 4;
      const ay = rect.y - (badges.length ? 22 : 3) + bounce;
      ctx.beginPath();
      ctx.moveTo(pos.x - 11, ay - 13);
      ctx.lineTo(pos.x + 11, ay - 13);
      ctx.lineTo(pos.x, ay);
      ctx.closePath();
      ctx.fillStyle = '#ffd76a'; ctx.fill();
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// Battle HUD
// ---------------------------------------------------------------------------
function drawTurnOrder(ctx, ui) {
  const order = turnOrder(ui.state);
  const w = 30, gap = 3;
  const totalW = order.length * (w + gap) - gap;
  const x0 = 640 - totalW / 2;
  panel(ctx, x0 - 10, 8, totalW + 20, 60);
  text(ctx, 'TURN ORDER', x0 + totalW / 2, 16, { size: 10.5, bold: true, align: 'center', color: PALETTE.muted });
  order.forEach((unit, i) => {
    const x = x0 + i * (w + gap);
    ctx.save();
    if (unit.acted) ctx.globalAlpha = 0.45;
    drawPortrait(ctx, unit, x, 23, w, 34, ui.time);
    ctx.restore();
    hpBar(ctx, x + 2, 59, w - 4, unit, 4.5);
    if (ui.selected === unit) {
      rr(ctx, x - 2, 21, w + 4, 40, 8);
      ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3; ctx.stroke();
    }
  });
}

/**
 * Compact unit strip along the bottom edge: portrait, name, HP and the
 * five stats as inline chips. One low band, no box tower — the field
 * keeps the screen, the strip just answers "who is this, how hurt".
 */
function drawUnitStrip(ctx, ui, unit, x, y, w, h) {
  panel(ctx, x, y, w, h, unit.side === 'player' ? 'rgba(125,180,255,0.65)' : 'rgba(255,138,138,0.65)');
  drawPortrait(ctx, unit, x + 10, y + 8, 52, 64, ui.time);
  const rx = x + 76;
  const nameSize = fitSize(ctx, unit.name, 300, 20, true);
  text(ctx, unit.name, rx, y + 20, { size: nameSize, bold: true });
  const sub = `${CLASSES[unit.cls].title} · ${CLASSES[unit.cls].weapon}`;
  text(ctx, sub, rx + ctx.measureText(unit.name).width + 18, y + 21,
    { size: 13, color: PALETTE.muted });
  text(ctx, `HP ${unit.hp}/${unit.maxHp}`, x + w - 16, y + 20,
    { size: 16, bold: true, align: 'right', color: '#aef0c0' });
  hpBar(ctx, rx, y + 34, w - 76 - 118, unit, 10);
  // Stat chips: label + value + mini bar, one row.
  const chips = [
    ['ATK', unit.atk, 16, '#ff9a5c'], ['DEF', unit.def, 10, '#7db4ff'],
    ['MOV', unit.mov, 7, '#52e0c8'], ['RNG', unit.rangeMax, 3, '#ffd76a'],
    ['SPD', unit.spd, 13, '#c39aff'],
  ];
  chips.forEach(([label, value, max, color], i) => {
    const cx = rx + i * 104;
    text(ctx, label, cx, y + 62, { size: 11.5, bold: true, color: PALETTE.muted });
    text(ctx, String(value), cx + 34, y + 62, { size: 15, bold: true, color });
    rr(ctx, cx + 52, y + 58, 38, 7, 3.5);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    rr(ctx, cx + 52, y + 58, Math.max(5, 38 * Math.min(1, value / max)), 7, 3.5);
    ctx.fillStyle = color; ctx.fill();
  });
  // Ability + status/intent share the strip's right end, measured to fit.
  const ability = ABILITIES[unit.ability];
  const parts = [];
  if (ability && unit.ability !== 'none') {
    parts.push(unit.cooldown <= 0 ? `${ability.name} READY` : `${ability.name} (${unit.cooldown})`);
  }
  const labels = statusLabels(unit);
  if (labels.length) parts.push(labels.join(' · '));
  if (unit.side === 'enemy' && ui.intentText) parts.push(ui.intentText);
  if (parts.length) {
    const line = ellipsize(ctx, parts.join(' — '), 252, 12.5, true);
    text(ctx, line, x + w - 16, y + 62, {
      size: 12.5, bold: true, align: 'right',
      color: unit.side === 'enemy' && ui.intentText ? '#ff9a9a' : '#ffd76a',
    });
  }
}

/**
 * Battle log as fading toasts over the meadow, newest lowest and
 * brightest. No chat box: three translucent lines that get out of
 * the way, full log still saved with L.
 */
function drawLogToasts(ctx, ui) {
  const lines = ui.state.log.slice(-3);
  lines.forEach((line, i) => {
    const age = lines.length - 1 - i; // 0 = newest
    const shown = ellipsize(ctx, line, 470, 13.5);
    ctx.font = `700 13.5px ${FONT}`;
    const wdt = Math.min(502, ctx.measureText(shown).width + 30);
    const x = 14;
    const y = 668 - age * 30;
    ctx.save();
    ctx.globalAlpha = age === 0 ? 0.94 : age === 1 ? 0.62 : 0.38;
    rr(ctx, x, y, wdt, 25, 12.5);
    ctx.fillStyle = 'rgba(18,12,32,0.78)';
    ctx.fill();
    ctx.strokeStyle = age === 0 ? 'rgba(232,179,75,0.55)' : 'rgba(232,179,75,0.22)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x + 14, y + 12.5, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ff8a3c'; ctx.fill();
    text(ctx, shown, x + 26, y + 13, { size: 13.5, bold: age === 0, color: '#fff6e0' });
    ctx.restore();
  });
}

function drawPreview(ctx, ui) {
  const pv = ui.preview;
  if (!pv) return;
  const x = 846, y = 128, w = 418, h = pv.heal ? 300 : 392;
  panel(ctx, x, y, w, h, PALETTE.gold);
  hazardStripe(ctx, x, y, w, 12);
  const title = pv.heal ? 'MENDING LIGHT' : pv.abilityName || 'ATTACK PREVIEW';
  text(ctx, title, x + w / 2, y + 34, { size: 22, bold: true, align: 'center', color: '#ffd76a', font: FONT_DISPLAY });

  const a = pv.attacker, d = pv.defender;
  drawPortrait(ctx, a, x + 26, y + 56, 74, 88, ui.time);
  drawPortrait(ctx, d, x + w - 100, y + 56, 74, 88, ui.time);
  text(ctx, a.name, x + 63, y + 158, { size: 15, bold: true, align: 'center' });
  text(ctx, d.name, x + w - 63, y + 158, { size: 15, bold: true, align: 'center' });
  text(ctx, `HP ${a.hp}/${a.maxHp}`, x + 63, y + 176, { size: 13, align: 'center', color: '#aef0c0' });
  text(ctx, `HP ${d.hp}/${d.maxHp}`, x + w - 63, y + 176, { size: 13, align: 'center', color: '#ffb0b0' });
  text(ctx, 'VS', x + w / 2, y + 100, { size: 30, bold: true, align: 'center', color: PALETTE.ember, font: FONT_DISPLAY });

  if (pv.heal) {
    text(ctx, `Restore ${pv.healAmount} HP`, x + w / 2, y + 210,
      { size: 24, bold: true, align: 'center', color: '#52e08a' });
    text(ctx, `${d.name} rises again. No counterattack.`, x + w / 2, y + 238,
      { size: 14, align: 'center', color: PALETTE.muted });
  } else {
    const p = pv.pv;
    const rows = [
      ['DAMAGE', p.lethal ? `${p.dmg}  LETHAL!` : String(p.dmg), p.lethal ? '#ff6a6a' : '#fff6e0'],
      ['HIT', `${p.hit}%`, p.hit >= 80 ? '#aef0c0' : p.hit >= 55 ? '#ffd76a' : '#ff9a5c'],
      ['CRIT', `${p.crit}%`, '#ffd76a'],
      ['COUNTER', p.counter ? `${p.counter.dmg} dmg · ${p.counter.hit}% hit` : 'None', p.counter ? '#ffb0b0' : '#aef0c0'],
    ];
    rows.forEach(([label, value, color], i) => {
      const ry = y + 202 + i * 30;
      text(ctx, label, x + 44, ry, { size: 15, bold: true, color: PALETTE.muted });
      text(ctx, value, x + w - 44, ry, { size: 19, bold: true, align: 'right', color });
    });
    let ry = y + 202 + rows.length * 30 + 4;
    for (const reason of p.reasons.slice(0, 3)) {
      text(ctx, `• ${reason}`, x + 44, ry, { size: 13.5, color: '#e8d9ae' });
      ry += 20;
    }
  }
  button(ctx, ui, 'preview-confirm', x + 30, y + h - 58, 168, 44,
    pv.heal ? 'HEAL!' : 'STRIKE!', { primary: true, size: 19 });
  button(ctx, ui, 'preview-cancel', x + w - 198, y + h - 58, 168, 44, 'Back', { size: 17 });
}

function drawActionMenu(ctx, ui) {
  if (!ui.actionMenu || !ui.selected) return;
  const unit = ui.selected;
  const ability = ABILITIES[unit.ability];
  const items = [
    ['act-attack', 'Attack', ui.canAttack ? 'Strike a foe in range' : 'No foe in range', ui.canAttack],
    ['act-ability', ability.name, unit.cooldown > 0 ? `Cooldown ${unit.cooldown}` : ability.icon, unit.cooldown <= 0 && ui.canAbility],
    ['act-wait', 'Wait', 'End this unit', true],
  ];
  const w = 196, h = items.length * 56 + 16;
  const x = 1084 - w, y = 470 - h;
  panel(ctx, x - 8, y - 8, w + 16, h + 16, PALETTE.gold);
  items.forEach(([id, label, sub, enabled], i) => {
    button(ctx, ui, id, x, y + i * 56, w, 50, label, { enabled, size: 18, sub, primary: i === 0 && enabled });
  });
}

function drawBanner(ctx, ui) {
  const b = ui.banner;
  if (!b) return;
  const p = Math.min(1, b.t / 0.34);
  const out = b.t > b.dur - 0.3 ? Math.max(0, (b.dur - b.t) / 0.3) : 1;
  const alpha = Math.min(1, p * 1.6, out);
  // The banner band slams in from the left with an overshoot settle;
  // text rides a beat behind it. Reduced motion: plain fade.
  const reduced = ui.settings && ui.settings.reducedMotion;
  const slide = reduced ? 0 : (1 - (1 - Math.pow(1 - p, 3))) * -VIEW.width
    + Math.sin(Math.min(1, p) * Math.PI) * 26;
  const textSlide = reduced ? 0 : (1 - p) * -160;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(slide, 0);
  const y = 318;
  hazardStripe(ctx, 0, y - 74, VIEW.width, 16);
  hazardStripe(ctx, 0, y + 58, VIEW.width, 16);
  ctx.fillStyle = 'rgba(16,10,28,0.82)';
  ctx.fillRect(0, y - 58, VIEW.width, 116);
  const scale = 0.86 + 0.14 * p;
  ctx.translate(VIEW.width / 2 + textSlide - slide, y);
  ctx.scale(scale, scale);
  text(ctx, b.title, 4, 4, { size: 76, bold: true, align: 'center', color: '#171221', font: FONT_DISPLAY, shadow: false });
  text(ctx, b.title, 0, 0, { size: 76, bold: true, align: 'center', color: b.color || '#ffd76a', font: FONT_DISPLAY });
  if (b.sub) text(ctx, b.sub, 0, 48, { size: 19, bold: true, align: 'center', color: '#f6ecd7' });
  ctx.restore();
}

function drawFloaters(ctx, ui) {
  for (const f of ui.floaters) {
    // Ballistic damage numbers: launch, gravity arc, pop scale that
    // overshoots then settles, fade only in the last third of life.
    const t = f.t;
    const x = f.x + (f.vx || 0) * t;
    const y = f.y + (f.vy || -90) * t + 210 * t * t;
    const pop = t < 0.16 ? 0.6 + (t / 0.16) * 0.62 : 1.22 - Math.min(0.22, (t - 0.16) * 0.9);
    ctx.save();
    ctx.globalAlpha = t < f.life * 0.66 ? 1 : Math.max(0, 1 - (t - f.life * 0.66) / (f.life * 0.34));
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.rotate((f.vx || 0) * 0.00045);
    text(ctx, f.text, 0, 0,
      { size: f.size || 26, bold: true, align: 'center', color: f.color, font: FONT_DISPLAY });
    ctx.restore();
  }
  for (const p of ui.particles) {
    const lifeFrac = p.t / p.life;
    ctx.save();
    if (p.dust) {
      // Dust: drifts out, decelerates, expands, thins.
      const drag = 1 - Math.exp(-p.t * 3.2);
      ctx.globalAlpha = Math.max(0, (1 - lifeFrac)) * 0.8;
      ctx.beginPath();
      ctx.ellipse(p.x + p.vx * drag * 0.42, p.y + p.vy * p.t + 26 * p.t * p.t,
        p.size * (1 + lifeFrac * 1.7), p.size * 0.55 * (1 + lifeFrac), 0, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    } else {
      ctx.globalAlpha = Math.max(0, 1 - lifeFrac);
      ctx.beginPath();
      ctx.arc(p.x + p.vx * p.t, p.y + p.vy * p.t + 190 * p.t * p.t,
        p.size * (1 - lifeFrac * 0.45), 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
    }
    ctx.restore();
  }
  for (const pr of ui.projectiles) {
    const t = Math.min(1, pr.t / pr.dur);
    const posAt = (tt) => ({
      x: pr.x1 + (pr.x2 - pr.x1) * tt,
      y: pr.y1 + (pr.y2 - pr.y1) * tt - Math.sin(tt * Math.PI) * (pr.arc || 40),
    });
    const { x, y } = posAt(t);
    // Trail: fading ghosts along the arc already travelled.
    for (let i = 1; i <= 6; i++) {
      const tt = t - i * 0.035;
      if (tt < 0) break;
      const g = posAt(tt);
      ctx.save();
      ctx.globalAlpha = 0.34 - i * 0.05;
      ctx.beginPath();
      ctx.arc(g.x, g.y, pr.kind === 'fire' ? 13 - i * 1.7 : 4.6 - i * 0.55, 0, Math.PI * 2);
      ctx.fillStyle = pr.kind === 'fire' ? '#ff8a3c' : pr.kind === 'heal' ? '#52e08a' : '#d6e9ff';
      ctx.fill();
      ctx.restore();
    }
    if (pr.kind === 'fire') {
      const flicker = 20 + Math.sin(ui.time * 46) * 3.5;
      const grad = ctx.createRadialGradient(x, y, 2, x, y, flicker + 4);
      grad.addColorStop(0, '#fff3c4');
      grad.addColorStop(0.45, '#ff8a3c');
      grad.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, flicker + 4, 0, Math.PI * 2); ctx.fill();
    } else if (pr.kind === 'heal') {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(ui.time * 8) * 0.25);
      text(ctx, '+', 0, 0, { size: 32, bold: true, align: 'center', color: '#52e08a', font: FONT_DISPLAY });
      ctx.restore();
    } else {
      // Arrow points along its velocity, not at the target: the nose
      // dips as gravity takes the arc over.
      const ahead = posAt(Math.min(1, t + 0.02));
      const angle = Math.atan2(ahead.y - y, ahead.x - x);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-15, 0); ctx.lineTo(11, 0); ctx.stroke();
      ctx.fillStyle = '#e6edf7';
      ctx.beginPath();
      ctx.moveTo(17, 0); ctx.lineTo(8, -3.6); ctx.lineTo(8, 3.6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff8a3c';
      ctx.beginPath();
      ctx.moveTo(-15, 0); ctx.lineTo(-20, -5); ctx.lineTo(-17, 0); ctx.lineTo(-20, 5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
}

function drawBattleHud(ctx, ui) {
  const { state } = ui;
  // Objective, top-left.
  panel(ctx, 14, 8, 400, 60);
  text(ctx, state.map.name.toUpperCase(), 28, 24, { size: 16, bold: true, color: '#ffd76a', font: FONT_DISPLAY });
  text(ctx, state.map.objective, 28, 48, {
    size: fitSize(ctx, state.map.objective, 374, 14), color: PALETTE.text,
  });
  drawTurnOrder(ctx, ui);
  // Turn / phase, top-right.
  panel(ctx, 1108, 8, 158, 60);
  text(ctx, `TURN ${state.turn}`, 1187, 24, { size: 18, bold: true, align: 'center', font: FONT_DISPLAY });
  text(ctx, state.phase === 'player' ? 'YOUR MOVE' : state.phase === 'enemy' ? 'ENEMY PHASE' : 'BATTLE OVER',
    1187, 48, { size: 14, bold: true, align: 'center', color: state.phase === 'player' ? '#7db4ff' : '#ff8a8a' });

  // Bottom band, slim: log toasts float over the meadow, one compact
  // unit strip, small toggles, and a big END TURN. The field owns the
  // rest of the screen.
  drawLogToasts(ctx, ui);
  const focus = ui.hoverUnit || ui.selected;
  if (focus) drawUnitStrip(ctx, ui, focus, 14, 706, 772, 80);
  else {
    panel(ctx, 14, 706, 772, 80);
    text(ctx, 'Select a hero', 36, 730, { size: 20, bold: true, color: '#ffd76a' });
    text(ctx, 'Blue tiles are movement. Red tiles are attack reach. Forest and ruins give cover, hills hit harder, flanking pays.',
      36, 758, { size: 14, color: PALETTE.muted });
  }
  const hoverTerr = ui.hover ? terrainAt(state, ui.hover.gx, ui.hover.gy) : null;
  if (hoverTerr) {
    text(ctx, hoverTerr.name, 896, 700, { size: 13, bold: true, align: 'center', color: '#ffd76a' });
  }
  button(ctx, ui, 'threat', 798, 706, 196, 38,
    ui.showThreat ? 'DANGER: ON (T)' : 'DANGER: OFF (T)',
    { size: 13, primary: !!ui.showThreat });
  button(ctx, ui, 'mute', 798, 750, 94, 36, ui.muted ? 'SOUND OFF' : 'SOUND ON', { size: 11.5 });
  button(ctx, ui, 'quit-title', 900, 750, 94, 36, 'TITLE', { size: 12.5 });
  if (ui.showThreat && ui.hoverThreatText) {
    text(ctx, ellipsize(ctx, ui.hoverThreatText, 300, 12, true), 896, 700,
      { size: 12, bold: true, align: 'center', color: '#ffb35c' });
  }
  const canEnd = state.phase === 'player' && !ui.busy && !ui.preview;
  button(ctx, ui, 'end-turn', 1006, 706, 260, 80, 'END TURN',
    { primary: canEnd, enabled: canEnd, size: 26, sub: 'Press E' });

  drawActionMenu(ctx, ui);
  drawPreview(ctx, ui);
}

// ---------------------------------------------------------------------------
// Title screen
// ---------------------------------------------------------------------------
function drawLogo(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.035);
  const lines = [['EMBER', '#ff8a3c'], ['BANNER', '#ffd76a']];
  lines.forEach(([word, color], i) => {
    const ly = i * 88;
    text(ctx, word, 7, ly + 7, { size: 96, bold: true, color: '#171221', font: FONT_DISPLAY, shadow: false });
    text(ctx, word, 3, ly + 3, { size: 96, bold: true, color: '#8a1f2e', font: FONT_DISPLAY, shadow: false });
    text(ctx, word, 0, ly, { size: 96, bold: true, color, font: FONT_DISPLAY, shadow: false });
  });
  ctx.restore();
  hazardStripe(ctx, x - 6, y + 150, 470, 14);
  text(ctx, 'EVERY FALLEN FIGHTER RISES AS AN EMBER WRAITH', x, y + 186,
    { size: 16, bold: true, color: '#f6ecd7' });
}

function optionRow(ctx, ui, idPrefix, label, options, chosen, x, y, w) {
  text(ctx, label, x, y, { size: 14, bold: true, color: PALETTE.muted });
  const bw = (w - (options.length - 1) * 8) / options.length;
  options.forEach((opt, i) => {
    const bx = x + i * (bw + 8);
    const selected = i === chosen;
    rr(ctx, bx, y + 12, bw, 42, 9);
    ctx.fillStyle = selected ? '#ff8a3c' : 'rgba(55,44,84,0.95)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd76a' : PALETTE.panelEdgeSoft;
    ctx.lineWidth = selected ? 3 : 2;
    ctx.stroke();
    text(ctx, opt, bx + bw / 2, y + 33, { size: 15.5, bold: true, align: 'center', color: '#fff6e0' });
    ui.buttons.push({ id: `${idPrefix}-${i}`, x: bx, y: y + 12, w: bw, h: 42 });
  });
}

function drawTitle(ctx, ui) {
  // Backdrop world (already drawn) is the title scene: village, hills, meadow.
  const grad = ctx.createLinearGradient(0, 0, VIEW.width, VIEW.height);
  grad.addColorStop(0, 'rgba(18,10,34,0.80)');
  grad.addColorStop(0.55, 'rgba(18,10,34,0.48)');
  grad.addColorStop(1, 'rgba(18,10,34,0.78)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  drawLogo(ctx, 52, 74);

  // Left: battle setup.
  panel(ctx, 40, 292, 566, 400);
  text(ctx, 'CAMPAIGN — WIN TO UNLOCK THE NEXT BATTLE', 64, 318, { size: 19, bold: true, color: '#ffd76a', font: FONT_DISPLAY });
  MAPS.forEach((map, i) => {
    const y = 330 + i * 47;
    const selected = ui.menu.map === i;
    const locked = i > (ui.unlocked || 0);
    rr(ctx, 64, y, 518, 42, 10);
    ctx.fillStyle = selected ? 'rgba(255,138,60,0.28)' : 'rgba(55,44,84,0.8)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd76a' : PALETTE.panelEdgeSoft;
    ctx.lineWidth = selected ? 3 : 2;
    ctx.stroke();
    text(ctx, `${i + 1}. ${map.name}${locked ? '  — LOCKED' : ''}`, 84, y + 17,
      { size: 17, bold: true, color: locked ? PALETTE.muted : selected ? '#ffd76a' : '#fff6e0' });
    text(ctx, locked ? 'Win the previous battle to unlock.' : map.blurb, 84, y + 35,
      { size: 12.5, color: PALETTE.muted });
    ui.buttons.push({ id: `map-${i}`, x: 64, y, w: 518, h: 42 });
  });
  optionRow(ctx, ui, 'difficulty', 'DIFFICULTY', DIFFICULTIES.map((d) => d.name), ui.menu.difficulty, 64, 526, 518);
  optionRow(ctx, ui, 'squad', 'SQUAD', ['Balanced', 'Iron Vanguard', 'Arcanum', 'Wraithguard'], ui.menu.squad, 64, 592, 518);
  text(ctx, SQUADS[ui.menu.squad].blurb, 64, 660, { size: 13, color: PALETTE.muted });

  // Right: roster with stat bars.
  panel(ctx, 630, 40, 610, 470);
  text(ctx, 'THE BANNER — YOUR SIX HEROES', 656, 70, { size: 20, bold: true, color: '#ffd76a', font: FONT_DISPLAY });
  const squad = SQUADS[ui.menu.squad];
  const previewUnits = ui.titleUnits;
  squad.units.forEach(([name, cls], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const x = 656 + col * 296, y = 92 + row * 138;
    const fake = previewUnits[i];
    drawPortrait(ctx, fake, x, y, 62, 76, ui.time);
    text(ctx, name, x + 74, y + 14, { size: 18, bold: true });
    text(ctx, CLASSES[cls].title, x + 74, y + 36, { size: 13, color: PALETTE.muted });
    const c = CLASSES[cls];
    statBar(ctx, x + 74, y + 58, 92, 'HP', c.hp, 40, '#52e08a');
    statBar(ctx, x + 74, y + 80, 92, 'ATK', c.atk, 16, '#ff9a5c');
    statBar(ctx, x + 74, y + 102, 92, 'DEF', c.def, 10, '#7db4ff');
    text(ctx, ABILITIES[c.ability].name, x, y + 126, { size: 13, bold: true, color: '#ffd76a' });
  });

  // Controls table.
  panel(ctx, 630, 516, 610, 172);
  text(ctx, 'HOW TO COMMAND', 656, 540, { size: 18, bold: true, color: '#ffd76a', font: FONT_DISPLAY });
  const controls = [
    ['Mouse', 'Select hero · blue = move · red = attack reach'],
    ['Click foe', 'Damage preview: DMG / HIT / CRIT / counter'],
    ['Arrows + Enter', 'Move cursor and confirm without the mouse'],
    ['Tab / E / Esc', 'Next hero · End turn · Cancel'],
    ['T / H', 'Danger overlay · Help panel'],
    ['M / N / R / L', 'Music · Effects · Reduced motion · Save battle log'],
    ['Gamepad', 'D-pad cursor · A confirm · Y danger · Start end turn'],
  ];
  controls.forEach(([k, v], i) => {
    text(ctx, k, 656, 562 + i * 19, { size: 14, bold: true, color: '#7db4ff' });
    text(ctx, v, 812, 562 + i * 19, { size: 14, color: PALETTE.text });
  });

  button(ctx, ui, 'start-battle', 40, 706, 566, 62, 'START BATTLE', { primary: true, size: 26, sub: 'Kill them twice — wraiths burn for 3 turns!' });
  text(ctx, '4 battles · 13 unit types · 7 abilities · every kill rises once as a wraith.',
    935, 716, { size: 14, align: 'center', color: '#e8d9ae' });
}

// ---------------------------------------------------------------------------
// End screen
// ---------------------------------------------------------------------------
function drawEnd(ctx, ui) {
  drawBoard(ctx, ui);
  ctx.fillStyle = 'rgba(14,8,28,0.56)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const won = ui.state.winner === 'player';
  const title = won ? 'VICTORY!' : 'DEFEAT';
  hazardStripe(ctx, 0, 128, VIEW.width, 18);
  hazardStripe(ctx, 0, 330, VIEW.width, 18);
  ctx.fillStyle = 'rgba(16,10,28,0.85)';
  ctx.fillRect(0, 146, VIEW.width, 184);
  text(ctx, title, VIEW.width / 2 + 6, 244, { size: 138, bold: true, align: 'center', color: '#171221', font: FONT_DISPLAY, shadow: false });
  text(ctx, title, VIEW.width / 2, 238,
    { size: 138, bold: true, align: 'center', color: won ? '#ffd76a' : '#ff6a6a', font: FONT_DISPLAY });
  text(ctx, won ? 'The banner still flies over the field.' : 'The banner falls... this time.',
    VIEW.width / 2, 312, { size: 21, bold: true, align: 'center', color: '#f6ecd7' });

  const s = ui.state.stats;
  const heroesLeft = livingUnits(ui.state, 'player').length;
  const rating = commandRating(ui.state);
  const mvp = mostValuableHero(ui.state);
  panel(ctx, 340, 372, 600, 252, PALETTE.gold);
  const rows = [
    ['Turns taken', String(ui.state.turn)],
    ['Foes defeated', String(s.kills)],
    ['Heroes standing', `${heroesLeft} / 6`],
    ['Damage dealt', String(s.damageDealt)],
    ['Critical hits', String(s.crits)],
    ['Rating', `${rating.grade} — ${rating.title}`],
    ['MVP', mvp ? mvp.name : '—'],
  ];
  rows.forEach(([label, value], i) => {
    const y = 402 + i * 27;
    text(ctx, label, 380, y, { size: 16, bold: true, color: PALETTE.muted });
    text(ctx, value, 900, y, { size: 18, bold: true, align: 'right', color: '#fff6e0' });
  });
  // The chronicle: turning points retold under the numbers, so the
  // battle ends as a story instead of a spreadsheet.
  const story = chronicleLines(ui.state, 2);
  story.forEach((line, i) => {
    const shown = line.length > 72 ? `${line.slice(0, 71)}…` : line;
    text(ctx, shown, VIEW.width / 2, 598 + i * 20, {
      size: 13.5, align: 'center', color: '#e8d9ae',
    });
  });
  button(ctx, ui, 'play-again', 390, 640, 240, 58, 'PLAY AGAIN', { primary: true, size: 20 });
  button(ctx, ui, 'back-title', 650, 640, 240, 58, 'TITLE SCREEN', { size: 18 });
}

// ---------------------------------------------------------------------------
// Help overlay (H): every control and every system, one panel. A tactics
// game that hides its rules behind trial and error is not deep, it is
// just rude — so the whole contract is printed here.
// ---------------------------------------------------------------------------
function drawHelp(ctx, ui) {
  ctx.fillStyle = 'rgba(10,6,20,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = 290;
  const y = 92;
  const w = 700;
  const h = 616;
  panel(ctx, x, y, w, h, PALETTE.panelEdge);
  text(ctx, 'HOW TO COMMAND', x + w / 2, y + 44, {
    size: 30, bold: true, align: 'center', color: '#ffd76a', font: FONT_DISPLAY,
  });
  const lines = [
    ['Click / Arrows + Enter', 'Select a hero, move, then act. Right-click backs out.'],
    ['Tab', 'Cycle to the next hero who has not acted.'],
    ['E', 'End turn. The enemy commander answers as a pack.'],
    ['T — Danger overlay', 'Orange tiles: where foes can strike next phase.'],
    ['', 'Deep red with ! means three or more foes overlap there.'],
    ['H', 'This panel.'],
    ['M / N / R', 'Music, effects, reduced motion. Remembered.'],
    ['Gamepad', 'D-pad cursor, A confirm, B back, Y danger.'],
    ['', ''],
    ['EMBER WRAITH', 'Every fallen fighter rises once: 40% HP, +2 ATK, +1 MOV,'],
    ['', 'for 3 of its own turns — then ash. Both armies. Kill twice.'],
    ['BURNING', 'Emberfall survivors burn at their phase start.'],
    ['MARKED', 'Flank Strike calls a target: +2 damage from every hit.'],
    ['INSPIRED', 'Mending Light blesses: +2 ATK, +10 Hit, douses flames.'],
    ['Weather', 'Rain sags arrows and gutters flames. Ashfall feeds fire.'],
    ['Zone of control', 'Tiles beside an enemy cost +1 movement. Rogues ignore it.'],
    ['Flanking', 'An ally beside your target: +10 Hit, +2 DMG.'],
    ['Terrain', 'Forest and ruins give cover. Hills hit harder downhill.'],
    ['Hover a foe', 'Its card shows what it intends to do. Believe it.'],
    ['', ''],
    ['Win by defeating every foe. Lose if all six heroes fall.'],
  ];
  lines.forEach(([head, body], i) => {
    const ly = y + 92 + i * 31;
    if (head) {
      text(ctx, head, x + 36, ly, { size: 15.5, bold: true, color: '#ffd76a' });
    }
    if (body) {
      text(ctx, body, x + 252, ly, { size: 15.5, color: PALETTE.text });
    }
  });
  text(ctx, 'Press H or click anywhere to return to the battle.', x + w / 2, y + h - 24, {
    size: 14, align: 'center', color: PALETTE.muted,
  });
}

export function drawGame(ctx, ui) {
  ui.buttons = [];
  ctx.save();
  if (ui.shake > 0) {
    const m = ui.shake * 10;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }
  drawBackdrop(ctx, ui.time, ui);
  if (ui.screen === 'title') drawTitle(ctx, ui);
  else if (ui.screen === 'end') drawEnd(ctx, ui);
  else {
    drawBoard(ctx, ui);
    drawFloaters(ctx, ui);
    drawBattleHud(ctx, ui);
    drawBanner(ctx, ui);
    if (ui.showHelp) drawHelp(ctx, ui);
  }
  ctx.restore();
}
