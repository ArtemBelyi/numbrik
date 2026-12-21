import playIcon from '@/assets/svg/play.svg';
import pauseIcon from '@/assets/svg/pause.svg';
import resetIcon from '@/assets/svg/refresh.svg';
import hintIcon from '@/assets/svg/bulb.svg';
import acceptIcon from '@/assets/svg/done.svg';
import { TOTAL } from '@/core/consts.ts';
import { seedToDate } from '@/core/day-dates.ts';
import { formatGameTime } from '@/core/game-clock.ts';
import type { GameController } from '@/game/game-controller.ts';
import type { I18n } from '@/i18n/index.ts';
import type { GameState, GameStore } from '@/state/store.ts';
import { createBoard } from '../components/board.ts';
import { createDaysSidebar } from '../components/days-sidebar.ts';
import { createIconButton } from '../components/icon-button.ts';
import { createToast } from '../components/toast.ts';
import { requireElement } from '../dom.ts';

export function mountGameScreen(app: HTMLElement, store: GameStore, game: GameController, i18n: I18n): void {
  const { t, fullDate, difficultyName } = i18n;
  app.innerHTML = `
    <div class="layout">
      <header class="game__header">
        <h1 class="game__title">Numbrik</h1>
      </header>
      <aside class="sidebar" aria-labelledby="days-title">
        <h2 class="sidebar__title" id="days-title">${t('days.title')}</h2>
        <div class="days" id="days"></div>
      </aside>
      <main class="game">
        <section class="game__play" aria-label="${t('game.board')}">
          <header class="play-header">
            <p class="meta" id="meta"></p>
            <div class="counter" id="clock" role="timer" aria-label="${t('game.timer')}">00:00</div>
          </header>
          <div class="board-frame">
            <div class="board" id="board" inert></div>
            <div class="board-cover" id="board-cover"></div>
          </div>
          <footer class="play-footer">
            <div class="controls" id="controls" role="group" aria-label="${t('game.controls')}"></div>
          </footer>
        </section>
        <div class="game__messages">
          <div class="game__message-slot">
            <p class="status" id="status" role="status" aria-live="polite"></p>
          </div>
          <p class="status status--error" id="storage-notice" role="status" hidden>
            ${t('status.storageUnavailable')}
          </p>
        </div>
      </main>
    </div>`;

  const board = createBoard(requireElement('#board', app), game.enterCell, i18n);
  const sidebar = createDaysSidebar(requireElement('#days', app), game, i18n);
  const cover = requireElement('#board-cover', app);
  const clock = requireElement('#clock', app);
  const meta = requireElement('#meta', app);
  const statusEl = requireElement('#status', app);
  const storageNotice = requireElement('#storage-notice', app);
  const toast = createToast();
  requireElement('.game__message-slot', app).append(toast.element);

  const coverButton = createIconButton({ icon: playIcon, label: t('game.start'), onClick: game.start, primary: true });
  cover.append(coverButton.element);
  const toggle = createIconButton({ icon: playIcon, label: t('game.start'), onClick: game.toggle, iconOnly: true });
  const reset = createIconButton({
    icon: resetIcon, label: t('game.reset'), iconOnly: true,
    onClick: () => { if (game.reset()) coverButton.element.focus(); },
  }).element;
  const hint = createIconButton({
    icon: hintIcon, label: t('game.hint'), iconOnly: true,
    onClick: () => {
      const index = game.hint();
      if (index !== undefined) board.focus(index);
    },
  }).element;
  const accept = createIconButton({
    icon: acceptIcon, label: t('game.accept'), onClick: game.check, iconOnly: true, primary: true,
  }).element;
  requireElement('#controls', app).append(toggle.element, reset, hint, accept);

  function render(state: GameState, previous?: GameState): void {
    const { party, phase, busy, elapsedMs, status } = state;
    if (!previous || party !== previous.party || phase !== previous.phase || busy !== previous.busy) {
      board.render(state, previous);
    }
    if (!previous || state.daySeeds !== previous.daySeeds || party !== previous.party || phase !== previous.phase ||
        busy !== previous.busy) {
      sidebar.render(state, previous);
    }
    const puzzle = party?.puzzle;
    if (!previous || puzzle !== previous.party?.puzzle || phase !== previous.phase || busy !== previous.busy) {
      const playing = !busy && puzzle !== undefined && phase === 'playing';
      const canStart = !busy && puzzle !== undefined && (phase === 'ready' || phase === 'paused');
      const startLabel = t(phase === 'paused' ? 'game.resume' : 'game.start');
      cover.hidden = playing || (!busy && puzzle !== undefined && phase === 'won');
      coverButton.element.hidden = !canStart;
      coverButton.setAppearance(playIcon, startLabel);
      toggle.setAppearance(playing ? pauseIcon : playIcon, playing ? t('game.pause') : startLabel);
      toggle.element.disabled = !playing && !canStart;
      reset.disabled = busy || !puzzle || phase === 'ready';
      hint.disabled = !playing;
      accept.disabled = !playing;
    }
    if (puzzle && puzzle !== previous?.party?.puzzle) {
      meta.textContent = t('game.meta', {
        date: fullDate(seedToDate(puzzle.seed)),
        level: difficultyName(puzzle.difficulty),
        open: puzzle.open,
        total: TOTAL,
      });
    }
    if (elapsedMs !== previous?.elapsedMs) {
      const text = formatGameTime(elapsedMs);
      if (clock.textContent !== text) clock.textContent = text;
    }
    if (status !== previous?.status) {
      const { message, kind } = status;
      if (kind === 'toast') {
        statusEl.textContent = '';
        statusEl.className = 'status';
        toast.show(message, () => {
          if (store.get().status === status) store.update({ status: { message: '', kind: 'info' } });
        });
      } else {
        toast.hide();
        statusEl.textContent = message;
        statusEl.className = kind === 'info' ? 'status' : `status status--${kind}`;
      }
    }
    if (state.storageUnavailable !== previous?.storageUnavailable) storageNotice.hidden = !state.storageUnavailable;
  }

  render(store.get());
  store.subscribe(render);
}
