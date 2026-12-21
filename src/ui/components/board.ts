import { SIZE, TOTAL } from '../../core/consts.ts';
import { cellPosition, formatCellValue } from '../../core/game-rules.ts';
import type { I18n } from '../../i18n/index.ts';
import type { GameState } from '../../state/store.ts';

function isBoardCell(target: EventTarget | null): target is HTMLInputElement {
  return target instanceof HTMLInputElement && target.classList.contains('cell');
}

export function createBoard(
  element: HTMLElement,
  enterCell: (index: number, value: number) => number | undefined,
  { t }: I18n,
) {
  let inputs: HTMLInputElement[] = [];
  element.style.setProperty('--n', String(SIZE));

  function buildCells(): void {
    inputs = Array.from({ length: TOTAL }, (_, index) => {
      const input = document.createElement('input');
      input.className = 'cell';
      input.type = 'text';
      input.inputMode = 'numeric';
      input.autocomplete = 'off';
      input.maxLength = 2;
      input.dataset.index = String(index);
      const { row, col } = cellPosition(index);
      input.setAttribute('aria-label', t('game.cell', { row, col }));
      return input;
    });
    element.replaceChildren(...inputs);
  }

  function render(state: GameState, previous?: GameState): void {
    const { party, phase, busy } = state;
    element.inert = busy || !party || (phase !== 'playing' && phase !== 'won');
    if (busy !== previous?.busy && (previous || busy)) element.setAttribute('aria-busy', String(busy));
    if (!party) return;

    const newPuzzle = party.puzzle !== previous?.party?.puzzle;
    if (newPuzzle) buildCells();
    if (party === previous?.party && phase === previous.phase) return;
    element.classList.toggle('board--won', phase === 'won');
    for (const [i, input] of inputs.entries()) {
      const given = (party.initial[i] ?? 0) !== 0;
      const hinted = party.hinted.has(i);
      const value = formatCellValue(party.cells[i] ?? 0);
      if (newPuzzle || party.cells[i] !== previous?.party?.cells[i]) {
        if (input.value !== value) input.value = value;
      }
      input.classList.toggle('cell--given', given);
      input.classList.toggle('cell--hint', hinted);
      input.classList.toggle('cell--error', party.mistakes.has(i));
      input.readOnly = given || hinted || phase === 'won';
    }
  }

  function focus(index: number): void {
    inputs[index]?.focus();
  }

  element.addEventListener('input', ({ target }) => {
    if (!isBoardCell(target) || target.readOnly) return;
    const value = Number(target.value.replace(/\D/g, '').slice(0, target.maxLength));
    const accepted = enterCell(Number(target.dataset.index), value);
    if (accepted === undefined) return;
    const display = formatCellValue(accepted);
    if (target.value !== display) target.value = display;
  });

  element.addEventListener('focusin', ({ target }) => {
    if (isBoardCell(target) && !target.readOnly) target.select();
  });

  element.addEventListener('keydown', (event) => {
    const { target, key } = event;
    if (!isBoardCell(target)) return;
    const index = Number(target.dataset.index);
    const col = index % SIZE;
    let next: number;
    switch (key) {
      case 'ArrowLeft':
        next = col === 0 ? -1 : index - 1;
        break;
      case 'ArrowRight':
        next = col === SIZE - 1 ? -1 : index + 1;
        break;
      case 'ArrowUp':
        next = index - SIZE;
        break;
      case 'ArrowDown':
      case 'Enter':
        next = index + SIZE;
        break;
      case 'Escape':
        target.blur();
        return;
      default:
        return;
    }
    event.preventDefault();
    focus(next);
  });

  return { render, focus };
}
