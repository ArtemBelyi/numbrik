import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectPlatform } from './index.ts';

function options(getYaGames: () => unknown) {
  const values = new Map<string, string>();
  return {
    lang: 'ru-RU',
    getYaGames,
    getStorage: () => ({
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    }),
    onStorageUnavailable: () => {},
  };
}

test('without an SDK, the platform uses the local language and storage', async () => {
  const { platform } = await selectPlatform(options(() => undefined));
  assert.equal(platform.name, 'local');
  assert.equal(platform.lang, 'ru-RU');
  assert.equal(await platform.loadProfile(), null);
});

test('a successful SDK selects Yandex, reads its language and keeps data local', async () => {
  let initCalls = 0;
  const yaGames = {
    sdk: { environment: { i18n: { lang: 'en' } } },
    async init() {
      initCalls++;
      return this.sdk;
    },
  };
  const localOptions = options(() => yaGames);
  const { platform } = await selectPlatform(localOptions);
  assert.equal(platform.name, 'yandex');
  assert.equal(platform.lang, 'en');
  await platform.init();
  assert.equal(initCalls, 1);
  assert.equal(await platform.authorize(), false);
  assert.deepEqual(await platform.getLeaderboard('xp', { top: 10, around: 3 }), { status: 'unavailable' });
  const profile = { version: 1, xp: 100 };
  await platform.saveProfile(profile);
  assert.equal(localOptions.getStorage().getItem('numbrik:profile'), JSON.stringify(profile));
  assert.deepEqual(await platform.loadProfile(), profile);
});

test('missing or invalid SDK language uses the local one', async () => {
  for (const sdk of [{}, { environment: { i18n: { lang: 42 } } }, { environment: { i18n: { lang: ' ' } } }]) {
    const { platform } = await selectPlatform(options(() => ({ init: async () => sdk })));
    assert.equal(platform.name, 'yandex');
    assert.equal(platform.lang, 'ru-RU');
  }
});

test('synchronous errors, rejected promises and malformed SDKs fall back locally', async () => {
  const fail = () => { throw new Error('SDK unavailable'); };
  for (const getYaGames of [
    fail,
    () => ({ init: true }),
    () => ({ init: fail }),
    () => ({ init: async () => fail() }),
    () => ({ init: async () => null }),
    () => ({ init: async () => [] }),
  ]) {
    const { platform } = await selectPlatform(options(getYaGames));
    assert.equal(platform.name, 'local');
    assert.equal(platform.lang, 'ru-RU');
  }
});

test('the 3 second timeout selects local and a late SDK cannot replace it', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let finish: ((sdk: unknown) => void) | undefined;
  const selected = selectPlatform(options(() => ({
    init: () => new Promise<unknown>((resolve) => { finish = resolve; }),
  })));
  let settled = false;
  void selected.then(() => { settled = true; });
  await Promise.resolve();
  assert.ok(finish);

  t.mock.timers.tick(2999);
  await Promise.resolve();
  assert.equal(settled, false);

  t.mock.timers.tick(1);
  const { platform } = await selected;
  assert.equal(platform.name, 'local');
  finish({ environment: { i18n: { lang: 'en' } } });
  await Promise.resolve();
  assert.equal(platform.name, 'local');
  assert.equal(platform.lang, 'ru-RU');
});
