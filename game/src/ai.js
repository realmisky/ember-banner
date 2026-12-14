// Ember Banner — enemy AI. Each foe scores every tile it can reach against
// every hero it could strike from there (expected damage, kills, terrain it
// would stand on, counterattack risk) and takes the best line; if nobody is
// in reach it advances on the nearest hero, preferring cover on the way.
import { moveRange, pathTo, previewCombat, manhattan, key } from './rules.js';
import { terrainAt, livingUnits } from './state.js';

function scoreAttack(state, foe, hero, fromX, fromY) {
  const savedX = foe.x, savedY = foe.y;
  foe.x = fromX; foe.y = fromY;
  const pv = previewCombat(state, foe, hero);
  foe.x = savedX; foe.y = savedY;
  let score = (pv.dmg * pv.hit) / 100;
  if (pv.lethal) score += 40;                       // finish a hero: huge
  score += (1 - hero.hp / hero.maxHp) * 8;          // focus the wounded
  if (hero.cls === 'cleric' || hero.cls === 'mage') score += 5; // hunt the back line
  if (pv.counter) score -= (pv.counter.dmg * pv.counter.hit) / 160; // respect counters
  const terr = terrainAt(state, fromX, fromY);
  if (terr) score += terr.cover / 10 + terr.def;    // end the move somewhere safe
  return score;
}

export function planEnemyMove(state, foe) {
  const heroes = livingUnits(state, 'player');
  if (!heroes.length) return { path: [], target: null };
  const range = moveRange(state, foe);

  let best = null;
  for (const node of range.values()) {
    for (const hero of heroes) {
      const d = manhattan(node.x, node.y, hero.x, hero.y);
      if (d < foe.rangeMin || d > foe.rangeMax) continue;
      const score = scoreAttack(state, foe, hero, node.x, node.y) - node.cost * 0.15;
      if (!best || score > best.score) best = { score, node, target: hero };
    }
  }
  if (best) return { path: pathTo(best.node), target: best.target };

  // Nobody in reach: advance toward the nearest hero, ending in cover if possible.
  let bestAdvance = null;
  for (const node of range.values()) {
    const nearest = Math.min(...heroes.map((h) => manhattan(node.x, node.y, h.x, h.y)));
    const terr = terrainAt(state, node.x, node.y);
    const score = -nearest * 3 + (terr ? terr.cover / 8 + terr.def : 0) - node.cost * 0.1;
    if (!bestAdvance || score > bestAdvance.score) bestAdvance = { score, node };
  }
  if (!bestAdvance || (bestAdvance.node.x === foe.x && bestAdvance.node.y === foe.y)) {
    return { path: [], target: null };
  }
  return { path: pathTo(bestAdvance.node), target: null };
}

export { key };
