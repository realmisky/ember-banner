// Ember Banner — battle state: builds a live battle from data.js and tracks
// whose phase it is, who has acted, and the running score of the fight.
import { CLASSES, DIFFICULTIES, MAPS, SQUADS, TERRAIN } from './data.js';
import { BOARD } from './config.js';
import { weatherForMap } from './weather.js';

let nextId = 1;

function makeUnit(name, clsKey, side, x, y, diff) {
  const c = CLASSES[clsKey];
  const foeBoost = side === 'enemy' && diff ? diff : { foeHp: 0, foeAtk: 0 };
  const maxHp = Math.max(8, c.hp + foeBoost.foeHp);
  return {
    id: nextId++,
    name,
    cls: clsKey,
    side, // 'player' | 'enemy'
    x, y,
    hp: maxHp,
    maxHp,
    atk: c.atk + foeBoost.foeAtk,
    def: c.def,
    mov: c.mov,
    rangeMin: c.range[0],
    rangeMax: c.range[1],
    spd: c.spd,
    crit: c.crit,
    ability: c.ability,
    wtype: c.wtype || 'sword', // weapon-triangle type (data.js / rules.js)
    cooldown: 0,
    guarding: false,
    // Lingering effects, counted in the owner's phases remaining.
    // burning: Emberfall leaves 3 damage ticking at phase start.
    // marked:  the rogue's called target, +2 damage from every hit.
    // inspired: Mending Light's blessing, +2 ATK and +10 Hit.
    status: { burning: 0, marked: 0, inspired: 0 },
    moved: false,
    acted: false,
    alive: true,
    // Ember Wraith hook: the fallen rise once, burning, for 3 phases.
    wraith: 0, wraithUsed: false, fell: false,
    facing: side === 'player' ? 1 : -1, // render flip (scalar, kept for render.js)
    faceDir: side === 'player' ? { x: 1, y: 0 } : { x: -1, y: 0 }, // v6 facing rules
    // Render-only animation offsets, in pixels from the unit's tile centre.
    ox: 0, oy: 0, flash: 0, lunge: 0, lungeX: 0, lungeY: 0, recoilX: 0, recoilY: 0, squash: 0, lean: 0, fade: 1,
    seedPhase: (nextId * 1.37) % (Math.PI * 2),
  };
}

export function createBattle(mapIndex = 0, difficultyIndex = 1, squadIndex = 0) {
  const map = MAPS[mapIndex];
  const diff = DIFFICULTIES[difficultyIndex];
  const squad = SQUADS[squadIndex];
  const units = [];

  squad.units.forEach(([name, cls], i) => {
    const [x, y] = map.playerSpawns[i];
    units.push(makeUnit(name, cls, 'player', x, y, null));
  });

  const foeList = [...map.enemies];
  if (diff.extra > 0 && map.extraEnemy) foeList.push(map.extraEnemy);
  const foeNames = {
    raider: 'Ash Raider', marksman: 'Brigand Marksman', cultist: 'Hex Cultist',
    brute: 'Ogre Brute', warlord: 'Ash Warlord', rogue: 'Ash Cutthroat', pyreknight: 'Pyre Knight',
  };
  for (const [cls, x, y, name] of foeList) {
    units.push(makeUnit(name || foeNames[cls] || CLASSES[cls].title, cls, 'enemy', x, y, diff));
  }

  return {
    mapIndex, difficultyIndex, squadIndex,
    wraithsRisen: 0,
    map,
    rows: map.rows,
    units,
    turn: 1,
    phase: 'player', // 'player' | 'enemy' | 'over'
    winner: null,
    weather: weatherForMap(mapIndex),
    log: [`${map.name} — ${map.objective}`, 'The fallen rise as Ember Wraiths for 3 turns. Kill them twice.', weatherForMap(mapIndex).blurb],
    stats: { damageDealt: 0, damageTaken: 0, kills: 0, unitsLost: 0, crits: 0, misses: 0 },
    // v6: banner points (cloned from map), ember meter, hold-all clock,
    // and committed enemy telegraphs (filled by ai.computeIntents).
    bannerPoints: (map.bannerPoints || []).map(([x, y]) => ({ x, y, owner: null })),
    emberMeter: { player: 0, enemy: 0 },
    bannerHold: { player: 0, enemy: 0 },
    intents: [], intentsTurn: 0,
    mvp: null,
  };
}

