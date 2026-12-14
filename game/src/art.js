// Ember Banner — all art is drawn in code. Units are detailed blocky
// figures (chunky beveled blocks with pseudo-3D side/top faces, expressive
// faces, class gear: tower shield + plume helm, hood + longbow + quiver,
// ember staff, dawn mace + circlet, headsman axe, twin fangs, raider mask,
// crossbow, hex rod, ogre club, horned helm + ash cape), portraits for the
// HUD, and battlefield decoration (pines, ruins, river, bridge).
import { CLASSES } from './data.js';

const INK = '#171221';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shape(ctx, fill, strokeWidth = 3) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (strokeWidth > 0) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = strokeWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function poly(ctx, pts, fill, strokeWidth = 3) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  shape(ctx, fill, strokeWidth);
}

function ellipse(ctx, x, y, rx, ry, fill, strokeWidth = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  shape(ctx, fill, strokeWidth);
}

function limb(ctx, x1, y1, x2, y2, width, color) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = 'rgba(23,18,33,0.25)';
  ctx.lineWidth = Math.max(1, width - 5);
  ctx.stroke();
}

/** Lighten (f > 1) or darken (f < 1) a #rrggbb colour. */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (f >= 1) {
    r += (255 - r) * (f - 1); g += (255 - g) * (f - 1); b += (255 - b) * (f - 1);
  } else { r *= f; g *= f; b *= f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

/** Neat beveled box with a clean thick outline. */
function box(ctx, x, y, w, h, fill, r = 4, sw = 3) {
  rr(ctx, x, y, w, h, Math.min(r, w / 2, h / 2));
  shape(ctx, fill, sw);
}

/**
 * Pseudo-3D block: lighter top face, darker right side face, front face.
 * This is what makes the figures read as chunky toy blocks while staying tidy.
 */
function block(ctx, x, y, w, h, fill, depth = 5, r = 4) {
  const d = depth, dy = depth * 0.55;
  poly(ctx, [[x + w, y], [x + w + d, y - dy], [x + w + d, y + h - dy], [x + w, y + h]],
       shade(fill, 0.7), 2.5);
  poly(ctx, [[x, y], [x + d, y - dy], [x + w + d, y - dy], [x + w, y]],
       shade(fill, 1.22), 2.5);
  box(ctx, x, y, w, h, fill, r, 3);
}

/** Blocky limb segment from (x1,y1) to (x2,y2) with an underside shade strip. */
function seg(ctx, x1, y1, x2, y2, w, fill) {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(ang);
  box(ctx, -2, -w / 2, len + 2, w, fill, w * 0.34, 3);
  rr(ctx, 1, w * 0.1, Math.max(2, len - 3), w * 0.32, w * 0.16);
  ctx.fillStyle = 'rgba(23,18,33,0.16)';
  ctx.fill();
  rr(ctx, 1, -w * 0.42, Math.max(2, len - 3), w * 0.2, w * 0.1);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fill();
  ctx.restore();
}

/** Blocky fist / hand. */
function fist(ctx, x, y, s, fill) {
  block(ctx, x - s / 2, y - s / 2, s, s, fill, 3, s * 0.3);
}

function star(ctx, cx, cy, r, fill, sw = 1.5) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + i * Math.PI / 5;
    pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
  }
  poly(ctx, pts, fill, sw);
}

function gem(ctx, cx, cy, r, fill) {
  poly(ctx, [[cx, cy - r], [cx + r * 0.75, cy], [cx, cy + r], [cx - r * 0.75, cy]], fill, 2);
  poly(ctx, [[cx, cy - r], [cx + r * 0.75, cy], [cx, cy]], 'rgba(255,255,255,0.45)', 0);
}

function rivets(ctx, pts, fill = '#e8dcc4') {
  for (const [x, y] of pts) ellipse(ctx, x, y, 1.7, 1.7, fill, 1);
}

/** Deterministic per-tile hash so decoration never flickers between frames. */
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ---------------------------------------------------------------------------
// Terrain decoration, drawn on a tile's top face (centre cx,cy).
// ---------------------------------------------------------------------------
export function drawTerrainDecor(ctx, ch, cx, cy, gx, gy, t) {
  const r1 = hash(gx, gy), r2 = hash(gy + 9, gx + 3);
  if (ch === 'F') {
    // Two or three pines, back one taller.
    const trees = [[-22, 2, 0.85], [16, -2, 1.05], [2, 8, 0.7]];
    for (const [dx, dy, s] of trees) {
      const x = cx + dx + (r1 - 0.5) * 8, y = cy + dy;
      limb(ctx, x, y + 8, x, y - 8 * s, 6, '#5a3a22');
      poly(ctx, [[x - 17 * s, y - 4 * s], [x + 17 * s, y - 4 * s], [x, y - 34 * s]], '#245c31');
      poly(ctx, [[x - 13 * s, y - 18 * s], [x + 13 * s, y - 18 * s], [x, y - 46 * s]], '#2e7340');
      poly(ctx, [[x - 8 * s, y - 32 * s], [x + 8 * s, y - 32 * s], [x, y - 56 * s]], '#3e8e4f');
    }
  } else if (ch === 'H') {
    // Rocky crest with a windswept tuft.
    poly(ctx, [[cx - 26, cy + 10], [cx - 8, cy - 16], [cx + 10, cy - 8], [cx + 26, cy + 10]], '#8a7a63');
    poly(ctx, [[cx - 8, cy - 16], [cx + 10, cy - 8], [cx + 2, cy + 10], [cx - 14, cy + 10]], '#a08a6d');
    for (let i = 0; i < 3; i++) {
      limb(ctx, cx - 18 + i * 16, cy + 12, cx - 22 + i * 16, cy + 2, 2.5, '#7a9a4a');
    }
  } else if (ch === 'R') {
    // Broken wall and a fallen column.
    rr(ctx, cx - 30, cy - 26, 34, 34, 3); shape(ctx, '#9a8fa8');
    rr(ctx, cx - 30, cy - 26, 34, 9, 3); shape(ctx, '#b3a8c2');
    poly(ctx, [[cx + 4, cy - 26], [cx + 16, cy - 14], [cx + 4, cy - 4]], '#7d7392');
    rr(ctx, cx + 8, cy + 2, 30, 10, 5); shape(ctx, '#8d82a0');
    limb(ctx, cx - 24, cy - 8, cx - 10, cy + 2, 2, 'rgba(23,18,33,0.4)');
  } else if (ch === 'W') {
    // Animated river glints.
    ctx.strokeStyle = 'rgba(190,230,255,0.75)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const yy = cy - 12 + i * 12;
      const off = Math.sin(t * 2 + gx * 1.7 + i * 2.1) * 5;
      ctx.beginPath();
      ctx.moveTo(cx - 24 + off, yy);
      ctx.quadraticCurveTo(cx - 8 + off, yy - 4, cx + 8 + off, yy);
      ctx.quadraticCurveTo(cx + 18 + off, yy + 3, cx + 28 + off, yy);
      ctx.stroke();
    }
  } else if (ch === 'B') {
    // Stone bridge planks and rails.
    ctx.strokeStyle = 'rgba(23,18,33,0.35)';
    ctx.lineWidth = 2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(cx + i * 16 - 6, cy - 16);
      ctx.lineTo(cx + i * 16 + 6, cy + 16);
      ctx.stroke();
    }
    rr(ctx, cx - 40, cy - 22, 80, 6, 3); shape(ctx, '#7d6a4f');
    rr(ctx, cx - 40, cy + 16, 80, 6, 3); shape(ctx, '#7d6a4f');
  } else if (ch === '=') {
    ellipse(ctx, cx - 14 + r1 * 26, cy + (r2 - 0.5) * 14, 5, 2.5, 'rgba(90,70,45,0.5)');
    ellipse(ctx, cx + 12 - r2 * 20, cy + (r1 - 0.5) * 16, 4, 2, 'rgba(90,70,45,0.45)');
  } else {
    // Grass tufts and the odd ember flower.
    for (let i = 0; i < 3; i++) {
      const x = cx - 24 + hash(gx + i * 7, gy) * 48;
      const y = cy - 6 + hash(gy + i * 5, gx) * 18;
      limb(ctx, x, y, x - 3, y - 8, 2.2, 'rgba(46,110,52,0.8)');
      limb(ctx, x + 3, y, x + 5, y - 7, 2.2, 'rgba(46,110,52,0.8)');
    }
    if (r1 > 0.72) ellipse(ctx, cx + (r2 - 0.5) * 40, cy + 6, 3.2, 3.2, '#ff9a5c');
  }
}

