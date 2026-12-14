// Ember Banner — boot, screens and the turn flow. This file owns the live UI
// state and sequences everything a player sees: select a hero, preview the
// move, confirm the strike from the damage panel, watch the enemy phase
// resolve, and reach victory or defeat. Rules live in rules.js, enemy plans
// in ai.js, drawing in render.js/art.js, sound in audio.js.
import { VIEW, BOARD, createRandom, screenToTile, tileCenter } from './config.js';
import { ABILITIES, CLASSES } from './data.js';
import {
  createBattle, terrainAt, unitAt, livingUnits, beginPhase, checkBattleEnd, pushLog,
  applyStatus, endMove,
} from './state.js';
import {
  moveRange, pathTo, attackTiles, targetsFrom, previewCombat, resolveStrike,
  blastTiles, manhattan, key,
} from './rules.js';
import { planEnemyMove, enemyIntent, computeIntents } from './ai.js';
import { computeThreat, threatAt } from './threat.js';
import { drawGame, unitScreenPos } from './render.js';
import { createInput } from './input.js';
import { createGamepad } from './gamepad.js';
import { loadSettings, toggleSetting, settingsSummary } from './settings.js';
import { downloadBattleLog } from './exportlog.js';
import { sfx, setMuted, isMuted, startMusic, setMusicMode, stopMusic } from './audio.js';
import { installSprites } from './sprites.js';
import {
  easeInOut, easeOutCubic, easeInQuad, hopArc, hopSquash, springDecay,
} from './motion.js';

installSprites();

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const rng = createRandom(Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296));

const ui = {
  screen: 'title',
  menu: { map: 0, difficulty: 1, squad: 0 },
  unlocked: (() => { try { return Math.max(0, Math.min(3, Number(localStorage.getItem('ember-banner-unlocked')) || 0)); } catch { return 0; } })(),
  state: null,
  titleUnits: [],
  selected: null,
  hover: null,
  hoverUnit: null,
  cursor: { gx: 0, gy: 4 },
  mouse: { x: 0, y: 0 },
  mode: 'select', // select | move | action | target | ability-target
  moveTiles: null,
  attackTiles: null,
  targetable: null,
  pathPreview: null,
  actionMenu: false,
  canAttack: false,
  canAbility: false,
  preview: null,
  banner: null,
  floaters: [],
  particles: [],
  projectiles: [],
  buttons: [],
  busy: false,
  movingUnitId: null,
  attackingUnitId: null,
  shake: 0,
  muted: false,
  time: 0,
  preMove: null,
  pendingAbility: null,
  // Danger overlay (T): where the enemy can strike next phase, and the
  // honest one-line intent of the hovered foe.
  showThreat: false,
  threat: null,
  intentText: null,
  hoverThreatText: null,
  showHelp: false,
  settings: loadSettings(),
};

// Recompute the danger picture after anything that changes who can
// reach what: a move, a death, a phase flip. Cheap enough to call
// freely; never called per frame.
function refreshThreat() {
  ui.threat = ui.state ? computeThreat(ui.state, 'player') : null;
}

function announce(message) { statusEl.textContent = message; }
function wait(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

function refreshTitlePreview() {
  ui.state = createBattle(ui.menu.map, ui.menu.difficulty, ui.menu.squad);
  ui.titleUnits = livingUnits(ui.state, 'player');
  ui.selected = null;
  ui.moveTiles = null;
  ui.attackTiles = null;
  ui.targetable = null;
  ui.preview = null;
  ui.actionMenu = false;
}

// ---------------------------------------------------------------------------
// Selection and overlays
// ---------------------------------------------------------------------------
function computeOverlays(unit) {
  ui.moveTiles = moveRange(ui.state, unit);
  const attack = new Set();
  for (const node of ui.moveTiles.values()) {
    for (const t of attackTiles(ui.state, unit, node.x, node.y)) {
      const k = key(t.x, t.y);
      if (!ui.moveTiles.has(k)) attack.add(k);
    }
  }
  ui.attackTiles = attack;
  ui.targetable = new Set(targetsFrom(ui.state, unit).map((u) => u.id));
}

function selectUnit(unit, { silent = false } = {}) {
  ui.selected = unit;
  ui.mode = 'move';
  ui.actionMenu = false;
  ui.preview = null;
  ui.pendingAbility = null;
  ui.preMove = null;
  computeOverlays(unit);
  ui.cursor = { gx: unit.x, gy: unit.y };
  if (!silent) sfx.select();
  announce(`${unit.name}, ${CLASSES[unit.cls].title}. Blue tiles are movement, red tiles are attack reach.`);
}

function clearSelection() {
  ui.selected = null;
  ui.mode = 'select';
  ui.moveTiles = null;
  ui.attackTiles = null;
  ui.targetable = null;
  ui.pathPreview = null;
  ui.actionMenu = false;
  ui.preview = null;
  ui.pendingAbility = null;
}

function showBanner(title, sub, color, dur = 1.5) {
  ui.banner = { title, sub, color, t: 0, dur };
  sfx.banner();
}

function addFloater(unit, textValue, color, size = 27, opts = {}) {
  const pos = unitScreenPos(ui.state, unit);
  // Damage numbers are little projectiles: launched up with a random
  // sideways kick, gravity bends them over, they settle as they fade.
  // Mechanism callouts (BREAK / COLLISION / DROWNED / BANNER) pass
  // {pill:true} for a dark backing plate and rise straighter, slower.
  ui.floaters.push({
    x: pos.x + (opts.dx || 0) + (opts.pill ? 0 : (rng() - 0.5) * 26),
    y: pos.y + (opts.dy ?? -118), text: textValue, color, size,
    t: 0, life: opts.life || 1.35, pill: !!opts.pill,
    vx: opts.pill ? 0 : (rng() - 0.5) * 90,
    vy: opts.pill ? -64 : -(150 + rng() * 70),
  });
}

/** Particle burst at raw screen coords (collision impact point). */
function burstAt(x, y, color, count = 16, speed = 160) {
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const sp = speed * (0.35 + rng() * 0.85);
    ui.particles.push({
      x, y, vx: Math.cos(angle) * sp, vy: Math.sin(angle) * sp - 60,
      t: 0, life: 0.45 + rng() * 0.4, color, size: 2.5 + rng() * 3.5,
    });
  }
}

/** River splash: blue droplets thrown up + expanding foam rings. */
function splashAt(x, y) {
  for (let i = 0; i < 30; i++) {
    ui.particles.push({
      x: x + (rng() - 0.5) * 56, y,
      vx: (rng() - 0.5) * 150, vy: -(120 + rng() * 190),
      t: 0, life: 0.55 + rng() * 0.45,
      color: i % 3 ? '#7dd8ff' : '#eaf7ff', size: 2.6 + rng() * 3.4,
    });
  }
  for (let i = 0; i < 2; i++) {
    ui.particles.push({
      x, y: y + 2, vx: 0, vy: 0, t: -i * 0.14, life: 0.7,
      color: '#bfe9ff', size: 58 + i * 22, ring: true,
    });
  }
}

