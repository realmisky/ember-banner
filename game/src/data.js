// Ember Banner — static game data: terrain, unit classes, abilities, squads and maps.
// Everything the rules and renderer need to know about "what exists" lives here;
// state.js turns it into a live battle and rules.js resolves what happens.

export const TERRAIN = {
  '.': { name: 'Grassland', cost: 1, cover: 0, def: 0, elev: 0, passable: true,
         blurb: 'Open ground. No cover.' },
  '=': { name: 'Old Road', cost: 1, cover: 0, def: 0, elev: 0, passable: true,
         blurb: 'Fast, open, exposed.' },
  F: { name: 'Pine Forest', cost: 2, cover: 20, def: 1, elev: 0, passable: true,
       blurb: 'Cover: attackers -20 Hit. +1 DEF. Costs 2 to enter.' },
  H: { name: 'High Hill', cost: 2, cover: 10, def: 1, elev: 1, passable: true,
       blurb: 'High ground: +10 Hit, +1 DMG attacking downhill. Costs 2.' },
  R: { name: 'Ruined Wall', cost: 1, cover: 15, def: 2, elev: 1, passable: true,
       blurb: 'Broken stone: attackers -15 Hit. +2 DEF.' },
  W: { name: 'River', cost: 99, cover: 0, def: 0, elev: -1, passable: false,
       blurb: 'Deep water. Nobody crosses here.' },
  B: { name: 'Stone Bridge', cost: 1, cover: 0, def: 0, elev: 0, passable: true,
       blurb: 'The only way across. A fine place to hold.' },
};

// Abilities combine on purpose, and three of them leave something behind:
// Emberfall sets victims Burning (3 dmg at their phase start, 2 phases),
// Flank Strike Marks its target (+2 damage from every later hit), and
// Mending Light Inspires the healed hero (+2 ATK, +10 Hit) while dousing
// flames. Guard shields the line, Piercing deletes cover, Cleave breaks a
// surrounded foe. Sequencing abilities before allies swing is the game.
export const ABILITIES = {
  guard:   { name: 'Shieldwall', icon: 'SHD', cooldown: 2,
             blurb: 'Brace: +4 DEF for you, +2 DEF for adjacent allies, until your next turn.' },
  pierce:  { name: 'Piercing Shot', icon: 'PCE', cooldown: 2,
             blurb: 'A shot that ignores all cover. +3 DMG.' },
  fireball:{ name: 'Emberfall', icon: 'FIR', cooldown: 3,
             blurb: 'Fire on a tile and its neighbours. Ignores cover. Survivors Burn: 3 dmg at phase start, 2 phases.' },
  heal:    { name: 'Mending Light', icon: 'HEAL', cooldown: 1,
             blurb: 'Restore 14 HP within 3 tiles, douse Burning, and Inspire: +2 ATK, +10 Hit for 2 phases.' },
  cleave:  { name: 'Whirlwind', icon: 'CLV', cooldown: 2,
             blurb: 'Swing at every adjacent enemy at once.' },
  flank:   { name: 'Flank Strike', icon: 'FLK', cooldown: 2,
             blurb: 'Guaranteed critical if an ally stands beside your target. +4 DMG and Marks it: +2 from every hit.' },
  rally:   { name: 'Banner Rally', icon: 'RLY', cooldown: 3,
             blurb: 'Raise the banner: adjacent allies heal 6 and gain Inspired (+2 ATK, +10 Hit).' },
  none:    { name: '—', icon: '', cooldown: 0, blurb: '' },
};

