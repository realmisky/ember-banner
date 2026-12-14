// Ember Banner — the rules: movement ranges over terrain, attack ranges,
// combat previews (damage / hit / crit / counter, with every modifier named),
// and resolving a strike so the UI can explain exactly why a shot missed.
import { BOARD } from './config.js';
import { terrainAt, unitAt, livingUnits } from './state.js';
import { weatherModifier } from './weather.js';

export const key = (x, y) => `${x},${y}`;
export const manhattan = (ax, ay, bx, by) => Math.abs(ax - bx) + Math.abs(ay - by);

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
  if (atkTerr && defTerr && atkTerr.elev > defTerr.elev) {
    hit += 10; dmgBonus += 1;
    reasons.push('High ground: +10 Hit, +1 DMG');
  }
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
  const dmg = Math.max(1, attacker.atk + dmgBonus - effDef);
  hit = Math.max(5, Math.min(100, hit));
  const crit = opts.guaranteedCrit ? 100 : attacker.crit;

  // Counterattack: defender strikes back if it survives and can reach.
  const dist = manhattan(attacker.x, attacker.y, defender.x, defender.y);
  let counter = null;
  if (!opts.noCounter && dist >= defender.rangeMin && dist <= defender.rangeMax) {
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
  };
}

/**
 * Resolve one strike. Returns an event the animator plays and the log reads:
 * { hit, crit, dmg, killed, missReason }
 */
export function resolveStrike(state, attacker, defender, preview, rng) {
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
  const killed = defender.hp <= 0;
  if (killed) { defender.alive = false; defender.fell = true; }
  return { hit: true, crit, dmg, killed, missReason: null };
}

/** Tiles caught by Emberfall centred on (cx,cy): the tile and its neighbours. */
export function blastTiles(cx, cy) {
  return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
    .map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }))
    .filter((t) => t.x >= 0 && t.y >= 0 && t.x < BOARD.cols && t.y < BOARD.rows);
}
