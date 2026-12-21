import { DIFFICULTIES, SIZE, STORAGE_KEY, TOTAL } from '../core/consts.ts';
import { hasSavedProgress, isCellValue } from '../core/game-rules.ts';
import type { DayRecord, GameProgress, GeneratedPuzzle } from '../core/types.ts';

type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isGrid(value: unknown): value is number[][] {
  return Array.isArray(value) && value.length === SIZE &&
    value.every((row: unknown) => Array.isArray(row) && row.length === SIZE && row.every(isCellValue));
}

function readPuzzle(value: unknown, seed: number): GeneratedPuzzle | null {
  if (!isRecord(value) || value.seed !== seed || !finiteNumber(value.open) ||
      !isGrid(value.initial) || !isGrid(value.solution)) return null;

  const difficulty = DIFFICULTIES.find(({ id }) => id === value.difficulty)?.id;
  if (!difficulty) return null;

  return {
    seed,
    difficulty,
    title: typeof value.title === 'string' ? value.title : '',
    maskIndex: finiteNumber(value.maskIndex) ? value.maskIndex : 0,
    size: SIZE,
    open: value.open,
    attempts: finiteNumber(value.attempts) ? value.attempts : 0,
    initial: value.initial,
    solution: value.solution,
  };
}

function isHintIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < TOTAL;
}

function readProgress(value: unknown): GameProgress | null {
  if (!isRecord(value) || !Array.isArray(value.cells) ||
      value.cells.length !== TOTAL || !value.cells.every(finiteNumber)) return null;

  return {
    cells: value.cells.map((cell) => isCellValue(cell) ? cell : 0),
    hinted: Array.isArray(value.hinted) && value.hinted.every(finiteNumber)
      ? value.hinted.filter(isHintIndex)
      : [],
    won: value.won === true,
    elapsedMs: finiteNumber(value.elapsedMs) && value.elapsedMs >= 0 ? Math.floor(value.elapsedMs) : 0,
  };
}

export function createDayStorage(getStorage: () => StorageAccess, setUnavailable: (unavailable: boolean) => void) {
  const days = loadDays();

  function loadDays(): Record<string, unknown> {
    let raw: string | null;
    try {
      raw = getStorage().getItem(STORAGE_KEY);
    } catch {
      setUnavailable(true);
      return {};
    }
    if (!raw) return {};

    try {
      const data: unknown = JSON.parse(raw);
      return isRecord(data) && isRecord(data.days) ? data.days : {};
    } catch {
      return {};
    }
  }

  function persist(): void {
    try {
      getStorage().setItem(STORAGE_KEY, JSON.stringify({ days }));
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    }
  }

  function read(seed: number): DayRecord | null {
    const entry = days[String(seed)];
    if (!isRecord(entry)) return null;
    const puzzle = readPuzzle(entry.puzzle, seed);
    if (!puzzle) return null;

    const progress = readProgress(entry.progress);
    return {
      puzzle,
      progress: progress && hasSavedProgress(puzzle.initial.flat(), progress) ? progress : null,
    };
  }

  function save(puzzle: GeneratedPuzzle, progress: GameProgress | null): void {
    days[String(puzzle.seed)] = { puzzle, progress } satisfies DayRecord;
    persist();
  }

  function prune(cutoff: number): void {
    let changed = false;
    for (const key of Object.keys(days)) {
      const seed = Number(key);
      if (!Number.isInteger(seed) || seed < cutoff) {
        delete days[key];
        changed = true;
      }
    }
    if (changed) persist();
  }

  return { read, save, prune };
}
