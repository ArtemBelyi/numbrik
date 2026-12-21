import './ui/styles.css';
import { createGameController } from './game/game-controller.ts';
import { connectProfile } from './game/profile-session.ts';
import { createI18n, resolveLanguage } from './i18n/index.ts';
import { selectPlatform } from './platform/index.ts';
import { createStore } from './state/store.ts';
import { requireElement } from './ui/dom.ts';
import { mountGameScreen } from './ui/screens/game.ts';

const app = requireElement('#app');

function configureLanguage(platformLanguage?: string) {
  const i18n = createI18n(resolveLanguage(platformLanguage, navigator.language));
  document.documentElement.lang = i18n.language;
  return i18n;
}

try {
  const store = createStore();
  const { platform, dayStorage } = await selectPlatform({
    lang: navigator.language,
    onStorageUnavailable: (storageUnavailable) => store.update({ storageUnavailable }),
  });
  await connectProfile(store, platform);
  const i18n = configureLanguage(platform.lang);
  const game = createGameController(store, dayStorage, i18n);
  mountGameScreen(app, store, game, i18n);
  game.refreshCalendar();
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('debug') === 'modal') {
    const { mountModalDemo } = await import('./ui/modals/modal-demo.ts');
    mountModalDemo(requireElement('.game__header', app), i18n);
  }
} catch (err) {
  console.error('Game startup failed', err);
  const message = document.createElement('p');
  message.className = 'status status--error';
  message.textContent = configureLanguage().t('error.startup');
  app.replaceChildren(message);
}
