import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from './store.ts';

test('store publishes snapshots and stops notifying unsubscribed listeners', () => {
  const store = createStore();
  const initial = store.get();
  let notifications = 0;
  const unsubscribe = store.subscribe((state, previous) => {
    notifications++;
    assert.equal(previous, initial);
    assert.equal(state, store.get());
    assert.equal(state.busy, true);
    assert.equal(state.phase, 'ready');
  });

  store.update({ busy: true });
  unsubscribe();
  store.update({ busy: false });

  assert.equal(notifications, 1);
  assert.equal(initial.busy, false);
  assert.equal(store.get().busy, false);
  assert.equal(createStore().get().party, null);
});

test('each store starts with its own profile', () => {
  const first = createStore().get().profile;
  const second = createStore().get().profile;
  assert.equal(first.version, 1);
  assert.notEqual(first, second);
  assert.notEqual(first.stats, second.stats);
});