function burst(unit, color, count = 16) {
  const pos = unitScreenPos(ui.state, unit);
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const speed = 40 + rng() * 130;
    ui.particles.push({
      x: pos.x, y: pos.y - 58, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 70,
      t: 0, life: 0.55 + rng() * 0.4, color, size: 2.5 + rng() * 3.5,
    });
  }
}

// Dust kicked up by feet landing, lunges and falls: low, wide, slow,
// expanding as it settles. The opposite of a spark burst.
function dust(unit, count = 8, spread = 1) {
  const pos = unitScreenPos(ui.state, unit);
  for (let i = 0; i < count; i++) {
    const dir = rng() < 0.5 ? -1 : 1;
    ui.particles.push({
      x: pos.x + (rng() - 0.5) * 34, y: pos.y + 4,
      vx: dir * (26 + rng() * 62) * spread, vy: -(12 + rng() * 38),
      t: 0, life: 0.5 + rng() * 0.45, color: 'rgba(214,192,150,0.55)',
      size: 3.5 + rng() * 4.5, dust: true,
    });
  }
}

// A hit physically shoves the defender away from the blow and rattles it.
function recoil(unit, fromUnit, power = 1) {
  const a = unitScreenPos(ui.state, fromUnit);
  const d = unitScreenPos(ui.state, unit);
  const dx = d.x - a.x, dy = (d.y - a.y) * 0.35;
  const len = Math.max(1, Math.hypot(dx, dy));
  unit.recoilX = (dx / len) * 17 * power;
  unit.recoilY = (dy / len) * 8 * power;
  unit.squash = -0.16 * power; // compressed by the blow, springs back
}

