import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatGameTime, GameClock } from './game-clock.ts';

test('секундомер считает только между стартом и паузой', () => {
  let now = 0;
  const clock = new GameClock(() => now);
  clock.start();
  now = 1200;
  clock.pause();
  now = 5200;
  assert.equal(clock.elapsedMs, 1200);
  clock.start();
  now = 6150;
  assert.equal(clock.elapsedMs, 2150);
});

test('сохранённое время восстанавливается без запуска секундомера', () => {
  let now = 0;
  const clock = new GameClock(() => now);
  clock.start();
  clock.reset(15_000);
  now = 5000;
  assert.equal(clock.elapsedMs, 15_000);
  clock.reset();
  assert.equal(clock.elapsedMs, 0);
});

test('формат MM:SS без миллисекунд и сброса минут после часа', () => {
  assert.equal(formatGameTime(999), '00:00');
  assert.equal(formatGameTime(61_999), '01:01');
  assert.equal(formatGameTime(3_600_000), '60:00');
});
