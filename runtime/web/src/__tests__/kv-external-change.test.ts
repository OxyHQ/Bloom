/** @jest-environment jsdom */
// `KeyValueStore.onExternalChange` on the DOM (`stdlib/Bloom/stores.ts`, `storageObserve`): another tab's write of a key reaches a tab
// that read it (the browser's `storage` event), so a stale tab's state follows it instead of writing its old copy back.

import { storageObserve, storageSet } from '../../../../stdlib/Bloom/stores';

/** Another tab of the origin writing `key` of `localStorage`: the event this tab gets (a tab never gets one for its own writes). */
const otherTabWrites = (key: string, value: string | null) => {
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  window.dispatchEvent(
    new StorageEvent('storage', { key, newValue: value, storageArea: localStorage }),
  );
};

afterEach(() => localStorage.clear());

test('another tab’s write of the key is told, and only that key’s', () => {
  const told: (string | undefined)[] = [];
  const stop = storageObserve('kv', 'mention.shell', 'tabsHidden', (value) => told.push(value));
  otherTabWrites('bloom.kv:mention.shell:tabsHidden', 'true');
  otherTabWrites('bloom.kv:mention.shell:deck:anonymous', 'true');
  otherTabWrites('bloom.kv:other:tabsHidden', 'false');
  otherTabWrites('bloom.kv:mention.shell:tabsHidden', null);
  expect(told).toEqual(['true', undefined]);
  stop();
  otherTabWrites('bloom.kv:mention.shell:tabsHidden', 'true');
  expect(told).toEqual(['true', undefined]);
});

test('this tab’s own writes are not told: the browser sends their event to the other tabs only', () => {
  const told: (string | undefined)[] = [];
  const stop = storageObserve('kv', 'prefs', 'k', (value) => told.push(value));
  storageSet('kv', 'prefs', 'k', 'v');
  expect(told).toEqual([]);
  stop();
});

test('a clear() in another tab is told as the value now there', () => {
  const told: (string | undefined)[] = [];
  localStorage.setItem('bloom.kv:prefs:k', 'v');
  const stop = storageObserve('kv', 'prefs', 'k', (value) => told.push(value));
  localStorage.clear();
  window.dispatchEvent(new StorageEvent('storage', { key: null, storageArea: localStorage }));
  expect(told).toEqual([undefined]);
  stop();
});
