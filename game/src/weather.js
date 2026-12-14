// Ember Banner — battlefield weather.
//
// Each map fights under its own sky, and the sky is a rule, not a
// backdrop. Ember Ford is clear. Thornwood Pass rains: arrows fly
// badly through it, and flames gutter — a burning unit takes less
// damage because the rain is doing the cleric's work for free.
// Ashen Keep Yard breathes ashfall: embers hang in the air, fire
// bites harder, and nobody's cloak stays clean.
//
// Weather is fixed per map on purpose. Random weather would make the
// damage preview a liar between turns; fixed weather is a terrain
// feature the player plans around, like the river and the hills.
// Every effect is named in the preview or the log, never silent.
export const WEATHERS = [
  {
    id: 'clear',
    name: 'Clear skies',
    blurb: 'Nothing between the banner and the sun.',
    rangedHit: 0,
    burningDamage: 3,
    fireBonus: 0,
  },
  {
    id: 'rain',
    name: 'Thornwood rain',
    blurb: 'Arrows sag, flames gutter. Ranged shots suffer; burning hurts less.',
    rangedHit: -10,
    burningDamage: 1,
    fireBonus: -2,
  },
  {
    id: 'ashfall',
    name: 'Ashfall',
    blurb: 'Embers hang in the air. Fire bites harder here.',
    rangedHit: 0,
    burningDamage: 4,
    fireBonus: 2,
  },
  {
    id: 'cinderwind',
    name: 'Cinder wind',
    blurb: 'Hot wind off the causeway. Flames roar; arrows ride the gusts.',
    rangedHit: 5,
    burningDamage: 5,
    fireBonus: 2,
  },
];

export function weatherForMap(mapIndex) {
  return WEATHERS[mapIndex] ?? WEATHERS[0];
}

// The preview line for a strike under this sky, or null when the
// weather does not touch the shot. Ranged means the attacker can
// strike from beyond arm's reach; melee ignores rain entirely,
// because a sword does not care about the weather.
export function weatherModifier(weather, attacker, distance) {
  if (!weather || weather.rangedHit === 0) return null;
  const ranged = (attacker.range || 1) > 1 && distance > 1;
  if (!ranged) return null;
  return {
    label: `${weather.name} ${weather.rangedHit > 0 ? '+' : ''}${weather.rangedHit} Hit`,
    hit: weather.rangedHit,
    dmg: 0,
  };
}

// Emberfall under this sky: rain smothers, ashfall feeds. Returns
// the damage adjustment and the words the log should use, so the
// number and its explanation can never disagree.
export function fireWeather(weather) {
  if (!weather || weather.fireBonus === 0) return { dmg: 0, note: null };
  return {
    dmg: weather.fireBonus,
    note: weather.fireBonus > 0
      ? `Ashfall feeds the flames (+${weather.fireBonus})`
      : `Rain smothers the flames (${weather.fireBonus})`,
  };
}
