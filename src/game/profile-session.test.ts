import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createProfile } from '../core/profile.ts';
import { createLocalPlatform } from '../platform/local.ts';
import { createStore } from '../state/store.ts';
import { connectProfile } from './profile-session.ts';

const KEY = 'numbrik:profile';

function setup(raw: string | null) {
  const values = new Map(raw === null ? [] : [[KEY, raw]]);
  const writes: string[] = [];
  const { platform } = createLocalPlatform({
    lang: 'ru',
    onStorageUnavailable: () => {},
    getStorage: () => ({
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => {
        writes.push(key);
        values.set(key, value);
      },
    }),
  });
  return { store: createStore(), platform, values, writes };
}

test('a session loads validated data and persists only changes to the profile', async () => {
  const profile = { ...createProfile(), xp: 50 };
  const saved = JSON.stringify({ ...profile, stats: { ...profile.stats, streak: -1 } });
  const { store, platform, writes, values } = setup(saved);
  await connectProfile(store, platform);
  assert.deepEqual(store.get().profile, profile);
  store.update({ phase: 'playing', elapsedMs: 1000 });
  assert.deepEqual(writes, []);
  assert.equal(values.get(KEY), saved);

  const nextProfile = { ...store.get().profile, xp: 75 };
  store.update({ profile: nextProfile });
  assert.deepEqual(writes, [KEY]);
  assert.equal(values.get(KEY), JSON.stringify(nextProfile));

  const reloaded = setup(values.get(KEY) ?? null);
  await connectProfile(reloaded.store, reloaded.platform);
  assert.deepEqual(reloaded.store.get().profile, nextProfile);
  assert.deepEqual(reloaded.writes, []);
});

test('corrupt JSON uses defaults and is repaired on the next profile change', async () => {
  const { store, platform, writes, values } = setup('{broken');
  await connectProfile(store, platform);
  assert.deepEqual(store.get().profile, createProfile());
  assert.equal(values.get(KEY), '{broken');
  const nextProfile = { ...store.get().profile, xp: 10 };
  store.update({ profile: nextProfile });
  assert.deepEqual(writes, [KEY]);
  assert.equal(values.get(KEY), JSON.stringify(nextProfile));
});

test('a newer profile stays untouched even when the in-memory profile changes', async () => {
  const newer = JSON.stringify({ version: 2, xp: 450, futureField: true });
  const { store, platform, values, writes } = setup(newer);
  await connectProfile(store, platform);
  assert.deepEqual(store.get().profile, createProfile());
  store.update({ profile: { ...store.get().profile, xp: 10 } });
  assert.equal(store.get().profile.xp, 10);
  assert.deepEqual(writes, []);
  assert.equal(values.get(KEY), newer);
});
