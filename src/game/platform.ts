// src/game/platform.ts — тонкая обёртка над платформой (план, этапы 0.5 и 4.1).
// Весь доступ к SDK, серверному времени и хранению — ТОЛЬКО через неё.
//
// На этапе 0/3 работает локальная реализация (заглушка поверх localStorage).
// На этапе 4 добавляется реализация поверх SDK Яндекс Игр;
// в npm run dev (без SDK) автоматически используется локальная.

/** Прогресс игрока (MVP; таймер/сундуки/ежедневная добавятся позже). */
export interface Progress {
  /** id пройденных уровней. */
  completed: number[];
  /** Лучшее время (мс) по id уровня. */
  bestTimes: Record<number, number>;
  /** Число подсказок по id уровня. */
  hintsUsed: Record<number, number>;
}

export type Lang = 'ru' | 'en';

/** Контракт платформы: структура сразу рассчитана на SDK (план, 4.1). */
export interface Platform {
  /** Инициализация; на этапе 4 — также сигнал готовности (LoadingAPI.ready()). */
  init(): Promise<void>;
  loadProgress(): Promise<Progress | null>;
  saveProgress(progress: Progress): Promise<void>;
  /**
   * Серверное время в мс. null — время недоступно (оффлайн/локальная отладка);
   * подставлять Date.now() устройства вместо него запрещено (план, «Будущее 1»).
   */
  getTime(): Promise<number | null>;
  getLang(): Lang;
}

// TODO(этап 0/3): createLocalPlatform() — заглушка поверх localStorage.
// TODO(этап 4): createYandexPlatform() — реализация поверх SDK.

export {};
