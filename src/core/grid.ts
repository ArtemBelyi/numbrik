// src/core/grid.ts — базовые примитивы сетки (план, 1.1). БЕЗ DOM и Node API.
//
// Запланированный API (реализация на этапе 1):
//   neighbors(i, N): CellIndex[]   — до 4 соседей по сторонам (без диагоналей)
//   manhattan(a, b, N): number     — манхэттенское расстояние между клетками
//   parity(i, N): 0 | 1            — (row + col) % 2, «цвет» клетки
//
// Инвариант чётности: parity(cell(n)) = (parity(cell(1)) + n - 1) % 2.

export {};
