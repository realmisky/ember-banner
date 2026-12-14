// Blender R15 unit sprites, rendered to the board camera (yaw +35,
// pitch 30, Classic scale) and shipped as data URIs so the game stays
// a static offline bundle. Keys are sprite names; the class map below
// binds game classes to their hero/enemy artwork. Feet sit at 80.21%
// of sprite height (anchors.json from the render), bottom-centre.
import { SPRITE_DATA } from './sprites-data.js';

export const SPRITE_FEET_Y = 0.8021;

const CLASS_SPRITES = {
  knight: 'kael', archer: 'mira', mage: 'sylas', cleric: 'liora',
  berserker: 'bram', rogue: 'nyx', raider: 'raider',
  marksman: 'marksman', cultist: 'cultist', brute: 'ogre',
  warlord: 'ghor', warden: 'warden', pyreknight: 'pyreknight',
};

function loadImage(uri) {
  const img = new Image();
  img.src = uri;
  return img;
}

// window.__emberSprites[cls] = idle image (render hook contract);
// window.__emberSprites[cls + ':attack'] = attack-pose image.
export function installSprites() {
  if (typeof window === 'undefined') return;
  const table = {};
  for (const [cls, name] of Object.entries(CLASS_SPRITES)) {
    if (SPRITE_DATA[name + '-idle']) table[cls] = loadImage(SPRITE_DATA[name + '-idle']);
    if (SPRITE_DATA[name + '-attack']) {
      table[cls + ':attack'] = loadImage(SPRITE_DATA[name + '-attack']);
    }
  }
  window.__emberSprites = table;
}
