// src/core/rng.ts — детерминированный ГСЧ (план, 1.1). БЕЗ DOM и Node API.
//
// Запланированный API (реализация на этапе 1):
//   mulberry32(seed): () => number — ГСЧ в [0, 1)
//   hashSeed(masterSeed, size, index): number — seed уровня
//
// Правило: Math.random() запрещён во всём генераторе;
// любой уровень воспроизводится по seed.

export {};
