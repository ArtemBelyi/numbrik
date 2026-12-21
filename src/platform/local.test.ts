import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STORAGE_KEY } from '../core/consts.ts';
import { generatePuzzle } from '../core/generator.ts';
import { createLocalPlatform } from './local.ts';

const PROFILE_KEY = 'numbrik:profile';

function memoryStorage(values = new Map<string, string>()) {
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

test('local platform exposes the language and has no authorization or ranking', async () => {
  const { platform } = createLocalPlatform({
    lang: 'en-US',
    getStorage: () => memoryStorage(),
    onStorageUnavailable: () => {},
  });
  await platform.init();
  assert.equal(platform.name, 'local');
  assert.equal(platform.lang, 'en-US');
  assert.equal(platform.isAuthorized(), false);
  assert.equal(await platform.authorize(), false);
  assert.equal(platform.playerName(), null);
  await platform.submitScore('xp', 100);
  assert.deepEqual(await platform.getLeaderboard('xp', { top: 10, around: 3 }), { status: 'unavailable' });
});

test('profile persists separately from daily puzzles and survives pruning', async () => {
  const storage = memoryStorage();
  const options = { lang: 'ru', getStorage: () => storage, onStorageUnavailable: () => {} };
  const { platform, dayStorage } = createLocalPlatform(options);
  const profile = { version: 1, xp: 120, solvedDays: { 20261205: { points: 120 } } };
  await platform.saveProfile(profile);
  const puzzle = generatePuzzle(20261205);
  dayStorage.save(puzzle, null);
  assert.deepEqual(dayStorage.read(puzzle.seed), { puzzle, progress: null });
  dayStorage.prune(puzzle.seed + 1);
  assert.equal(dayStorage.read(puzzle.seed), null);
  assert.equal(storage.getItem(STORAGE_KEY), '{"days":{}}');
  assert.equal(storage.getItem(PROFILE_KEY), JSON.stringify(profile));
  assert.deepEqual(await createLocalPlatform(options).platform.loadProfile(), profile);
});

test('missing, corrupt and unversioned profiles are ignored', async () => {
  for (const raw of [null, '{unfinished', 'null', '[]', '{}', '{"version":"1"}', '{"version":0}']) {
    const storage = memoryStorage(raw === null ? undefined : new Map([[PROFILE_KEY, raw]]));
    const { platform } = createLocalPlatform({
      lang: 'ru',
      getStorage: () => storage,
      onStorageUnavailable: () => assert.fail('invalid data is not a storage failure'),
    });
    assert.equal(await platform.loadProfile(), null);
  }
});

test('when storage cannot be accessed, the platform still saves profiles in memory', async () => {
  const failures: boolean[] = [];
  const { platform } = createLocalPlatform({
    lang: 'ru',
    getStorage: () => { throw new Error('Storage unavailable'); },
    onStorageUnavailable: (value) => failures.push(value),
  });
  await platform.init();
  assert.equal(await platform.loadProfile(), null);
  const profile = { version: 1, xp: 50 };
  await platform.saveProfile(profile);
  assert.deepEqual(await platform.loadProfile(), profile);
  assert.deepEqual(failures, [true]);
});

test('successful writes to the day cache do not clear a profile storage warning', async () => {
  const failures: boolean[] = [];
  const storage = memoryStorage();
  let profileWriteBlocked = true;
  const { platform, dayStorage } = createLocalPlatform({
    lang: 'ru',
    getStorage: () => ({
      ...storage,
      setItem(key, value) {
        if (key === PROFILE_KEY && profileWriteBlocked) throw new Error('Quota exceeded');
        storage.setItem(key, value);
      },
    }),
    onStorageUnavailable: (value) => failures.push(value),
  });
  const profile = { version: 1, xp: 80 };
  await platform.saveProfile(profile);
  dayStorage.save(generatePuzzle(20261205), null);
  assert.deepEqual(failures, [true]);
  assert.deepEqual(await platform.loadProfile(), profile);
  assert.equal(storage.getItem(PROFILE_KEY), null);

  profileWriteBlocked = false;
  await platform.saveProfile(profile);
  assert.deepEqual(failures, [true, false]);
  assert.equal(storage.getItem(PROFILE_KEY), JSON.stringify(profile));
});