// cls: hp / atk / def / mov / range[min,max] / spd (dodge + turn order) / crit%
// wtype: weapon-triangle type (rules.js advantage()): spear>sword>axe>spear,
// bow>magic at range, magic>bow point-blank; mace/dagger/club are neutral.
export const CLASSES = {
  knight:    { title: 'Knight', wtype: 'sword',    hp: 34, atk: 11, def: 7, mov: 4, range: [1, 1], spd: 5,  crit: 5,
               ability: 'guard', weapon: 'Oathblade & Tower Shield',
               colors: { main: '#3f6fd8', dark: '#24457f', accent: '#e8b34b', skin: '#f0c297', hair: '#5a3a22' } },
  archer:    { title: 'Archer', wtype: 'bow',    hp: 24, atk: 10, def: 3, mov: 5, range: [2, 3], spd: 9,  crit: 15,
               ability: 'pierce', weapon: 'Yew Longbow',
               colors: { main: '#3e8e4f', dark: '#245c31', accent: '#d9a441', skin: '#e8b088', hair: '#2e4a26' } },
  mage:      { title: 'Ember Mage', wtype: 'magic', hp: 22, atk: 13, def: 2, mov: 4, range: [1, 2], spd: 6, crit: 10,
               ability: 'fireball', weapon: 'Cinder Staff',
               colors: { main: '#7a3fd1', dark: '#4a2385', accent: '#ff7a3c', skin: '#f2c9a4', hair: '#3a2a5e' } },
  cleric:    { title: 'Cleric', wtype: 'mace',    hp: 26, atk: 8,  def: 4, mov: 4, range: [1, 2], spd: 7,  crit: 5,
               ability: 'heal', weapon: 'Dawn Mace',
               colors: { main: '#f2e7c9', dark: '#b89b5e', accent: '#e8b34b', skin: '#f6cf9f', hair: '#e8c85a' } },
  berserker: { title: 'Berserker', wtype: 'axe', hp: 38, atk: 13, def: 3, mov: 5, range: [1, 1], spd: 6,  crit: 15,
               ability: 'cleave', weapon: 'Headsman Axe',
               colors: { main: '#b84a2e', dark: '#7a2d1a', accent: '#3a2a20', skin: '#d99a68', hair: '#c93b2e' } },
  rogue:     { title: 'Rogue', wtype: 'dagger',     hp: 25, atk: 10, def: 3, mov: 6, range: [1, 1], spd: 12, crit: 25,
               ability: 'flank', weapon: 'Twin Fangs',
               colors: { main: '#33414f', dark: '#1c242e', accent: '#52e0c8', skin: '#e8b088', hair: '#22262e' } },
  warden:    { title: 'Banner Warden', wtype: 'spear', hp: 30, atk: 10, def: 5, mov: 5, range: [1, 2], spd: 8, crit: 10,
               ability: 'rally', weapon: 'Ember Spear & War Banner',
               colors: { main: '#1f7a72', dark: '#124f4a', accent: '#e8b34b', skin: '#e8b088', hair: '#2e2118' } },
  // Enemy classes: same silhouettes family, ash-and-rust palette.
  raider:    { title: 'Ash Raider', wtype: 'axe', hp: 28, atk: 10, def: 3, mov: 5, range: [1, 1], spd: 6, crit: 10,
               ability: 'none', weapon: 'Rusty Axe',
               colors: { main: '#8a5a34', dark: '#5a3a20', accent: '#c93b2e', skin: '#c98a5a', hair: '#3a2a1c' } },
  marksman:  { title: 'Brigand Marksman', wtype: 'bow', hp: 22, atk: 10, def: 2, mov: 4, range: [2, 3], spd: 8, crit: 10,
               ability: 'none', weapon: 'Heavy Crossbow',
               colors: { main: '#6e5636', dark: '#46371f', accent: '#a83232', skin: '#d99a68', hair: '#2e2118' } },
  cultist:   { title: 'Hex Cultist', wtype: 'magic', hp: 21, atk: 12, def: 2, mov: 4, range: [1, 2], spd: 6, crit: 10,
               ability: 'none', weapon: 'Hex Rod',
               colors: { main: '#3d2b4f', dark: '#241836', accent: '#7ee08a', skin: '#d8b48f', hair: '#1c1428' } },
  brute:     { title: 'Ogre Brute', wtype: 'club', hp: 46, atk: 14, def: 4, mov: 3, range: [1, 1], spd: 3, crit: 5,
               ability: 'none', weapon: 'Tree-Trunk Club', scale: 1.35,
               colors: { main: '#6e7a4a', dark: '#48522e', accent: '#8a5a34', skin: '#9aa86a', hair: '#3a4028' } },
  warlord:   { title: 'Ash Warlord', wtype: 'sword', hp: 44, atk: 14, def: 7, mov: 4, range: [1, 1], spd: 7, crit: 15,
               ability: 'none', weapon: 'Ashen Greatsword', scale: 1.12,
               colors: { main: '#2e2a38', dark: '#17141f', accent: '#ff4d4d', skin: '#c98a5a', hair: '#17141f' } },
};

