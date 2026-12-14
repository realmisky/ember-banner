// Ember Banner — enemy commander.
//
// The old brain scored each foe in isolation, which produced the classic
// tactics-game failure: three raiders politely spreading their damage over
// three different heroes and killing nobody. This commander thinks like a
// pack instead. Every foe evaluates the same shared picture:
//
//   * Focus fire. A hero another foe can also reach this phase is worth
//     more, because damage that lands together is what actually drops
//     somebody. The wounded and the fragile back line are hunted first.
//   * Survival. A foe that would die to the counter, or that ends its move
//     inside three heroes' threat, needs a kill to justify the trade.
//     Badly hurt foes fall back toward cover and their own line instead
//     of feeding the player free corpses.
//   * Terrain. Cover, high ground and ruins are priced into every tile a
//     foe might end on, and open road tiles are treated as exposure.
//   * The boss. The Ash Warlord enrages below half health: he stops
//     respecting counters, hunts the weakest hero on the field, and
//     prefers tiles adjacent to multiple heroes so his presence alone
//     bends the player's formation.
//
// planEnemyMove keeps its old contract — { path, target } — so the turn
// sequencer in main.js does not care that the brain got smarter. A second
// export, enemyIntent, lets the HUD telegraph what a foe is likely to do
// when the player hovers it: honest information, computed by the same
// planner that will actually move it.
import { moveRange, pathTo, previewCombat, manhattan } from './rules.js';
import { terrainAt, livingUnits } from './state.js';

// How much a hero is worth hunting, before any damage numbers. Squishy
// support classes swing fights from safety, so they carry a bounty; a
// knight in full plate is the last thing a sensible raider chews on.
const CLASS_BOUNTY = {
  cleric: 14,
  mage: 12,
  archer: 9,
  rogue: 7,
  berserker: 4,
  warden: 11,
  knight: 0,
};

// Cheap threat estimate: range ring around the hero widened by movement.
// It overestimates on cluttered maps, which errs on the side of foes not
// suiciding into a firing line they misjudged.
function heroThreatens(hero, x, y) {
  return manhattan(hero.x, hero.y, x, y) <= hero.mov + hero.rangeMax;
}

function exposureAt(heroes, x, y) {
  let count = 0;
  for (const hero of heroes) {
    if (heroThreatens(hero, x, y)) count += 1;
  }
  return count;
}

// Value of standing on a tile when the music stops: cover that blunts
// incoming arrows, defence from ruins, elevation for the next swing.
// Roads and bridges are honest ground but offer nothing, and a foe that
// ends its turn in the open should know it is paying for the view.
function groundValue(state, x, y) {
  const terr = terrainAt(state, x, y);
  if (!terr) return -6;
  let value = terr.cover / 9 + terr.def * 1.6 + terr.elev * 2.2;
  if (terr.name === 'Old Road' || terr.name === 'Stone Bridge') value -= 1.5;
  return value;
}

// Can any other living foe also hit this hero this phase? That is the
// difference between "damage" and "a kill the player has to answer".
function packCanReach(state, foe, hero) {
  for (const ally of livingUnits(state, 'enemy')) {
    if (ally.id === foe.id || ally.acted) continue;
    for (const node of moveRange(state, ally).values()) {
      const d = manhattan(node.x, node.y, hero.x, hero.y);
      if (d >= ally.rangeMin && d <= ally.rangeMax) return true;
    }
  }
  return false;
}

function isEnraged(foe) {
  return foe.cls === 'warlord' && foe.hp <= foe.maxHp / 2;
}

function scoreStrike(state, foe, hero, fromX, fromY, heroes) {
  const keepX = foe.x;
  const keepY = foe.y;
  foe.x = fromX;
  foe.y = fromY;
  const pv = previewCombat(state, foe, hero);
  foe.x = keepX;
  foe.y = keepY;

  let score = ((pv.dmg * pv.hit) / 100) * 2.1;
  // Kills are the currency. A lethal line outranks everything except a
  // lethal line on a more valuable hero.
  if (pv.lethal) score += 55 + (CLASS_BOUNTY[hero.cls] || 0);
  // Wraith arithmetic: a wraith hero burns out on its own clock, so
  // non-lethal swings at it are wasted — unless it is about to expire
  // anyway. A wraith foe, meanwhile, has nothing left to lose.
  if (hero.wraith > 0 && !pv.lethal) score -= 18;
  if (foe.wraith > 0) score += 14;
  // Finishing the wounded beats scratching the healthy.
  score += (1 - hero.hp / hero.maxHp) * 16;
  score += CLASS_BOUNTY[hero.cls] || 0;
  // Coordinated damage: if a packmate can follow up, this hit is worth
  // more than its face value.
  if (!pv.lethal && packCanReach(state, foe, hero)) score += 11;
  // A hero carrying the rogue's mark is a called target for everyone.
  if (hero.status && hero.status.marked > 0) score += 9;
  // Burning heroes are already on a clock; do not waste the swing
  // unless it ends them now.
  if (!pv.lethal && hero.status && hero.status.burning > 0) score -= 4;

  // Counterattack risk, priced against the foe's remaining health. An
  // enraged warlord simply does not care.
  if (pv.counter && !isEnraged(foe) && !(foe.wraith > 0)) {
    score -= ((pv.counter.dmg * pv.counter.hit) / 100) * 1.15;
    if (pv.counter.lethal && !pv.lethal) score -= 34;
  }

  // Where the foe ends up matters as much as what it hits.
  score += groundValue(state, fromX, fromY);
  if (!isEnraged(foe)) {
    score -= Math.max(0, exposureAt(heroes, fromX, fromY) - 1) * 5.5;
  }
  // Standing beside several heroes is a threat in itself for the boss:
  // it pins the formation even before he swings.
  if (foe.cls === 'warlord') {
    const adjacent = heroes.filter(
      (h) => manhattan(fromX, fromY, h.x, h.y) === 1,
    ).length;
    score += adjacent * 6;
  }
  return score;
}

