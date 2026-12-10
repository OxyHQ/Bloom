/** @jest-environment jsdom */
// `SessionStore` on the DOM (`stdlib/Bloom/stores.ts`, kind `session`): the tab's `sessionStorage` under its own namespace,
// never `localStorage`, never the native module.

import {
  storageGet,
  storageIsNative,
  storageKeys,
  storageSet,
} from '../../../../stdlib/Bloom/stores';

test('a session value lives in the tab’s sessionStorage, namespaced, and nowhere else', () => {
  storageSet('session', 'checkout', 'link:l_1', '{"id":"cs_1"}');
  expect(sessionStorage.getItem('bloom.session:checkout:link:l_1')).toBe('{"id":"cs_1"}');
  expect(localStorage.length).toBe(0);
  expect(storageGet('session', 'checkout', 'link:l_1')).toBe('{"id":"cs_1"}');
  expect(storageKeys('session', 'checkout')).toEqual(['link:l_1']);
  expect(storageKeys('session', 'other')).toEqual([]);
  storageSet('session', 'checkout', 'link:l_1', undefined);
  expect(storageGet('session', 'checkout', 'link:l_1')).toBeUndefined();
  expect(sessionStorage.length).toBe(0);
});

test('no native module ever holds it', () => {
  expect(storageIsNative('session')).toBe(false);
});
