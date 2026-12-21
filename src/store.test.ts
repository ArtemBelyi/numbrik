import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStore } from './state/store.ts';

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
