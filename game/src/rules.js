// Ember Banner — the rules: movement ranges over terrain, attack ranges,
// combat previews (damage / hit / crit / counter, with every modifier named),
// and resolving a strike so the UI can explain exactly why a shot missed.
import { BOARD } from './config.js';
import { terrainAt, terrainCharAt, unitAt, livingUnits, captureBannerPoints } from './state.js';
import { CLASSES } from './data.js';
import { weatherModifier } from './weather.js';

export const key = (x, y) => `${x},${y}`;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

// ---------------------------------------------------------------------------
// v6: weapon triangle, facing, push (Into the Breach / Fire Emblem / FFT)
// ---------------------------------------------------------------------------
const BEATS = { spear: 'sword', sword: 'axe', axe: 'spear' };

/** Resolve a unit / class key / wtype string to a weapon type. */
export function wtypeOf(a) {
  if (!a) return null;
  if (typeof a === 'string') return CLASSES[a] ? CLASSES[a].wtype : a;
  return a.wtype || (CLASSES[a.cls] && CLASSES[a.cls].wtype) || null;
}

/**
 * Triangle advantage of a over b: 1 advantaged, 0 neutral, -1 disadvantaged.
 * spear>sword>axe>spear; bow>magic at range (dist>=2), magic>bow point-blank
 * (dist<=1) — the review's "Bow>Magic, weak close". mace/dagger/club neutral.
 * a/b may be units, class keys, or wtype strings.
 */
export function advantage(a, b, dist = 2) {
  const wa = wtypeOf(a); const wb = wtypeOf(b);
  if (!wa || !wb || wa === wb) return 0;
  if (BEATS[wa] === wb) return 1;
  if (BEATS[wb] === wa) return -1;
  if (wa === 'bow' && wb === 'magic') return dist >= 2 ? 1 : -1;
  if (wa === 'magic' && wb === 'bow') return dist <= 1 ? 1 : -1;
  return 0;
}

/** Flat damage bonus for triangle advantage: +3 (spec), else 0. */
export function triangleBonus(a, b, dist = 2) {
  return advantage(a, b, dist) === 1 ? 3 : 0;
}
/** Alias named in the v6 spec; the bonus is flat +3, not a multiplier. */
export const triangleMult = triangleBonus;

/**
 * Set a unit's facing from a direction vector. Keeps the scalar `facing`
 * render flip in sync and stores the 4-way `faceDir` the rules read.
 * main should call this on move steps / attacks (resolveStrike already
 * does it for attacks).
 */
export function setFacing(unit, dx, dy) {
  if (!dx && !dy) return unit.faceDir;
  const dir = Math.abs(dx) >= Math.abs(dy)
    ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
  unit.faceDir = dir;
  if (dir.x) unit.facing = dir.x;
  return dir;
}

/** Call after a move along `path` ([{x,y}...]): face the last step. */
export function noteMoveFacing(unit, path) {
  if (!path || !path.length) return;
  const last = path[path.length - 1];
  const prev = path.length > 1 ? path[path.length - 2] : unit;
  setFacing(unit, last.x - prev.x, last.y - prev.y);
}

function faceDirOf(unit) {
  if (unit.faceDir) return unit.faceDir;
  return { x: unit.facing === -1 ? -1 : 1, y: 0 };
}

/**
 * Attack angle vs defender facing: 'back' (+25% dmg), 'side' (+10%), 'front'.
 * Uses the dominant axis from defender to attacker.
 */
export function facingAngle(attacker, defender) {
  const dx = attacker.x - defender.x; const dy = attacker.y - defender.y;
  if (!dx && !dy) return 'front';
  const dir = Math.abs(dx) >= Math.abs(dy)
    ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
  const f = faceDirOf(defender);
  const dot = dir.x * f.x + dir.y * f.y;
  return dot === -1 ? 'back' : dot === 0 ? 'side' : 'front';
}
export const FACING_BONUS = { back: 0.25, side: 0.10, front: 0 };