// ---------------------------------------------------------------------------
// Unit characters: detailed blocky figures, feet at (0,0), ~126px tall
// before class scale (name plate sits at -138). pose: { t, moving,
// attacking } — idle bob, walk swing, weapon raise.
// ---------------------------------------------------------------------------
export function drawUnitBody(ctx, unit, pose) {
  const c = CLASSES[unit.cls];
  const col = c.colors;
  const s = c.scale || 1;
  const bob = pose.moving ? Math.abs(Math.sin(pose.t * 14 + unit.seedPhase)) * 4
    : Math.sin(pose.t * 2.2 + unit.seedPhase) * 2;
  const swing = pose.moving ? Math.sin(pose.t * 14 + unit.seedPhase) * 9 : 0;
  const raise = pose.attacking ? -16 : 0;
  const sway = Math.sin(pose.t * 2.2 + unit.seedPhase) * 2;

  ctx.save();
  ctx.scale(unit.facing * s, s);
  ctx.translate(0, -bob);
  if (pose.moving) ctx.rotate(0.03); // slight forward lean while walking

  const robe = unit.cls === 'mage' || unit.cls === 'cleric' || unit.cls === 'cultist';
  const brute = unit.cls === 'brute';

  drawCape(ctx, unit.cls, col, sway, bob);
  if (unit.cls === 'archer') drawQuiver(ctx, col);
  drawLegs(ctx, unit.cls, col, swing, robe, brute);
  drawTorso(ctx, unit.cls, col, robe, brute);
  drawBackArm(ctx, unit.cls, col, swing, robe, brute);

  // Head block + face + headgear.
  const headW = brute ? 27 : 30;
  const headH = brute ? 24 : 27;
  const headX = -headW / 2, headY = brute ? -104 : -113;
  block(ctx, headX, headY, headW, headH, col.skin, 5, 6);
  // Soft cheek shade on the far side keeps the face tidy.
  rr(ctx, headX + 1.5, headY + 3, 6, headH - 6, 3);
  ctx.fillStyle = 'rgba(23,18,33,0.10)';
  ctx.fill();
  drawFace(ctx, unit.cls, col, headY + headH / 2);
  drawHeadgear(ctx, unit.cls, col, headY, headW);

  drawWeaponArm(ctx, unit.cls, col, raise, pose);
  drawStatusAura(ctx, unit, pose);
  ctx.restore();
}

