import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDayStorage } from './day-storage.ts';
import { generatePuzzle } from '../core/generator.ts';

const puzzle = generatePuzzle(20261205);

test('старое сохранение восстанавливается без неиспользуемого счётчика подсказок', () => {
  const cells = puzzle.initial.flat();
  const index = cells.indexOf(0);
  cells[index] = puzzle.solution.flat()[index]!;
  let raw = JSON.stringify({ days: {
    [puzzle.seed]: { puzzle, progress: { cells, hinted: [index], hints: 1, won: false } },
  } });
  const store = createDayStorage(() => ({
    getItem: () => raw,
    setItem: (_, value) => { raw = value; },
  }), () => {});

  const progress = { cells, hinted: [index], won: false, elapsedMs: 0 };
  assert.deepEqual(store.read(puzzle.seed), { puzzle, progress });
  store.save(puzzle, { ...progress, elapsedMs: 1200 });
  assert.deepEqual(JSON.parse(raw).days[puzzle.seed].progress, { ...progress, elapsedMs: 1200 });
});

test('при отказе хранилища день и накопленное время остаются в памяти', () => {
  const warnings: boolean[] = [];
  const store = createDayStorage(() => {
    throw new Error('Хранилище недоступно');
  }, (unavailable) => warnings.push(unavailable));

  const progress = { cells: puzzle.initial.flat(), hinted: [], won: false, elapsedMs: 1300 };
  store.save(puzzle, progress);
  assert.deepEqual(store.read(puzzle.seed), { puzzle, progress });
  store.prune(puzzle.seed + 1);
  assert.equal(store.read(puzzle.seed), null);
  assert.deepEqual(warnings, [true, true, true]);
});
