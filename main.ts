// Ember Banner — entrypoint (Node 22, standard library only).
//
// The game itself is the static site in game/: six heroes (knight,
// archer, ember mage, cleric, berserker, rogue) against an ash-raider
// force on an angled 12x9 field. Blue tiles are movement, red tiles
// are attack reach, every strike is previewed with its modifiers
// named, abilities leave burning/marked/inspired effects behind, the
// enemy commander focus-fires and retreats, and a danger overlay shows
// exactly where the next enemy phase can hurt you. All art is drawn
// in code, all sound and music synthesized, nothing fetched.
//
// This program hands the entry in. It stages game/ and screenshots/
// into the output directory, restores any screenshot that only exists
// in the embedded data module (the repository push route is text-only,
// so the JPEGs also travel as base64), then asks the vendored dossier
// builder to write dossier.json under the competition's caps. If the
// builder refuses, every refusal is printed with the measured number
// beside the cap it broke, because a bare "refused" helps nobody at
// deadline o'clock.
//
// Local play: node serve.ts, then http://localhost:8080
// Local hand-in rehearsal: MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';
// @ts-ignore embedded screenshot payload (base64 JPEGs)
import { SCREENSHOTS } from './vendor/screenshots-data.min.js';

const entryRoot = fileURLToPath(new URL('.', import.meta.url));
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's numbers for this competition. text_max_bytes shapes the
// dossier; the rest mirror refusals the scorer would make anyway, so
// failing here is failing early with a readable reason.
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function stageGame(): void {
  mkdirSync(outputRoot, { recursive: true });
  cpSync(join(entryRoot, 'game'), join(outputRoot, 'game'), { recursive: true });
}

function stageScreenshots(): void {
  const shotsOut = join(outputRoot, 'screenshots');
  mkdirSync(shotsOut, { recursive: true });
  const shotsIn = join(entryRoot, 'screenshots');
  if (existsSync(shotsIn)) {
    cpSync(shotsIn, shotsOut, { recursive: true });
  }
  // Restore anything the text-only repository could not carry. Files
  // already staged from disk win; the embedded copy is the fallback,
  // never an overwrite, so a fresh local screenshot is never clobbered
  // by a stale embedded one.
  for (const [name, encoded] of Object.entries(SCREENSHOTS as Record<string, string>)) {
    const destination = join(shotsOut, name);
    if (!existsSync(destination)) {
      writeFileSync(destination, Buffer.from(encoded, 'base64'));
    }
  }
}

// Walk a directory tree once, returning every file with its size and
// its path relative to the walk root. Used only for the refusal
// report; the dossier builder does its own accounting.
function walkFiles(root: string, prefix = ''): Array<{ rel: string; bytes: number }> {
  const found: Array<{ rel: string; bytes: number }> = [];
  if (!existsSync(root)) return found;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = join(root, entry.name);
    if (entry.isDirectory()) found.push(...walkFiles(full, rel));
    else if (entry.isFile()) found.push({ rel, bytes: statSync(full).size });
  }
  return found;
}

function refusalReport(error: InstanceType<typeof DossierError>): string {
  const lines: string[] = [`dossier refused: ${error.message}`];
  const gameFiles = walkFiles(join(outputRoot, 'game'));
  const gameBytes = gameFiles.reduce((sum, f) => sum + f.bytes, 0);
  lines.push(`  game/ files: ${gameFiles.length} (cap ${CAPS.game_max_files})`);
  lines.push(`  game/ bytes: ${gameBytes} (cap ${CAPS.game_max_bytes})`);
  for (const file of gameFiles) {
    if (Buffer.byteLength(file.rel) > (CAPS.game_path_max_bytes ?? Infinity)) {
      lines.push(`  path too long: game/${file.rel}`);
    }
  }
  const shots = walkFiles(join(outputRoot, 'screenshots'));
  lines.push(`  screenshots: ${shots.length} (cap ${CAPS.screenshots?.max})`);
  for (const shot of shots) {
    const over = shot.bytes > (CAPS.screenshots?.max_bytes ?? Infinity);
    lines.push(`    ${shot.rel}: ${shot.bytes} bytes${over ? ' — OVER CAP' : ''}`);
  }
  lines.push('Fix the entries above and run again; nothing was submitted.');
  return lines.join('\n');
}

function main(): void {
  stageGame();
  stageScreenshots();
  try {
    const dossier = buildDossier(outputRoot, CAPS);
    writeFileSync(join(outputRoot, 'dossier.json'), dossier);
  } catch (error) {
    if (error instanceof DossierError) {
      console.error(refusalReport(error));
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

main();