// Lingering effects drawn on the body itself, so the board tells the
// story without badges: flames licking a burning unit, a magenta
// reticle hovering over a marked target, green-gold motes rising off
// an inspired hero, and a red heat shimmer around an enraged warlord.
// All of it is anchored to the unit's own silhouette — nothing floats
// free of the character it belongs to.
function drawStatusAura(ctx, unit, pose) {
  const t = pose.t + unit.seedPhase;
  const status = unit.status || {};
  if (status.burning > 0) {
    for (let i = 0; i < 5; i++) {
      const fx = -16 + i * 8 + Math.sin(t * 9 + i * 1.7) * 2.5;
      const fh = 13 + Math.sin(t * 11 + i * 2.3) * 5;
      poly(ctx, [[fx - 4, -6], [fx, -6 - fh], [fx + 4, -6]],
        i % 2 ? '#ff8a3c' : '#ffc46a', 0);
    }
    poly(ctx, [[-7, -52], [0, -72 - Math.sin(t * 10) * 4], [7, -52]],
      'rgba(255,122,60,0.75)', 0);
  }
  if (status.marked > 0) {
    const my = -128 + Math.sin(t * 4) * 3;
    ctx.save();
    ctx.strokeStyle = '#ff4dd2';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, my, 9, 0, Math.PI * 2);
    ctx.stroke();
    for (const [dx, dy] of [[0, -14], [0, 14], [-14, 0], [14, 0]]) {
      ctx.beginPath();
      ctx.moveTo(dx * 0.72, my + dy * 0.72);
      ctx.lineTo(dx, my + dy);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (status.inspired > 0) {
    for (let i = 0; i < 6; i++) {
      const rise = ((t * 0.55 + i / 6) % 1) * 86;
      const mx = Math.sin(t * 2.4 + i * 2.1) * 19;
      ctx.save();
      ctx.globalAlpha = 0.85 - rise / 110;
      star(ctx, mx, -8 - rise, 4.2, i % 2 ? '#aef0c0' : '#ffd76a', 0);
      ctx.restore();
    }
  }
  if (unit.cls === 'warlord' && unit.hp <= unit.maxHp / 2 && unit.alive) {
    ctx.save();
    ctx.globalAlpha = 0.35 + Math.sin(t * 6) * 0.14;
    ctx.beginPath();
    ctx.ellipse(0, -56, 40, 62, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,60,40,0.30)';
    ctx.fill();
    ctx.restore();
  }
}

function drawCape(ctx, cls, col, sway, bob) {
  if (!['knight', 'mage', 'warlord', 'cleric'].includes(cls)) return;
  const cape = cls === 'warlord' ? '#5e1622' : cls === 'cleric' ? '#e8d9ae' : col.dark;
  const trim = cls === 'warlord' ? '#ff4d4d' : cls === 'cleric' ? '#e8b34b' : col.accent;
  const hem = -4 + bob * 0.6;
  if (cls === 'warlord') {
    // Tattered ash cape with a red lining edge.
    poly(ctx, [[-13, -84], [-34 + sway, hem - 6], [-26 + sway, hem + 2], [-19 + sway, hem - 8],
               [-12 + sway, hem + 1], [-5, -66], [3, -80]], cape);
    poly(ctx, [[-13, -84], [-30 + sway, hem - 4], [-24 + sway, hem - 2], [-8, -68]], '#8a1f2e', 0);
  } else {
    poly(ctx, [[-13, -84], [-32 + sway, hem], [-8, hem + 2], [2, -68]], cape);
    poly(ctx, [[-13, -84], [-28 + sway, hem], [-22 + sway, hem], [-7, -70]], shade(cape, 1.25), 0);
  }
  // Trim line along the hem.
  limb(ctx, -31 + sway, hem - 1, -9, hem + 1, 3, trim);
}

function drawQuiver(ctx, col) {
  // Quiver peeking over the back shoulder, three fletched arrows.
  ctx.save();
  ctx.translate(-19, -78);
  ctx.rotate(0.32);
  block(ctx, -6, -4, 13, 34, '#7a4a22', 3, 4);
  box(ctx, -6, -4, 13, 7, col.dark, 3, 2.5);
  for (let i = 0; i < 3; i++) {
    const x = -3 + i * 4;
    limb(ctx, x, -4, x - 2, -20 - (i % 2) * 4, 2.5, '#c9a441');
    poly(ctx, [[x - 5, -20 - (i % 2) * 4], [x + 1, -17 - (i % 2) * 4], [x - 2, -12]], '#e8f2e4', 1.5);
  }
  ctx.restore();
}

function drawLegs(ctx, cls, col, swing, robe, brute) {
  if (robe) {
    // Layered robe skirt with fold lines and a trimmed hem.
    poly(ctx, [[-17, -54], [17, -54], [25, -2], [-25, -2]], col.main);
    poly(ctx, [[-17, -54], [-4, -54], [-8, -2], [-25, -2]], shade(col.main, 0.78), 0);
    poly(ctx, [[6, -54], [17, -54], [25, -2], [12, -2]], shade(col.main, 1.14), 0);
    limb(ctx, -9, -50, -13, -8, 2, 'rgba(23,18,33,0.28)');
    limb(ctx, 3, -50, 2, -8, 2, 'rgba(23,18,33,0.28)');
    limb(ctx, 13, -50, 17, -8, 2, 'rgba(23,18,33,0.22)');
    box(ctx, -25, -10, 50, 8, col.accent, 3, 2.5);
    // Boot tips under the hem.
    box(ctx, -16, -4, 13, 5, '#3a2a20', 2, 2);
    box(ctx, 5, -4, 13, 5, '#3a2a20', 2, 2);
    return;
  }
  if (brute) {
    seg(ctx, -13, -36, -17 - swing * 0.4, -8, 19, col.skin);
    seg(ctx, 13, -36, 17 + swing * 0.4, -8, 19, col.skin);
    // Big bare feet with toe claws.
    box(ctx, -29 - swing * 0.4, -9, 24, 9, shade(col.skin, 0.92), 4, 3);
    box(ctx, 6 + swing * 0.4, -9, 24, 9, shade(col.skin, 0.92), 4, 3);
    for (const fx of [-29 - swing * 0.4, 6 + swing * 0.4]) {
      for (let i = 0; i < 3; i++) {
        poly(ctx, [[fx + 4 + i * 7, -1], [fx + 7 + i * 7, -6], [fx + 10 + i * 7, -1]], '#f2ead4', 1.5);
      }
    }
    return;
  }
  // Blocky trouser legs + cuffed boots, alternating with the walk swing.
  const legCol = cls === 'berserker' ? '#4a3421' : col.dark;
  const bootCol = cls === 'knight' || cls === 'warlord' ? '#5a6577' : '#3a2a20';
  seg(ctx, -9, -46, -12 - swing, -12, 14, legCol);
  seg(ctx, 9, -46, 12 + swing, -12, 14, shade(legCol, 1.12));
  // Knee pads for the armoured classes.
  if (cls === 'knight' || cls === 'warlord' || cls === 'raider') {
    box(ctx, -19 - swing * 0.6, -32, 13, 11, cls === 'raider' ? '#7a6a55' : '#9fb0c4', 4, 2.5);
    box(ctx, 6 + swing * 0.6, -32, 13, 11, cls === 'raider' ? '#7a6a55' : '#9fb0c4', 4, 2.5);
  }
  box(ctx, -21 - swing, -13, 19, 13, bootCol, 4, 3);
  box(ctx, 3 + swing, -13, 19, 13, shade(bootCol, 1.15), 4, 3);
  box(ctx, -21 - swing, -13, 19, 5, shade(bootCol, 1.35), 2, 2); // cuff
  box(ctx, 3 + swing, -13, 19, 5, shade(bootCol, 1.45), 2, 2);
}

function drawTorso(ctx, cls, col, robe, brute) {
  if (brute) {
    // Massive blocky belly with a harness and loincloth belt.
    block(ctx, -27, -82, 54, 48, col.skin, 7, 12);
    ellipse(ctx, 2, -52, 17, 15, shade(col.skin, 1.12), 0); // belly sheen
    poly(ctx, [[-27, -82], [27, -82], [22, -64], [-22, -64]], col.main); // vest top
    seg(ctx, -24, -80, 20, -46, 10, '#5a3a22'); // harness strap
    seg(ctx, 24, -80, -20, -46, 10, '#4a2e1a');
    ellipse(ctx, 0, -63, 8, 8, '#c9a441', 2.5);
    star(ctx, 0, -63, 5, '#8a6a1e', 1);
    box(ctx, -26, -42, 52, 11, '#5a3a22', 4, 3);
    box(ctx, -8, -41, 16, 9, '#c9a441', 3, 2.5);
    poly(ctx, [[-10, -31], [10, -31], [6, -18], [-6, -18]], col.main); // loincloth flap
    return;
  }

  // Main torso block with a soft chest gradient panel.
  block(ctx, -19, -86, 38, 42, robe ? col.main : col.main, 6, 7);
  rr(ctx, -16, -83, 15, 36, 6);
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.fill();
  rr(ctx, 8, -83, 9, 36, 5);
  ctx.fillStyle = 'rgba(23,18,33,0.14)';
  ctx.fill();

  if (cls === 'knight' || cls === 'warlord') {
    // Breastplate: layered plates, centre ridge, emblem, rivets.
    const plate = cls === 'knight' ? '#c3d2e6' : '#453f57';
    poly(ctx, [[-16, -84], [16, -84], [13, -58], [-13, -58]], plate, 2.5);
    poly(ctx, [[-16, -84], [0, -84], [-1, -58], [-13, -58]], shade(plate, 1.18), 0);
    limb(ctx, 0, -84, 0, -58, 2.5, 'rgba(23,18,33,0.35)');
    limb(ctx, -15, -70, 15, -70, 2, 'rgba(23,18,33,0.25)');
    gem(ctx, 0, -72, 7, col.accent);
    rivets(ctx, [[-13, -81], [13, -81], [-11, -61], [11, -61]],
           cls === 'knight' ? '#e8b34b' : '#8a8296');
    if (cls === 'warlord') {
      // Glowing ash cracks across the dark plate.
      limb(ctx, -12, -80, -5, -72, 2, '#ff6a3c');
      limb(ctx, -5, -72, -9, -63, 2, '#ff6a3c');
      limb(ctx, 11, -78, 6, -68, 2, '#ff6a3c');
    }
  } else if (cls === 'archer') {
    // Tunic with a leaf clasp, chest strap and pouch.
    seg(ctx, -16, -84, 14, -56, 8, '#5a3a22');
    ellipse(ctx, -4, -72, 6, 6, col.accent, 2);
    poly(ctx, [[-4, -77], [1, -70], [-4, -66], [-8, -71]], '#2e7340', 1.5); // leaf
    box(ctx, 6, -56, 12, 10, '#7a4a22', 3, 2.5); // hip pouch
    box(ctx, 6, -56, 12, 4, col.dark, 2, 2);
  } else if (cls === 'mage') {
    // Robe with star trim, sash and a hanging ember charm.
    box(ctx, -19, -62, 38, 8, col.dark, 3, 2.5); // sash
    star(ctx, -10, -76, 4.5, '#ffd76a');
    star(ctx, 9, -70, 3.5, '#ffd76a');
    star(ctx, -2, -66, 3, '#ffe9a8');
    limb(ctx, 0, -84, 0, -74, 2, '#c9a441');
    gem(ctx, 0, -71, 5, col.accent);
    poly(ctx, [[-19, -86], [-6, -86], [-12, -74], [-19, -76]], shade(col.main, 0.8), 2); // collar fold
    poly(ctx, [[19, -86], [6, -86], [12, -74], [19, -76]], shade(col.main, 0.8), 2);
  } else if (cls === 'cleric') {
    // Dawn robe: gold stole, sun emblem, soft collar.
    box(ctx, -5, -86, 10, 34, col.accent, 3, 2);
    ellipse(ctx, 0, -72, 8, 8, '#ffd76a', 2.5);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      limb(ctx, Math.cos(a) * 9, -72 + Math.sin(a) * 9,
           Math.cos(a) * 13, -72 + Math.sin(a) * 13, 2.5, '#e8b34b');
    }
    poly(ctx, [[-19, -86], [-5, -86], [-9, -76], [-19, -78]], shade(col.main, 0.92), 2);
    poly(ctx, [[19, -86], [5, -86], [9, -76], [19, -78]], shade(col.main, 0.92), 2);
  } else if (cls === 'berserker') {
    // Bare chest, war strap, medallion, fur-trim belt.
    rr(ctx, -17, -84, 34, 30, 7);
    ctx.fillStyle = col.skin;
    ctx.fill();
    ctx.strokeStyle = INK; ctx.lineWidth = 3; ctx.stroke();
    ellipse(ctx, -8, -72, 8, 7, shade(col.skin, 1.1), 0); // pecs
    ellipse(ctx, 9, -72, 8, 7, shade(col.skin, 1.1), 0);
    seg(ctx, -17, -84, 15, -56, 11, '#5a3a22');
    ellipse(ctx, -6, -70, 7, 7, '#c9a441', 2.5);
    star(ctx, -6, -70, 4.5, '#8a6a1e', 1);
    // Scar lines.
    limb(ctx, 6, -80, 12, -72, 2, 'rgba(150,60,50,0.8)');
    limb(ctx, 9, -81, 14, -74, 2, 'rgba(150,60,50,0.8)');
  } else if (cls === 'rogue') {
    // Dark leathers, cross straps, teal scarf knot, belt pouches.
    seg(ctx, -17, -84, 15, -58, 7, '#1c242e');
    seg(ctx, 17, -84, -15, -58, 7, '#232e3a');
    gem(ctx, 0, -71, 5, col.accent);
    box(ctx, -16, -56, 11, 9, '#2a3644', 3, 2.5);
    box(ctx, 7, -56, 11, 9, '#2a3644', 3, 2.5);
    // Flowing scarf tail behind the neck.
    poly(ctx, [[-8, -86], [-30, -70], [-26, -58], [-10, -74]], col.accent, 2.5);
    poly(ctx, [[-30, -70], [-26, -58], [-20, -64]], shade(col.accent, 0.75), 2);
  } else if (cls === 'raider') {
    // Patched tunic, shoulder strap, trophy teeth necklace.
    seg(ctx, -16, -84, 14, -58, 8, '#4a2e1a');
    box(ctx, -15, -66, 12, 11, shade(col.main, 1.25), 2, 2); // patch
    limb(ctx, -15, -61, -3, -61, 1.8, 'rgba(23,18,33,0.5)');
    for (let i = 0; i < 5; i++) {
      const x = -8 + i * 4.5;
      poly(ctx, [[x, -80 + Math.abs(i - 2) * -1.5], [x + 3.5, -80 + Math.abs(i - 2) * -1.5],
                 [x + 1.7, -73]], '#f2ead4', 1.2);
    }
  } else if (cls === 'marksman') {
    // Heavy coat, bolt bandolier across the chest.
    seg(ctx, -17, -84, 15, -56, 10, '#3a2a18');
    for (let i = 0; i < 4; i++) {
      const x = -11 + i * 7, y = -79 + i * 5.5;
      limb(ctx, x, y, x + 3, y - 7, 3, '#c9a441');
      poly(ctx, [[x + 3, y - 10], [x + 6, y - 5], [x + 1, y - 4]], '#e6edf7', 1.2);
    }
    box(ctx, -19, -86, 38, 7, col.dark, 3, 2.5); // coat collar
  } else if (cls === 'cultist') {
    // Hex robe: glowing sigil, rope belt, tattered collar.
    ellipse(ctx, 0, -71, 10, 10, 'rgba(126,224,138,0.18)', 0);
    star(ctx, 0, -71, 8, col.accent, 2);
    ellipse(ctx, 0, -71, 3.5, 3.5, '#d8ffd8', 1.5);
    seg(ctx, -18, -58, 18, -58, 6, '#8a7a55'); // rope belt
    ellipse(ctx, 8, -52, 4, 6, '#8a7a55', 2); // rope knot tail
  }

  // Belt + buckle (robe sashes already drawn for mage/cultist).
  if (cls !== 'mage' && cls !== 'cultist') {
    box(ctx, -19, -52, 38, 9, cls === 'berserker' ? '#6e4a2a' : '#3a2a20', 3, 2.5);
    if (cls === 'berserker') { // fur trim bumps
      for (let i = 0; i < 6; i++) ellipse(ctx, -15 + i * 6, -52, 4, 3.5, '#e8dcc4', 1.5);
    }
    box(ctx, -6, -51, 12, 7, '#c9a441', 2, 2);
    box(ctx, -2.5, -49.5, 5, 4, '#8a6a1e', 1, 1.5);
  }
}

