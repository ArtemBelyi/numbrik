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

export interface DifficultySpec {
    id: Difficulty;
    title: string;
    /** Сколько клеток открывает каждая маска уровня. */
    open: number;
    /** Маски: SIZE строк по SIZE символов, '1' — открытая клетка. */
    masks: string[][];
}

export interface GameProgress {
    cells: number[];
    hinted: number[];
    hints: number;
    won: boolean;
}

export interface DayRecord {
    puzzle: GeneratedPuzzle;
    progress: GameProgress | null;
}

export interface DailyStore {
    days: Record<string, DayRecord>;
}

/** Валидированная запись дня для чтения из хранилища. */
export interface StoredDay {
    puzzle: GeneratedPuzzle | null;
    progress: GameProgress | null;
}

export interface LevelInfo {
    title: string;
    open: number;
}

export type DayStatus = 'won' | 'started' | 'new';

export type StatusKind = 'info' | 'error' | 'success';

export interface DayMeta extends LevelInfo {
    status: DayStatus;
}

export interface DayUi {
    btn: HTMLButtonElement;
    sub: HTMLElement;
    status: HTMLElement;
}

export interface WorkerRequest {
    seed: number;
}

export type WorkerResponse =
    | { seed: number; ok: true; puzzle: GeneratedPuzzle }
    | { seed: number; ok: false; error: string };