// ---------------------------------------------------------------------------
// Animation helpers
// ---------------------------------------------------------------------------
function tween(durMs, fn) {
  return new Promise((resolve) => {
    const start = performance.now();
    function frame(now) {
      const t = Math.min(1, (now - start) / durMs);
      fn(t);
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });
}

async function animateMove(unit, path) {
  if (!path.length) return;
  ui.movingUnitId = unit.id;
  const reduced = ui.settings.reducedMotion;
  for (const step of path) {
    const from = unitScreenPos(ui.state, unit);
    const terr = terrainAt(ui.state, step.x, step.y);
    const c = tileCenter(step.x, step.y, terr ? terr.elev : 0);
    const to = { x: c.x, y: c.y + 16 };
    if (step.x !== unit.x) unit.facing = step.x > unit.x ? 1 : -1;
    // Lean into the step, stretch tall mid-hop, squash flat on landing:
    // the classic anticipation arc, so a tile step reads as a bound.
    unit.lean = Math.max(-1, Math.min(1, (to.x - from.x) / 88)) * 0.16;
    sfx.move();
    const hop = reduced ? 4 : 17;
    await tween(reduced ? 90 : 185, (t) => {
      // Ease out of the crouch, ease into the landing; the hop arc
      // hangs at the top, the squash profile stretches then compresses.
      const e = easeInOut(t);
      unit.ox = (to.x - from.x) * e;
      unit.oy = (to.y - from.y) * e - hopArc(t) * hop;
      unit.squash = hopSquash(t);
    });
    unit.x = step.x;
    unit.y = step.y;
    unit.ox = 0;
    unit.oy = 0;
    unit.squash = reduced ? 0 : -0.2; // landing squash, springs back in frame()
    unit.lean = 0;
    if (!reduced) dust(unit, 6);
  }
  ui.movingUnitId = null;
}

async function animateStrike(attacker, defender, kind) {
  ui.attackingUnitId = attacker.id;
  attacker.facing = defender.x >= attacker.x ? 1 : -1;
  const a = unitScreenPos(ui.state, attacker);
  const d = unitScreenPos(ui.state, defender);
  const reduced = ui.settings.reducedMotion;
  if (kind === 'melee') {
    // Wind up backwards, strike through the target line, recover.
    // The lunge is a vector, so diagonal blows travel diagonally.
    const dx = d.x - a.x, dy = (d.y - a.y) * 0.45;
    const len = Math.max(1, Math.hypot(dx, dy));
    const reach = Math.min(46, len * 0.42);
    const ux = (dx / len) * reach, uy = (dy / len) * reach;
    attacker.lean = attacker.facing * 0.1;
    await tween(reduced ? 60 : 110, (t) => {
      const e = easeInQuad(t);
      attacker.lungeX = -ux * 0.32 * e;
      attacker.lungeY = -uy * 0.32 * e + e * 3;
      attacker.squash = -0.1 * e;
    });
    sfx.sword();
    await tween(reduced ? 70 : 120, (t) => {
      const e = easeOutCubic(t); // fast out of the wind-up
      attacker.lungeX = ux * e - ux * 0.32 * (1 - e);
      attacker.lungeY = uy * e - Math.sin(t * Math.PI) * 7;
      attacker.squash = 0.12 * Math.sin(t * Math.PI);
    });
    if (!reduced) dust(attacker, 5, 0.7);
    await tween(reduced ? 60 : 170, (t) => {
      const e = 1 - Math.pow(1 - t, 2);
      attacker.lungeX = ux * (1 - e);
      attacker.lungeY = uy * (1 - e);
    });
    attacker.lungeX = 0; attacker.lungeY = 0; attacker.lean = 0;
  } else {
    if (kind === 'fire') sfx.fire();
    else if (kind === 'heal') sfx.heal();
    else sfx.bow();
    // Ranged casters rock back as the shot leaves, then settle.
    attacker.squash = -0.08;
    attacker.recoilX = -attacker.facing * 7;
    const dist = Math.hypot(d.x - a.x, d.y - a.y);
    const dur = Math.max(0.26, Math.min(0.52, dist / 900));
    ui.projectiles.push({
      x1: a.x + 24 * attacker.facing, y1: a.y - 92,
      x2: d.x, y2: d.y - 66, t: 0, dur,
      kind: kind === 'fire' ? 'fire' : kind === 'heal' ? 'heal' : 'arrow',
      arc: kind === 'arrow' ? 40 + dist * 0.09 : 30,
    });
    await wait(dur * 1000 + 30);
  }
  ui.attackingUnitId = null;
}

function strikeKind(attacker, opts = {}) {
  if (opts.magic) return 'fire';
  return attacker.rangeMax > 1 ? 'arrow' : 'melee';
}


// ---------------------------------------------------------------------------
// Push animation (v7): the shove is a visible event, not a teleport.
// resolveStrike has already moved the defender's tile (rules.js), so a
// moved defender starts with ox/oy offset back at its old tile and slides
// home with a dust trail while the attacker lunges through. Collision and
// drown keep the defender on its tile (rules): it slams toward the blocker
// / river, impact burst or splash fires, then it bounces back.
// ---------------------------------------------------------------------------
function tileScreen(state, tx, ty) {
  const terr = terrainAt(state, tx, ty);
  const c = tileCenter(tx, ty, terr ? terr.elev : 0);
  return { x: c.x, y: c.y + 16 };
}

async function animatePush(attacker, defender, push, fromTile) {
  if (!push || !push.pushed) return;
  const reduced = ui.settings.reducedMotion;
  const from = tileScreen(ui.state, fromTile.x, fromTile.y);
  const dest = tileScreen(ui.state, push.to.x, push.to.y);
  const dx = dest.x - from.x, dy = (dest.y - from.y) * 0.6;
  const len = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / len, uy = dy / len;
  // Attacker shove-lunge through the defender, then recover.
  const lunge = reduced ? 8 : 30;
  const shoveAttacker = (k) => {
    attacker.lungeX = ux * lunge * k;
    attacker.lungeY = uy * lunge * 0.5 * k;
    attacker.lean = ux * 0.14 * k;
  };
  if (push.kind === 'push' && push.moved) {
    const home = tileScreen(ui.state, defender.x, defender.y);
    defender.ox = from.x - home.x;
    defender.oy = from.y - home.y;
    defender.lean = ux * 0.22;
    let dusted = 0;
    await tween(reduced ? 140 : 380, (t) => {
      const e = easeOutCubic(t);
      defender.ox = (from.x - home.x) * (1 - e);
      defender.oy = (from.y - home.y) * (1 - e) - Math.sin(t * Math.PI) * 7;
      defender.squash = Math.sin(t * Math.PI) * 0.1;
      shoveAttacker(Math.sin(Math.min(1, t * 1.4) * Math.PI));
      if (!reduced && t - dusted > 0.16) { dusted = t; dust(defender, 5, 1.1); }
    });
    defender.ox = 0; defender.oy = 0; defender.lean = 0;
    defender.squash = reduced ? 0 : -0.2; // landing squash
    if (!reduced) dust(defender, 10, 1.3);
    sfx.hit();
    addFloater(defender, 'PUSHED!', '#9fd0ff', 30, { pill: true, dy: -146 });
    pushLog(ui.state, `${attacker.name} shoves ${defender.name} back — telegraph rewritten!`);
  } else if (push.kind === 'collision') {
    const impact = { x: from.x + ux * 52, y: from.y - 62 + uy * 30 };
    let fired = false;
    await tween(reduced ? 160 : 420, (t) => {
      const k = t < 0.42 ? easeOutCubic(t / 0.42) : 1 - easeInOut((t - 0.42) / 0.58);
      defender.ox = ux * 40 * k;
      defender.oy = uy * 22 * k;
      defender.lean = ux * 0.2 * k;
      shoveAttacker(k);
      if (!fired && t >= 0.42) {
        fired = true;
        ui.shake = Math.max(ui.shake, 0.65);
        burstAt(impact.x, impact.y, '#ffd76a', 20, 190);
        burstAt(impact.x, impact.y, '#ffffff', 10, 130);
        ui.particles.push({ x: impact.x, y: from.y + 6, vx: 0, vy: 0, t: 0, life: 0.45, color: '#ffb35c', size: 52, ring: true });
        if (!reduced) dust(defender, 8, 1.2);
        sfx.crit();
        addFloater(defender, 'COLLISION +4', '#ffb35c', 32, { pill: true, dy: -146 });
        if (push.collisionUnit) {
          push.collisionUnit.flash = 1;
          recoil(push.collisionUnit, defender, 0.8);
          addFloater(push.collisionUnit, '-4', '#ffb35c', 26, { dy: -140 });
        }
      }
    });
    defender.ox = 0; defender.oy = 0; defender.lean = 0;
    defender.squash = reduced ? 0 : -0.18;
    pushLog(ui.state, `${defender.name} slams into ${push.collisionUnit ? push.collisionUnit.name : 'the wall'} — COLLISION +4${push.collisionUnit ? ' to both' : ''}!`);
  } else if (push.kind === 'drown') {
    let fired = false;
    await tween(reduced ? 160 : 460, (t) => {
      const k = t < 0.45 ? easeOutCubic(t / 0.45) : 1 - easeInOut((t - 0.45) / 0.55);
      defender.ox = ux * 46 * k;
      defender.oy = uy * 26 * k + k * 6; // dipping toward the water
      defender.lean = ux * 0.26 * k;
      shoveAttacker(k);
      if (!fired && t >= 0.45) {
        fired = true;
        ui.shake = Math.max(ui.shake, 0.5);
        splashAt(dest.x, dest.y + 4);
        sfx.hit();
        addFloater(defender, 'DROWNED -10', '#7dd8ff', 32, { pill: true, dy: -146 });
      }
    });
    defender.ox = 0; defender.oy = 0; defender.lean = 0;
    defender.squash = reduced ? 0 : -0.16;
    pushLog(ui.state, `${defender.name} is shoved into the river — DROWNED -10!`);
  }
  attacker.lungeX = 0; attacker.lungeY = 0; attacker.lean = 0;
  for (const ev of push.bannerEvents || []) {
    if (ev.kind === 'banner-capture') announceBannerCapture(ev.unit);
  }
  refreshThreat();
}

/** Banner capture callout, shared by move / push / phase-start captures. */
function announceBannerCapture(unit) {
  const mine = unit.side === 'player';
  burst(unit, mine ? '#ffd76a' : '#ff5a4d', 24);
  addFloater(unit, mine ? 'BANNER CAPTURED!' : 'BANNER TAKEN!',
    mine ? '#ffd76a' : '#ff8a8a', 30, { pill: true, dy: -168, life: 1.7 });
  sfx.banner();
}

// ---------------------------------------------------------------------------
// Combat execution (shared by player confirms and the enemy phase)
// ---------------------------------------------------------------------------
async function executeStrike(attacker, defender, opts = {}) {
  const pv = previewCombat(ui.state, attacker, defender, opts);
  const fromTile = { x: defender.x, y: defender.y }; // pre-push tile (v7 slide)
  await animateStrike(attacker, defender, strikeKind(attacker, opts));
  const result = resolveStrike(ui.state, attacker, defender, pv, rng);
  const stats = ui.state.stats;
  if (!result.hit) {
    sfx.miss();
    addFloater(defender, result.missReason, '#cfd6e4', 21);
    pushLog(ui.state, `${attacker.name} attacks ${defender.name} — ${result.missReason}`);
    if (attacker.side === 'player') stats.misses += 1;
  } else {
    defender.flash = 1;
    recoil(defender, attacker, result.crit ? 1.7 : 1);
    if (result.killed) dust(defender, 14, 1.4);
    ui.shake = result.crit ? 0.85 : 0.4;
    if (result.crit) {
      sfx.crit();
      addFloater(defender, `CRITICAL! -${result.dmg}`, '#ffd76a', 32);
      burst(defender, '#ffd76a', 22);
      if (attacker.side === 'player') stats.crits += 1;
    } else {
      sfx.hit();
      addFloater(defender, `-${result.dmg}`, defender.side === 'enemy' ? '#ffb35c' : '#ff8a8a', 29);
      burst(defender, defender.side === 'enemy' ? '#ff8a3c' : '#ff6a6a', 14);
    }
    attacker.damageDealt = (attacker.damageDealt || 0) + result.dmg;
    if (attacker.side === 'player') stats.damageDealt += result.dmg;
    else stats.damageTaken += result.dmg;
    pushLog(ui.state, `${attacker.name} hits ${defender.name} for ${result.dmg}${result.crit ? ' (CRITICAL)' : ''}.`);
    if (pv.break) {
      // Weapon-triangle Break (FE Engage): the counter is denied — say it BIG.
      addFloater(defender, 'BREAK!', '#ffd76a', 44, { pill: true, dy: -212, life: 1.6 });
      burst(defender, '#ffd76a', 20);
      ui.shake = Math.max(ui.shake, 0.55);
      pushLog(ui.state, `BREAK! ${attacker.name}'s weapon beats ${defender.name}'s — no counterattack!`);
    }
    if (result.push && result.push.pushed) {
      await animatePush(attacker, defender, result.push, fromTile);
    }
    // The rogue's flank work leaves a called target behind: every
    // later hit on a marked foe lands 2 harder for two phases.
    if (opts.markOnHit && !result.killed && defender.alive) {
      applyStatus(defender, 'marked', 2);
      addFloater(defender, 'MARKED!', '#ff4dd2', 23);
      pushLog(ui.state, `${defender.name} is marked — +2 damage from every hit.`);
    }
    if (result.killed) {
      sfx.death();
      addFloater(defender, 'DEFEATED!', '#ff6a6a', 26);
      pushLog(ui.state, `${defender.name} is defeated!`);
      if (defender.side === 'enemy') stats.kills += 1;
      else stats.unitsLost += 1;
    }
  }
  await wait(430);

  // Counterattack, if the defender stands and can reach.
  if (!result.killed && defender.alive && pv.counter && !opts.noCounter) {
    const counterPv = {
      dmg: pv.counter.dmg, hit: pv.counter.hit, crit: pv.counter.crit, reasons: [],
    };
    await animateStrike(defender, attacker, strikeKind(defender));
    const counter = resolveStrike(ui.state, defender, attacker, counterPv, rng);
    if (!counter.hit) {
      sfx.miss();
      addFloater(attacker, counter.missReason, '#cfd6e4', 20);
      pushLog(ui.state, `${defender.name} counters — ${counter.missReason}`);
    } else {
      attacker.flash = 1;
      recoil(attacker, defender, counter.killed ? 1.6 : 0.9);
      if (counter.killed) dust(attacker, 14, 1.4);
      ui.shake = 0.4;
      sfx.hit();
      addFloater(attacker, `-${counter.dmg}`, attacker.side === 'enemy' ? '#ffb35c' : '#ff8a8a', 27);
      burst(attacker, '#ff6a6a', 12);
      if (defender.side === 'player') stats.damageDealt += counter.dmg;
      else stats.damageTaken += counter.dmg;
      pushLog(ui.state, `${defender.name} counters ${attacker.name} for ${counter.dmg}.`);
      if (counter.killed) {
        sfx.death();
        addFloater(attacker, 'DEFEATED!', '#ff6a6a', 26);
        pushLog(ui.state, `${attacker.name} is defeated!`);
        if (attacker.side === 'enemy') stats.kills += 1;
        else stats.unitsLost += 1;
      }
    }
    await wait(400);
  }
}

async function executeFireball(caster, cx, cy) {
  const tiles = blastTiles(cx, cy);
  const victims = livingUnits(ui.state, 'enemy')
    .filter((u) => tiles.some((t) => t.x === u.x && t.y === u.y));
  const anchor = victims[0] || { x: cx, y: cy, side: 'enemy' };
  await animateStrike(caster, anchor, 'fire');
  ui.shake = 0.8;
  for (const victim of victims) {
    const pv = previewCombat(ui.state, caster, victim, { magic: true, noCounter: true });
    const fromTile = { x: victim.x, y: victim.y };
    const result = resolveStrike(ui.state, caster, victim, pv, rng);
    burst(victim, '#ff8a3c', 24);
    if (result.hit) {
      victim.flash = 1;
      recoil(victim, caster, result.killed ? 1.6 : 1.15);
      addFloater(victim, `-${result.dmg}`, '#ffb35c', 29);
      caster.damageDealt = (caster.damageDealt || 0) + result.dmg;
      ui.state.stats.damageDealt += result.dmg;
      pushLog(ui.state, `Emberfall burns ${victim.name} for ${result.dmg}.`);
      if (pv.break) {
        addFloater(victim, 'BREAK!', '#ffd76a', 40, { pill: true, dy: -208, life: 1.5 });
        burst(victim, '#ffd76a', 16);
      }
      if (result.push && result.push.pushed) {
        await animatePush(caster, victim, result.push, fromTile);
      }
      // Emberfall does not just hit — it leaves the victim burning for
      // 3 damage at the start of each of its next two phases. Clusters
      // the fireball cannot quite kill still have to move or die.
      if (!result.killed && victim.alive) {
        applyStatus(victim, 'burning', 2);
        addFloater(victim, 'BURNING!', '#ff8a3c', 22);
        pushLog(ui.state, `${victim.name} is burning!`);
      }
      if (result.killed) {
        sfx.death();
        addFloater(victim, 'DEFEATED!', '#ff6a6a', 26);
        ui.state.stats.kills += 1;
        pushLog(ui.state, `${victim.name} is defeated!`);
      }
    } else {
      addFloater(victim, result.missReason, '#cfd6e4', 20);
    }
  }
  await wait(520);
}

async function executeHeal(cleric, ally) {
  await animateStrike(cleric, ally, 'heal');
  const amount = Math.min(14, ally.maxHp - ally.hp);
  ally.hp += amount;
  // Mending Light also blesses: the healed hero fights inspired
  // (+2 ATK, +10 Hit) for two phases, so healing a front-liner before
  // their swing is a real sequencing decision, not just repair.
  applyStatus(ally, 'inspired', 2);
  // And it douses flames: a burning ally stops burning.
  if (ally.status && ally.status.burning > 0) {
    ally.status.burning = 0;
    pushLog(ui.state, `The light douses the flames on ${ally.name}.`);
  }
  burst(ally, '#52e08a', 20);
  addFloater(ally, `+${amount} HP`, '#52e08a', 28);
  addFloater(ally, 'INSPIRED!', '#aef0c0', 21);
  pushLog(ui.state, `${cleric.name} mends ${ally.name} for ${amount} HP. ${ally.name} is inspired!`);
  await wait(460);
}

// ---------------------------------------------------------------------------
// Turn flow
// ---------------------------------------------------------------------------
async function finishUnit(unit) {
  unit.acted = true;
  refreshThreat();
  clearSelection();
  if (checkBattleEnd(ui.state)) { await endBattle(); return; }
  const next = livingUnits(ui.state, 'player').find((u) => !u.acted);
  if (next) selectUnit(next, { silent: true });
  else await runEnemyPhase();
}

async function endBattle() {
  const won = ui.state.winner === 'player';
  if (won && ui.state.mapIndex >= ui.unlocked && ui.unlocked < 3) {
    ui.unlocked = ui.state.mapIndex + 1;
    try { localStorage.setItem('ember-banner-unlocked', String(ui.unlocked)); } catch {}
    pushLog(ui.state, `Campaign: battle ${ui.unlocked + 1} unlocked!`);
  }
  ui.busy = true;
  clearSelection();
  showBanner(won ? 'VICTORY!' : 'DEFEAT', won ? 'The banner still flies.' : 'The banner falls...', won ? '#ffd76a' : '#ff6a6a', 2.0);
  if (won) sfx.victory(); else sfx.defeat();
  announce(won ? 'Victory!' : 'Defeat.');
  await wait(2100);
  ui.screen = 'end';
  ui.busy = false;
}

// Lingering-effect ticks at phase start, shown — never silent. A hero
// who burns to death off-screen reads as a bug; a floater and a log
// line make it a consequence the player watched happen.
async function playPhaseEvents(events) {
  for (const event of events) {
    if (event.kind === 'wraith-out') {
      burst(event.unit, '#ff7a3c', 26);
      addFloater(event.unit, 'ASHES!', '#ffb35c', 26);
      pushLog(ui.state, `${event.unit.name}'s wraith burns out to ash.`);
      sfx.death();
      await wait(520);
      continue;
    }
    if (event.kind === 'banner-capture' && event.unit) {
      announceBannerCapture(event.unit);
      await wait(650);
      continue;
    }
    if (event.kind === 'banner-heal' && event.unit) {
      burst(event.unit, '#52e08a', 14);
      addFloater(event.unit, `BANNER +${event.healed} HP`, '#aef0c0', 24, { pill: true, dy: -150 });
      await wait(520);
      continue;
    }
    if (event.kind === 'banner-hold' && event.unit) {
      addFloater(event.unit, `HOLDS ALL BANNERS ${event.hold}/2!`,
        event.side === 'player' ? '#ffd76a' : '#ff8a8a', 28, { pill: true, dy: -168, life: 1.7 });
      await wait(700);
      continue;
    }
    if (event.kind !== 'burning') continue;
    event.unit.flash = 1;
    event.unit.squash = -0.14;
    burst(event.unit, '#ff8a3c', 18);
    addFloater(event.unit, `BURNING -${event.dmg}`, '#ff8a3c', 24);
    pushLog(ui.state, `${event.unit.name} burns for ${event.dmg}.`);
    if (event.killed) {
      sfx.death();
      addFloater(event.unit, 'DEFEATED!', '#ff6a6a', 26);
      pushLog(ui.state, `${event.unit.name} succumbs to the flames!`);
      if (event.unit.side === 'enemy') ui.state.stats.kills += 1;
      else ui.state.stats.unitsLost += 1;
    }
    await wait(520);
  }
  if (events.length) refreshThreat();
}

async function runEnemyPhase() {
  if (checkBattleEnd(ui.state)) { await endBattle(); return; }
  ui.busy = true;
  clearSelection();
  const foeEvents = beginPhase(ui.state, 'enemy');
  showBanner('ENEMY PHASE', 'Hold the line!', '#ff8a8a', 1.4);
  announce('Enemy phase.');
  await wait(1250);
  await playPhaseEvents(foeEvents);
  if (checkBattleEnd(ui.state)) { await endBattle(); return; }

  for (const foe of livingUnits(ui.state, 'enemy')) {
    if (!foe.alive || ui.state.phase === 'over') continue;
    const plan = planEnemyMove(ui.state, foe);
    if (plan.path.length) await animateMove(foe, plan.path);
    foe.moved = true;
    for (const ev of endMove(ui.state, foe)) {
      if (ev.kind === 'banner-capture') { announceBannerCapture(foe); await wait(650); }
    }
    if (plan.target && plan.target.alive) {
      await executeStrike(foe, plan.target);
    }
    foe.acted = true;
    if (checkBattleEnd(ui.state)) { await endBattle(); return; }
    await wait(160);
  }

  ui.state.turn += 1;
  const heroEvents = beginPhase(ui.state, 'player');
  computeIntents(ui.state); refreshThreat();
  showBanner('PLAYER PHASE', `Turn ${ui.state.turn} — command your heroes!`, '#7db4ff', 1.3);
  announce(`Turn ${ui.state.turn}. Your move.`);
  await wait(700);
  await playPhaseEvents(heroEvents);
  if (checkBattleEnd(ui.state)) { await endBattle(); return; }
  const first = livingUnits(ui.state, 'player').find((u) => !u.acted);
  if (first) selectUnit(first, { silent: true });
  ui.busy = false;
}

function startBattle() {
  ui.state = createBattle(ui.menu.map, ui.menu.difficulty, ui.menu.squad);
  ui.screen = 'battle';
  ui.busy = false;
  clearSelection();
  startMusic('battle');
  sfx.confirm();
  showBanner('PLAYER PHASE', ui.state.map.objective, '#7db4ff', 1.6);
  announce(`Battle started on ${ui.state.map.name}. ${ui.state.map.objective}`);
  computeIntents(ui.state); refreshThreat();
  const first = livingUnits(ui.state, 'player')[0];
  if (first) selectUnit(first, { silent: true });
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------
function abilityUsable(unit) {
  if (unit.cooldown > 0) return false;
  const foes = livingUnits(ui.state, 'enemy');
  switch (unit.ability) {
    case 'guard':
    case 'rally': return true;
    case 'pierce':
    case 'flank': return targetsFrom(ui.state, unit).length > 0;
    case 'cleave': return foes.some((f) => manhattan(unit.x, unit.y, f.x, f.y) === 1);
    case 'fireball': return foes.some((f) => manhattan(unit.x, unit.y, f.x, f.y) <= 3);
    case 'heal': return livingUnits(ui.state, 'player')
      .some((a) => (a.hp < a.maxHp || (a.status && a.status.burning > 0)) && manhattan(unit.x, unit.y, a.x, a.y) <= 3);
    default: return false;
  }
}

function openActionMenu(unit) {
  ui.mode = 'action';
  ui.actionMenu = true;
  ui.moveTiles = null;
  ui.attackTiles = null;
  ui.pathPreview = null;
  ui.canAttack = targetsFrom(ui.state, unit).length > 0;
  ui.canAbility = abilityUsable(unit);
  ui.targetable = new Set(targetsFrom(ui.state, unit).map((u) => u.id));
}

async function moveSelectedTo(node) {
  const unit = ui.selected;
  ui.busy = true;
  ui.preMove = { x: unit.x, y: unit.y };
  const path = pathTo(node);
  ui.moveTiles = null;
  ui.attackTiles = null;
  ui.pathPreview = null;
  await animateMove(unit, path);
  unit.moved = true;
  for (const ev of endMove(ui.state, unit)) {
    if (ev.kind === 'banner-capture') { announceBannerCapture(unit); await wait(650); }
  }
  refreshThreat();
  ui.busy = false;
  openActionMenu(unit);
}

function openPreview(attacker, defender, opts = {}, abilityName = null) {
  ui.preview = {
    attacker, defender,
    pv: previewCombat(ui.state, attacker, defender, opts),
    opts, abilityName,
  };
  ui.actionMenu = false;
  sfx.select();
}

function beginTargeting(kind) {
  const unit = ui.selected;
  ui.actionMenu = false;
  ui.mode = 'target';
  ui.pendingAbility = kind; // 'attack' | 'pierce' | 'flank' | 'fireball' | 'heal'
  if (kind === 'heal') {
    ui.targetable = new Set(livingUnits(ui.state, 'player')
      .filter((a) => (a.hp < a.maxHp || (a.status && a.status.burning > 0)) && manhattan(unit.x, unit.y, a.x, a.y) <= 3)
      .map((u) => u.id));
    ui.attackTiles = new Set(attackTiles(ui.state, { ...unit, rangeMin: 0, rangeMax: 3 }).map((t) => key(t.x, t.y)));
  } else if (kind === 'fireball') {
    ui.targetable = new Set(livingUnits(ui.state, 'enemy')
      .filter((f) => manhattan(unit.x, unit.y, f.x, f.y) <= 3)
      .map((u) => u.id));
    ui.attackTiles = new Set(attackTiles(ui.state, { ...unit, rangeMin: 1, rangeMax: 2 }).map((t) => key(t.x, t.y)));
  } else {
    ui.targetable = new Set(targetsFrom(ui.state, unit).map((u) => u.id));
    ui.attackTiles = new Set(attackTiles(ui.state, unit).map((t) => key(t.x, t.y)));
  }
  ui.moveTiles = null;
  announce(kind === 'heal' ? 'Choose an ally to mend.' : 'Choose a target. The preview shows damage, hit, crit and counter.');
}

async function confirmPreview() {
  const pv = ui.preview;
  if (!pv || ui.busy) return;
  const unit = pv.attacker;
  ui.preview = null;
  ui.busy = true;
  sfx.confirm();
  if (pv.heal) {
    await executeHeal(unit, pv.defender);
    unit.cooldown = ABILITIES.heal.cooldown;
  } else if (pv.fireballTile) {
    await executeFireball(unit, pv.fireballTile.x, pv.fireballTile.y);
    unit.cooldown = ABILITIES.fireball.cooldown;
  } else {
    await executeStrike(unit, pv.defender, pv.opts || {});
    if (pv.abilityKey) unit.cooldown = ABILITIES[pv.abilityKey].cooldown;
  }
  ui.busy = false;
  await finishUnit(unit);
}

async function useInstantAbility(unit) {
  ui.busy = true;
  ui.actionMenu = false;
  if (unit.ability === 'guard') {
    unit.guarding = true;
    unit.cooldown = ABILITIES.guard.cooldown;
    sfx.confirm();
    burst(unit, '#7db4ff', 18);
    addFloater(unit, 'SHIELDWALL!', '#7db4ff', 25);
    pushLog(ui.state, `${unit.name} raises the Shieldwall. Adjacent allies are guarded.`);
    await wait(650);
  } else if (unit.ability === 'rally') {
    unit.cooldown = ABILITIES.rally.cooldown;
    sfx.heal();
    burst(unit, '#ffd76a', 22);
    addFloater(unit, 'BANNER RALLY!', '#ffd76a', 27);
    const allies = livingUnits(ui.state, 'player')
      .filter((a) => manhattan(unit.x, unit.y, a.x, a.y) <= 1);
    for (const ally of allies) {
      ally.hp = Math.min(ally.maxHp, ally.hp + 6);
      applyStatus(ally, 'inspired', 2);
      burst(ally, '#ffd76a', 10);
    }
    pushLog(ui.state, `${unit.name} raises the banner — ${allies.length} allies mend 6 and fight Inspired!`);
    await wait(650);
  } else if (unit.ability === 'cleave') {
    const victims = livingUnits(ui.state, 'enemy')
      .filter((f) => manhattan(unit.x, unit.y, f.x, f.y) === 1);
    unit.cooldown = ABILITIES.cleave.cooldown;
    addFloater(unit, 'WHIRLWIND!', '#ffb35c', 27);
    for (const victim of victims) {
      await executeStrike(unit, victim, { noCounter: true, bonusDmg: -2 });
      if (checkBattleEnd(ui.state)) break;
    }
  }
  ui.busy = false;
  await finishUnit(unit);
}

async function handleTileClick(gx, gy) {
  if (ui.screen !== 'battle' || ui.busy || ui.state.phase !== 'player') return;
  if (ui.preview) return;
  const clicked = unitAt(ui.state, gx, gy);

  if (ui.mode === 'target') {
    const unit = ui.selected;
    const kind = ui.pendingAbility;
    if (kind === 'fireball') {
      const inRange = manhattan(unit.x, unit.y, gx, gy) >= 1 && manhattan(unit.x, unit.y, gx, gy) <= 2;
      const victims = livingUnits(ui.state, 'enemy')
        .filter((f) => blastTiles(gx, gy).some((t) => t.x === f.x && t.y === f.y));
      if (inRange && victims.length) {
        const defender = victims[0];
        ui.preview = {
          attacker: unit, defender,
          pv: previewCombat(ui.state, unit, defender, { magic: true, noCounter: true }),
          opts: { magic: true, noCounter: true },
          abilityName: `EMBERFALL — ${victims.length} FOE${victims.length > 1 ? 'S' : ''} IN THE BLAST`,
          fireballTile: { x: gx, y: gy },
          abilityKey: 'fireball',
        };
        ui.targetable = null;
        ui.attackTiles = null;
        sfx.select();
      }
      return;
    }
    if (!clicked || !ui.targetable || !ui.targetable.has(clicked.id)) return;
    if (kind === 'heal') {
      ui.preview = {
        attacker: unit, defender: clicked, heal: true,
        healAmount: Math.min(14, clicked.maxHp - clicked.hp),
      };
      ui.targetable = null;
      ui.attackTiles = null;
      sfx.select();
    } else if (kind === 'pierce') {
      openPreview(unit, clicked, { pierce: true, bonusDmg: 3 }, 'PIERCING SHOT');
      ui.preview.abilityKey = 'pierce';
      ui.targetable = null; ui.attackTiles = null;
    } else if (kind === 'flank') {
      const allyBeside = livingUnits(ui.state, 'player')
        .some((a) => a.id !== unit.id && manhattan(a.x, a.y, clicked.x, clicked.y) === 1);
      openPreview(unit, clicked,
        { bonusDmg: 4, guaranteedCrit: allyBeside, markOnHit: true },
        allyBeside ? 'FLANK STRIKE — GUARANTEED CRIT!' : 'FLANK STRIKE');
      ui.preview.abilityKey = 'flank';
      ui.targetable = null; ui.attackTiles = null;
    } else {
      openPreview(unit, clicked);
      ui.targetable = null; ui.attackTiles = null;
    }
    return;
  }

  if (ui.mode === 'action') return; // the menu (or Esc to undo the move) decides

  // mode 'move' / 'select'
  if (clicked && clicked.side === 'player' && !clicked.acted) {
    if (ui.selected === clicked) openActionMenu(clicked);
    else selectUnit(clicked);
    return;
  }
  if (ui.selected && clicked && clicked.side === 'enemy' &&
      ui.targetable && ui.targetable.has(clicked.id)) {
    openPreview(ui.selected, clicked);
    ui.moveTiles = null; ui.attackTiles = null; ui.targetable = null;
    return;
  }
  if (ui.selected && ui.moveTiles) {
    const node = ui.moveTiles.get(key(gx, gy));
    if (node && (gx !== ui.selected.x || gy !== ui.selected.y)) {
      await moveSelectedTo(node);
      return;
    }
    if (node) { openActionMenu(ui.selected); return; }
  }
}

function undoMove() {
  const unit = ui.selected;
  if (!unit || !ui.preMove || ui.busy) return;
  unit.x = ui.preMove.x;
  unit.y = ui.preMove.y;
  unit.moved = false;
  ui.preMove = null;
  ui.actionMenu = false;
  selectUnit(unit, { silent: true });
  sfx.cancel();
}

async function handleButton(id) {
  if (id.startsWith('map-')) { const m = Number(id.slice(4)); if (m > ui.unlocked) { sfx.deny && sfx.deny(); announce('Locked — win the previous battle to unlock.'); return; } ui.menu.map = m; refreshTitlePreview(); sfx.select(); return; }
  if (id.startsWith('difficulty-')) { ui.menu.difficulty = Number(id.slice(11)); refreshTitlePreview(); sfx.select(); return; }
  if (id.startsWith('squad-')) { ui.menu.squad = Number(id.slice(6)); refreshTitlePreview(); sfx.select(); return; }
  switch (id) {
    case 'start-battle': startBattle(); break;
    case 'play-again': startBattle(); break;
    case 'back-title':
    case 'quit-title':
      ui.screen = 'title';
      ui.busy = false;
      setMusicMode('title');
      refreshTitlePreview();
      break;
    case 'mute':
      ui.muted = !isMuted();
      setMuted(ui.muted);
      if (ui.muted) stopMusic();
      else startMusic(ui.screen === 'battle' ? 'battle' : 'title');
      break;
    case 'threat':
      ui.showThreat = !ui.showThreat;
      if (ui.showThreat) refreshThreat();
      sfx.select();
      announce(ui.showThreat
        ? 'Danger overlay on: orange tiles are where the enemy can strike next phase. Deep red means three or more foes.'
        : 'Danger overlay off.');
      break;
    case 'end-turn':
      if (ui.state.phase === 'player' && !ui.busy) { ui.busy = true; await runEnemyPhase(); }
      break;
    case 'act-attack': beginTargeting('attack'); break;
    case 'act-ability': {
      const unit = ui.selected;
      if (!unit) break;
      if (['guard', 'cleave', 'rally'].includes(unit.ability)) await useInstantAbility(unit);
      else beginTargeting(unit.ability);
      break;
    }
    case 'act-wait': {
      const unit = ui.selected;
      ui.actionMenu = false;
      sfx.confirm();
      if (unit) await finishUnit(unit);
      break;
    }
    case 'preview-confirm': await confirmPreview(); break;
    case 'preview-cancel':
      ui.preview = null;
      sfx.cancel();
      if (ui.selected) openActionMenu(ui.selected);
      break;
    default: break;
  }
}

// ---------------------------------------------------------------------------
// Input wiring
// ---------------------------------------------------------------------------
function updateHover(x, y) {
  ui.mouse = { x, y };
  if (ui.screen !== 'battle') { ui.hover = null; ui.hoverUnit = null; return; }
  const { gx, gy } = screenToTile(x, y);
  if (gx >= 0 && gy >= 0 && gx < BOARD.cols && gy < BOARD.rows) {
    ui.hover = { gx, gy };
    ui.hoverUnit = unitAt(ui.state, gx, gy);
    // Honest telegraphs: the hovered foe's real intent, and who exactly
    // threatens the hovered tile while the danger overlay is up.
    ui.intentText = ui.hoverUnit && ui.hoverUnit.side === 'enemy'
      ? enemyIntent(ui.state, ui.hoverUnit)
      : null;
    ui.hoverThreatText = ui.showThreat ? threatAt(ui.threat, gx, gy) : null;
    if (ui.mode === 'move' && ui.moveTiles && ui.selected) {
      const node = ui.moveTiles.get(key(gx, gy));
      ui.pathPreview = node ? pathTo(node) : null;
    } else ui.pathPreview = null;
  } else {
    ui.hover = null;
    ui.hoverUnit = null;
    ui.pathPreview = null;
  }
}

const inputHandlers = {
  onMove: updateHover,
  onClick(x, y, buttonIndex) {
    updateHover(x, y);
    if (buttonIndex === 2) { // right-click: back out one step
      if (ui.preview) handleButton('preview-cancel');
      else if (ui.mode === 'target' && ui.selected) openActionMenu(ui.selected);
      else if (ui.mode === 'action') undoMove();
      return;
    }
    const hit = [...ui.buttons].reverse()
      .find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (ui.showHelp) { ui.showHelp = false; return; }
    if (hit) { handleButton(hit.id); return; }
    if (ui.screen === 'battle') {
      const { gx, gy } = screenToTile(x, y);
      if (gx >= 0 && gy >= 0 && gx < BOARD.cols && gy < BOARD.rows) {
        ui.cursor = { gx, gy };
        handleTileClick(gx, gy);
      }
    }
  },
  onKey(k) {
    if (k === 'm' || k === 'M') { handleButton('mute'); return; }
    if (ui.screen === 'title') {
      if (k === 'Enter' || k === ' ') startBattle();
      return;
    }
    if (ui.screen === 'end') {
      if (k === 'Enter' || k === ' ') startBattle();
      return;
    }
    if (ui.busy) return;
    const cur = ui.cursor;
    if (k === 'ArrowLeft' || k === 'a') cur.gx = Math.max(0, cur.gx - 1);
    else if (k === 'ArrowRight' || k === 'd') cur.gx = Math.min(BOARD.cols - 1, cur.gx + 1);
    else if (k === 'ArrowUp' || k === 'w') cur.gy = Math.max(0, cur.gy - 1);
    else if (k === 'ArrowDown' || k === 's') cur.gy = Math.min(BOARD.rows - 1, cur.gy + 1);
    else if (k === 'Enter' || k === ' ') {
      if (ui.preview) confirmPreview();
      else handleTileClick(cur.gx, cur.gy);
    } else if (k === 'Escape') {
      if (ui.preview) handleButton('preview-cancel');
      else if (ui.mode === 'target' && ui.selected) openActionMenu(ui.selected);
      else if (ui.mode === 'action') undoMove();
    } else if (k === 'Tab') {
      const ready = livingUnits(ui.state, 'player').filter((u) => !u.acted);
      if (ready.length) {
        const idx = ready.indexOf(ui.selected);
        selectUnit(ready[(idx + 1) % ready.length]);
      }
    } else if (k === 'e' || k === 'E') {
      handleButton('end-turn');
    } else if (k === 't' || k === 'T') {
      handleButton('threat');
    } else if (k === 'h' || k === 'H') {
      ui.showHelp = !ui.showHelp;
      sfx.select();
    } else if (k === 'm' || k === 'M') {
      ui.settings = toggleSetting(ui.settings, 'music');
      if (ui.settings.music) startMusic(ui.screen === 'battle' ? 'battle' : 'title');
      else stopMusic();
      announce(settingsSummary(ui.settings));
    } else if (k === 'n' || k === 'N') {
      ui.settings = toggleSetting(ui.settings, 'effects');
      setMuted(!ui.settings.effects);
      announce(settingsSummary(ui.settings));
    } else if (k === 'r' || k === 'R') {
      ui.settings = toggleSetting(ui.settings, 'reducedMotion');
      announce(settingsSummary(ui.settings));
    } else if (k === 'l' || k === 'L') {
      downloadBattleLog(ui.state);
      announce('Battle log saved as ember-banner-battle-log.txt');
    }
    ui.hover = { gx: cur.gx, gy: cur.gy };
    ui.hoverUnit = unitAt(ui.state, cur.gx, cur.gy);
  },
};
createInput(canvas, inputHandlers);
// A pad speaks the keyboard's language: same keys, same guards.
createGamepad((k) => {
  if (k === '__gamepad_connected__') {
    announce('Gamepad connected. D-pad moves the cursor, A confirms, Y toggles danger.');
    return;
  }
  inputHandlers.onKey(k);
});

// ---------------------------------------------------------------------------
// Screenshot staging (?shot=hero|title|preview|victory) — real battle states,
// posed mid-fight so the frame shows what a real turn looks like.
// ---------------------------------------------------------------------------
function place(unit, x, y, hp) {
  unit.x = x; unit.y = y;
  if (hp !== undefined) unit.hp = hp;
  unit.facing = unit.side === 'player' ? 1 : -1;
}

function stageShot(name) {
  refreshTitlePreview();
  if (name === 'title') { ui.screen = 'title'; return; }
  ui.state = createBattle(0, 1, 0);
  ui.screen = 'battle';
  const heroes = livingUnits(ui.state, 'player');
  const foes = livingUnits(ui.state, 'enemy');
  const [kael, mira, sylas, liora, bram, nyx] = heroes;
  ui.state.turn = 3;
  ui.state.log = [
    'Turn 3 at Ember Ford. The bridge is ours — for now.',
    'Mira looses an arrow — Brigand Marksman takes 7.',
    'Ser Kael holds the bridge. Shieldwall raised!',
    'Emberfall leaves the Ogre Brute burning!',
    'Nyx marks the Ash Raider — every hit lands harder.',
  ];

  if (name === 'victory') {
    place(kael, 7, 4, 26); place(mira, 5, 4, 24); place(sylas, 4, 3, 18);
    place(liora, 6, 4, 26); place(bram, 8, 5, 30); place(nyx, 8, 3, 21);
    for (const foe of foes) { foe.alive = false; foe.hp = 0; foe.fade = 0; }
    Object.assign(ui.state.stats, { kills: 8, damageDealt: 164, crits: 4, unitsLost: 0 });
    ui.state.phase = 'over';
    ui.state.winner = 'player';
    ui.screen = 'end';
    clearSelection();
    return;
  }

  // Mid-battle at the ford: heroes across the bridge, enemy force in frame.
  place(kael, 6, 4, 29);            // on the bridge
  place(mira, 4, 4, 24);
  place(sylas, 3, 3, 22);
  place(liora, 2, 5, 26);
  place(bram, 3, 5, 33);
  place(nyx, 4, 5, 25);
  const byCls = (cls, n = 0) => foes.filter((f) => f.cls === cls)[n];
  place(byCls('raider', 0), 7, 4, 19);
  place(byCls('marksman', 0), 9, 2, 22);
  place(byCls('raider', 1), 7, 6, 28);
  place(byCls('cultist'), 10, 6, 21);
  place(byCls('brute'), 8, 4, 38);
  place(byCls('marksman', 1), 11, 2, 15);
  place(byCls('raider', 2), 9, 7, 28);
  place(byCls('warlord'), 10, 5, 44);
  kael.guarding = true;
  // The new systems, visible in frame: a burning brute, a marked
  // raider, an inspired knight. Danger overlay stays OFF by default
  // (owner fix) — it only shows when the player toggles it on.
  applyStatus(byCls('brute'), 'burning', 2);
  // The hook in frame: the brute already died once and rose burning.
  const wraithBrute = byCls('brute');
  wraithBrute.wraith = 2; wraithBrute.wraithUsed = true; wraithBrute.hp = 18;
  pushLog(ui.state, 'Ogre Brute rises as an EMBER WRAITH — 3 turns, then ash!');
  applyStatus(byCls('raider', 0), 'marked', 2);
  applyStatus(kael, 'inspired', 2);
  ui.showThreat = false;
  refreshThreat();

  if (name === 'preview') {
    selectUnit(kael, { silent: true });
    openPreview(kael, byCls('raider', 0));
    ui.moveTiles = null; ui.attackTiles = null; ui.targetable = null;
    ui.hover = { gx: 7, gy: 4 };
    ui.hoverUnit = byCls('raider', 0);
  } else { // hero
    selectUnit(mira, { silent: true });
    ui.attackTiles = null; // hero frame: move range only, tiles stay calm
    ui.hover = { gx: 4, gy: 4 };
    ui.hoverUnit = mira;
    const node = ui.moveTiles.get(key(6, 4)) || ui.moveTiles.get(key(5, 4));
    ui.pathPreview = node ? pathTo(node) : null;
  }
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let shotFrames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  ui.time += ui.settings.reducedMotion ? dt * 0.25 : dt;
  if (ui.banner) {
    ui.banner.t += dt;
    if (ui.banner.t >= ui.banner.dur) ui.banner = null;
  }
  ui.floaters = ui.floaters.filter((f) => (f.t += dt) < f.life);
  ui.particles = ui.particles.filter((p) => (p.t += dt) < p.life);
  ui.projectiles = ui.projectiles.filter((p) => (p.t += dt) < p.dur);
  ui.shake = Math.max(0, ui.shake - dt * 2.2);
  if (ui.state) {
    for (const unit of ui.state.units) {
      unit.flash = Math.max(0, unit.flash - dt * 2.4);
      // Springs: squash and recoil decay with a slight overshoot feel
      // via fast exponential settle; the body never snaps rigidly.
      if (ui.movingUnitId !== unit.id && ui.attackingUnitId !== unit.id) {
        unit.squash = (unit.squash || 0) * springDecay(0.0001, dt);
        if (Math.abs(unit.squash) < 0.004) unit.squash = 0;
      }
      unit.recoilX = (unit.recoilX || 0) * springDecay(0.00005, dt);
      unit.recoilY = (unit.recoilY || 0) * springDecay(0.00005, dt);
      if (!unit.alive && unit.fade > 0) unit.fade = Math.max(0, unit.fade - dt * 0.55);
    }
  }
  const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
  ctx.setTransform(scale, 0, 0, scale,
    (canvas.width - VIEW.width * scale) / 2, (canvas.height - VIEW.height * scale) / 2);
  ctx.fillStyle = '#171221';
  ctx.fillRect(-canvas.width / 2, -canvas.height / 2, canvas.width * 2, canvas.height * 2);
  drawGame(ctx, ui);
  if (params.get('shot')) {
    shotFrames += 1;
    if (shotFrames >= 4) window.__shotReady = true;
  }
}

refreshTitlePreview();
const shot = params.get('shot');
if (shot) stageShot(shot);
announce('Ember Banner. Choose your battle and press Start Battle.');
requestAnimationFrame(frame);

// Debug / verification hooks (also handy for curious players in the console).
window.__game = {
  ui,
  startBattle,
  selectUnit,
  handleTileClick,
  handleButton,
  endTurn: () => handleButton('end-turn'),
  confirmPreview,
  getState: () => ui.state,
};