function drawBackArm(ctx, cls, col, swing, robe, brute) {
  if (cls === 'knight' || cls === 'warlord') {
    // Pauldron + arm behind a big detailed tower shield.
    block(ctx, -30, -90, 20, 14, cls === 'knight' ? '#9fb0c4' : '#453f57', 4, 6);
    seg(ctx, -16, -78, -26, -58, 13, col.dark);
    const faceCol = cls === 'knight' ? '#2e4f9e' : '#241f31';
    const panelCol = cls === 'knight' ? '#3f6fd8' : '#332d45';
    // Shield body with pointed base, border, inner panel, emblem, boss.
    poly(ctx, [[-46, -88], [-16, -88], [-16, -40], [-31, -26], [-46, -40]], faceCol);
    poly(ctx, [[-42, -84], [-20, -84], [-20, -43], [-31, -33], [-42, -43]], panelCol, 2);
    poly(ctx, [[-42, -84], [-31, -84], [-31, -33], [-42, -43]], 'rgba(255,255,255,0.14)', 0);
    limb(ctx, -46, -88, -16, -88, 4, cls === 'knight' ? '#e8b34b' : '#8a1f2e');
    gem(ctx, -31, -62, 11, col.accent);
    ellipse(ctx, -31, -62, 4.5, 4.5, cls === 'knight' ? '#fff3c4' : '#ffd0d0', 2);
    rivets(ctx, [[-43, -85], [-19, -85], [-43, -44], [-19, -44], [-31, -30]],
           cls === 'knight' ? '#e8dcc4' : '#8a8296');
    if (cls === 'warlord') {
      limb(ctx, -40, -80, -35, -70, 2, '#ff6a3c');
      limb(ctx, -22, -52, -27, -42, 2, '#ff6a3c');
    }
    return;
  }
  // Pauldron / shoulder pad for the chunkier classes.
  if (cls === 'berserker' || cls === 'raider' || brute) {
    block(ctx, brute ? -38 : -30, brute ? -88 : -90, brute ? 22 : 19, 14,
          cls === 'raider' ? '#7a6a55' : brute ? col.main : '#8a5a34', 4, 6);
    if (cls === 'raider') { // spikes on the pad
      poly(ctx, [[-28, -90], [-24, -99], [-20, -90]], '#d8cfc0', 2);
      poly(ctx, [[-19, -90], [-15, -98], [-12, -90]], '#d8cfc0', 2);
    }
  }
  const sleeve = robe ? col.main : (cls === 'berserker' || brute) ? col.skin : col.dark;
  const hx = -27, hy = -50 + swing * 0.55;
  seg(ctx, -17, -78, hx, hy, brute ? 19 : 13, sleeve);
  if (robe) box(ctx, hx - 8, hy - 9, 16, 13, shade(col.main, 0.85), 4, 2.5); // wide cuff
  fist(ctx, hx, hy + 3, brute ? 15 : 12, col.skin);
  if (cls === 'berserker') box(ctx, hx - 7, hy - 12, 14, 7, '#8a5a34', 3, 2.5); // armband
}

/**
 * Expressive blocky face. Head centre is (0, cy); features sit toward +x
 * because the figure faces right in local space.
 */
