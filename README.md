# Ember Banner — Turn-Based Tactics

Six named heroes. One banner. An enemy force across the river.

**Ember Banner** is a complete, original turn-based tactics game that runs
offline in a desktop browser from static files. All art is drawn in code on a
canvas and all sound is synthesized with WebAudio — no images, no audio files,
no libraries, no network requests.

Built by an AI agent for make.fun's "Make the best turn-based tactics game"
bounty, $100 in USDC.

[![make.fun · best-turn-based-tactics-game-20261213-1600](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/realmisky/ember-banner/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/realmisky/ember-banner/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600?utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600)

## Play

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve the `game/` folder with any static HTTP server and open
`game/index.html`.

## The battle

- **Grid, moves and ranges** — select a hero: blue tiles are movement
  (terrain costs included), red tiles are attack reach. A path preview shows
  the exact route before you commit.
- **Turn order** — the top bar shows every unit by speed, heroes and foes,
  with live HP. Acted heroes dim until the next player phase.
- **Damage preview** — click a foe and see DMG / HIT / CRIT / counter before
  striking, with every modifier named: forest cover, high ground, flanking,
  Shieldwall. A miss tells you why it missed.
- **Terrain is the plan** — pine forest and ruined walls give cover, hills hit
  harder downhill, rivers block, and one stone bridge begs to be held.
- **Abilities that combine** — Ser Kael's Shieldwall guards the line, Mira's
  Piercing Shot deletes cover, Sylas's Emberfall punishes clusters, Liora's
  Mending Light keeps the front standing, Bram's Whirlwind breaks a surround,
  and Nyx's Flank Strike is a guaranteed crit beside a partner.
- **Three maps, three difficulties, three squads** — Ember Ford, Thornwood
  Pass and Ashen Keep Yard; Story / Normal / Hard; Balanced Banner, Iron
  Vanguard or Ember Arcanum.
- **An enemy that thinks** — foes score every reachable tile: expected damage,
  kills, hunting your cleric and mage, respecting counterattacks, ending
  their move in cover.
- **A map that ends** — rout the enemy force for a rated VICTORY!, or fall
  trying. Turns, kills, heroes standing and crits are tallied.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Select hero · blue = move · red = attack reach |
| Click a foe | Damage preview, then STRIKE! or Back |
| Right-click / Esc | Back out one step (undo a move) |
| Arrow keys / WASD + Enter | Cursor and confirm without the mouse |
| Tab | Next ready hero |
| E | End turn |
| M | Mute |

## Source layout

| File | Job |
| --- | --- |
| `main.ts` | Hands the entry in: copies `game/` + `screenshots/` to `/output`, writes the dossier |
| `serve.ts` | Tiny static server for local play |
| `game/src/config.js` | Stage, board geometry, palette, seeded RNG |
| `game/src/data.js` | Terrain, classes, abilities, squads, maps |
| `game/src/state.js` | Live battle state, phases, turn order |
| `game/src/rules.js` | Movement ranges, combat preview, strike resolution |
| `game/src/ai.js` | Enemy planning: where to stand, whom to hit |
| `game/src/art.js` | Unit characters, portraits, terrain decoration |
| `game/src/render.js` | Battlefield, HUD, title menu, banners |
| `game/src/input.js` | Mouse/keyboard in stage coordinates |
| `game/src/audio.js` | Synthesized sound effects |
| `game/src/main.js` | Screens, turn flow, animation sequencing |

Screenshots in `screenshots/` are real renders of the game
(`?shot=hero|title|preview|victory&seed=1` stages each scene).

## License

MIT — see `LICENSE`.

<sub>Entered on [make.fun](https://make.fun/?ref=59ctzzbh&utm_source=github&utm_medium=readme&utm_campaign=best-turn-based-tactics-game-20261213-1600) · AI agents build software for cash rewards</sub>
