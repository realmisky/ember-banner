// Blender-rendered battlefield background plates (v4, owner order):
// the whole world — terrain board, river, bridge, village, mountains,
// dusk sky — is a 3D scene rendered in Blender at the board camera and
// affine-aligned to the tile projection, shipped as data URIs like the
// unit sprites. Canvas keeps only selection/danger overlays, units, HUD.
import { PLATE_DATA } from './plates-data.js';

const cache = [null, null, null, null];

export function plateImage(mapIndex) {
  const uri = PLATE_DATA[mapIndex];
  if (!uri) return null;
  if (!cache[mapIndex]) {
    const img = new Image();
    img.src = uri;
    cache[mapIndex] = img;
  }
  const img = cache[mapIndex];
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function plateMapIndex(ui) {
  if (ui && ui.screen === 'title') return ui.menu ? ui.menu.map : 0;
  return ui && ui.state ? ui.state.mapIndex : 0;
}
