import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recentSeeds } from './day-dates.ts';
import { createProfile, migrateProfile, readProfile } from './profile.ts';

test('a new profile has version 1 and empty progress', () => {
  assert.deepEqual(createProfile(), {
    version: 1,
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
  });
});

test('new profiles do not share nested data', () => {
  const first = createProfile();
  first.stats.solvedByDifficulty.easy = 1;
  first.stats.bestTimeMs.easy = 5000;
  first.achievements.first_win = { unlockedAt: 1000 };
  first.solvedDays[20261205] = { difficulty: 'easy', timeMs: 5000, hints: 0, points: 100 };
  first.settings.theme = 'dark';

  const second = createProfile();
  assert.equal(second.stats.solvedByDifficulty.easy, 0);
  assert.deepEqual(second.stats.bestTimeMs, {});
  assert.deepEqual(second.achievements, {});
  assert.deepEqual(second.solvedDays, {});
  assert.equal(second.settings.theme, 'auto');
});

test('version 1 proceeds to field validation without rewriting the payload', () => {
  const raw = { ...createProfile(), xp: 350, solvedDays: { 20260101: { points: 350 } } };
  const result = migrateProfile(raw);
  assert.equal(result.status, 'ready');
  if (result.status === 'ready') assert.equal(result.data, raw);
});

test('migration distinguishes missing, invalid and unsupported versions', () => {
  assert.deepEqual(migrateProfile(null), { status: 'missing' });
  assert.deepEqual(migrateProfile(undefined), { status: 'missing' });
  for (const raw of [0, [], {}, Object.create({ version: 1 }), { version: 0 }, { version: 1.5 }, { version: '1' }]) {
    assert.deepEqual(migrateProfile(raw), { status: 'invalid' });
  }
  assert.deepEqual(migrateProfile({ version: 2, xp: 100 }), { status: 'unsupported', version: 2 });
});

test('a valid profile preserves a full year of solved days without sharing references', () => {
  const profile = createProfile();
  for (const seed of recentSeeds(365, new Date(2026, 11, 31))) {
    profile.solvedDays[seed] = { difficulty: 'hard', timeMs: 120_000, hints: 0, points: 400 };
  }
  profile.achievements.first_win = { unlockedAt: 1767225600000 };
  profile.stats.lastSolvedSeed = 20261231;
  profile.stats.bestTimeMs.hard = 120_000;
  profile.settings = { sound: false, theme: 'dark', lang: 'en-US' };
  profile.xp = 1000;

  const read = readProfile(profile);
  assert.deepEqual(read, { status: 'ready', profile });
  if (read.status !== 'ready') assert.fail('expected a validated profile');
  assert.notEqual(read.profile.solvedDays[20260101], profile.solvedDays[20260101]);
  assert.notEqual(read.profile.settings, profile.settings);
  assert.equal(Object.keys(read.profile.solvedDays).length, 365);
  assert.ok(Buffer.byteLength(JSON.stringify(read.profile)) < 40_000);
});

test('invalid fields fall back independently without discarding valid progress', () => {
  const validDay = { difficulty: 'easy', timeMs: 5000, hints: 0, points: 100 };
  const raw = {
    version: 1,
    xp: 500,
    stats: {
      solved: 5,
      solvedByDifficulty: { easy: 5, medium: -1, hard: '8' },
      hintsUsed: Number.NaN,
      bestTimeMs: { easy: 5000, hard: Infinity, unknown: 10 },
      streak: 2.5,
      bestStreak: 3,
      lastSolvedSeed: 20260229,
      noHintSolved: Number.MAX_SAFE_INTEGER + 1,
    },
    achievements: {
      first_win: { unlockedAt: 1000, extra: true },
      speed_easy: { unlockedAt: -1 },
      streak_7: { unlockedAt: 9_000_000_000_000_000 },
      constructor: { unlockedAt: 1000 },
      ['__proto__']: { unlockedAt: 1000 },
    },
    solvedDays: {
      20240229: { ...validDay, debug: true },
      20260229: validDay,
      20261205: { ...validDay, points: '100' },
      20261206: { ...validDay, difficulty: 'unknown' },
      '020261207': validDay,
      '2.0261208e7': validDay,
    },
    settings: { sound: 'false', theme: 'neon', lang: 'en_US' },
    extra: 'ignored',
  };
  const profile = createProfile();
  profile.xp = 500;
  profile.stats.solved = 5;
  profile.stats.solvedByDifficulty.easy = 5;
  profile.stats.bestTimeMs.easy = 5000;
  profile.stats.bestStreak = 3;
  profile.achievements.first_win = { unlockedAt: 1000 };
  profile.solvedDays[20240229] = { difficulty: 'easy', timeMs: 5000, hints: 0, points: 100 };

  assert.deepEqual(readProfile(raw), { status: 'ready', profile });
});

test('reading a partial v1 profile fills defaults; unknown versions are not read as v1', () => {
  assert.deepEqual(readProfile({ version: 1, stats: null, achievements: [], solvedDays: 'bad' }), {
    status: 'ready',
    profile: createProfile(),
  });
  assert.deepEqual(readProfile({ version: 2 }), { status: 'unsupported', version: 2 });
  assert.deepEqual(readProfile(null), { status: 'missing' });
});
