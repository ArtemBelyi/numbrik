// CLI для отладки и проверки генератора (в бандл не попадает — игра
// генерирует поле прямо в браузере, см. src/generator.ts).
//
// Запуск:
//   npm run puzzle -- --seed 123      # одна головоломка из seed
//   npm run puzzle -- --daily 20261205  # игра дня за конкретную дату
//   npm run puzzle -- --sweep         # все 9 масок × 3 seed — проверка генерируемости
//   npm run puzzle -- --stress --days 60  # 60 игр дня подряд: время и попытки (защита от зависаний)
import { DIFFICULTIES, dailySeed, generatePuzzle, tryGenerateCombo } from '../src/generator.ts';
import type { GeneratedPuzzle } from '../src/generator.ts';

function argOf(name: string, def: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) ? v : def;
}

function printPuzzle(p: GeneratedPuzzle): void {
  console.log(
    `${p.title} (${p.difficulty}), маска №${p.maskIndex + 1}, открыто ${p.open}, ` +
      `попыток ${p.attempts}, seed ${p.seed}`,
  );
  for (const row of p.initial) {
    console.log(`  ${row.map((v) => (v === 0 ? ' .' : String(v).padStart(2))).join(' ')}`);
  }
}

if (process.argv.includes('--sweep')) {
  const seeds = [1, 777, 20261202];
  let failures = 0;
  DIFFICULTIES.forEach((d, di) => {
    d.masks.forEach((_mask, mi) => {
      for (const seed of seeds) {
        const p = tryGenerateCombo(seed, di, mi);
        if (p) {
          console.log(
            `OK   ${d.id} маска №${mi + 1} seed=${seed}: открыто ${p.open}, попыток ${p.attempts}`,
          );
        } else {
          failures += 1;
          console.log(`FAIL ${d.id} маска №${mi + 1} seed=${seed}`);
        }
      }
    });
  });
  if (failures > 0) {
    console.log(`Провалов: ${failures}`);
    process.exitCode = 1;
  } else {
    console.log('Все маски генерируемы ✓');
  }
} else if (process.argv.includes('--stress')) {
  const days = argOf('days', 60);
  const now = new Date();
  let totalMs = 0;
  let maxMs = 0;
  let maxSeed = 0;
  let maxAttempts = 0;
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const seed = dailySeed(d);
    const t0 = Date.now();
    const p = generatePuzzle(seed);
    const ms = Date.now() - t0;
    totalMs += ms;
    if (ms > maxMs) {
      maxMs = ms;
      maxSeed = seed;
    }
    maxAttempts = Math.max(maxAttempts, p.attempts);
    console.log(
      `${seed}: ${p.difficulty} маска №${p.maskIndex + 1}, попыток ${p.attempts}, ${ms} ms`,
    );
  }
  console.log(
    `\nИтого: ${days} игр, суммарно ${totalMs} ms, средняя ${Math.round(totalMs / days)} ms, ` +
      `максимум ${maxMs} ms (seed ${maxSeed}), максимум попыток ${maxAttempts}`,
  );
} else if (process.argv.includes('--daily')) {
  printPuzzle(generatePuzzle(argOf('daily', dailySeed(new Date()))));
} else {
  printPuzzle(generatePuzzle(argOf('seed', Date.now())));
}
