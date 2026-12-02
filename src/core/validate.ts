// src/core/validate.ts — проверки решения, общие для игры и тестов (план, этап 2).
// БЕЗ DOM и Node API.
//
// Запланированный API (реализация на этапе 2):
//   validateLevelsFile(data: unknown): LevelsFile — дешёвая структурная проверка
//     при загрузке (длины массивов, значения 0…N², version);
//   findConflicts(cells: Grid, N: number): Set<CellIndex> — клетки с ошибкой:
//     дубли чисел; n и n±1 размещены, но не соседствуют;
//   isSolved(cells: Grid, N: number): boolean — всё заполнено, конфликтов нет.
//
// Тяжёлую проверку единственности делает только tools/verify.ts.

export {};