// Pushers: shield bash / club / banner spear, plus Emberfall (fireball).
export const PUSH_CLASSES = new Set(['knight', 'brute', 'warden']);
export function canPush(attacker, opts = {}) {
  return !!(opts.push || opts.fireball || opts.magic || PUSH_CLASSES.has(attacker.cls));
}

/** Pure: where a push from attacker would try to put target. */
export function pushDestination(state, attacker, target) {
  let dx = target.x - attacker.x; let dy = target.y - attacker.y;
  if (!dx && !dy) { const f = faceDirOf(attacker); dx = f.x; dy = f.y; }
  const dir = Math.abs(dx) >= Math.abs(dy)
    ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
  return { x: target.x + dir.x, y: target.y + dir.y, dx: dir.x, dy: dir.y };
}

function applyPushDamage(unit, dmg) {
  unit.hp = Math.max(0, unit.hp - dmg);
  const killed = unit.hp <= 0;
  if (killed) { unit.alive = false; unit.fell = true; }
  return killed;
}

/**
 * Push target 1 tile directly away from attacker (target must have
 * survived the strike; resolveStrike calls this automatically for
 * knight/brute/warden/fireball hits). Collision with a unit, wall/OOB:
 * +4 dmg and target stays (the unit collided with also takes 4, ItB-style).
 * Pushed toward river: drown, 10 dmg, stays on the bank.
 * A moved foe's committed intent target tile shifts with it (telegraph
 * rewritten); a killed foe's intent is dropped.
 * Returns {pushed, moved, kind:'push'|'collision'|'drown'|'none', dmg,
 *          from, to, collisionUnit, collisionDmg, killed, bannerEvents}
 */
export function resolvePush(state, attacker, target, opts = {}) {
  const from = { x: target.x, y: target.y };
  const none = { pushed: false, moved: false, kind: 'none', dmg: 0, from, to: from,
    collisionUnit: null, collisionDmg: 0, killed: false, bannerEvents: [] };
  if (!target.alive || (!opts.force && !canPush(attacker, opts))) return none;
  const dest = pushDestination(state, attacker, target);
  const to = { x: dest.x, y: dest.y };
  const terr = terrainAt(state, dest.x, dest.y);
  const occupant = terr ? unitAt(state, dest.x, dest.y) : null;

  if (terr && terrainCharAt(state, dest.x, dest.y) === 'W') {
    const killed = applyPushDamage(target, 10);
    if (killed) dropIntent(state, target);
    return { ...none, pushed: true, kind: 'drown', dmg: 10, to, killed };
  }
  if (!terr || !terr.passable || occupant) {
    const killed = applyPushDamage(target, 4);
    let collisionDmg = 0;
    if (occupant) { collisionDmg = 4; applyPushDamage(occupant, 4); }
    if (killed) dropIntent(state, target);
    return { ...none, pushed: true, kind: 'collision', dmg: 4, to,
      collisionUnit: occupant, collisionDmg, killed };
  }
  target.x = dest.x; target.y = dest.y;
  // Telegraph rewrite: the foe's committed attack tile shifts with its body.
  const intent = (state.intents || []).find((i) => i.unitId === target.id);
  if (intent) { intent.tx += dest.dx; intent.ty += dest.dy; intent.shifted = true; }
  const bannerEvents = captureBannerPoints(state, target);
  return { ...none, pushed: true, moved: true, kind: 'push', to, bannerEvents };
}

function dropIntent(state, unit) {
  if (state.intents) state.intents = state.intents.filter((i) => i.unitId !== unit.id);
}

/**
 * Dijkstra movement range. Returns a Map key -> {x, y, cost, prev} for every
 * tile the unit can end on (its own tile included at cost 0). Enemy-occupied
 * tiles block movement entirely; ally tiles can be passed through, not ended on.
 */