export function terrainAt(state, x, y) {
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return TERRAIN[state.rows[y][x]];
}

export function terrainCharAt(state, x, y) {
  if (x < 0 || y < 0 || x >= BOARD.cols || y >= BOARD.rows) return null;
  return state.rows[y][x];
}

export function unitAt(state, x, y) {
  return state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

export function unitById(state, id) {
  return state.units.find((u) => u.id === id) || null;
}

export function livingUnits(state, side) {
  return state.units.filter((u) => u.alive && (!side || u.side === side));
}

/** Turn-order bar order: fastest first, heroes before foes on a tie. */
export function turnOrder(state) {
  return livingUnits(state).sort((a, b) =>
    b.spd - a.spd || (a.side === b.side ? a.id - b.id : a.side === 'player' ? -1 : 1));
}

/**
 * Start a fresh phase for `side`: refresh actions, tick cooldowns and
 * guards, and resolve lingering effects. Returns a list of events the
 * sequencer can log and float — burning damage can kill, and a kill
 * that happens silently off-screen reads as a bug, so every tick is
 * reported with the unit it touched.
 */
export function beginPhase(state, side) {
  state.phase = side;
  const events = [];
  for (const u of state.units) {
    if (u.side !== side || !u.alive) continue;
    u.moved = false;
    u.acted = false;
    u.guarding = false;
    if (u.wraith > 0 && u.wraithFresh) {
      u.wraithFresh = false; // first phase back: full 3 on the clock
    } else if (u.wraith > 0) {
      u.wraith -= 1;
      if (u.wraith === 0) {
        u.alive = false; u.hp = 0; u.fade = 0;
        events.push({ kind: 'wraith-out', unit: u, dmg: 0, killed: true });
        continue;
      }
    }
    if (u.cooldown > 0) u.cooldown -= 1;
    if (!u.status) u.status = { burning: 0, marked: 0, inspired: 0 };
    if (u.status.burning > 0) {
      u.status.burning -= 1;
      const burnDmg = state.weather ? state.weather.burningDamage : 3;
      u.hp = Math.max(0, u.hp - burnDmg);
      const killed = u.hp <= 0;
      if (killed) { u.alive = false; u.fell = true; }
      events.push({ kind: 'burning', unit: u, dmg: burnDmg, killed });
    }
    if (u.status.marked > 0) u.status.marked -= 1;
    if (u.status.inspired > 0) u.status.inspired -= 1;
  }
  // v6 banner points: whoever ended their move standing on a point owns
  // it (scan runs at every phase start, so a capture registers the moment
  // the capturer's turn ends); the side now starting collects meter/heal
  // and advances its hold-all clock.
  events.push(...captureBannerPoints(state));
  events.push(...tickBannerPoints(state, side));
  return events;
}

/** Point at (x,y), or null. */
export function bannerPointAt(state, x, y) {
  return (state.bannerPoints || []).find((pt) => pt.x === x && pt.y === y) || null;
}

/**
 * Capture scan: a living unit standing on a point claims it for its side.
 * main/render may also call endMove(state, unit) the moment a move ends
 * for an immediate claim; the beginPhase scan is the safety net.
 * Returns banner events {kind:'banner-capture', unit, point, side}.
 */
export function captureBannerPoints(state, onlyUnit = null) {
  const events = [];
  for (const pt of state.bannerPoints || []) {
    const holder = unitAt(state, pt.x, pt.y);
    if (!holder || (onlyUnit && holder.id !== onlyUnit.id)) continue;
    if (pt.owner !== holder.side) {
      pt.owner = holder.side;
      pushLog(state, `${holder.name} captures a banner point for the ${holder.side === 'player' ? 'Ember Banner' : 'Ashen Court'}!`);
      events.push({ kind: 'banner-capture', unit: holder, point: pt, side: holder.side, dmg: 0, killed: false });
    }
  }
  return events;
}

/** Call when a unit ends its move: immediate banner capture. */
export function endMove(state, unit) {
  return captureBannerPoints(state, unit);
}

/**
 * Start-of-turn banner income for `side`: +1 ember meter per held point,
 * heal 3 to a holder standing on its own point, and the hold-all clock —
 * owning every point at the start of 2 of your turns wins the battle.
 */
export function tickBannerPoints(state, side) {
  const events = [];
  const points = state.bannerPoints || [];
  if (!points.length) return events;
  if (!state.emberMeter) state.emberMeter = { player: 0, enemy: 0 };
  if (!state.bannerHold) state.bannerHold = { player: 0, enemy: 0 };
  for (const pt of points) {
    if (pt.owner !== side) continue;
    state.emberMeter[side] += 1;
    const holder = unitAt(state, pt.x, pt.y);
    if (holder && holder.side === side && holder.hp > 0) {
      const healed = Math.min(3, holder.maxHp - holder.hp);
      if (healed > 0) {
        holder.hp += healed;
        events.push({ kind: 'banner-heal', unit: holder, point: pt, side, dmg: -healed, healed, killed: false });
      }
    }
  }
  if (points.every((pt) => pt.owner === side)) {
    state.bannerHold[side] += 1;
    pushLog(state, `${side === 'player' ? 'Ember Banner' : 'Ashen Court'} holds every banner point (${state.bannerHold[side]}/2)!`);
    events.push({ kind: 'banner-hold', unit: unitAt(state, points[0].x, points[0].y), point: points[0], side, hold: state.bannerHold[side], dmg: 0, killed: false });
    if (state.bannerHold[side] >= 2 && !state.winner) {
      state.winner = side;
      state.phase = 'over';
      pushLog(state, 'Every banner point held — the field is won without a rout!');
    }
  } else {
    state.bannerHold[side] = 0;
  }
  return events;
}

/** Snapshot for HUD/render: owners, meter, hold clocks. */
export function bannerStatus(state) {
  return {
    points: (state.bannerPoints || []).map((pt) => ({ ...pt })),
    emberMeter: { ...(state.emberMeter || { player: 0, enemy: 0 }) },
    bannerHold: { ...(state.bannerHold || { player: 0, enemy: 0 }) },
  };
}

/** Apply (or refresh) a lingering effect. Durations never stack. */
export function applyStatus(unit, kind, phases = 2) {
  if (!unit.status) unit.status = { burning: 0, marked: 0, inspired: 0 };
  unit.status[kind] = Math.max(unit.status[kind], phases);
}

/** Short human labels for every effect currently on a unit. */
export function statusLabels(unit) {
  if (!unit.status) return [];
  const labels = [];
  if (unit.status.burning > 0) labels.push(`Burning ${unit.status.burning}`);
  if (unit.status.marked > 0) labels.push(`Marked ${unit.status.marked}`);
  if (unit.status.inspired > 0) labels.push(`Inspired ${unit.status.inspired}`);
  if (unit.guarding) labels.push('Shieldwall');
  if (unit.wraith > 0) labels.push(`EMBER WRAITH ${unit.wraith}`);
  return labels;
}

/**
 * THE HOOK: every fallen fighter rises once as an Ember Wraith —
 * same side, same tile, 40% HP, +2 ATK, +1 MOV, burning for exactly
 * 3 of its own phases, then it burns out for good. Both armies obey
 * it, so a kill is never the end of a unit, only a countdown.
 * Called from checkBattleEnd so every death path (strike, counter,
 * blast, burning) rises through one door.
 */
export function riseWraiths(state) {
  const risen = [];
  for (const u of state.units) {
    if (u.alive || !u.fell || u.wraithUsed) continue;
    u.wraithUsed = true;
    u.fell = false;
    u.wraith = 3;
    u.wraithFresh = true;
    u.alive = true;
    u.hp = Math.max(6, Math.ceil(u.maxHp * 0.4));
    u.atk += 2;
    u.mov += 1;
    u.status = { burning: 0, marked: 0, inspired: 0 };
    u.guarding = false;
    u.moved = true;
    u.acted = true;
    u.fade = 1;
    u.flash = 1;
    state.wraithsRisen = (state.wraithsRisen || 0) + 1;
    pushLog(state, `${u.name} rises as an EMBER WRAITH — 3 turns, then ash!`);
    risen.push(u);
  }
  return risen;
}

export function checkBattleEnd(state) {
  riseWraiths(state);
  if (state.winner) { state.phase = 'over'; return true; } // banner hold-all win
  const heroes = livingUnits(state, 'player').length;
  const foes = livingUnits(state, 'enemy').length;
  if (foes === 0) { state.phase = 'over'; state.winner = 'player'; return true; }
  if (heroes === 0) { state.phase = 'over'; state.winner = 'enemy'; return true; }
  return false;
}

export function pushLog(state, line) {
  state.log.push(line);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}
