// Чистые типы данных (план, этап 2). Формат levels.json зафиксирован:
// менять только с согласованием и повышением version.

/** Сложность уровня. */
export type Difficulty = 'easy' | 'medium' | 'hard';

/**
 * Плоская сетка длиной size * size.
 * Индекс клетки: i = row * size + col.
 * В grid значение 0 — пустая клетка, ненулевое — подсказка.
 */
export type Grid = number[];

/** Индекс клетки (0 … size*size - 1). */
export type CellIndex = number;

export interface Level {
  /** Уникальный стабильный id: прогресс игрока хранится по нему. */
  id: number;
  /** Размер стороны сетки N (4, 5, 6, 7). */
  size: number;
  difficulty: Difficulty;
  /** Оценка сложности (план, 1.5); сортировка внутри размера. */
  score: number;
  /** Начальная расстановка: 0 = пусто, иначе подсказка. */
  grid: Grid;
  /** Полное решение: перестановка чисел 1 … N². */
  solution: Grid;
}

export interface LevelsFile {
  /** Версия формата; повышается только при несовместимых изменениях. */
  version: number;
  levels: Level[];
}
