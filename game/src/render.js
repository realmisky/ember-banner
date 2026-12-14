// Ember Banner — rendering: the angled 3/4 battlefield, big unit characters
// with name+HP plates, range overlays that never hide the board, the full HUD
// (turn-order bar, unit card with stat bars, damage preview, minimap, log),
// the title menu with roster and controls, and giant phase/victory banners.
import { BOARD, VIEW, PALETTE, FONT, FONT_DISPLAY, tileOrigin, tileCenter } from './config.js';
import { ABILITIES, CLASSES, DIFFICULTIES, MAPS, SQUADS, TERRAIN } from './data.js';
import { terrainAt, terrainCharAt, turnOrder, livingUnits, statusLabels } from './state.js';
import { drawTerrainDecor, drawUnitBody, drawPortrait } from './art.js';
import { key } from './rules.js';
import { threatFill } from './threat.js';
import { chronicleLines, commandRating, mostValuableHero } from './chronicle.js';

const TILE_FILL = {
  '.': ['#5d9a4e', '#548c46'], '=': ['#b09a6d', '#a38c60'], F: ['#477d42', '#3f703b'],
  H: ['#8fa055', '#7f8f4b'], R: ['#8d84a0', '#7d7392'], W: ['#2e7fc2', '#2772ae'],
  B: ['#a08a68', '#8f7a5a'],
};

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
function drawBackdrop(ctx, t) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, PALETTE.skyTop);
  grad.addColorStop(0.45, PALETTE.skyMid);
  grad.addColorStop(0.72, PALETTE.skyLow);
  grad.addColorStop(1, '#3a2a3e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Low sun and far ridge.
  const sun = ctx.createRadialGradient(1080, 120, 10, 1080, 120, 190);
  sun.addColorStop(0, 'rgba(255,214,140,0.95)');
  sun.addColorStop(0.25, 'rgba(255,160,90,0.55)');
  sun.addColorStop(1, 'rgba(255,140,80,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(860, 0, 420, 340);
  ctx.fillStyle = 'rgba(43,29,78,0.85)';
  ctx.beginPath();
  ctx.moveTo(0, 150);
  const peaks = [[90, 84], [210, 132], [330, 70], [470, 128], [610, 88], [760, 140], [900, 96], [1050, 138], [1180, 92], [1280, 130]];
  for (const [x, y] of peaks) ctx.lineTo(x, y);
  ctx.lineTo(1280, 190); ctx.lineTo(0, 190);
  ctx.closePath(); ctx.fill();
  // A far village along the ridge foot: pitched roofs and lit windows,
  // small enough to read as a world beyond the battlefield without
  // competing with it. Deterministic placement, no per-frame jitter.
  for (let i = 0; i < 14; i++) {
    const hx = 36 + i * 92 + ((i * 37) % 23);
    const hw = 34 + ((i * 13) % 18);
    const hh = 20 + ((i * 7) % 12);
    const hy = 190 - hh;
    ctx.fillStyle = 'rgba(58,42,72,0.92)';
    ctx.fillRect(hx, hy, hw, hh);
    ctx.beginPath();
    ctx.moveTo(hx - 3, hy);
    ctx.lineTo(hx + hw / 2, hy - 13);
    ctx.lineTo(hx + hw + 3, hy);
    ctx.closePath();
    ctx.fillStyle = 'rgba(84,48,58,0.95)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,196,106,0.9)';
    ctx.fillRect(hx + 6, hy + 8, 5, 6);
    if (i % 2 === 0) ctx.fillRect(hx + hw - 12, hy + 8, 5, 6);
  }
  // Clock tower landmark, centre-left, so the skyline has a memory.
  ctx.fillStyle = 'rgba(50,36,66,0.95)';
  ctx.fillRect(452, 118, 26, 72);
  ctx.beginPath();
  ctx.moveTo(448, 118); ctx.lineTo(465, 92); ctx.lineTo(482, 118);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.arc(465, 134, 8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(246,236,215,0.95)';
  ctx.fill();
  // Drifting embers.
  for (let i = 0; i < 26; i++) {
    const x = (i * 173 + t * (12 + (i % 5) * 4)) % VIEW.width;
    const y = 640 - ((i * 97 + t * 22) % 560);
    ctx.fillStyle = `rgba(255,${150 + (i % 4) * 24},80,${0.35 + (i % 3) * 0.2})`;
    ctx.beginPath(); ctx.arc(x, y, 1.6 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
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

function drawBoard(ctx, ui) {
  const { state } = ui;
  // Ground slab under the whole board.
  const tl = tileOrigin(0, 0), br = tileOrigin(BOARD.cols - 1, BOARD.rows - 1);
  ctx.beginPath();
  ctx.moveTo(tl.x - 26, tl.y - 14);
  ctx.lineTo(br.x + BOARD.tileW + 40, tl.y - 14);
  ctx.lineTo(br.x + BOARD.tileW + BOARD.shear + 56, br.y + BOARD.tileH + 30);
  ctx.lineTo(tl.x + BOARD.shear - 10, br.y + BOARD.tileH + 30);
  ctx.closePath();
  ctx.fillStyle = '#2e4630';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232,179,75,0.5)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  for (let gy = 0; gy < BOARD.rows; gy++) {
    for (let gx = 0; gx < BOARD.cols; gx++) {
      const ch = terrainCharAt(state, gx, gy);
      const terr = TERRAIN[ch];
      const o = tileOrigin(gx, gy);
      // Raised / sunken side face first.
      if (terr.elev !== 0) {
        const lift = terr.elev * BOARD.elevStep;
        ctx.beginPath();
        ctx.moveTo(o.x + BOARD.shear, o.y + BOARD.tileH - lift);
        ctx.lineTo(o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH - lift);
        ctx.lineTo(o.x + BOARD.tileW + BOARD.shear, o.y + BOARD.tileH);
        ctx.lineTo(o.x + BOARD.shear, o.y + BOARD.tileH);
        ctx.closePath();
        ctx.fillStyle = terr.elev > 0 ? '#5d4f3a' : '#1d5a8a';
        ctx.fill();
      }
      tilePolygon(ctx, gx, gy, terr.elev);
      const fills = TILE_FILL[ch];
      ctx.fillStyle = fills[(gx + gy) % 2];
      ctx.fill();
      ctx.strokeStyle = 'rgba(23,18,33,0.28)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    // Decoration for this row, then range overlay, then the row's units:
    // trees stand behind the heroes on their own row, never over the overlay.
    for (let gx = 0; gx < BOARD.cols; gx++) {
      const ch = terrainCharAt(state, gx, gy);
      const c = tileCenter(gx, gy, TERRAIN[ch].elev);
      drawTerrainDecor(ctx, ch, c.x, c.y + 8, gx, gy, ui.time);
    }
    drawOverlayRow(ctx, ui, gy);
    const rowUnits = state.units
      .filter((u) => u.y === gy && (u.alive || u.fade > 0))
      .sort((a, b) => a.x - b.x);
    for (const unit of rowUnits) drawUnit(ctx, ui, unit);
  }
}

function drawOverlayRow(ctx, ui, gy) {
  const { state } = ui;
  // Danger overlay first, under the move/attack ranges: where the enemy
  // can hurt you next phase, deepening where several foes overlap.
  // Toggled with T; computed in threat.js from real movement ranges.
  if (ui.showThreat && ui.threat) {
    for (let gx = 0; gx < BOARD.cols; gx++) {
      const entry = ui.threat.get(key(gx, gy));
      if (!entry) continue;
      const terr = terrainAt(state, gx, gy);
      tilePolygon(ctx, gx, gy, terr.elev);
      ctx.fillStyle = threatFill(entry.count);
      ctx.fill();
      if (entry.count >= 3) {
        const c = tileCenter(gx, gy, terr.elev);
        text(ctx, '!', c.x, c.y + 5, {
          size: 17, bold: true, align: 'center', color: '#ffe9e9',
        });
      }
    }
  }
  for (let gx = 0; gx < BOARD.cols; gx++) {
    const k = key(gx, gy);
    const inMove = ui.moveTiles && ui.moveTiles.has(k);
    const inAttack = ui.attackTiles && ui.attackTiles.has(k);
    if (!inMove && !inAttack) continue;
    const terr = terrainAt(state, gx, gy);
    tilePolygon(ctx, gx, gy, terr.elev);
    ctx.fillStyle = inMove ? PALETTE.heroBlueSoft : PALETTE.foeRedSoft;
    ctx.fill();
    ctx.strokeStyle = inMove ? 'rgba(125,180,255,0.95)' : 'rgba(255,120,120,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    const c = tileCenter(gx, gy, terr.elev);
    ctx.beginPath();
    ctx.arc(c.x, c.y, inMove ? 4 : 3, 0, Math.PI * 2);
    ctx.fillStyle = inMove ? '#bcd8ff' : '#ffc4c4';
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
      ctx.beginPath(); ctx.arc(c.x, c.y, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd76a'; ctx.fill();
      ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = 2; ctx.stroke();
    }
  }
}

function drawUnit(ctx, ui, unit) {
  const pos = unitScreenPos(ui.state, unit);
  const scale = CLASSES[unit.cls].scale || 1;
  const acted = unit.side === 'player' && unit.acted && ui.state.phase === 'player';
  ctx.save();
  ctx.globalAlpha = unit.fade;
  // Ground shadow + side ring.
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 4, 34 * scale, 11 * scale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,20,10,0.4)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + 4, 36 * scale, 12 * scale, 0, 0, Math.PI * 2);
  ctx.strokeStyle = unit.side === 'player' ? 'rgba(125,180,255,0.9)' : 'rgba(255,110,110,0.9)';
  ctx.lineWidth = ui.selected === unit ? 4 : 2.5;
  ctx.stroke();
  if (ui.selected === unit) {
    const pulse = 1 + Math.sin(ui.time * 5) * 0.06;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 4, 44 * scale * pulse, 15 * scale * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffd76a';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  if (ui.targetable && ui.targetable.has(unit.id)) {
    const pulse = 1 + Math.sin(ui.time * 7) * 0.1;
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y + 4, 46 * scale * pulse, 16 * scale * pulse, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#ff4d4d';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Crosshair over the target.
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

  ctx.save();
  if (acted) ctx.globalAlpha = unit.fade * 0.55;
  ctx.translate(pos.x + unit.lunge * unit.facing, pos.y);
  drawUnitBody(ctx, unit, {
    t: ui.time,
    moving: ui.movingUnitId === unit.id,
    attacking: ui.attackingUnitId === unit.id,
  });
  ctx.restore();

  if (unit.flash > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.75, unit.flash);
    ctx.translate(pos.x, pos.y);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(pos.x, pos.y - 58 * scale, 34 * scale, 58 * scale, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,80,60,${Math.min(0.4, unit.flash * 0.5)})`;
    ctx.fill();
  }

  // Name + HP plate.
  if (unit.alive) {
    const plateW = Math.max(78, unit.name.length * 7.4 + 16);
    const px = pos.x - plateW / 2;
    const py = pos.y - 138 * scale - 16;
    rr(ctx, px, py, plateW, 30, 8);
    ctx.fillStyle = 'rgba(20,14,34,0.88)';
    ctx.fill();
    ctx.strokeStyle = unit.side === 'player' ? '#7db4ff' : '#ff8a8a';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    text(ctx, unit.name, pos.x, py + 10, { size: 13.5, bold: true, align: 'center' });
    hpBar(ctx, px + 7, py + 19, plateW - 14, unit, 7);
    // Status badges ride above the plate as small labelled pills, so a
    // burning or marked unit is readable at board scale without opening
    // its card. Colours match the floater that applied the effect.
    const badges = [];
    if (unit.status && unit.status.burning > 0) badges.push(['BURN', '#ff8a3c']);
    if (unit.status && unit.status.marked > 0) badges.push(['MARK', '#ff4dd2']);
    if (unit.status && unit.status.inspired > 0) badges.push(['INSPIRED', '#52e08a']);
    if (unit.guarding) badges.push(['SHIELD', '#7db4ff']);
    if (badges.length) {
      const badgeW = 52;
      let bx = pos.x - (badges.length * (badgeW + 4) - 4) / 2;
      for (const [label, color] of badges) {
        rr(ctx, bx, py - 20, badgeW, 15, 7);
        ctx.fillStyle = 'rgba(20,14,34,0.9)';
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        text(ctx, label, bx + badgeW / 2, py - 9, {
          size: 9.5, bold: true, align: 'center', color,
        });
        bx += badgeW + 4;
      }
    }
    if (ui.selected === unit) {
      const bounce = Math.sin(ui.time * 6) * 4;
      ctx.beginPath();
      ctx.moveTo(pos.x - 11, py - 22 + bounce);
      ctx.lineTo(pos.x + 11, py - 22 + bounce);
      ctx.lineTo(pos.x, py - 8 + bounce);
      ctx.closePath();
      ctx.fillStyle = '#ffd76a';
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Battle HUD
// ---------------------------------------------------------------------------
function drawTurnOrder(ctx, ui) {
  const order = turnOrder(ui.state);
  const w = 38, gap = 4;
  const totalW = order.length * (w + gap) - gap;
  const x0 = VIEW.width / 2 - totalW / 2 + 60;
  panel(ctx, x0 - 12, 8, totalW + 24, 66);
  text(ctx, 'TURN ORDER', x0 + totalW / 2, 18, { size: 11, bold: true, align: 'center', color: PALETTE.muted });
  order.forEach((unit, i) => {
    const x = x0 + i * (w + gap);
    const done = unit.acted;
    ctx.save();
    if (done) ctx.globalAlpha = 0.45;
    drawPortrait(ctx, unit, x, 26, w, 42, ui.time);
    ctx.restore();
    hpBar(ctx, x + 2, 63, w - 4, unit, 5);
    if (ui.selected === unit) {
      rr(ctx, x - 2, 24, w + 4, 46, 9);
      ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 3; ctx.stroke();
    }
  });
}

function drawUnitCard(ctx, ui, unit, x, y, w, h) {
  panel(ctx, x, y, w, h, unit.side === 'player' ? 'rgba(125,180,255,0.7)' : 'rgba(255,138,138,0.7)');
  drawPortrait(ctx, unit, x + 12, y + 12, 76, 92, ui.time);
  text(ctx, unit.name, x + 100, y + 24, { size: 21, bold: true });
  text(ctx, `${CLASSES[unit.cls].title} · ${CLASSES[unit.cls].weapon}`, x + 100, y + 46,
    { size: 13, color: PALETTE.muted });
  text(ctx, `HP ${unit.hp}/${unit.maxHp}`, x + 100, y + 66, { size: 15, bold: true, color: '#aef0c0' });
  hpBar(ctx, x + 182, y + 61, 126, unit, 11);
  const bars = [
    ['ATK', unit.atk, 16, '#ff9a5c'], ['DEF', unit.def, 10, '#7db4ff'],
    ['MOV', unit.mov, 7, '#52e0c8'], ['RNG', unit.rangeMax, 3, '#ffd76a'],
    ['SPD', unit.spd, 13, '#c39aff'],
  ];
  bars.forEach(([label, value, max, color], i) => {
    statBar(ctx, x + 100 + (i % 3) * 118, y + 88 + Math.floor(i / 3) * 24, 52, label, value, max, color);
  });
  const ability = ABILITIES[unit.ability];
  if (ability && unit.ability !== 'none') {
    const ready = unit.cooldown <= 0;
    text(ctx, `${ability.name}${ready ? '' : ` (cooldown ${unit.cooldown})`}`,
      x + 12, y + h - 14, { size: 13, bold: true, color: ready ? '#ffd76a' : PALETTE.muted });
  }
  // Lingering effects and, for foes, the commander's honest intent —
  // the same planner that will move it, so the telegraph never lies.
  const labels = statusLabels(unit);
  if (labels.length) {
    text(ctx, labels.join(' · '), x + 100, y + h - 14,
      { size: 12.5, bold: true, color: '#ffb35c' });
  }
  if (unit.side === 'enemy' && ui.intentText) {
    text(ctx, ui.intentText, x + 12, y + h - 34,
      { size: 12.5, bold: true, color: '#ff9a9a' });
  }
}

function drawMinimap(ctx, ui, x, y) {
  const cw = 15, ch = 11;
  panel(ctx, x - 10, y - 26, BOARD.cols * cw + 20, BOARD.rows * ch + 40);
  text(ctx, 'BATTLE MAP', x + (BOARD.cols * cw) / 2, y - 14,
    { size: 11, bold: true, align: 'center', color: PALETTE.muted });
  for (let gy = 0; gy < BOARD.rows; gy++) {
    for (let gx = 0; gx < BOARD.cols; gx++) {
      const terrCh = terrainCharAt(ui.state, gx, gy);
      ctx.fillStyle = TILE_FILL[terrCh][0];
      ctx.fillRect(x + gx * cw, y + gy * ch, cw - 1, ch - 1);
    }
  }
  for (const unit of livingUnits(ui.state)) {
    ctx.beginPath();
    ctx.arc(x + unit.x * cw + cw / 2, y + unit.y * ch + ch / 2, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = unit.side === 'player' ? '#7db4ff' : '#ff6a6a';
    ctx.fill();
    ctx.strokeStyle = '#fff6e0'; ctx.lineWidth = 1.4; ctx.stroke();
  }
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
  const p = Math.min(1, b.t / 0.28);
  const out = b.t > b.dur - 0.3 ? Math.max(0, (b.dur - b.t) / 0.3) : 1;
  const alpha = Math.min(p, out);
  ctx.save();
  ctx.globalAlpha = alpha;
  const y = 318;
  hazardStripe(ctx, 0, y - 74, VIEW.width, 16);
  hazardStripe(ctx, 0, y + 58, VIEW.width, 16);
  ctx.fillStyle = 'rgba(16,10,28,0.82)';
  ctx.fillRect(0, y - 58, VIEW.width, 116);
  const scale = 0.8 + 0.2 * p;
  ctx.translate(VIEW.width / 2, y);
  ctx.scale(scale, scale);
  text(ctx, b.title, 4, 4, { size: 76, bold: true, align: 'center', color: '#171221', font: FONT_DISPLAY, shadow: false });
  text(ctx, b.title, 0, 0, { size: 76, bold: true, align: 'center', color: b.color || '#ffd76a', font: FONT_DISPLAY });
  if (b.sub) text(ctx, b.sub, 0, 48, { size: 19, bold: true, align: 'center', color: '#f6ecd7' });
  ctx.restore();
}

function drawFloaters(ctx, ui) {
  for (const f of ui.floaters) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.t / f.life);
    text(ctx, f.text, f.x, f.y - f.t * 46,
      { size: f.size || 26, bold: true, align: 'center', color: f.color, font: FONT_DISPLAY });
    ctx.restore();
  }
  for (const p of ui.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
    ctx.beginPath();
    ctx.arc(p.x + p.vx * p.t, p.y + p.vy * p.t + 130 * p.t * p.t, p.size, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.restore();
  }
  for (const pr of ui.projectiles) {
    const t = Math.min(1, pr.t / pr.dur);
    const x = pr.x1 + (pr.x2 - pr.x1) * t;
    const y = pr.y1 + (pr.y2 - pr.y1) * t - Math.sin(t * Math.PI) * (pr.arc || 40);
    if (pr.kind === 'fire') {
      const grad = ctx.createRadialGradient(x, y, 2, x, y, 22);
      grad.addColorStop(0, '#fff3c4');
      grad.addColorStop(0.45, '#ff8a3c');
      grad.addColorStop(1, 'rgba(255,80,40,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill();
    } else if (pr.kind === 'heal') {
      text(ctx, '+', x, y, { size: 30, bold: true, align: 'center', color: '#52e08a', font: FONT_DISPLAY });
    } else {
      const angle = Math.atan2(pr.y2 - pr.y1, pr.x2 - pr.x1);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = '#e6edf7';
      ctx.beginPath();
      ctx.moveTo(14, 0); ctx.lineTo(-8, -3.4); ctx.lineTo(-12, 0); ctx.lineTo(-8, 3.4);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
}

function drawBattleHud(ctx, ui) {
  const { state } = ui;
  // Objective, top-left.
  panel(ctx, 14, 8, 452, 66);
  text(ctx, state.map.name.toUpperCase(), 30, 26, { size: 17, bold: true, color: '#ffd76a', font: FONT_DISPLAY });
  text(ctx, state.map.objective, 30, 52, { size: 14.5, color: PALETTE.text });
  drawTurnOrder(ctx, ui);
  // Turn / phase, top-right.
  panel(ctx, 1096, 8, 170, 66);
  text(ctx, `TURN ${state.turn}`, 1181, 26, { size: 18, bold: true, align: 'center', font: FONT_DISPLAY });
  text(ctx, state.phase === 'player' ? 'YOUR MOVE' : state.phase === 'enemy' ? 'ENEMY PHASE' : 'BATTLE OVER',
    1181, 52, { size: 14, bold: true, align: 'center', color: state.phase === 'player' ? '#7db4ff' : '#ff8a8a' });

  // Bottom band.
  const focus = ui.hoverUnit || ui.selected;
  if (focus) drawUnitCard(ctx, ui, focus, 14, 642, 468, 146);
  else {
    panel(ctx, 14, 642, 468, 146);
    text(ctx, 'Select a hero', 36, 676, { size: 22, bold: true, color: '#ffd76a' });
    text(ctx, 'Blue tiles are movement. Red tiles are attack reach.', 36, 706, { size: 15, color: PALETTE.muted });
    text(ctx, 'Forest and ruins give cover. Hills hit harder.', 36, 730, { size: 15, color: PALETTE.muted });
    text(ctx, 'Flank a foe with a partner for +Hit and +DMG.', 36, 754, { size: 15, color: PALETTE.muted });
  }

  // Battle log, bottom-centre.
  panel(ctx, 494, 642, 384, 146);
  text(ctx, 'BATTLE LOG', 514, 660, { size: 12, bold: true, color: PALETTE.muted });
  state.log.slice(-5).forEach((line, i) => {
    text(ctx, line.length > 53 ? line.slice(0, 52) + '…' : line, 514, 684 + i * 21, { size: 13.5, color: i === 4 ? '#fff6e0' : PALETTE.muted });
  });

  // Minimap + terrain readout + End Turn, bottom-right.
  drawMinimap(ctx, ui, 906, 668);
  const hoverTerr = ui.hover ? terrainAt(state, ui.hover.gx, ui.hover.gy) : null;
  if (hoverTerr) {
    text(ctx, hoverTerr.name, 1187, 650, { size: 13, bold: true, align: 'center', color: '#ffd76a' });
  }
  const canEnd = state.phase === 'player' && !ui.busy && !ui.preview;
  button(ctx, ui, 'end-turn', 1108, 664, 158, 56, 'END TURN', { primary: canEnd, enabled: canEnd, size: 19, sub: 'Press E' });
  button(ctx, ui, 'mute', 1108, 730, 74, 40, ui.muted ? 'SOUND OFF' : 'SOUND ON', { size: 12 });
  button(ctx, ui, 'quit-title', 1192, 730, 74, 40, 'TITLE', { size: 13 });
  // Danger overlay toggle: the single most useful button in tactics.
  button(ctx, ui, 'threat', 906, 730, 190, 40,
    ui.showThreat ? 'DANGER: ON (T)' : 'DANGER: OFF (T)',
    { size: 13, primary: !!ui.showThreat });
  if (ui.showThreat && ui.hoverThreatText) {
    text(ctx, ui.hoverThreatText, 1001, 722,
      { size: 12, bold: true, align: 'center', color: '#ffb35c' });
  }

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
  text(ctx, 'TURN-BASED TACTICS · SIX HEROES · ONE BANNER', x, y + 186,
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
  drawBoard(ctx, ui);
  const grad = ctx.createLinearGradient(0, 0, VIEW.width, VIEW.height);
  grad.addColorStop(0, 'rgba(18,10,34,0.88)');
  grad.addColorStop(0.55, 'rgba(18,10,34,0.62)');
  grad.addColorStop(1, 'rgba(18,10,34,0.86)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  drawLogo(ctx, 52, 74);

  // Left: battle setup.
  panel(ctx, 40, 292, 566, 400);
  text(ctx, 'CHOOSE YOUR BATTLE', 64, 318, { size: 20, bold: true, color: '#ffd76a', font: FONT_DISPLAY });
  MAPS.forEach((map, i) => {
    const y = 338 + i * 56;
    const selected = ui.menu.map === i;
    rr(ctx, 64, y, 518, 50, 10);
    ctx.fillStyle = selected ? 'rgba(255,138,60,0.28)' : 'rgba(55,44,84,0.8)';
    ctx.fill();
    ctx.strokeStyle = selected ? '#ffd76a' : PALETTE.panelEdgeSoft;
    ctx.lineWidth = selected ? 3 : 2;
    ctx.stroke();
    text(ctx, `${i + 1}. ${map.name}`, 84, y + 19, { size: 18, bold: true, color: selected ? '#ffd76a' : '#fff6e0' });
    text(ctx, map.blurb, 84, y + 40, { size: 13, color: PALETTE.muted });
    ui.buttons.push({ id: `map-${i}`, x: 64, y, w: 518, h: 50 });
  });
  optionRow(ctx, ui, 'difficulty', 'DIFFICULTY', DIFFICULTIES.map((d) => d.name), ui.menu.difficulty, 64, 514, 518);
  text(ctx, DIFFICULTIES[ui.menu.difficulty].blurb, 64, 582, { size: 13, color: PALETTE.muted });
  optionRow(ctx, ui, 'squad', 'SQUAD', SQUADS.map((s) => s.name), ui.menu.squad, 64, 600, 518);
  text(ctx, SQUADS[ui.menu.squad].blurb, 64, 668, { size: 13, color: PALETTE.muted });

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

  button(ctx, ui, 'start-battle', 40, 706, 566, 62, 'START BATTLE', { primary: true, size: 26, sub: 'Rout the enemy force!' });
  text(ctx, 'Cover, high ground and flanking decide every strike. The preview never lies.',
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
  drawBackdrop(ctx, ui.time);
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
