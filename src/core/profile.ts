import { isDaySeed } from './day-dates.ts';
import type { Difficulty } from './types.ts';

const PROFILE_VERSION = 1;

export type ProfileBlob = Readonly<{ version: number }>;

interface SolvedDay {
  difficulty: Difficulty;
  timeMs: number;
  hints: number;
  points: number;
}

export interface Profile {
  version: typeof PROFILE_VERSION;
  xp: number;
  stats: {
    solved: number;
    solvedByDifficulty: Record<Difficulty, number>;
    hintsUsed: number;
    bestTimeMs: Partial<Record<Difficulty, number>>;
    streak: number;
    bestStreak: number;
    lastSolvedSeed: number | null;
    noHintSolved: number;
    totalPlayMs: number;
  };
  achievements: Record<string, { unlockedAt: number }>;
  solvedDays: Record<number, SolvedDay>;
  settings: {
    sound: boolean;
    theme: 'auto' | 'light' | 'dark';
    lang: string | null;
  };
}

export function createProfile(): Profile {
  return {
    version: PROFILE_VERSION,
    xp: 0,
    stats: {
      solved: 0,
      solvedByDifficulty: { easy: 0, medium: 0, hard: 0 },
      hintsUsed: 0,
      bestTimeMs: {},
      streak: 0,
      bestStreak: 0,
      lastSolvedSeed: null,
      noHintSolved: 0,
      totalPlayMs: 0,
    },
    achievements: {},
    solvedDays: {},
    settings: { sound: true, theme: 'auto', lang: null },
  };
}

type MigrationResult =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'unsupported'; version: number }
  | { status: 'ready'; data: Readonly<Record<string, unknown>> };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isProfileBlob(value: unknown): value is Record<string, unknown> & ProfileBlob {
  if (!isRecord(value) || !Object.hasOwn(value, 'version')) return false;
  const { version } = value;
  return typeof version === 'number' && Number.isSafeInteger(version) && version > 0;
}

/** Only checks the version. A successful result still needs field validation. */
export function migrateProfile(value: unknown): MigrationResult {
  if (value === null || value === undefined) return { status: 'missing' };
  if (!isProfileBlob(value)) return { status: 'invalid' };

  const { version } = value;
  // Version 1 is the first persisted schema. Older migrations can be added here when the schema changes.
  return version === PROFILE_VERSION ? { status: 'ready', data: value } : { status: 'unsupported', version };
}

const difficulties = ['easy', 'medium', 'hard'] as const satisfies readonly Difficulty[];
const counters = ['solved', 'hintsUsed', 'streak', 'bestStreak', 'noHintSolved', 'totalPlayMs'] as const;

function fields(value: unknown): Readonly<Record<string, unknown>> {
  return isRecord(value) ? value : {};
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function readLanguage(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 255) return null;
  try {
    return Intl.getCanonicalLocales(value)[0] ?? null;
  } catch {
    return null;
  }
}

function isDifficulty(value: unknown): value is Difficulty {
  return difficulties.some((difficulty) => difficulty === value);
}

function readSolvedDay(value: unknown): SolvedDay | null {
  const { difficulty, timeMs, hints, points } = fields(value);
  if (!isDifficulty(difficulty) || !isCount(timeMs) || !isCount(hints) || !isCount(points)) return null;

  return { difficulty, timeMs, hints, points };
}

/** Rebuilds v1 data from checked fields; never returns the untrusted payload as a Profile. */
export function readProfile(value: unknown) {
  const migrated = migrateProfile(value);
  if (migrated.status !== 'ready') return migrated;

  const profile = createProfile();
  const { data } = migrated;
  const stats = fields(data.stats);
  if (isCount(data.xp)) profile.xp = data.xp;
  for (const key of counters) {
    const count = stats[key];
    if (isCount(count)) profile.stats[key] = count;
  }
  if (isDaySeed(stats.lastSolvedSeed)) profile.stats.lastSolvedSeed = stats.lastSolvedSeed;
  const solvedByDifficulty = fields(stats.solvedByDifficulty);
  const bestTimeMs = fields(stats.bestTimeMs);
  for (const difficulty of difficulties) {
    const solved = solvedByDifficulty[difficulty];
    const time = bestTimeMs[difficulty];
    if (isCount(solved)) profile.stats.solvedByDifficulty[difficulty] = solved;
    if (isCount(time)) profile.stats.bestTimeMs[difficulty] = time;
  }

  for (const [id, achievement] of Object.entries(fields(data.achievements))) {
    if (!/^[a-z][a-z0-9_]*$/.test(id) || id === 'constructor' || id === 'prototype') continue;
    const { unlockedAt } = fields(achievement);
    if (isCount(unlockedAt) && unlockedAt <= 8_640_000_000_000_000) {
      profile.achievements[id] = { unlockedAt };
    }
  }

  for (const [key, record] of Object.entries(fields(data.solvedDays))) {
    const seed = Number(key);
    if (String(seed) !== key || !isDaySeed(seed)) continue;
    const day = readSolvedDay(record);
    if (day) profile.solvedDays[seed] = day;
  }

  const { sound, theme, lang } = fields(data.settings);
  if (typeof sound === 'boolean') profile.settings.sound = sound;
  if (theme === 'auto' || theme === 'light' || theme === 'dark') profile.settings.theme = theme;
  profile.settings.lang = readLanguage(lang);

  return { status: 'ready' as const, profile };
}