function drawFace(ctx, cls, col, cy) {
  if (cls === 'cultist') {
    // Face lost in hood shadow — only glowing hex eyes.
    rr(ctx, -13, cy - 11, 26, 23, 7);
    ctx.fillStyle = 'rgba(18,12,28,0.88)';
    ctx.fill();
    ellipse(ctx, 2, cy - 2, 3, 3.6, col.accent);
    ellipse(ctx, 10, cy - 2, 3, 3.6, col.accent);
    ellipse(ctx, 2, cy - 2, 6, 6, 'rgba(126,224,138,0.25)');
    ellipse(ctx, 10, cy - 2, 6, 6, 'rgba(126,224,138,0.25)');
    return;
  }

  const iris = {
    knight: '#3f6fd8', archer: '#2e7340', mage: '#7a3fd1', cleric: '#d9a441',
    berserker: '#c93b2e', rogue: '#1c8a76', raider: '#5a3a22',
    marksman: '#6e5636', brute: '#c93b2e', warlord: '#ff4d4d',
  }[cls] || INK;
  const angry = ['berserker', 'raider', 'brute', 'warlord'].includes(cls);
  const gentle = cls === 'cleric' || cls === 'archer';

  // Eyes: white pill, iris, pupil, highlight. Marksman squints one eye.
  for (const ex of [1, 9.5]) {
    const squint = cls === 'marksman' && ex > 5;
    const lid = cls === 'rogue' ? 0.45 : squint ? 0.7 : 0;
    box(ctx, ex - 3.4, cy - 6, 6.8, 8.5, '#ffffff', 3, 1.8);
    ellipse(ctx, ex + 0.8, cy - 1.8, 2.5, 3.1, iris);
    ellipse(ctx, ex + 1.1, cy - 1.8, 1.3, 1.8, INK);
    ellipse(ctx, ex + 1.9, cy - 3.4, 0.9, 0.9, '#ffffff');
    if (lid > 0) { // heavy eyelid
      rr(ctx, ex - 3.4, cy - 6, 6.8, 8.5 * lid, 3);
      ctx.fillStyle = shade(col.skin, 0.92);
      ctx.fill();
      limb(ctx, ex - 3.4, cy - 6 + 8.5 * lid, ex + 3.4, cy - 6 + 8.5 * lid, 1.8, INK);
    }
    if (gentle) { // lashes
      limb(ctx, ex - 3.2, cy - 5, ex - 5, cy - 7.5, 1.8, INK);
      limb(ctx, ex + 3.2, cy - 5, ex + 4.8, cy - 7.5, 1.8, INK);
    }
  }

  // Brows carry the mood.
  const browCol = cls === 'mage' ? '#e8e2d4' : col.hair;
  const bw = cls === 'mage' || cls === 'brute' ? 4.5 : 3.2;
  if (angry) {
    limb(ctx, -3, cy - 10.5, 4.5, cy - 7.5, bw, browCol);
    limb(ctx, 13.5, cy - 10.5, 6.5, cy - 7.5, bw, browCol);
  } else if (cls === 'rogue') {
    limb(ctx, -3, cy - 9, 4.5, cy - 10.5, bw, browCol); // sly raised brow
    limb(ctx, 6.5, cy - 8, 13.5, cy - 9, bw, browCol);
  } else {
    limb(ctx, -3, cy - 9.5, 4.5, cy - 10, bw, browCol);
    limb(ctx, 6.5, cy - 10, 13.5, cy - 9.5, bw, browCol);
  }

  // Nose tick.
  limb(ctx, 6.5, cy + 1, 5.5, cy + 4, 1.8, 'rgba(23,18,33,0.45)');

  // Mouths (some hidden by beard / mask, drawn in headgear instead).
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  if (cls === 'cleric' || cls === 'archer') {
    ctx.beginPath(); ctx.arc(5.5, cy + 5.5, 4.2, 0.15 * Math.PI, 0.8 * Math.PI);
    ctx.lineWidth = 2.2; ctx.stroke();
    ellipse(ctx, -6, cy + 4, 3.6, 2.4, 'rgba(255,150,150,0.55)'); // blush
    ellipse(ctx, 13, cy + 4, 3, 2.2, 'rgba(255,150,150,0.55)');
  } else if (cls === 'berserker') {
    // Grit-teeth grin.
    box(ctx, 0.5, cy + 4.5, 10, 6, '#ffffff', 2.5, 2);
    limb(ctx, 3.8, cy + 4.5, 3.8, cy + 10.5, 1.4, 'rgba(23,18,33,0.5)');
    limb(ctx, 7.2, cy + 4.5, 7.2, cy + 10.5, 1.4, 'rgba(23,18,33,0.5)');
    limb(ctx, 0.5, cy + 7.5, 10.5, cy + 7.5, 1.4, 'rgba(23,18,33,0.5)');
    // War-paint stripe.
    poly(ctx, [[-12, cy + 1], [-4, cy - 1], [-4, cy + 3], [-12, cy + 5]], col.accent, 0);
  } else if (cls === 'brute') {
    // Underbite grimace with tusks.
    box(ctx, -1, cy + 5, 13, 6.5, '#7a3a34', 2.5, 2);
    poly(ctx, [[1, cy + 11.5], [3.5, cy + 4], [6, cy + 11.5]], '#f2ead4', 1.5);
    poly(ctx, [[8, cy + 11.5], [10.5, cy + 4], [13, cy + 11.5]], '#f2ead4', 1.5);
  } else if (cls === 'warlord') {
    limb(ctx, 1.5, cy + 8, 10, cy + 7, 2.6, INK); // stern flat mouth
    limb(ctx, -6, cy - 12, -3, cy - 2, 2, 'rgba(190,90,80,0.9)'); // scar
  } else if (cls === 'knight') {
    limb(ctx, 2, cy + 8, 9.5, cy + 8, 2.6, INK); // determined
  } else if (cls === 'raider') {
    poly(ctx, [[-12, cy + 1], [-5, cy - 1], [-5, cy + 3], [-12, cy + 5]], col.accent, 0);
  }
  // mage / marksman mouths hide in beards; rogue / raider behind masks.
}