// A foe under a third of its health with no kill available should not
// charge. It falls back toward its own side's centre of mass, ending in
// cover, so the player must spend movement to finish it.
function planRetreat(state, foe, heroes) {
  const allies = livingUnits(state, 'enemy').filter((u) => u.id !== foe.id);
  const anchorX = allies.length
    ? allies.reduce((sum, u) => sum + u.x, 0) / allies.length
    : foe.x;
  const anchorY = allies.length
    ? allies.reduce((sum, u) => sum + u.y, 0) / allies.length
    : foe.y;
  let best = null;
  for (const node of moveRange(state, foe).values()) {
    const nearestHero = Math.min(
      ...heroes.map((h) => manhattan(node.x, node.y, h.x, h.y)),
    );
    const toAnchor = Math.abs(node.x - anchorX) + Math.abs(node.y - anchorY);
    const score = nearestHero * 4 - toAnchor * 2.4
      + groundValue(state, node.x, node.y) * 1.8
      - exposureAt(heroes, node.x, node.y) * 7
      - node.cost * 0.2;
    if (!best || score > best.score) best = { score, node };
  }
  if (!best || (best.node.x === foe.x && best.node.y === foe.y)) {
    return { path: [], target: null };
  }
  return { path: pathTo(best.node), target: null };
}

export function planEnemyMove(state, foe) {
  const heroes = livingUnits(state, 'player');
  if (!heroes.length) return { path: [], target: null };
  const range = moveRange(state, foe);
  const hurt = foe.hp <= foe.maxHp / 3 && !isEnraged(foe);

  let best = null;
  for (const node of range.values()) {
    for (const hero of heroes) {
      const d = manhattan(node.x, node.y, hero.x, hero.y);
      if (d < foe.rangeMin || d > foe.rangeMax) continue;
      const score = scoreStrike(state, foe, hero, node.x, node.y, heroes)
        - node.cost * 0.35;
      if (!best || score > best.score) best = { score, node, target: hero };
    }
  }

  // A hurt foe only stays for a kill or a genuinely favourable trade;
  // otherwise it gives ground and makes the player come to it.
  if (best && hurt && best.score < 46) return planRetreat(state, foe, heroes);
  if (best) return { path: pathTo(best.node), target: best.target };
  if (hurt) return planRetreat(state, foe, heroes);

  // Nobody in reach: advance as a pack. Close on the most valuable
  // hero, keep spacing from packmates so Emberfall cannot eat the
  // whole line, and end on defensible ground.
  let bestAdvance = null;
  for (const node of range.values()) {
    let nearestWeighted = Infinity;
    for (const hero of heroes) {
      const weighted = manhattan(node.x, node.y, hero.x, hero.y)
        - (CLASS_BOUNTY[hero.cls] || 0) / 14;
      if (weighted < nearestWeighted) nearestWeighted = weighted;
    }
    let clumped = 0;
    for (const ally of livingUnits(state, 'enemy')) {
      if (ally.id !== foe.id && manhattan(node.x, node.y, ally.x, ally.y) <= 1) {
        clumped += 1;
      }
    }
    const score = -nearestWeighted * 4.2
      + groundValue(state, node.x, node.y) * 1.5
      - clumped * 3.2
      - exposureAt(heroes, node.x, node.y) * 2.4
      - node.cost * 0.25;
    if (!bestAdvance || score > bestAdvance.score) {
      bestAdvance = { score, node };
    }
  }
  if (!bestAdvance
    || (bestAdvance.node.x === foe.x && bestAdvance.node.y === foe.y)) {
    return { path: [], target: null };
  }
  return { path: pathTo(bestAdvance.node), target: null };
}

// Honest telegraph for the HUD: what this foe intends, in one short
// line. Runs the real planner, so the hint can never lie about the
// move — only about dice the player has not seen yet.
export function enemyIntent(state, foe) {
  if (!foe.alive || foe.acted) return 'Spent — no action left.';
  if (isEnraged(foe)) return 'ENRAGED — hunting the weakest hero.';
  const plan = planEnemyMove(state, foe);
  if (plan.target) {
    const dest = plan.path.length ? plan.path[plan.path.length - 1] : foe;
    const keepX = foe.x;
    const keepY = foe.y;
    foe.x = dest.x;
    foe.y = dest.y;
    const pv = previewCombat(state, foe, plan.target);
    foe.x = keepX;
    foe.y = keepY;
    return pv.lethal
      ? `Will strike ${plan.target.name} — LETHAL (${pv.dmg} dmg, ${pv.hit}% hit).`
      : `Will strike ${plan.target.name} (${pv.dmg} dmg, ${pv.hit}% hit).`;
  }
  if (foe.hp <= foe.maxHp / 3) return 'Wounded — falling back to cover.';
  return plan.path.length ? 'Advancing on your line.' : 'Holding position.';
}
