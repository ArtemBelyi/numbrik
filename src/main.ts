import './ui/styles.css';
import { createGameController } from './game/game-controller.ts';
import { createI18n, resolveLanguage } from './i18n/index.ts';
import { createStore } from './state/store.ts';
import { createDayStorage } from './storage/day-storage.ts';
import { requireElement } from './ui/dom.ts';
import { mountGameScreen } from './ui/screens/game.ts';

const app = requireElement('#app');
const i18n = createI18n(resolveLanguage(undefined, navigator.language));
document.documentElement.lang = i18n.language;

try {
  const store = createStore();
  const storage = createDayStorage(() => window.localStorage, (storageUnavailable) => {
    store.update({ storageUnavailable });
  });
  const game = createGameController(store, storage, i18n);
  mountGameScreen(app, store, game, i18n);
  game.refreshCalendar();
} catch (err) {
  console.error('Game startup failed', err);
  const message = document.createElement('p');
  message.className = 'status status--error';
  message.textContent = i18n.t('error.startup');
  app.replaceChildren(message);
}
