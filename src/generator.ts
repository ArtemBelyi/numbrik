import { TOTAL, SIZE, DIFFICULTIES, STEP_BUDGET, MAX_ATTEMPTS_PER_MASK } from "./consts.ts";
import type { GeneratedPuzzle, LevelInfo } from "./types.ts";

// Принцип:
//   1. три уровня сложности, у каждого по три фиксированные маски открытых
//      клеток (рисунок одинаков для всех головоломок маски);
//   2. из seed детерминированно выбираются уровень и маска;
//   3. строится случайный гамильтонов путь (backbite, ГСЧ mulberry32);
//   4. числа в клетках маски — подсказки; решатель считает решения; если
//      решение не единственное, путь эволюционирует следующими итерациями
//      backbite и проверка повторяется;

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

/** Seed «игры дня»: локальная дата YYYYMMDD. Одна дата — одна головоломка. */
export function dailySeed(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

/* ---------- сетка и случайный гамильтонов путь ---------- */

const rowOf: number[] = Array.from({ length: TOTAL }, (_, i) => Math.floor(i / SIZE));
const colOf: number[] = Array.from({ length: TOTAL }, (_, i) => i % SIZE);
const neighbors: number[][] = Array.from({ length: TOTAL }, (_, i) => {
  const r = rowOf[i]!;
  const c = colOf[i]!;
  const res: number[] = [];
  if (r > 0) res.push(i - SIZE);
  if (r < SIZE - 1) res.push(i + SIZE);
  if (c > 0) res.push(i - 1);
  if (c < SIZE - 1) res.push(i + 1);
  return res;
});

function snakePath(): number[] {
  const path: number[] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      path.push(r * SIZE + (r % 2 === 0 ? c : SIZE - 1 - c));
    }
  }
  return path;
}

// Backbite: берём случайный конец пути и случайного его соседа, разворачиваем.
function backbite(path: number[], pos: Int32Array, rand: () => number, iters: number): void {
  for (let i = 0; i < TOTAL; i++) pos[path[i]!] = i;
  for (let iter = 0; iter < iters; iter++) {
    for (let i = 0; i < TOTAL; i++) pos[path[i]!] = i;
    const fromStart = rand() < 0.5;
    const end = fromStart ? path[0]! : path[TOTAL - 1]!;
    const nbs = neighbors[end]!;
    const u = nbs[Math.floor(rand() * nbs.length)]!;
    const k = pos[u]!;
    if (fromStart) {
      if (k <= 1) continue;
      path.unshift(...path.splice(k).reverse());
    } else {
      if (k >= TOTAL - 2) continue;
      path.push(...path.splice(k + 1).reverse());
    }
  }
}

/* ---------- маска ---------- */

function maskCells(rows: string[], expectedOpen: number, label: string): boolean[] {
  if (rows.length !== SIZE || rows.some((r) => r.length !== SIZE || /[^01]/.test(r))) {
    throw new Error(`Маска ${label}: нужно ${SIZE} строк по ${SIZE} символов 0/1`);
  }
  const open: boolean[] = [];
  for (const row of rows) {
    for (const ch of row) open.push(ch === '1');
  }
  const count = open.filter(Boolean).length;
  if (count !== expectedOpen) {
    throw new Error(`Маска ${label}: открыто ${count}, ожидается ${expectedOpen}`);
  }
  return open;
}

/* ---------- решатель ---------- */

function countSolutions(givens: number[], limit = 2): number {
  const buildPos = (values: number[]): Map<number, number> => {
    const m = new Map<number, number>();
    for (let c = 0; c < TOTAL; c++) {
      const v = values[c]!;
      if (v !== 0) m.set(v, c);
    }
    return m;
  };

  // Якорь DFS — число 1. Если 1 закрыта, а 81 открыта, переворачиваем
  // нумерацию (путь обратим: v -> TOTAL + 1 - v).
  let values = givens;
  let givenPos = buildPos(values);
  if (!givenPos.has(1)) {
    if (!givenPos.has(TOTAL)) return limit; // якоря нет — решения не считаем
    values = givens.map((v) => (v === 0 ? 0 : TOTAL + 1 - v));
    givenPos = buildPos(values);
  }
  const start = givenPos.get(1)!;

  // Ближайшая подсказка строго больше k — для отсечения по манхэттену/чётности.
  const hintValues = [...givenPos.keys()].sort((a, b) => a - b);
  const nextHintVal = new Int32Array(TOTAL + 1).fill(-1);
  const nextHintCell = new Int32Array(TOTAL + 1).fill(-1);
  let ptr = 0;
  for (let k = 1; k <= TOTAL; k++) {
    while (ptr < hintValues.length && hintValues[ptr]! <= k) ptr++;
    if (ptr < hintValues.length) {
      nextHintVal[k] = hintValues[ptr]!;
      nextHintCell[k] = givenPos.get(hintValues[ptr]!)!;
    }
  }

  const used = new Uint8Array(TOTAL);
  const place = new Int32Array(TOTAL + 1);
  let count = 0;
  let steps = 0;
  let exhausted = false;

  const dfs = (k: number): void => {
    if (count >= limit || exhausted) return;
    if (++steps > STEP_BUDGET) {
      exhausted = true;
      return;
    }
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
      candidates = neighbors[prev]!.filter((c) => used[c] === 0 && values[c] === 0);
    }
    const goalVal = nextHintVal[k]!;
    const goalCell = nextHintCell[k]!;
    for (const c of candidates) {
      if (goalCell >= 0) {
        const gap = goalVal - k;
        const d = Math.abs(rowOf[c]! - rowOf[goalCell]!) + Math.abs(colOf[c]! - colOf[goalCell]!);
        if (d > gap || (gap - d) % 2 !== 0) continue;
      }
      used[c] = 1;
      place[k] = c;
      dfs(k + 1);
      used[c] = 0;
      if (count >= limit || exhausted) return;
    }
  };

  used[start] = 1;
  place[1] = start;
  dfs(2);
  if (exhausted) return limit; // не доказали единственность в бюджете — брак
  return count;
}

