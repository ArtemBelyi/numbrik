// tools/path.ts — генерация гамильтонова пути, алгоритм backbite (план, 1.2).
// Использует только src/core/grid.ts и src/core/rng.ts. Math.random() запрещён.
//
// Запланированный API (реализация на этапе 1):
//   generatePath(N, rnd): number[]        — path[k] = индекс клетки числа k+1
//   backbiteStep(path, posOf, N, rnd)     — один шаг перемешивания
//   pathQuality(path, N)                  — число поворотов / длиннейший прямой участок
//   canonicalForm(path, N)                — каноническая форма среди 8 симметрий сетки
//
// Фильтр качества: поворотов >= 0.5*N*N, прямой участок <= N, иначе путь отбрасывается.

export {};
