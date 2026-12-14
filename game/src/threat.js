// Ember Banner — threat map: the honest danger overlay.
//
// Every serious tactics game eventually teaches the same lesson: a hero
// died because the player could not see that three enemies could reach
// that tile. This module computes exactly that picture and nothing
// else. For every living foe it unions the tiles that foe could attack
// after moving (real Dijkstra range from rules.js, not a Manhattan
// guess), then counts overlaps. A tile threatened by one foe is a risk;
// a tile threatened by three is a coffin, and the overlay says so with
// deepening colour instead of a paragraph.
//
// The map is recomputed when the board changes — unit moved, unit died,
// phase flipped — never per frame. computeThreat returns a Map from
// "x,y" to { count, foes: [names] } so the HUD can also answer "who
// exactly is threatening this tile?" on hover, with names, which turns
// a red smear into a decision the player can argue with.
import { moveRange, attackTiles, key } from './rules.js';
import { livingUnits } from './state.js';
import { computeIntents } from './ai.js';

// v6 exact telegraphs live in ai.js (the planner commits them); re-exported
// here because threat.js is the overlay module render/main already import.
export { computeIntents };
export { intentFor } from './ai.js';

/** Committed intents striking tile (x,y): [{unitId,tx,ty,dmg,kind,...}] */
export function intentsAt(state, x, y) {
  return (state.intents || []).filter((i) => i.kind === 'attack' && i.tx === x && i.ty === y);
}

// Tiles one foe could strike after its best move. Its current tile is
// part of its move range at cost 0, so standing still and swinging is
// included without special-casing.
export function foeThreatTiles(state, foe) {
  const tiles = new Set();
  for (const node of moveRange(state, foe).values()) {
    for (const tile of attackTiles(state, foe, node.x, node.y)) {
      tiles.add(key(tile.x, tile.y));
    }
  }
  return tiles;
}

// Whole-board threat picture for one side's enemies. `side` is the side
// being threatened: computeThreat(state, 'player') answers "where can
// the enemy hurt my heroes next phase?"
export function computeThreat(state, side = 'player') {
  // v6: commit exact telegraphs once at player-turn start. computeThreat
  // is main's refresh hook at every phase flip; the turn guard keeps the
  // commitment fixed while the player moves (pushing a foe shifts its
  // intent tile in rules.resolvePush instead of replanning it away).
  if (side === 'player' && state.phase === 'player' && state.intentsTurn !== state.turn) {
    computeIntents(state);
  }
  const attackers = livingUnits(state, side === 'player' ? 'enemy' : 'player')
    .filter((u) => !u.acted);
  const threat = new Map();
  for (const foe of attackers) {
    for (const k of foeThreatTiles(state, foe)) {
      const entry = threat.get(k);
      if (entry) {
        entry.count += 1;
        entry.foes.push(foe.name);
      } else {
        threat.set(k, { count: 1, foes: [foe.name] });
      }
    }
  }
  return threat;
}

// One-line explanation for a hovered tile, or null when the tile is
// safe. Naming the foes matters: "threatened by the Ogre Brute" and
// "threatened by two marksmen" demand different answers.
export function threatAt(threat, x, y) {
  if (!threat) return null;
  const entry = threat.get(key(x, y));
  if (!entry) return null;
  const names = entry.foes.length <= 2
    ? entry.foes.join(' and ')
    : `${entry.foes.slice(0, 2).join(', ')} and ${entry.foes.length - 2} more`;
  return entry.count >= 3
    ? `DEATH TILE — ${names} can all strike here.`
    : `Threatened by ${names}.`;
}

// Colour ramp for the overlay. Alpha grows with overlap count so the
// eye finds the coffin tiles first; the cap keeps unit art readable
// underneath, because an overlay that hides the board has failed at
// its only job.
export function threatFill(count) {
  if (count >= 3) return 'rgba(255, 38, 38, 0.42)';
  if (count === 2) return 'rgba(255, 84, 48, 0.30)';
  return 'rgba(255, 140, 60, 0.17)';
}

// Would ending a move on this tile probably get the unit killed?
// Used by the move preview to warn before the player commits, pricing
// each threatening foe's expected damage against remaining health.
// Rough on purpose — it is a warning light, not a prophecy.
export function lethalThreat(state, unit, x, y) {
  const threat = computeThreat(state, unit.side);
  const entry = threat.get(key(x, y));
  if (!entry) return false;
  let expected = 0;
  for (const foe of livingUnits(state, unit.side === 'player' ? 'enemy' : 'player')) {
    if (!entry.foes.includes(foe.name)) continue;
    expected += Math.max(1, foe.atk - unit.def) * 0.85;
  }
  return expected >= unit.hp;
}
