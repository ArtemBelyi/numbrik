import type { DayMeta, DayStatus } from '../../core/types.ts';

interface DayButtonOptions {
  seed: number;
  label: string;
  onClick: () => void;
}

const statusLabels = {
  new: { title: 'Не начато', badge: '' },
  started: { title: 'Начато', badge: '●' },
  won: { title: 'Решено', badge: '✓' },
} satisfies Record<DayStatus, { title: string; badge: string }>;

export function createDayButton({ seed, label, onClick }: DayButtonOptions) {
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
    sub.textContent = info ? `${info.title} · ${info.open}` : '';
    element.classList.toggle('day--won', status === 'won');
    const labels = statusLabels[status];
    element.title = status === 'new' && !info ? 'Ещё не открыто' : labels.title;
    badge.dataset.status = status;
    badge.textContent = labels.badge;
  }

  return {
    element,
    render,
    get status() {
      return renderedStatus;
    },
  };
}
