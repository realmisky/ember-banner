// Ember Banner — battle state: builds a live battle from data.js and tracks
// whose phase it is, who has acted, and the running score of the fight.
import { CLASSES, DIFFICULTIES, MAPS, SQUADS, TERRAIN } from './data.js';
import { BOARD } from './config.js';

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
    cooldown: 0,
    guarding: false,
    moved: false,
    acted: false,
    alive: true,
    facing: side === 'player' ? 1 : -1,
    // Render-only animation offsets, in pixels from the unit's tile centre.
    ox: 0, oy: 0, flash: 0, lunge: 0, fade: 1,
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
    brute: 'Ogre Brute', warlord: 'Ash Warlord', rogue: 'Ash Cutthroat',
  };
  for (const [cls, x, y, name] of foeList) {
    units.push(makeUnit(name || foeNames[cls] || CLASSES[cls].title, cls, 'enemy', x, y, diff));
  }

  return {
    mapIndex, difficultyIndex, squadIndex,
    map,
    rows: map.rows,
    units,
    turn: 1,
    phase: 'player', // 'player' | 'enemy' | 'over'
    winner: null,
    log: [`${map.name} — ${map.objective}`],
    stats: { damageDealt: 0, damageTaken: 0, kills: 0, unitsLost: 0, crits: 0, misses: 0 },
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

/** Start a fresh phase for `side`: refresh actions, tick cooldowns and guards. */
export function beginPhase(state, side) {
  state.phase = side;
  for (const u of state.units) {
    if (u.side !== side) continue;
    u.moved = false;
    u.acted = false;
    u.guarding = false;
    if (u.cooldown > 0) u.cooldown -= 1;
  }
  if (side === 'player') state.turn += 0; // turn increments when the enemy phase ends
}

export function checkBattleEnd(state) {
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
