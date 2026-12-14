// Ember Banner — player settings, remembered between visits.
//
// Three honest preferences, nothing more: music on or off, effects
// on or off, and reduced motion for players who find the floating
// damage numbers and banner pulses distracting. They persist in
// localStorage under one key, load defensively (a corrupted value
// must never stop the game booting), and apply immediately — a
// setting that needs a restart is a setting nobody trusts.
//
// The game is offline and accountless, so localStorage is the whole
// persistence story: no server, no sync, no tracking. Clearing site
// data returns every preference to its default, which is exactly the
// behaviour a player expects from a static page.
const STORAGE_KEY = 'ember-banner-settings-v1';

const DEFAULTS = {
  music: true,
  effects: true,
  reducedMotion: false,
  dangerOverlay: true,
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    return {
      music: parsed.music !== false,
      effects: parsed.effects !== false,
      reducedMotion: parsed.reducedMotion === true,
      dangerOverlay: parsed.dangerOverlay !== false,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      music: settings.music,
      effects: settings.effects,
      reducedMotion: settings.reducedMotion,
      dangerOverlay: settings.dangerOverlay,
    }));
  } catch {
    // Private browsing or a full quota: the game plays on with the
    // in-memory values and simply forgets them at close.
  }
}

export function toggleSetting(settings, name) {
  const next = { ...settings, [name]: !settings[name] };
  saveSettings(next);
  return next;
}

// Labels for the help panel, kept beside the data they describe so
// the wording can never drift from the behaviour.
export function settingsSummary(settings) {
  return [
    `Music ${settings.music ? 'on' : 'off'} (M)`,
    `Effects ${settings.effects ? 'on' : 'off'} (N)`,
    `Reduced motion ${settings.reducedMotion ? 'on' : 'off'} (R)`,
    `Danger overlay ${settings.dangerOverlay ? 'on' : 'off'} (T)`,
  ].join(' · ');
}
