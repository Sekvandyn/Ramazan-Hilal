// Application bootstrap
import {
  loadConfig,
  saveSeenSet,
  saveAnsweredTrivia,
  getMediaUrl
} from './storage.js';
import { YilimizGame } from './game.js';
import { AdminPanel } from './admin.js';
import { audio } from './audio.js';

async function init() {
  const config = await loadConfig();
  // Always start game progress fresh from 0 on page refresh while KEEPING all IndexedDB photos, videos, songs & settings!
  const seenSet = new Set();
  const answeredTrivia = new Set();
  saveSeenSet(seenSet);
  saveAnsweredTrivia(answeredTrivia);

  audio.setDisableDefaultBgm(Boolean(config.meta.disableDefaultBgm));
  if (config.meta.musicUrlId) {
    const mUrl = await getMediaUrl(config.meta.musicUrlId);
    if (mUrl) audio.setCustomMusic(mUrl);
  }

  let admin;
  const game = new YilimizGame(
    config,
    seenSet,
    answeredTrivia,
    () => admin.open('characters')
  );

  // Reveal gift screen only after IndexedDB config & UI names are applied (prevents any flash!)
  const appEl = document.getElementById('app');
  if (appEl) appEl.dataset.ready = 'true';

  admin = new AdminPanel(
    config,
    async (newConfig, restoredSettings) => {
      if (restoredSettings) game.applyRestoredSettings(restoredSettings);
      await game.refreshConfig(newConfig);
    },
    () => {
      seenSet.clear();
      answeredTrivia.clear();
      saveSeenSet(seenSet);
      saveAnsweredTrivia(answeredTrivia);
      game.recomputeCompletedMonths();
      game.updateNavHUD();
    },
    () => game.getExportSettings()
  );

  // Admin panel is hidden and only opens via 6 secret clicks on the top-left couple badge
}

init();