/**
 * Zone of control: tiles beside a living enemy are sticky. Slipping
 * past a raider's axe should cost more than strolling through empty
 * grass, or front lines mean nothing and every archer dies turn two.
 * Entering a threatened tile costs +1 movement; the rogue ignores it
 * entirely, which is exactly the kind of unfair the class is for.
 */
export function inZoneOfControl(state, unit, x, y) {
  if (unit.cls === 'rogue') return false;
  return livingUnits(state, unit.side === 'player' ? 'enemy' : 'player')
    .some((foe) => manhattan(foe.x, foe.y, x, y) === 1);
}

export function moveRange(state, unit) {
  const best = new Map();
  const start = { x: unit.x, y: unit.y, cost: 0, prev: null };
  best.set(key(unit.x, unit.y), start);
  const queue = [start];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (best.get(key(cur.x, cur.y)).cost < cur.cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (nx < 0 || ny < 0 || nx >= BOARD.cols || ny >= BOARD.rows) continue;
      const terr = terrainAt(state, nx, ny);
      if (!terr || !terr.passable) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue;
      const sticky = inZoneOfControl(state, unit, nx, ny) ? 1 : 0;
      const cost = cur.cost + terr.cost + sticky;
      if (cost > unit.mov) continue;
      const k = key(nx, ny);
      if (!best.has(k) || cost < best.get(k).cost) {
        const node = { x: nx, y: ny, cost, prev: cur };
        best.set(k, node);
        queue.push(node);
      }
    }
  }
  // Cannot end on an ally's tile.
  for (const [k, node] of [...best]) {
    const occupant = unitAt(state, node.x, node.y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

/** Reconstruct the path (list of {x,y}, start excluded) to a moveRange node. */
export function pathTo(node) {
  const path = [];
  let cur = node;
  while (cur && cur.prev) { path.unshift({ x: cur.x, y: cur.y }); cur = cur.prev; }
  return path;
}

/** Every tile a unit standing at (x,y) could attack: the red overlay. */
export function attackTiles(state, unit, x = unit.x, y = unit.y) {
  const tiles = [];
  for (let gy = 0; gy < BOARD.rows; gy++) {
    for (let gx = 0; gx < BOARD.cols; gx++) {
      const d = manhattan(x, y, gx, gy);
      if (d >= unit.rangeMin && d <= unit.rangeMax) tiles.push({ x: gx, y: gy });
    }
  }
  return tiles;
}

/** Enemies `unit` could strike from (x,y) right now. */
export function targetsFrom(state, unit, x = unit.x, y = unit.y) {
  return livingUnits(state, unit.side === 'player' ? 'enemy' : 'player')
    .filter((foe) => {
      const d = manhattan(x, y, foe.x, foe.y);
      return d >= unit.rangeMin && d <= unit.rangeMax;
    });
}

function guardBonus(state, defender) {
  let bonus = defender.guarding ? 4 : 0;
  const shielded = livingUnits(state, defender.side).some((ally) =>
    ally.id !== defender.id && ally.guarding &&
    manhattan(ally.x, ally.y, defender.x, defender.y) === 1);
  if (shielded) bonus += 2;
  return bonus;
}

function isFlanked(state, attacker, defender) {
  return livingUnits(state, attacker.side).some((ally) =>
    ally.id !== attacker.id &&
    manhattan(ally.x, ally.y, defender.x, defender.y) === 1);
}

/**
 * Full combat preview. Every modifier is listed in `reasons` so the preview
 * panel (and a miss) can say exactly what the terrain and positioning did.
 * opts: { pierce, magic, bonusDmg, guaranteedCrit }
 */
export function previewCombat(state, attacker, defender, opts = {}) {
  const reasons = [];
  const defTerr = terrainAt(state, defender.x, defender.y);
  const atkTerr = terrainAt(state, attacker.x, attacker.y);

  let hit = 92;
  const dodge = Math.max(0, defender.spd - 4) * 2;
  if (dodge > 0) { hit -= dodge; reasons.push(`${defender.name} is quick: -${dodge} Hit`); }

  const cover = opts.pierce || opts.magic ? 0 : (defTerr ? defTerr.cover : 0);
  if (cover > 0) { hit -= cover; reasons.push(`${defTerr.name} cover: -${cover} Hit`); }
  if ((opts.pierce || opts.magic) && defTerr && defTerr.cover > 0) {
    reasons.push(opts.pierce ? 'Piercing: cover ignored' : 'Fire: cover ignored');
  }

  let dmgBonus = opts.bonusDmg || 0;
  // Height, universal (FFT): +10 Hit / +1 DMG per elevation level downhill.
  const heightDiff = (atkTerr ? atkTerr.elev : 0) - (defTerr ? defTerr.elev : 0);
  if (heightDiff > 0) {
    hit += 10 * heightDiff; dmgBonus += heightDiff;
    reasons.push(`High ground: +${10 * heightDiff} Hit, +${heightDiff} DMG`);
  }
  // Weapon triangle (FE): advantage +3 DMG and Break (no counter, below).
  const dist0 = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  const tri = advantage(attacker, defender, dist0);
  if (tri === 1) {
    dmgBonus += 3;
    reasons.push(`${wtypeOf(attacker)} beats ${wtypeOf(defender)}: +3 DMG, BREAK (no counter)`);
  } else if (tri === -1) {
    reasons.push(`${wtypeOf(defender)} beats ${wtypeOf(attacker)}: counter +3 DMG`);
  }
  const push = canPush(attacker, opts) && !opts.noPush;
  if (push) reasons.push('Push: shoves the target 1 tile (collision +4, river drowns 10)');
  const flanked = isFlanked(state, attacker, defender);
  if (flanked) { hit += 10; dmgBonus += 2; reasons.push('Flanked: +10 Hit, +2 DMG'); }

  // Lingering effects, named like every other modifier so the preview
  // panel never hides why the numbers moved. Marked is the rogue's
  // called target; Inspired is the cleric's blessing on the attacker.
  if (defender.status && defender.status.marked > 0) {
    dmgBonus += 2;
    reasons.push(`Marked target: +2 DMG`);
  }
  if (attacker.status && attacker.status.inspired > 0) {
    hit += 10;
    dmgBonus += 2;
    reasons.push('Inspired: +10 Hit, +2 DMG');
  }
  if (defender.status && defender.status.burning > 0) {
    const burn = state.weather ? state.weather.burningDamage : 3;
    reasons.push(`Burning: ${burn} dmg at phase start`);
  }
  // The sky is a rule too: rain sags arrows, named like the rest.
  const sky = weatherModifier(
    state.weather, attacker,
    Math.abs(attacker.x - defender.x) + Math.abs(attacker.y - defender.y),
  );
  if (sky) {
    hit += sky.hit;
    reasons.push(sky.label);
  }

  const guard = guardBonus(state, defender);
  if (guard > 0) reasons.push(`Shieldwall: +${guard} DEF`);

  const effDef = defender.def + (defTerr ? defTerr.def : 0) + guard;
  // Facing (FFT): back attack +25% DMG, side +10%, applied after DEF.
  const angle = facingAngle(attacker, defender);
  let dmg = Math.max(1, attacker.atk + dmgBonus - effDef);
  if (FACING_BONUS[angle] > 0) {
    const boosted = Math.max(dmg + 1, Math.floor(dmg * (1 + FACING_BONUS[angle])));
    reasons.push(angle === 'back' ? `Back attack: +25% DMG (${dmg}->${boosted})`
      : `Side attack: +10% DMG (${dmg}->${boosted})`);
    dmg = boosted;
  }
  hit = Math.max(5, Math.min(100, hit));
  const crit = opts.guaranteedCrit ? 100 : attacker.crit;

  // Counterattack: defender strikes back if it survives and can reach.
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  let counter = null;
  // Break: triangle advantage denies the counter entirely. A push that
  // shoves the defender out of its own range does the same.
  const isBreak = tri === 1;
  let pushedOutOfRange = false;
  if (push && !isBreak) {
    const dest = pushDestination(state, attacker, defender);
    const destTerr = terrainAt(state, dest.x, dest.y);
    const willMove = destTerr && destTerr.passable && !unitAt(state, dest.x, dest.y);
    if (willMove) {
      const dAfter = manhattan(attacker.x, attacker.y, dest.x, dest.y);
      pushedOutOfRange = dAfter < defender.rangeMin || dAfter > defender.rangeMax;
      if (pushedOutOfRange) reasons.push('Pushed out of counter range');
    }
  }
  if (!opts.noCounter && !isBreak && !pushedOutOfRange
      && dist >= defender.rangeMin && dist <= defender.rangeMax) {
    const atkGuard = guardBonus(state, attacker);
    const counterDef = attacker.def + (atkTerr ? atkTerr.def : 0) + atkGuard;
    let counterHit = 92 - Math.max(0, attacker.spd - 4) * 2;
    if (!(opts.pierce || opts.magic) && atkTerr) counterHit -= atkTerr.cover;
    // The defender swings back with its own blessing, and a marked
    // attacker takes the same called-target penalty it dealt out.
    let counterBonus = 0;
    if (defender.status && defender.status.inspired > 0) {
      counterHit += 10;
      counterBonus += 2;
    }
    if (attacker.status && attacker.status.marked > 0) counterBonus += 2;
    counterBonus += triangleBonus(defender, attacker, dist); // defender advantage
    if (heightDiff < 0) { counterHit += 10 * -heightDiff; counterBonus += -heightDiff; }
    const counterDmg = Math.max(1, defender.atk + counterBonus - counterDef);
    counter = {
      dmg: counterDmg,
      hit: Math.max(5, Math.min(100, counterHit)),
      crit: defender.crit,
      lethal: counterDmg >= attacker.hp,
    };
  }

  return {
    dmg, hit, crit, reasons, flanked,
    lethal: dmg >= defender.hp,
    counter,
    // v6 fields for render/main/AI:
    triangle: tri, break: isBreak, push, facingAngle: angle, heightDiff,
  };
}

/**
 * Resolve one strike. Returns an event the animator plays and the log reads:
 * { hit, crit, dmg, killed, missReason }
 */
export function resolveStrike(state, attacker, defender, preview, rng) {
  setFacing(attacker, defender.x - attacker.x, defender.y - attacker.y);
  const roll = rng() * 100;
  if (roll >= preview.hit) {
    // Name the biggest reason the shot went wide.
    let missReason = `${defender.name} dodged!`;
    const coverReason = preview.reasons.find((r) => r.includes('cover:'));
    if (coverReason) missReason = `MISS — ${coverReason.split(':')[0]}!`;
    else if (preview.reasons.some((r) => r.includes('is quick'))) missReason = `MISS — ${defender.name} slipped aside!`;
    return { hit: false, crit: false, dmg: 0, killed: false, missReason };
  }
  const crit = rng() * 100 < preview.crit;
  const dmg = crit ? Math.ceil(preview.dmg * 1.6) : preview.dmg;
  defender.hp = Math.max(0, defender.hp - dmg);
  let killed = defender.hp <= 0;
  if (killed) { defender.alive = false; defender.fell = true; }
  // v6 push: a surviving target of a knight/brute/warden/fireball hit is
  // shoved 1 tile (collision/drown damage inside resolvePush). Attached
  // as result.push so main can animate/float it; killed reflects push too.
  let pushResult = null;
  if (!killed && preview.push) {
    pushResult = resolvePush(state, attacker, defender, { force: true });
    if (pushResult.killed) killed = true;
  }
  return { hit: true, crit, dmg, killed, missReason: null, push: pushResult };
}

/** Tiles caught by Emberfall centred on (cx,cy): the tile and its neighbours. */
export function blastTiles(cx, cy) {
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }))
    .filter((t) => t.x >= 0 && t.y >= 0 && t.x < BOARD.cols && t.y < BOARD.rows);
}
