import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { MAX_ATTEMPTS_PER_MASK } from './consts.ts';
import { generatePuzzle } from './generator.ts';
import type { ComboSample } from './generator.ts';

// Контрольные суммы полей до оптимизации: первая маска с успехом и смена маски.
const fixtures = [
  [20261205, '6b5b286033b4219e459f0e61a0f6cb5e2390a9d2ecb96d8223b48c9a75b51287'],
  [20261207, '9848f3ae4b7d4a5fe0700e2cdbefb662ea48620d199158aed2fefda98efa1c4d'],
] as const;

for (const [seed, expected] of fixtures) {
  test(`поле за ${seed} не изменилось`, () => {
    const puzzle = generatePuzzle(seed);
    const hash = createHash('sha256').update(JSON.stringify(puzzle)).digest('hex');
    assert.equal(hash, expected);
  });
}

test('замеры включают маску, которая исчерпала попытки', () => {
  const samples: ComboSample[] = [];
  const puzzle = generatePuzzle(20261207, (sample) => samples.push(sample));

  assert.deepEqual(samples.map(({ difficulty, maskIndex, attempts, found }) => (
    { difficulty, maskIndex, attempts, found }
  )), [
    { difficulty: 'easy', maskIndex: 2, attempts: MAX_ATTEMPTS_PER_MASK, found: false },
    { difficulty: puzzle.difficulty, maskIndex: puzzle.maskIndex, attempts: puzzle.attempts, found: true },
  ]);
});
