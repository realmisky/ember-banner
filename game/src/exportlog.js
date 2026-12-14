// Ember Banner — battle log export.
//
// A tactics battle is a story the player co-authored, and stories
// want keeping. Pressing L downloads the whole fight as plain text:
// the map and its weather, every log line in order, the final
// rating and the chronicle's turning points. No account, no upload —
// a file, saved by the browser, owned by the player.
//
// Plain text on purpose. It pastes into a chat, a forum post or a
// notes app without ceremony, and it will still open in thirty
// years, which is more than most replay formats can promise.
import { chronicleLines, commandRating, mostValuableHero } from './chronicle.js';

export function battleLogText(state) {
  if (!state) return 'Ember Banner — no battle in progress.\n';
  const rating = commandRating(state);
  const mvp = mostValuableHero(state);
  const lines = [
    'EMBER BANNER — BATTLE LOG',
    `${state.map.name} · ${state.weather ? state.weather.name : 'Clear skies'}`,
    `Turn ${state.turn} · ${state.winner === 'player' ? 'VICTORY' : state.winner === 'enemy' ? 'DEFEAT' : 'In progress'}`,
    '',
    ...state.log,
    '',
    `Foes defeated: ${state.stats.kills}`,
    `Damage dealt: ${state.stats.damageDealt} · taken: ${state.stats.damageTaken}`,
    `Critical hits: ${state.stats.crits} · heroes lost: ${state.stats.unitsLost}`,
    `Rating: ${rating.grade} — ${rating.title}. ${rating.detail}`,
  ];
  if (mvp) lines.push(`Most valuable hero: ${mvp.name}`);
  const story = chronicleLines(state, 5);
  if (story.length) {
    lines.push('', 'THE CHRONICLE', ...story.map((line) => `  ${line}`));
  }
  lines.push('', 'The banner still flies.');
  return `${lines.join('\n')}\n`;
}

export function downloadBattleLog(state) {
  const text = battleLogText(state);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'ember-banner-battle-log.txt';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke after the click has had its chance to start the save.
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return text.length;
}