export const CLASSES_EXTRA = {
  pyreknight: { title: 'Pyre Knight', wtype: 'sword', hp: 36, atk: 13, def: 6, mov: 4, range: [1, 1], spd: 6, crit: 15,
               ability: 'none', weapon: 'Flaming Greatsword', scale: 1.08,
               colors: { main: '#241c22', dark: '#120d12', accent: '#ff7a3c', skin: '#c98a5a', hair: '#ff7a3c' } },
};
Object.assign(CLASSES, CLASSES_EXTRA);

export const SQUADS = [
  { name: 'Balanced Banner', blurb: 'Sword, bow, fire, light, axe, shadow.',
    units: [['Ser Kael', 'knight'], ['Mira', 'archer'], ['Sylas', 'mage'],
            ['Liora', 'cleric'], ['Bram', 'berserker'], ['Nyx', 'rogue']] },
  { name: 'Iron Vanguard', blurb: 'Two shields up front, steel behind them.',
    units: [['Ser Kael', 'knight'], ['Dame Runa', 'knight'], ['Bram', 'berserker'],
            ['Mira', 'archer'], ['Liora', 'cleric'], ['Nyx', 'rogue']] },
  { name: 'Ember Arcanum', blurb: 'Fire and arrows. Fragile, devastating.',
    units: [['Sylas', 'mage'], ['Vesper', 'mage'], ['Mira', 'archer'],
            ['Fenn', 'archer'], ['Ser Kael', 'knight'], ['Liora', 'cleric']] },
  { name: 'Wraithguard', blurb: 'The banner-warden leads. Death is a delay, not an end.',
    units: [['Odessa', 'warden'], ['Ser Kael', 'knight'], ['Nyx', 'rogue'],
            ['Sylas', 'mage'], ['Mira', 'archer'], ['Liora', 'cleric']] },
];

export const DIFFICULTIES = [
  { name: 'Story',  blurb: 'A gentler enemy. Learn the ropes.', foeHp: -4, foeAtk: -2, extra: 0 },
  { name: 'Normal', blurb: 'The battle as intended.',            foeHp: 0,  foeAtk: 0,  extra: 0 },
  { name: 'Hard',   blurb: 'Meaner foes, and one more of them.', foeHp: 5,  foeAtk: 2,  extra: 1 },
];

