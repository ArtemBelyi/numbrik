// Чистая логика генерации головоломок Numbrik — БЕЗ DOM и Node API.
// Используется клиентом (игра дня) и CLI tools/generate-puzzle.ts.
//
// Принцип:
//   1. три уровня сложности, у каждого по три фиксированные маски открытых
//      клеток (рисунок одинаков для всех головоломок маски);
//   2. из seed детерминированно выбираются уровень и маска (порядок всех 9
//      комбинаций тасуется Фишером–Йетсом; при сбое маски берётся следующая);
//   3. строится случайный гамильтонов путь (backbite, ГСЧ mulberry32);
//   4. числа в клетках маски — подсказки; решатель считает решения; если
//      решение не единственное, путь эволюционирует следующими итерациями
//      backbite и проверка повторяется;
//   5. якорь решателя — число 1 или 81 обязано попасть в открытую клетку;
//   6. защита от зависаний: решатель отсекает заведомо тупиковые ветки
//      (манхэттен + чётность до следующей подсказки) и ограничен бюджетом
//      шагов; бюджет исчерпан — путь бракуется. Всё детерминировано:
//      один seed всегда даёт одну и ту же головоломку на любом устройстве.

export type Difficulty = 'easy' | 'medium' | 'hard';

export interface GeneratedPuzzle {
  seed: number;
  difficulty: Difficulty;
  title: string;
  maskIndex: number;
  size: number;
  open: number;
  attempts: number;
  /** Начальное поле: 0 — закрытая клетка, число — подсказка. */
  initial: number[][];
  /** Полное решение: перестановка 1…81. */
  solution: number[][];
}

interface DifficultySpec {
  id: Difficulty;
  title: string;
  /** Сколько клеток открывает каждая маска уровня. */
  open: number;
  /** Маски: SIZE строк по SIZE символов, '1' — открытая клетка. */
  masks: string[][];
}

export const SIZE = 9;
const TOTAL = SIZE * SIZE;

/** Попыток сдвинуть путь на одной маске, прежде чем взять следующую комбинацию. */
const MAX_ATTEMPTS_PER_MASK = 150;
/** Бюджет шагов DFS на одну проверку единственности (защита от экспоненциального взрыва). */
const STEP_BUDGET = 100_000;

export const DIFFICULTIES: DifficultySpec[] = [
  {
    id: 'easy',
    title: 'Лёгкий',
    open: 28,
    masks: [
      [
        // кольцо + 4 внутренние точки
        '000000000',
        '011111110',
        '010000010',
        '010101010',
        '010000010',
        '010101010',
        '010000010',
        '011111110',
        '000000000',
      ],
      [
        // кольцо + углы
        '100000001',
        '011111110',
        '010000010',
        '010000010',
        '010000010',
        '010000010',
        '010000010',
        '011111110',
        '100000001',
      ],
      [
        // внешняя рамка без углов
        '011111110',
        '100000001',
        '100000001',
        '100000001',
        '100000001',
        '100000001',
        '100000001',
        '100000001',
        '011111110',
      ],
    ],
  },
  {
    id: 'medium',
    title: 'Средний',
    open: 24,
    masks: [
      [
        // внутреннее кольцо
        '000000000',
        '011111110',
        '010000010',
        '010000010',
        '010000010',
        '010000010',
        '010000010',
        '011111110',
        '000000000',
      ],
      [
        // два вложенных ромба
        '000010000',
        '000101000',
        '001010100',
        '010101010',
        '101000101',
        '010101010',
        '001010100',
        '000101000',
        '000010000',
      ],
      [
        // точечная сетка без центра
        '101010101',
        '000000000',
        '101010101',
        '000000000',
        '101000101',
        '000000000',
        '101010101',
        '000000000',
        '101010101',
      ],
    ],
  },
  {
    id: 'hard',
    title: 'Сложный',
    open: 20,
    masks: [
      [
        // ромб
        '001000100',
        '010101010',
        '100000001',
        '010000010',
        '000000000',
        '010000010',
        '100000001',
        '010101010',
        '001000100',
      ],
      [
        // ромб альтернативный
        '000000000',
        '010101010',
        '001010100',
        '010000010',
        '001000100',
        '010000010',
        '001010100',
        '010101010',
        '000000000',
      ],
      [
        // диагональный крест без центра + середины сторон
        '100010001',
        '010000010',
        '001000100',
        '000101000',
        '100000001',
        '000101000',
        '001000100',
        '010000010',
        '100010001',
      ],
    ],
  },
];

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

/** Seed «игры дня»: локальная дата YYYYMMDD. Одна дата — одна головоломка у всех игроков. */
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

// Backbite: берём случайный конец пути и случайного его соседа, разворачиваем
// часть пути так, что сосед становится новым концом. Путь остаётся гамильтоновым.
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

// Сколько решений у расстановки подсказок (счёт обрывается на limit).
// Отсечения, гарантирующие быструю работу:
//   * число-подсказка обязана встать ровно в свою клетку;
//   * после постановки числа k в клетку c следующая подсказка G должна быть
//     достижима: манхэттен(c, G) <= G - k и той же чётности;
//   * бюджет шагов STEP_BUDGET: исчерпан — результат «не меньше limit»
//     (путь бракуется, детерминизм сохраняется).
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
export function pickCombo(seed: number): { title: string; open: number } {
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
