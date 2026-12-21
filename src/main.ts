import './ui/styles.css';
import { createGameController } from './game/game-controller.ts';
import { createStore } from './state/store.ts';
import { createDayStorage } from './storage/day-storage.ts';
import { requireElement } from './ui/dom.ts';
import { mountGameScreen } from './ui/screens/game.ts';

const app = requireElement('#app');

try {
  const store = createStore();
  const storage = createDayStorage(() => window.localStorage, (storageUnavailable) => {
    store.update({ storageUnavailable });
  });
  const game = createGameController(store, storage);
  mountGameScreen(app, store, game);
  game.refreshCalendar();
} catch (err) {
  const message = document.createElement('p');
  message.className = 'status status--error';
  message.textContent = `Ошибка запуска: ${String(err)}`;
  app.replaceChildren(message);
}