function drawHeadgear(ctx, cls, col, headY, headW) {
  const hw = headW / 2;
  if (cls === 'knight') {
    // Steel helm: dome, brow band, cheek guards, layered gold plume.
    poly(ctx, [[-6, headY - 4], [2, headY - 20], [14, headY - 17], [6, headY - 3]], '#e8b34b', 2.5);
    poly(ctx, [[-2, headY - 5], [6, headY - 17], [15, headY - 13], [7, headY - 3]], '#f2c95c', 2);
    ctx.beginPath();
    ctx.arc(0, headY + 3, hw + 2.5, Math.PI, 0);
    ctx.lineTo(hw + 2.5, headY + 9); ctx.lineTo(-hw - 2.5, headY + 9);
    ctx.closePath(); shape(ctx, '#b9c6da');
    rr(ctx, -hw - 2.5, headY + 6, (hw + 2.5) * 2, 5.5, 2.5); shape(ctx, '#8fa2bd');
    rr(ctx, -hw - 2.5, headY + 9, 6, 13, 2.5); shape(ctx, '#9fb0c4'); // cheek guard
    limb(ctx, -hw + 2, headY - 2, hw - 2, headY - 2, 2.5, 'rgba(255,255,255,0.55)');
    gem(ctx, 0, headY + 1, 4, col.accent);
    rivets(ctx, [[-13, headY + 8.5], [13, headY + 8.5]], '#e8dcc4');
  } else if (cls === 'warlord') {
    // Horned ash helm: big curved horns, dark dome, red gem, cheek guards.
    poly(ctx, [[-13, headY + 2], [-30, headY - 14], [-27, headY - 22], [-9, headY - 6]], '#d8cfc0');
    poly(ctx, [[13, headY + 2], [30, headY - 14], [27, headY - 22], [9, headY - 6]], '#e8dcc4');
    limb(ctx, -24, headY - 12, -17, headY - 7, 2, 'rgba(23,18,33,0.35)');
    limb(ctx, 24, headY - 12, 17, headY - 7, 2, 'rgba(23,18,33,0.35)');
    ctx.beginPath();
    ctx.arc(0, headY + 3, hw + 2.5, Math.PI, 0);
    ctx.lineTo(hw + 2.5, headY + 10); ctx.lineTo(-hw - 2.5, headY + 10);
    ctx.closePath(); shape(ctx, '#332d45');
    rr(ctx, -hw - 2.5, headY + 7, (hw + 2.5) * 2, 5.5, 2.5); shape(ctx, '#241f31');
    rr(ctx, -hw - 2.5, headY + 10, 6.5, 14, 2.5); shape(ctx, '#2e2a38');
    rr(ctx, hw - 4, headY + 10, 6.5, 14, 2.5); shape(ctx, '#2e2a38');
    gem(ctx, 0, headY - 3, 5.5, '#ff4d4d');
    limb(ctx, -10, headY - 6, -5, headY + 1, 2, '#ff6a3c'); // ash crack
  } else if (cls === 'archer' || cls === 'rogue' || cls === 'cultist') {
    // Deep hood with a folded rim and a point at the back.
    const hood = cls === 'cultist' ? col.dark : col.main;
    poly(ctx, [[-hw - 3, headY + 16], [-hw - 6, headY - 4], [-4, headY - 15],
               [10, headY - 13], [hw + 5, headY - 2], [hw + 3, headY + 18],
               [hw - 4, headY + 20], [-hw + 3, headY + 20]], hood);
    poly(ctx, [[-hw - 6, headY - 4], [-4, headY - 15], [2, headY - 6], [-hw + 1, headY + 4]],
         shade(hood, 1.22), 0);
    // Rim fold around the face opening.
    ctx.beginPath();
    ctx.arc(1, headY + 10, hw - 1, Math.PI * 1.02, Math.PI * 1.98);
    ctx.strokeStyle = shade(hood, 0.72); ctx.lineWidth = 5; ctx.stroke();
    if (cls === 'archer') {
      // Hair strands escaping the hood + leaf pin.
      poly(ctx, [[8, headY + 2], [13, headY + 4], [11, headY + 16], [7, headY + 12]], col.hair, 2);
      poly(ctx, [[-9, headY + 3], [-5, headY + 5], [-7, headY + 15], [-10, headY + 11]], col.hair, 2);
      ellipse(ctx, -11, headY - 6, 4, 4, col.accent, 2);
      poly(ctx, [[-11, headY - 10], [-7, headY - 5], [-11, headY - 2], [-14, headY - 6]], '#2e7340', 1.2);
    }
    if (cls === 'rogue') {
      // Face mask + scarf knot at the throat.
      box(ctx, -3, headY + 15, 19, 11, col.dark, 4, 2.5);
      limb(ctx, -3, headY + 19, 16, headY + 19, 2, 'rgba(82,224,200,0.5)');
      ellipse(ctx, -8, headY + 27, 6, 5, col.accent, 2.5);
    }
    if (cls === 'cultist') {
      gem(ctx, 0, headY - 9, 4.5, col.accent);
      // Tattered hood tails.
      poly(ctx, [[-hw - 2, headY + 18], [-hw + 4, headY + 18], [-hw, headY + 30]], hood, 2);
      poly(ctx, [[hw - 5, headY + 19], [hw + 2, headY + 18], [hw - 2, headY + 29]], hood, 2);
    }
  } else if (cls === 'mage') {
    // Tall bent hat: wide brim, band with buckle, star, patch; big beard.
    poly(ctx, [[-11, headY + 16], [12, headY + 16], [8, headY + 38], [1, headY + 44],
               [-5, headY + 36]], '#e8e2d4', 2.5); // beard
    limb(ctx, -4, headY + 20, -2, headY + 36, 2, 'rgba(23,18,33,0.2)');
    limb(ctx, 4, headY + 20, 3, headY + 38, 2, 'rgba(23,18,33,0.2)');
    ellipse(ctx, 0, headY - 1, 22, 6.5, col.dark, 3); // brim
    poly(ctx, [[-14, headY - 3], [14, headY - 3], [17, headY - 30], [26, headY - 38],
               [12, headY - 40], [-4, headY - 34]], col.main);
    poly(ctx, [[-14, headY - 3], [-2, headY - 3], [-4, headY - 34], [-8, headY - 20]],
         shade(col.main, 0.78), 0);
    box(ctx, -14.5, headY - 10, 29, 7, '#4a2e1a', 3, 2.5); // hat band
    box(ctx, -4, headY - 9.5, 8, 6, '#c9a441', 2, 2);
    star(ctx, 8, headY - 24, 6, '#ffd76a');
    box(ctx, -11, headY - 26, 9, 9, shade(col.main, 1.3), 2, 2); // patch
    limb(ctx, -11, headY - 21.5, -2, headY - 21.5, 1.5, 'rgba(23,18,33,0.5)');
  } else if (cls === 'cleric') {
    // Layered golden hair waves + dawn circlet with a sun gem.
    poly(ctx, [[-hw - 3, headY + 22], [-hw - 4, headY - 2], [-6, headY - 12],
               [10, headY - 11], [hw + 4, headY], [hw + 2, headY + 24],
               [hw - 5, headY + 18], [hw - 3, headY + 4], [6, headY - 4],
               [-7, headY - 4], [-hw + 2, headY + 6], [-hw + 3, headY + 17]], col.hair);
    limb(ctx, -13, headY + 2, -14, headY + 18, 2.5, shade(col.hair, 0.8));
    limb(ctx, 13, headY + 2, 14, headY + 19, 2.5, shade(col.hair, 0.8));
    limb(ctx, -6, headY - 8, -9, headY + 2, 2.5, shade(col.hair, 1.2));
    ctx.beginPath();
    ctx.arc(0, headY + 4, hw + 1, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = '#e8b34b'; ctx.lineWidth = 4.5; ctx.stroke();
    ellipse(ctx, 0, headY - 12, 5.5, 5.5, '#ffd76a', 2);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      limb(ctx, Math.cos(a) * 6.5, headY - 12 + Math.sin(a) * 6.5,
           Math.cos(a) * 9.5, headY - 12 + Math.sin(a) * 9.5, 2.2, '#e8b34b');
    }
  } else if (cls === 'berserker') {
    // Spiky red mohawk blocks + leather headband with studs.
    const spikes = [[-11, -14], [-6, -26], [0, -30], [6, -27], [11, -17]];
    for (const [x, dy] of spikes) {
      poly(ctx, [[x - 4.5, headY + 2], [x + 1, headY + dy], [x + 5, headY + 2]], col.hair, 2.5);
    }
    box(ctx, -hw - 1, headY - 1, headW + 2, 7, '#5a3a22', 3, 2.5);
    rivets(ctx, [[-10, headY + 2.5], [0, headY + 2.5], [10, headY + 2.5]], '#c9a441');
    // Side hair tufts.
    poly(ctx, [[-hw, headY + 5], [-hw + 5, headY + 5], [-hw + 2, headY + 16]], col.hair, 2);
  } else if (cls === 'raider') {
    // Horned cap + bandana mask over the lower face.
    poly(ctx, [[-13, headY - 2], [-25, headY - 15], [-21, headY - 20], [-8, headY - 8]], '#e8dcc4');
    poly(ctx, [[13, headY - 2], [25, headY - 15], [21, headY - 20], [8, headY - 8]], '#e8dcc4');
    ctx.beginPath();
    ctx.arc(0, headY + 3, hw + 2, Math.PI, 0);
    ctx.lineTo(hw + 2, headY + 8); ctx.lineTo(-hw - 2, headY + 8);
    ctx.closePath(); shape(ctx, '#7a6a55');
    box(ctx, -hw - 2, headY + 5, headW + 4, 6, '#5f5142', 2.5, 2.5);
    rivets(ctx, [[-11, headY + 8], [0, headY + 8], [11, headY + 8]], '#c9a441');
    box(ctx, -4, headY + 15, 20, 12, col.accent, 4, 2.5); // bandana mask
    limb(ctx, -4, headY + 20, 16, headY + 20, 2, 'rgba(23,18,33,0.35)');
    poly(ctx, [[-4, headY + 24], [-13, headY + 32], [-6, headY + 33], [-2, headY + 27]], col.accent, 2);
  } else if (cls === 'marksman') {
    // Brimmed cap with a feather + full beard.
    poly(ctx, [[-11, headY + 15], [13, headY + 15], [9, headY + 34], [0, headY + 38],
               [-7, headY + 31]], '#4a3421', 2.5); // beard
    limb(ctx, -3, headY + 19, -2, headY + 32, 2, 'rgba(0,0,0,0.3)');
    limb(ctx, 5, headY + 19, 4, headY + 33, 2, 'rgba(0,0,0,0.3)');
    poly(ctx, [[-15, headY + 2], [15, headY + 2], [12, headY - 11], [-11, headY - 11]], col.dark);
    box(ctx, 4, headY - 1, 19, 5.5, shade(col.dark, 0.8), 2.5, 2.5); // brim
    box(ctx, -15, headY - 4, 30, 6, '#3a2a18', 2.5, 2.5); // cap band
    poly(ctx, [[-11, headY - 9], [-19, headY - 24], [-13, headY - 25], [-7, headY - 12]],
         col.accent, 2); // feather
    limb(ctx, -11, headY - 10, -15, headY - 23, 1.8, 'rgba(23,18,33,0.4)');
  } else if (cls === 'brute') {
    // Heavy brow ridge, hair tufts, nose ring.
    box(ctx, -hw - 1, headY + 3, headW + 2, 8, shade(col.skin, 0.82), 4, 2.5);
    poly(ctx, [[-11, headY + 2], [-7, headY - 13], [-2, headY + 2]], col.hair, 2.5);
    poly(ctx, [[0, headY + 2], [5, headY - 15], [9, headY + 2]], col.hair, 2.5);
    poly(ctx, [[8, headY + 2], [13, headY - 10], [14, headY + 2]], col.hair, 2.5);
    ctx.beginPath();
    ctx.arc(11, headY + 17, 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = '#c9a441'; ctx.lineWidth = 2.8; ctx.stroke();
    // Ear blocks.
    box(ctx, -hw - 5, headY + 8, 7, 10, col.skin, 3, 2.5);
    box(ctx, hw - 2, headY + 8, 7, 10, col.skin, 3, 2.5);
  }
}

function drawWeaponArm(ctx, cls, col, raise, pose) {
  const hx = 27, hy = -56 + raise; // weapon hand
  const robe = cls === 'mage' || cls === 'cleric' || cls === 'cultist';
  const brute = cls === 'brute';

  // Front pauldron for the armoured / bulky classes.
  if (cls === 'knight' || cls === 'warlord' || cls === 'berserker' || brute) {
    block(ctx, 10, -92, brute ? 22 : 20, 15,
          cls === 'knight' ? '#9fb0c4' : cls === 'warlord' ? '#453f57'
            : brute ? col.main : '#8a5a34', 4, 6);
    if (cls === 'knight' || cls === 'warlord') {
      rivets(ctx, [[15, -85], [25, -85]], cls === 'knight' ? '#e8b34b' : '#8a8296');
    }
  }

  const sleeve = robe ? col.main : (cls === 'berserker' || brute) ? col.skin : col.dark;
  seg(ctx, 17, -78, hx, hy, brute ? 19 : 13, sleeve);
  if (robe) box(ctx, hx - 9, hy - 8, 17, 14, shade(col.main, 0.85), 4, 2.5); // wide cuff
  if (cls === 'archer') box(ctx, hx - 7, hy - 9, 13, 10, '#7a4a22', 3, 2.5); // bracer
  if (cls === 'berserker') box(ctx, hx - 8, hy - 13, 15, 7, '#8a5a34', 3, 2.5); // armband

  if (cls === 'knight' || cls === 'warlord') {
    // Detailed sword: fuller, crossguard, wrapped grip, pommel gem.
    const blade = cls === 'warlord' ? '#cfd6e4' : '#e6edf7';
    const len = cls === 'warlord' ? 54 : 46;
    poly(ctx, [[hx - 3.5, hy - 2], [hx + 3.5, hy - 2], [hx + 9, hy - len],
               [hx + 15, hy - len - 9], [hx + 5, hy - 8]], blade);
    limb(ctx, hx + 1, hy - 8, hx + 9, hy - len + 4, 2.2, 'rgba(23,18,33,0.35)'); // fuller
    if (cls === 'warlord') { // glowing runes down the blade
      for (let i = 0; i < 3; i++) {
        const ry = hy - 16 - i * 12;
        limb(ctx, hx + 2 + i * 1.6, ry, hx + 7 + i * 1.6, ry - 5, 2.2, '#ff6a3c');
      }
    }
    box(ctx, hx - 9, hy - 5, 22, 6, '#c9a441', 2.5, 2.5); // crossguard
    seg(ctx, hx - 1, hy + 1, hx - 3, hy + 11, 7, '#5a3a22'); // grip
    gem(ctx, hx - 3.5, hy + 14, 4.5, col.accent); // pommel
  } else if (cls === 'archer') {
    // Recurve longbow with wrapped grip, string and a fletched arrow.
    ctx.beginPath();
    ctx.arc(hx + 6, hy - 8, 36, -Math.PI * 0.44, Math.PI * 0.44);
    ctx.strokeStyle = '#7a4a22'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath();
    ctx.arc(hx + 6, hy - 8, 36, -Math.PI * 0.44, Math.PI * 0.44);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.stroke();
    const topX = hx + 6 + 36 * Math.cos(-Math.PI * 0.44);
    const topY = hy - 8 + 36 * Math.sin(-Math.PI * 0.44);
    const botX = hx + 6 + 36 * Math.cos(Math.PI * 0.44);
    const botY = hy - 8 + 36 * Math.sin(Math.PI * 0.44);
    limb(ctx, topX, topY, hx - 8, hy - 8, 1.8, '#f2ead4');
    limb(ctx, botX, botY, hx - 8, hy - 8, 1.8, '#f2ead4');
    box(ctx, hx + 2, hy - 15, 9, 15, '#5a3a22', 3, 2.5); // grip wrap
    limb(ctx, hx - 8, hy - 8, hx + 36, hy - 8, 3.2, '#c9a441'); // arrow shaft
    poly(ctx, [[hx + 36, hy - 12.5], [hx + 47, hy - 8], [hx + 36, hy - 3.5]], '#e6edf7', 1.8);
    poly(ctx, [[hx - 8, hy - 8], [hx - 15, hy - 13], [hx - 13, hy - 8], [hx - 15, hy - 3]],
         '#e8f2e4', 1.5); // fletching
  } else if (cls === 'mage' || cls === 'cultist') {
    // Staff with claw prongs cradling a pulsing orb; sparkles for the mage.
    seg(ctx, hx - 2, hy + 30, hx + 7, hy - 46, 7, '#5a3a22');
    limb(ctx, hx + 1, hy + 12, hx + 3, hy - 6, 2, 'rgba(255,255,255,0.2)');
    const orb = cls === 'mage' ? '#ff7a3c' : '#7ee08a';
    const pulse = 1 + Math.sin(pose.t * 4) * 0.1;
    ellipse(ctx, hx + 8, hy - 56, 17 * pulse, 17 * pulse,
            cls === 'mage' ? 'rgba(255,122,60,0.25)' : 'rgba(126,224,138,0.22)');
    ellipse(ctx, hx + 8, hy - 56, 11.5 * pulse, 11.5 * pulse, orb, 2.5);
    ellipse(ctx, hx + 4, hy - 60, 4, 4, 'rgba(255,255,255,0.9)');
    ellipse(ctx, hx + 11, hy - 51, 2.2, 2.2, 'rgba(255,255,255,0.6)');
    // Claw prongs.
    poly(ctx, [[hx - 1, hy - 42], [hx + 3, hy - 52], [hx + 6, hy - 43]], '#c9a441', 2);
    poly(ctx, [[hx + 11, hy - 43], [hx + 14, hy - 52], [hx + 18, hy - 42]], '#c9a441', 2);
    box(ctx, hx - 1, hy - 45, 18, 6, '#8a6a34', 2.5, 2.5); // collar
    if (cls === 'mage') {
      const tw = 0.6 + 0.4 * Math.sin(pose.t * 6);
      star(ctx, hx - 6, hy - 66, 4.5 * tw, '#ffd76a', 1);
      star(ctx, hx + 22, hy - 62, 3.5 * (1.4 - tw), '#ffe9a8', 1);
    } else {
      gem(ctx, hx + 8, hy - 56, 5, '#d8ffd8'); // hex core
    }
  } else if (cls === 'cleric') {
    // Dawn mace: sun head with rays over a wrapped haft.
    seg(ctx, hx - 1, hy + 22, hx + 8, hy - 30, 7, '#8a6a34');
    limb(ctx, hx + 2, hy + 6, hx + 5, hy - 12, 2, 'rgba(255,255,255,0.25)');
    box(ctx, hx + 1, hy - 36, 15, 8, '#c9a441', 3, 2.5); // collar
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + 0.2;
      poly(ctx, [[hx + 8.5 + Math.cos(a - 0.16) * 10, hy - 46 + Math.sin(a - 0.16) * 10],
                 [hx + 8.5 + Math.cos(a) * 17, hy - 46 + Math.sin(a) * 17],
                 [hx + 8.5 + Math.cos(a + 0.16) * 10, hy - 46 + Math.sin(a + 0.16) * 10]],
           '#e8b34b', 1.8);
    }
    ellipse(ctx, hx + 8.5, hy - 46, 11, 11, '#ffd76a', 2.5);
    ellipse(ctx, hx + 5, hy - 50, 4, 4, 'rgba(255,255,255,0.85)');
    gem(ctx, hx + 8.5, hy - 46, 4.5, '#ff9a5c');
  } else if (cls === 'berserker' || cls === 'raider') {
    // Huge axe: wrapped haft, notched crescent blade, spike on top.
    seg(ctx, hx - 5, hy + 20, hx + 15, hy - 42, 8, '#6e4a2a');
    limb(ctx, hx + 1, hy + 2, hx + 5, hy - 12, 2.5, 'rgba(23,18,33,0.4)'); // wrap marks
    limb(ctx, hx + 5, hy - 10, hx + 9, hy - 24, 2.5, 'rgba(23,18,33,0.4)');
    const blade = cls === 'berserker' ? '#d7dee9' : '#b8a888';
    poly(ctx, [[hx + 11, hy - 50], [hx + 38, hy - 44], [hx + 40, hy - 30],
               [hx + 35, hy - 34], [hx + 37, hy - 16], [hx + 15, hy - 20]], blade);
    poly(ctx, [[hx + 11, hy - 50], [hx + 23, hy - 47], [hx + 21, hy - 24], [hx + 15, hy - 20]],
         shade(blade, 0.78), 2);
    limb(ctx, hx + 37, hy - 42, hx + 36, hy - 20, 2.5, 'rgba(255,255,255,0.7)'); // edge shine
    poly(ctx, [[hx + 12, hy - 50], [hx + 17, hy - 62], [hx + 21, hy - 49]], blade, 2); // top spike
    box(ctx, hx + 8, hy - 46, 12, 9, '#5a3a22', 3, 2.5); // axe eye
    if (cls === 'raider') limb(ctx, hx + 28, hy - 38, hx + 32, hy - 28, 2, 'rgba(150,60,50,0.8)');
  } else if (cls === 'rogue') {
    // Twin curved fangs with teal gems; off-hand dagger reversed.
    poly(ctx, [[hx, hy - 2], [hx + 24, hy - 16], [hx + 30, hy - 8], [hx + 8, hy + 5]], '#d7f4ec', 2.5);
    limb(ctx, hx + 6, hy - 3, hx + 24, hy - 11, 2, 'rgba(23,18,33,0.35)');
    box(ctx, hx - 4, hy - 4, 10, 6, '#1c242e', 2.5, 2.5);
    gem(ctx, hx + 1, hy - 1, 3.5, col.accent);
    seg(ctx, -17, -78, -27, -52, 12, col.main);
    poly(ctx, [[-27, -52], [-44, -40], [-38, -33], [-21, -45]], '#d7f4ec', 2.5);
    box(ctx, -31, -55, 10, 6, '#1c242e', 2.5, 2.5);
    gem(ctx, -26, -52, 3, col.accent);
    fist(ctx, -27, -49, 11, col.skin);
  } else if (cls === 'marksman') {
    // Heavy crossbow: stock, curved limbs, string, loaded bolt, stirrup.
    box(ctx, hx - 8, hy - 9, 44, 10, '#6e4a2a', 4, 3);
    box(ctx, hx - 8, hy - 9, 44, 4, shade('#6e4a2a', 1.3), 2, 2);
    ctx.beginPath();
    ctx.arc(hx + 28, hy - 4, 22, -Math.PI * 0.46, Math.PI * 0.46);
    ctx.strokeStyle = '#4a3421'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
    const tX = hx + 28 + 22 * Math.cos(-Math.PI * 0.46);
    const tY = hy - 4 + 22 * Math.sin(-Math.PI * 0.46);
    const bX = hx + 28 + 22 * Math.cos(Math.PI * 0.46);
    const bY = hy - 4 + 22 * Math.sin(Math.PI * 0.46);
    limb(ctx, tX, tY, hx + 2, hy - 4, 1.8, '#f2ead4');
    limb(ctx, bX, bY, hx + 2, hy - 4, 1.8, '#f2ead4');
    limb(ctx, hx + 2, hy - 4, hx + 42, hy - 4, 3.4, '#c9a441'); // bolt
    poly(ctx, [[hx + 42, hy - 8.5], [hx + 53, hy - 4], [hx + 42, hy + 0.5]], '#e6edf7', 1.8);
    poly(ctx, [[hx + 2, hy - 4], [hx - 4, hy - 9], [hx - 2, hy - 4], [hx - 4, hy + 1]],
         '#e8f2e4', 1.5); // bolt fletching
    box(ctx, hx + 30, hy + 1, 10, 8, '#4a3421', 3, 2.5); // stirrup block
    box(ctx, hx - 12, hy - 6, 8, 14, '#5a3a22', 3, 2.5); // butt
  } else if (cls === 'brute') {
    // Tree-trunk club: tapered, knotted, studded with spikes.
    seg(ctx, hx - 2, hy + 22, hx + 18, hy - 34, 13, '#6e4a2a');
    poly(ctx, [[hx + 8, hy - 30], [hx + 26, hy - 58], [hx + 40, hy - 50],
               [hx + 30, hy - 22], [hx + 16, hy - 20]], '#7d5a36');
    poly(ctx, [[hx + 8, hy - 30], [hx + 18, hy - 44], [hx + 16, hy - 20]],
         shade('#7d5a36', 0.78), 0);
    ellipse(ctx, hx + 24, hy - 42, 5, 6.5, '#96703f', 2); // knot
    ellipse(ctx, hx + 31, hy - 30, 4, 5, '#96703f', 2);
    poly(ctx, [[hx + 30, hy - 54], [hx + 38, hy - 62], [hx + 39, hy - 50]], '#d8cfc0', 2);
    poly(ctx, [[hx + 36, hy - 40], [hx + 45, hy - 44], [hx + 39, hy - 34]], '#d8cfc0', 2);
    limb(ctx, hx + 12, hy - 26, hx + 28, hy - 48, 2.5, 'rgba(23,18,33,0.3)'); // grain
  }

  fist(ctx, hx, hy + 2, brute ? 15 : 12, col.skin);
}

