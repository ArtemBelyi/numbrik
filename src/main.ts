import './styles.css';
import { createDayStorage } from './day-storage.ts';
import { requireElement } from './dom.ts';
import { createGameController } from './game-controller.ts';
import { createStore } from './state/store.ts';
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
