import type { DayMeta, DayStatus } from '../../core/types.ts';
import type { I18n } from '../../i18n/index.ts';

interface DayButtonOptions {
  seed: number;
  label: string;
  onClick: () => void;
}

const statusBadges = { new: '', started: '●', won: '✓' } satisfies Record<DayStatus, string>;

export function createDayButton({ seed, label, onClick }: DayButtonOptions, { t, difficultyName }: I18n) {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'day';
  element.dataset.seed = String(seed);
  element.addEventListener('click', onClick);

  const text = document.createElement('span');
  text.className = 'day__text';
  const labelEl = document.createElement('span');
  labelEl.className = 'day__label';
  labelEl.textContent = label;
  const sub = document.createElement('span');
  sub.className = 'day__sub';
  text.append(labelEl, sub);

  const badge = document.createElement('span');
  badge.className = 'day__status';
  element.append(text, badge);

  let renderedStatus: DayStatus = 'new';

  function render({ info, status }: DayMeta, active: boolean): void {
    renderedStatus = status;
    element.classList.toggle('day--active', active);
    if (active) element.setAttribute('aria-current', 'true');
    else element.removeAttribute('aria-current');

    sub.hidden = info === null;
    sub.textContent = info ? t('days.meta', { level: difficultyName(info.difficulty), open: info.open }) : '';
    element.classList.toggle('day--won', status === 'won');
    element.title = t(status === 'new' && !info ? 'days.unopened' : `days.${status}`);
    badge.dataset.status = status;
    badge.textContent = statusBadges[status];
  }

  return {
    element,
    render,
    get status() {
      return renderedStatus;
    },
  };
}
