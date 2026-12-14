# Ember Banner — changelog

## 1.2 — the living field

- **Units move like bodies.** Idle breathing and weight sway, bounding
  tile steps with hop arcs, squash-and-stretch landings and kicked-up
  dust, directional attack lunges with wind-up, recoil shoves, hit
  shake, ballistic damage numbers, toppling defeats, projectile trails
  that dip with gravity, and phase banners that slam in.
- **A living world.** Birds cross the dusk, god rays fan from the low
  sun, foreground grass sways, tiles carry lit texture (grass flecks,
  dirt ruts, stone cracks) and far rows recede into the dusk.
- **Slim HUD.** The battle log is three fading toasts, the minimap is
  gone, and the unit card is one compact strip. The field owns the
  screen; END TURN is big enough to hit at deadline o'clock.

## 1.1 — the commander's edition

- **Enemy commander.** The raiders now fight as a pack: focus fire on
  the hero they can finish, class bounties on the cleric and mage,
  counter and exposure pricing, wounded retreats toward cover, and a
  warlord who enrages below half health. Hovering a foe reads its
  honest intent aloud.
- **Danger overlay (T).** Every tile the next enemy phase can strike,
  from real movement ranges, with overlap warnings and named foes.
- **Lingering effects.** Burning, Marked and Inspired, with badges,
  auras, log lines and preview modifiers. Mending Light douses flames.
- **Weather.** Clear at Ember Ford, rain at Thornwood Pass, ashfall
  at Ashen Keep. Rain sags arrows and gutters fire; ashfall feeds it.
- **Chronicle and rating.** Victory retells the turning points,
  grades the command against par, and names the MVP.
- **Help panel (H), settings (M/N/R), gamepad, touch.** Preferences
  persist between visits; L saves the battle log as plain text.
- **Procedural score.** A D-minor drone, plucked melody and war drum
  under the synthesized effects. No audio files, still offline.

## 1.0 — first banner

- Six heroes, three maps, three difficulties, three squads.
- Angled 12x9 battlefield: river, bridge, hills, ruins, pines.
- Damage previews with every modifier named before you commit.
- Abilities: Shieldwall, Piercing Shot, Emberfall, Mending Light,
  Whirlwind, Flank Strike. Turn-order bar, minimap, battle log.
- All art drawn in code; all sound synthesized; English throughout.

## v4 — Blender world plates + fair maps
- Battlefield background is now a Blender-rendered 3D plate per map (terrain, river, bridge, village, pines), affine-aligned to the tile projection; canvas keeps overlays, units, HUD.
- All three maps mirror-symmetric: identical cover/high ground/bridge distance both sides; enemy edge is numbers (8 vs 6), never terrain.

## v5 — Ember Wraiths + campaign
- HOOK: every fallen fighter rises once as an Ember Wraith (40% HP, +2 ATK, +1 MOV) for 3 of its own turns, then ash. Both armies; AI plays around the clock.
- Campaign chain: 4 battles, win to unlock the next (persisted). New map Cinder Causeway (3 bridges, Blender plate, mirror-symmetric, cinder-wind weather).
- New units: Odessa the Banner Warden (Banner Rally ability) + Pyre Knight enemy; new Wraithguard squad. 13 unit types, 7 abilities, 4 squads.

## v6 clean tactics rebuild
- Exact telegraphs (Into the Breach), push/collision/drown, weapon triangle + Break (Fire Emblem), banner-point capture + Ember meter (Advance Wars), facing/height (FFT), wraiths kept.
- Clean HUD per game-ui-ux skill: one top bar, HP+weapon chips only, name on focus, one toast.

## v7 — living plates, visible mechanisms
- New Blender-rendered world plates for all maps, re-shot screenshots.
- Mechanisms now read on the field: telegraph arrows over committed enemy
  intents, push/collision/drown floaters, BREAK callouts, banner-point
  capture banners and Ember meter in the top bar.