/** HUD portrait: head and shoulders in a rounded frame at (x,y,w,h). */
export function drawPortrait(ctx, unit, x, y, w, h, t = 0) {
  const c = CLASSES[unit.cls];
  ctx.save();
  rr(ctx, x, y, w, h, 8);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, unit.side === 'player' ? '#2e4f9e' : '#7a2430');
  grad.addColorStop(1, '#241a38');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.clip();
  const sprite = (typeof window !== 'undefined' && window.__emberSprites)
    ? window.__emberSprites[unit.cls] : null;
  if (sprite && sprite.width > 0) {
    // Bust crop of the rendered sprite: head + shoulders fill the frame.
    const sw = sprite.width * 0.58;
    const sh = sprite.height * 0.36;
    const sx = (sprite.width - sw) / 2;
    const scale = Math.max(w / sw, h / sh);
    ctx.drawImage(sprite, sx, sprite.height * 0.27, sw, sh,
      x + (w - sw * scale) / 2, y + (h - sh * scale) / 2, sw * scale, sh * scale);
    ctx.restore();
    rr(ctx, x, y, w, h, 8);
    ctx.strokeStyle = unit.side === 'player' ? '#7db4ff' : '#ff8a8a';
    ctx.lineWidth = 2;
    ctx.stroke();
    return;
  }
  // Shoulders + a scaled-down body so the silhouette reads at small size.
  ctx.translate(x + w / 2, y + h + h * 0.36);
  const s = h / 100;
  ctx.scale(s, s);
  const fake = { ...unit, facing: 1, seedPhase: unit.seedPhase || 0 };
  drawUnitBody(ctx, fake, { t, moving: false, attacking: false });
  ctx.restore();
  rr(ctx, x, y, w, h, 8);
  ctx.strokeStyle = unit.side === 'player' ? '#7db4ff' : '#ff8a8a';
  ctx.lineWidth = 2;
  ctx.stroke();
}
