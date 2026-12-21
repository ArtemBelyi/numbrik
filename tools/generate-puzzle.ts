// CLI для отладки и проверки генератора
// Запуск:
//   npm run puzzle -- --seed 123      # одна головоломка из seed
//   npm run puzzle -- --daily 20261205  # игра дня за конкретную дату
import { DIFFICULTIES } from '../src/core/consts.ts';
import { dailySeed, recentSeeds } from '../src/core/day-dates.ts';
import { generatePuzzle, tryGenerateCombo } from '../src/core/generator.ts';
import type { ComboSample } from '../src/core/generator.ts';
import type { GeneratedPuzzle } from '../src/core/types.ts';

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
  const profile = process.argv.includes('--profile');
  let totalMs = 0;
  let maxMs = 0;
  let maxSeed = 0;
  let maxAttempts = 0;
  let maxTotalAttempts = 0;
  for (const seed of recentSeeds(days).reverse()) {
    const samples: ComboSample[] = [];
    const t0 = performance.now();
    const p = generatePuzzle(seed, profile ? (sample) => samples.push(sample) : undefined);
    const ms = performance.now() - t0;
    let totalAttempts = 0;
    for (const sample of samples) {
      totalAttempts += sample.attempts;
      console.log(
        `  ${seed}: ${sample.difficulty} маска №${sample.maskIndex + 1} — ` +
        `${sample.found ? 'найдено' : 'не найдено'}, попыток ${sample.attempts}, ` +
        `backbite ${sample.backbiteMs.toFixed(1)} ms, решатель ${sample.solverMs.toFixed(1)} ms`,
      );
    }
    maxTotalAttempts = Math.max(maxTotalAttempts, totalAttempts);
    totalMs += ms;
    if (ms > maxMs) {
      maxMs = ms;
      maxSeed = seed;
    }
    maxAttempts = Math.max(maxAttempts, p.attempts);
    console.log(
      `${seed}: ${p.difficulty} маска №${p.maskIndex + 1}, попыток ${p.attempts}, ${Math.round(ms)} ms`,
    );
  }
  console.log(
    `\nИтого: ${days} игр, суммарно ${Math.round(totalMs)} ms, средняя ${Math.round(totalMs / days)} ms, ` +
      `максимум ${Math.round(maxMs)} ms (seed ${maxSeed}), максимум попыток успешной маски ${maxAttempts}` +
      (profile ? `, максимум попыток по всем маскам за день ${maxTotalAttempts}` : ''),
  );
} else if (process.argv.includes('--daily')) {
  printPuzzle(generatePuzzle(argOf('daily', dailySeed(new Date()))));
} else {
  printPuzzle(generatePuzzle(argOf('seed', Date.now())));
}
