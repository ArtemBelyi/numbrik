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
    won: boolean;
    elapsedMs: number;
}

export interface DayRecord {
    puzzle: GeneratedPuzzle;
    progress: GameProgress | null;
}

export interface LevelInfo {
    title: string;
    open: number;
}

export type DayStatus = 'won' | 'started' | 'new';

export type StatusKind = 'info' | 'error' | 'success';

export interface DayMeta {
    info: LevelInfo | null;
    status: DayStatus;
}

export interface WorkerRequest {
    seed: number;
}

export type WorkerResponse =
    | { seed: number; ok: true; puzzle: GeneratedPuzzle }
    | { seed: number; ok: false; error: string };
