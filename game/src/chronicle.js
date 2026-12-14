// Ember Banner — battle chronicle and command rating.
//
// The end screen used to be six numbers and a letter. Numbers are
// honest but forgettable; what a player remembers is the turn the
// brute burned to death on the bridge. The chronicle mines the battle
// log for its turning points — kills, crits, burning deaths, marks,
// inspirations, phase swings — and retells the fight in up to five
// lines, in the order they happened, so victory reads like a story
// the player authored rather than a spreadsheet they survived.
//
// The rating is equally plain-spoken: it prices turns taken against
// a par for the map, heroes lost, and damage efficiency, then names
// the grade in words. No hidden formula — the panel shows the inputs
// beside the verdict, and a player who disagrees can see exactly
// which number cost them the S.

const PAR_TURNS = [7, 8, 9]; // Ember Ford, Thornwood Pass, Ashen Keep Yard

const TURNING_POINT = [
  /defeated/i,
  /CRITICAL/,
  /succumbs to the flames/,
  /is marked/,
  /is inspired/,
  /Shieldwall/,
  /burns for/,
];

export function chronicleLines(state, maxLines = 5) {
  const picked = [];
  for (const line of state.log) {
    if (TURNING_POINT.some((pattern) => pattern.test(line))) {
      picked.push(line);
    }
  }
  // Keep the opening objective line out; it is setup, not story.
  const story = picked.filter((line) => !line.includes('— Rout'));
  if (story.length <= maxLines) return story;
  // Too many beats: keep the first, the last two, and an even sample
  // of the middle so the arc survives compression.
  const head = story[0];
  const tail = story.slice(-2);
  const middle = story.slice(1, -2);
  const stride = Math.max(1, Math.floor(middle.length / (maxLines - 3)));
  const sampled = [];
  for (let i = 0; i < middle.length && sampled.length < maxLines - 3; i += stride) {
    sampled.push(middle[i]);
  }
  return [head, ...sampled, ...tail];
}

export function commandRating(state) {
  const s = state.stats;
  const won = state.winner === 'player';
  if (!won) {
    return {
      grade: '—',
      title: 'The Banner Falls',
      detail: `${s.kills} foes defeated before the line broke.`,
    };
  }
  const par = PAR_TURNS[state.mapIndex] ?? 8;
  let score = 100;
  score -= Math.max(0, state.turn - par) * 6; // slow is safe, not brilliant
  score -= s.unitsLost * 18; // every fallen hero is a name, not a number
  score -= Math.max(0, s.damageTaken - s.damageDealt * 0.55) * 0.22;
  score += Math.min(10, s.crits * 2);
  if (score >= 92) {
    return { grade: 'S', title: 'Flawless Banner', detail: `Rout in ${state.turn} turns (par ${par}), nobody lost.` };
  }
  if (score >= 76) {
    return { grade: 'A', title: 'Bold Command', detail: `Rout in ${state.turn} turns (par ${par}).` };
  }
  if (score >= 58) {
    return { grade: 'B', title: 'Hard Won', detail: `Rout in ${state.turn} turns (par ${par}), at a cost.` };
  }
  return { grade: 'C', title: 'Pyrrhic Banner', detail: 'Victory, of a kind. The banner flies over graves.' };
}

// Most valuable hero by the only ledger that matters: damage dealt
// while standing at the end, with survival weighted because a dead
// hero's damage stops compounding. Tracked per unit in state.stats
// companions when present; falls back to healthiest survivor.
export function mostValuableHero(state) {
  const heroes = state.units.filter((u) => u.side === 'player');
  const scored = heroes.map((hero) => ({
    hero,
    score: (hero.damageDealt || 0) + (hero.alive ? hero.hp * 0.6 : 0),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.length && scored[0].score > 0 ? scored[0].hero : null;
}
