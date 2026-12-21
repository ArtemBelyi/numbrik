import { TOTAL, SIZE, DIFFICULTIES, STEP_BUDGET, MAX_ATTEMPTS_PER_MASK } from "./consts.ts";
import type { Difficulty, GeneratedPuzzle } from "./types.ts";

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

function reversePath(path: number[], left: number, right: number, pos?: Int32Array): void {
  while (left < right) {
    const a = path[left]!;
    const b = path[right]!;
    path[left] = b;
    path[right] = a;
    if (pos) {
      pos[a] = right;
      pos[b] = left;
    }
    left++;
    right--;
  }
}

// Backbite: берём случайный конец пути и случайного его соседа, разворачиваем.
function backbite(path: number[], pos: Int32Array, rand: () => number, iters: number): void {
  for (let iter = 0; iter < iters; iter++) {
    const fromStart = rand() < 0.5;
    const end = fromStart ? path[0]! : path[TOTAL - 1]!;
    const nbs = neighbors[end]!;
    const u = nbs[Math.floor(rand() * nbs.length)]!;
    const k = pos[u]!;
    if (fromStart) {
      if (k <= 1) continue;
      // [начало, хвост] → [развёрнутый хвост, начало] без временных массивов.
      reversePath(path, 0, TOTAL - 1);
      reversePath(path, TOTAL - k, TOTAL - 1);
      for (let i = 0; i < TOTAL; i++) pos[path[i]!] = i;
    } else {
      if (k >= TOTAL - 2) continue;
      reversePath(path, k + 1, TOTAL - 1, pos);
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

function countSolutions(givens: number[]): number {
  const limit = 2;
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
    const adjacent = neighbors[prev]!;
    if (fixed !== undefined && !adjacent.includes(fixed)) return;
    const nCandidates = fixed === undefined ? adjacent.length : 1;
    const goalVal = nextHintVal[k]!;
    const goalCell = nextHintCell[k]!;
    for (let i = 0; i < nCandidates; i++) {
      const c = fixed ?? adjacent[i]!;
      if (used[c] !== 0 || (fixed === undefined && values[c] !== 0)) continue;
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

export interface ComboSample {
  difficulty: Difficulty;
  maskIndex: number;
  attempts: number;
  backbiteMs: number;
  solverMs: number;
  found: boolean;
}

type MeasureCombo = (sample: ComboSample) => void;

/**
 * Попытка сгенерировать головоломку для конкретной маски.
 * Возвращает null, если за MAX_ATTEMPTS_PER_MASK попыток путь не дал
 * единственного решения.
 */
export function tryGenerateCombo(
  seed: number,
  difficultyIndex: number,
  maskIndex: number,
  measure?: MeasureCombo,
): GeneratedPuzzle | null {
  const spec = DIFFICULTIES[difficultyIndex];
  const rows = spec?.masks[maskIndex];
  if (!spec || !rows) return null;

  const open = maskCells(rows, spec.open, `${spec.id}#${maskIndex}`);
  const rand = mulberry32((seed + (difficultyIndex * 3 + maskIndex + 1) * 104729) >>> 0);

  const path = snakePath();
  const pos = new Int32Array(TOTAL);
  for (let i = 0; i < TOTAL; i++) pos[path[i]!] = i;
  let backbiteStart = measure ? performance.now() : 0;
  backbite(path, pos, rand, 100_000);
  let backbiteMs = measure ? performance.now() - backbiteStart : 0;
  let solverMs = 0;

  const report = (attempts: number, found: boolean) => {
    measure?.({ difficulty: spec.id, maskIndex, attempts, backbiteMs, solverMs, found });
  };

  for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_MASK; attempt++) {
    if (attempt > 0) {
      if (measure) backbiteStart = performance.now();
      backbite(path, pos, rand, 2_000);
      if (measure) backbiteMs += performance.now() - backbiteStart;
    }

    // Решателю нужен якорь: число 1 или 81 должно стоять в открытой клетке.
    if (!open[path[0]!] && !open[path[TOTAL - 1]!]) continue;

    const solutionFlat: number[] = new Array<number>(TOTAL).fill(0);
    path.forEach((cell, i) => {
      solutionFlat[cell] = i + 1;
    });
    const givens = solutionFlat.map((v, c) => (open[c] ? v : 0));

    const solverStart = measure ? performance.now() : 0;
    const count = countSolutions(givens);
    if (measure) solverMs += performance.now() - solverStart;
    if (count !== 1) continue;

    // Контроль: путь действительно гамильтонов.
    for (let i = 1; i < TOTAL; i++) {
      if (!neighbors[path[i - 1]!]!.includes(path[i]!)) {
        throw new Error('backbite сломал путь');
      }
    }

    report(attempt + 1, true);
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
  report(MAX_ATTEMPTS_PER_MASK, false);
  return null;
}

/**
 * Генерация головоломки из seed: детерминированный выбор уровня и маски,
 * при неудаче — перебор остальных комбинаций в той же последовательности.
 * Один seed — всегда одна и та же головоломка.
 */
export function generatePuzzle(seed: number, measure?: MeasureCombo): GeneratedPuzzle {
  for (const { di, mi } of shuffledCombos(seed)) {
    const puzzle = tryGenerateCombo(seed, di, mi, measure);
    if (puzzle) return puzzle;
  }
  throw new Error('Ни одна маска не дала единственное решение — попробуйте другой seed');
}