/* ---------- генерация ---------- */

function toRows(grid: number[]): number[][] {
  const rows: number[][] = [];
  for (let r = 0; r < SIZE; r++) {
    rows.push(grid.slice(r * SIZE, (r + 1) * SIZE));
  }
  return rows;
}

// Детерминированный порядок всех комбинаций «уровень × маска» для seed.
function shuffledCombos(seed: number): { di: number; mi: number }[] {
  const combos: { di: number; mi: number }[] = [];
  DIFFICULTIES.forEach((d, di) => {
    d.masks.forEach((_mask, mi) => combos.push({ di, mi }));
  });
  const pick = mulberry32(seed >>> 0);
  for (let i = combos.length - 1; i > 0; i--) {
    const j = Math.floor(pick() * (i + 1));
    [combos[i], combos[j]] = [combos[j]!, combos[i]!];
  }
  return combos;
}

/** Дешёвый прогноз уровня дня (без тяжёлой генерации) — для списка дней. */
export function pickCombo(seed: number): LevelInfo {
  const { di } = shuffledCombos(seed)[0]!;
  const spec = DIFFICULTIES[di]!;
  return { title: spec.title, open: spec.open };
}

/**
 * Попытка сгенерировать головоломку для конкретной маски.
 * Возвращает null, если за MAX_ATTEMPTS_PER_MASK попыток путь не дал
 * единственного решения.
 */
export function tryGenerateCombo(
  seed: number,
  difficultyIndex: number,
  maskIndex: number,
): GeneratedPuzzle | null {
  const spec = DIFFICULTIES[difficultyIndex];
  const rows = spec?.masks[maskIndex];
  if (!spec || !rows) return null;

  const open = maskCells(rows, spec.open, `${spec.id}#${maskIndex}`);
  const rand = mulberry32((seed + (difficultyIndex * 3 + maskIndex + 1) * 104729) >>> 0);

  const path = snakePath();
  const pos = new Int32Array(TOTAL);
  backbite(path, pos, rand, 100_000);

  for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_MASK; attempt++) {
    if (attempt > 0) backbite(path, pos, rand, 2_000);

    // Решателю нужен якорь: число 1 или 81 должно стоять в открытой клетке.
    if (!open[path[0]!] && !open[path[TOTAL - 1]!]) continue;

    const solutionFlat: number[] = new Array<number>(TOTAL).fill(0);
    path.forEach((cell, i) => {
      solutionFlat[cell] = i + 1;
    });
    const givens = solutionFlat.map((v, c) => (open[c] ? v : 0));

    if (countSolutions(givens, 2) !== 1) continue;

    // Контроль: путь действительно гамильтонов.
    for (let i = 1; i < TOTAL; i++) {
      if (!neighbors[path[i - 1]!]!.includes(path[i]!)) {
        throw new Error('backbite сломал путь');
      }
    }

    return {
      seed,
      difficulty: spec.id,
      title: spec.title,
      maskIndex,
      size: SIZE,
      open: spec.open,
      attempts: attempt + 1,
      initial: toRows(givens),
      solution: toRows(solutionFlat),
    };
  }
  return null;
}

/**
 * Генерация головоломки из seed: детерминированный выбор уровня и маски,
 * при неудаче — перебор остальных комбинаций в той же последовательности.
 * Один seed — всегда одна и та же головоломка.
 */
export function generatePuzzle(seed: number): GeneratedPuzzle {
  for (const { di, mi } of shuffledCombos(seed)) {
    const puzzle = tryGenerateCombo(seed, di, mi);
    if (puzzle) return puzzle;
  }
  throw new Error('Ни одна маска не дала единственное решение — попробуйте другой seed');
}
