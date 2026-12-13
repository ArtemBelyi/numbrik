import { SIZE, TOTAL } from './consts.ts';
import type { DayStatus, GameProgress } from './types.ts';

export function isCellValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= TOTAL;
}

export function cellPosition(index: number) {
  return { row: Math.floor(index / SIZE) + 1, col: (index % SIZE) + 1 };
}

export function formatCellValue(value: number): string {
  return value === 0 ? '' : String(value);
}

export function progressStatus(givens: readonly number[], cells: readonly number[], won: boolean): DayStatus {
  if (won) return 'won';
  return cells.some((value, i) => value !== 0 && givens[i] === 0) ? 'started' : 'new';
}

export function hasSavedProgress(givens: readonly number[], progress: GameProgress): boolean {
  return progress.elapsedMs > 0 || progressStatus(givens, progress.cells, progress.won) !== 'new';
}

export function checkBoard(cells: readonly number[], solution: readonly number[]) {
  const mistakes: number[] = [];
  let empty = 0;
  for (let i = 0; i < TOTAL; i++) {
    const value = cells[i] ?? 0;
    if (value === 0) empty++;
    else if (value !== solution[i]) mistakes.push(i);
  }
  return { mistakes, empty };
}
