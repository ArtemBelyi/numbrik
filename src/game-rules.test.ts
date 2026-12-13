import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TOTAL } from './consts.ts';
import { recentSeeds, seedToDate } from './day-dates.ts';
import { checkBoard, progressStatus } from './game-rules.ts';

test('проверка отличает пустые клетки от ошибочных', () => {
  const solution = Array.from({ length: TOTAL }, (_, i) => i + 1);
  const cells = [...solution];
  cells[0] = 0;
  cells[3] = 7;
  assert.deepEqual(checkBoard(cells, solution), { empty: 1, mistakes: [3] });
  assert.deepEqual(checkBoard(solution, solution), { empty: 0, mistakes: [] });
});

test('начальные цифры не помечают день как начатый', () => {
  const givens = [0, 2, 0];
  assert.equal(progressStatus(givens, [0, 2, 0], false), 'new');
  assert.equal(progressStatus(givens, [1, 2, 0], false), 'started');
  assert.equal(progressStatus(givens, [1, 2, 3], true), 'won');
});

test('список дат идёт от сегодняшней назад через границу года', () => {
  const today = new Date(2027, 0, 1, 12);
  assert.deepEqual(recentSeeds(3, today), [20270101, 20261231, 20261230]);
  assert.equal(seedToDate(20261231).getDate(), 31);
});
