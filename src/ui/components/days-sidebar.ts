import arrowUpIcon from '../../assets/svg/arrowUp.svg';
import arrowDownIcon from '../../assets/svg/arrowDown.svg';
import { seedToDate } from '../../core/day-dates.ts';
import type { GameController } from '../../game/game-controller.ts';
import type { GameState } from '../../state/store.ts';
import { createDayButton } from './day-button.ts';
import { createIconButton } from './icon-button.ts';

const dayFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const weekdayFmt = new Intl.DateTimeFormat('ru', { weekday: 'short' });

export function createDaysSidebar(days: HTMLElement, game: Pick<GameController, 'openDay' | 'dayMeta'>) {
  const buttons = new Map<number, ReturnType<typeof createDayButton>>();
  const back = createIconButton({
    icon: arrowUpIcon, label: 'Более недавние дни', iconOnly: true, onClick: () => scroll(-1),
  }).element;
  const forward = createIconButton({
    icon: arrowDownIcon, label: 'Более ранние дни', iconOnly: true, onClick: () => scroll(1),
  }).element;
  for (const button of [back, forward]) {
    button.classList.add('sidebar__scroll');
    button.setAttribute('aria-controls', days.id);
  }
  days.before(back);
  days.after(forward);
  days.addEventListener('scroll', updateScrollButtons, { passive: true });
  new ResizeObserver(updateScrollButtons).observe(days);
  updateScrollButtons();

  function isHorizontal(): boolean {
    return getComputedStyle(days).flexDirection === 'row';
  }

  function updateScrollButtons(): void {
    const horizontal = isHorizontal();
    const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth, clientHeight } = days;
    const position = horizontal ? scrollLeft : scrollTop;
    const limit = horizontal ? scrollWidth - clientWidth : scrollHeight - clientHeight;
    back.disabled = position <= 1;
    forward.disabled = position >= limit - 1;
  }

  function scroll(direction: -1 | 1): void {
    if (isHorizontal()) {
      days.scrollBy({ left: direction * Math.floor(days.clientWidth * 0.8) });
    } else {
      days.scrollBy({ top: direction * Math.floor(days.clientHeight * 0.8) });
    }
  }

  function build(seeds: readonly number[]): void {
    days.replaceChildren();
    days.scrollLeft = 0;
    days.scrollTop = 0;
    buttons.clear();
    for (const seed of seeds) {
      const date = seedToDate(seed);
      const label = seed === seeds[0] ? 'Сегодня' : `${dayFmt.format(date)}, ${weekdayFmt.format(date)}`;
      const button = createDayButton({ seed, label, onClick: () => void game.openDay(seed) });
      days.appendChild(button.element);
      buttons.set(seed, button);
    }
  }

  function render(state: GameState, previous?: GameState): void {
    const calendarChanged = state.daySeeds !== previous?.daySeeds;
    const seed = state.party?.puzzle.seed;
    if (calendarChanged) build(state.daySeeds);
    if (calendarChanged || state.party?.puzzle !== previous?.party?.puzzle) {
      for (const [day, button] of buttons) button.render(game.dayMeta(day), day === seed);
    } else if (seed !== undefined && (state.party !== previous?.party || state.phase !== previous.phase)) {
      const button = buttons.get(seed);
      if (button) {
        const meta = game.dayMeta(seed);
        if (button.status !== meta.status) button.render(meta, true);
      }
    }
    if (calendarChanged || state.busy !== previous?.busy) {
      for (const { element } of buttons.values()) element.disabled = state.busy;
    }
    if (calendarChanged) updateScrollButtons();
  }

  return { render };
}
