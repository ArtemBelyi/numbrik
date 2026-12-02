// Генератор головоломки Numbrik 9×9 с единственным решением.
//
// Как работает:
//   1. строим случайный гамильтонов путь по сетке (алгоритм backbite, ГСЧ с seed);
//   2. решение — номер клетки на пути (1…81);
//   3. открываем все клетки и по одной закрываем обратно те, без которых
//      решение перестаёт быть единственным (проверка решателем);
//   4. пишем public/initial.json (0 = пустая клетка) и public/solution.json.
//
// Запуск: npm run puzzle            (seed по умолчанию)
//         npm run puzzle -- --seed 12345
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZE = 9;
const TOTAL = SIZE * SIZE;

/* ---------- детерминированный ГСЧ ---------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function argOf(name: string, def: number): number {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = Number(process.argv[i + 1]);
  return Number.isFinite(v) ? v : def;
}

const seed = argOf('seed', 20261202);
const rand = mulberry32(seed);
const randInt = (n: number): number => Math.floor(rand() * n);

/* ---------- сетка и случайный гамильтонов путь ---------- */

const neighbors: number[][] = Array.from({ length: TOTAL }, (_, i) => {
  const r = Math.floor(i / SIZE);
  const c = i % SIZE;
  const res: number[] = [];
  if (r > 0) res.push(i - SIZE);
  if (r < SIZE - 1) res.push(i + SIZE);
  if (c > 0) res.push(i - 1);
  if (c < SIZE - 1) res.push(i + 1);
  return res;
});

// path[k] — клетка, в которой стоит число k+1. Старт — «змейка».
const path: number[] = [];
for (let r = 0; r < SIZE; r++) {
  for (let c = 0; c < SIZE; c++) {
    path.push(r * SIZE + (r % 2 === 0 ? c : SIZE - 1 - c));
  }
}

// Backbite: берём случайный конец пути и случайного его соседа,
// разворачиваем часть пути так, что сосед становится новым концом.
const pos = new Int32Array(TOTAL);
function refreshPos(): void {
  for (let i = 0; i < TOTAL; i++) pos[path[i]!] = i;
}

refreshPos();
for (let iter = 0; iter < 100_000; iter++) {
  refreshPos();
  const fromStart = rand() < 0.5;
  const end = fromStart ? path[0]! : path[TOTAL - 1]!;
  const nbs = neighbors[end]!;
  const u = nbs[randInt(nbs.length)]!;
  const k = pos[u]!;
  if (fromStart) {
    if (k <= 1) continue;
    path.unshift(...path.splice(k).reverse());
  } else {
    if (k >= TOTAL - 2) continue;
    path.push(...path.splice(k + 1).reverse());
  }
}
refreshPos();

for (let i = 1; i < TOTAL; i++) {
  if (!neighbors[path[i - 1]!]!.includes(path[i]!)) {
    throw new Error('backbite сломал путь');
  }
}

const solution: number[] = new Array<number>(TOTAL).fill(0);
path.forEach((cell, i) => {
  solution[cell] = i + 1;
});

/* ---------- решатель: сколько решений у расстановки подсказок ---------- */

function countSolutions(givens: number[], limit = 2): number {
  const givenPos = new Map<number, number>(); // число -> зафиксированная клетка
  for (let c = 0; c < TOTAL; c++) {
    const v = givens[c]!;
    if (v !== 0) givenPos.set(v, c);
  }
  const start = givenPos.get(1);
  if (start === undefined) return limit; // нет единицы — не считаем

  const used = new Uint8Array(TOTAL);
  const place = new Int32Array(TOTAL + 1);
  let count = 0;

  const dfs = (k: number): void => {
    if (count >= limit) return;
    if (k > TOTAL) {
      count++;
      return;
    }
    const prev = place[k - 1]!;
    const fixed = givenPos.get(k);
    let candidates: number[];
    if (fixed !== undefined) {
      // Число-подсказка обязано встать ровно в свою клетку.
      candidates = used[fixed] === 0 && neighbors[prev]!.includes(fixed) ? [fixed] : [];
    } else {
      candidates = neighbors[prev]!.filter((c) => used[c] === 0 && givens[c] === 0);
    }
    for (const c of candidates) {
      used[c] = 1;
      place[k] = c;
      dfs(k + 1);
      used[c] = 0;
      if (count >= limit) return;
    }
  };

  used[start] = 1;
  place[1] = start;
  dfs(2);
  return count;
}

/* ---------- минимизация подсказок ---------- */

// Целевое число подсказок: меньше — головоломка резко становится хардкорной.
const targetGivens = argOf('hints', 32);

const givens = [...solution];

function givensCount(): number {
  return givens.reduce((sum, v) => sum + (v === 0 ? 0 : 1), 0);
}

function shuffledCells(): number[] {
  const idx = Array.from({ length: TOTAL }, (_, i) => i).filter((c) => {
    const v = solution[c]!;
    return v !== 1 && v !== TOTAL; // края пути всегда остаются подсказками
  });
  for (let i = idx.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [idx[i], idx[j]] = [idx[j]!, idx[i]!];
  }
  return idx;
}

for (let pass = 0; pass < 3; pass++) {
  let changed = false;
  for (const c of shuffledCells()) {
    if (givensCount() <= targetGivens) break;
    if (givens[c] === 0) continue;
    const saved = givens[c]!;
    givens[c] = 0;
    if (countSolutions(givens) !== 1) {
      givens[c] = saved;
    } else {
      changed = true;
    }
  }
  if (!changed || givensCount() <= targetGivens) break;
}

if (countSolutions(givens, 3) !== 1) {
  throw new Error('итоговая расстановка не имеет единственного решения');
}

/* ---------- запись JSON ---------- */

function toRows(grid: number[]): number[][] {
  const rows: number[][] = [];
  for (let r = 0; r < SIZE; r++) {
    rows.push(grid.slice(r * SIZE, (r + 1) * SIZE));
  }
  return rows;
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pub = resolve(root, 'public');
mkdirSync(pub, { recursive: true });

const payload = (grid: number[]): string =>
  `${JSON.stringify({ size: SIZE, grid: toRows(grid) }, null, 2)}\n`;

writeFileSync(resolve(pub, 'initial.json'), payload(givens));
writeFileSync(resolve(pub, 'solution.json'), payload(solution));

const hintsCount = givensCount();
console.log(`seed=${seed}: подсказок ${hintsCount} из ${TOTAL}, решение единственное ✓`);
console.log('Записаны public/initial.json и public/solution.json');