// Maps are 12x9 and mirror-symmetric left/right (v4 fairness pass): both
// sides get identical cover, high ground and bridge distance; the enemy's
// edge is numbers (8 vs 6), never terrain. Player deploys left, foe right.
export const MAPS = [
  {
    name: 'Ember Ford',
    blurb: 'A river, one bridge, and Ghor the Ashen waiting beyond it.',
    objective: 'Rout the enemy force — defeat Ghor the Ashen!',
    bannerPoints: [[4, 4], [7, 4]], // mirror-symmetric contested centre (v6)
    rows: [
      '..FF.WW.FF..',
      '.F..HWWH..F.',
      '....FWWF....',
      '..H..WW..H..',
      '.R...BB...R.',
      '....FWWF....',
      '..F..WW..F..',
      '.H..RWWR..H.',
      '..FF.WW.FF..',
    ],
    playerSpawns: [[0, 2], [0, 4], [1, 3], [0, 6], [1, 5], [1, 1]],
    enemies: [
      ['raider', 10, 2], ['marksman', 11, 1], ['raider', 10, 6],
      ['cultist', 11, 7], ['brute', 10, 5], ['marksman', 11, 3],
      ['raider', 9, 7], ['warlord', 11, 4, 'Ghor the Ashen'],
    ],
    extraEnemy: ['cultist', 11, 7],
  },
  {
    name: 'Thornwood Pass',
    blurb: 'Pine forest and broken walls. Cover is everywhere — use it or die in it.',
    objective: 'Rout the enemy force in the pines!',
    bannerPoints: [[4, 3], [7, 3]], // mirror-symmetric contested centre (v6)
    rows: [
      '.FF..FF..FF.',
      'F..R.FF.R..F',
      '..F......F..',
      '.F..RRRR..F.',
      'H...RRRR...H',
      '.F..R..R..F.',
      '..F......F..',
      '.R..F..F..R.',
      '.FF..FF..FF.',
    ],
    playerSpawns: [[0, 2], [0, 4], [1, 3], [0, 6], [1, 5], [1, 1]],
    enemies: [
      ['raider', 10, 1], ['marksman', 11, 2], ['rogue', 10, 4, 'Ash Cutthroat'],
      ['cultist', 11, 6], ['raider', 10, 6], ['marksman', 11, 4],
      ['pyreknight', 10, 3, 'Pyre Knight'], ['warlord', 11, 5, 'Mother Thorn'],
    ],
    extraEnemy: ['raider', 11, 7],
  },
  {
    name: 'Ashen Keep Yard',
    blurb: 'A ruined courtyard, a moat, and a warlord who does not retreat.',
    objective: 'Storm the yard — defeat the Ash Warlord!',
    bannerPoints: [[4, 2], [7, 2]], // mirror-symmetric contested centre (v6)
    rows: [
      '..R..WW..R..',
      '.F...WW...F.',
      '....RBBR....',
      '.H...WW...H.',
      '..F..WW..F..',
      '....RWWR....',
      '.R...WW...R.',
      '..H..WW..H..',
      '....FWWF....',
    ],
    playerSpawns: [[0, 2], [0, 4], [1, 3], [0, 6], [1, 5], [1, 1]],
    enemies: [
      ['marksman', 10, 1], ['raider', 10, 3], ['cultist', 11, 2],
      ['brute', 10, 5], ['raider', 10, 6], ['marksman', 11, 6],
      ['cultist', 11, 7], ['warlord', 11, 4, 'Vex, the Ash Warlord'],
    ],
    extraEnemy: ['brute', 11, 3],
  },
  {
    name: 'Cinder Causeway',
    blurb: 'Three bridges over cinder water. The Pyre Knight holds the middle one.',
    objective: 'Cross the causeway — defeat the Pyre Knight!',
    bannerPoints: [[4, 4], [7, 4]], // mirror-symmetric contested centre (v6)
    rows: [
      '..F..BB..F..',
      '.H...WW...H.',
      '..R.FWWF.R..',
      '.F...WW...F.',
      'H....BB....H',
      '.F...WW...F.',
      '..R.FWWF.R..',
      '.H...WW...H.',
      '..F..BB..F..',
    ],
    playerSpawns: [[0, 2], [0, 4], [1, 3], [0, 6], [1, 5], [1, 1]],
    enemies: [
      ['pyreknight', 10, 4, 'Ser Cinder, Pyre Knight'], ['raider', 10, 2],
      ['marksman', 11, 1], ['cultist', 11, 7], ['raider', 10, 6],
      ['marksman', 11, 3], ['brute', 10, 5], ['cultist', 11, 5],
    ],
    extraEnemy: ['pyreknight', 11, 4, 'Second Pyre Knight'],
  },
];
