/** @jest-environment jsdom */
// The page's boot guard (`compiler/crates/bloomc/src/dom.rs`' BOOT_GUARD), run as the page runs it: a script that fails to load (an entry a cache kept, asking for
// a chunk of a release the server no longer has) loads the page again once per address, then says the app could not start; a picture that fails, or an error
// once the app has drawn, is no failure of the app's; and `mount` takes the line away when the app draws after all.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount } from '../core';

const source = readFileSync(
  join(__dirname, '..', '..', '..', '..', 'compiler', 'crates', 'bloomc', 'src', 'dom.rs'),
  'utf8',
);
const guard = JSON.parse(
  source.match(/const BOOT_GUARD: &str = ("(?:[^"\\]|\\.)*");/)![1]!,
) as string;
const KEY = 'bloom.route-views.reloaded';

let reloads = 0;
const listeners: [
  string,
  EventListenerOrEventListenerObject,
  boolean | AddEventListenerOptions | undefined,
][] = [];
const add = window.addEventListener.bind(window);

// jsdom cannot navigate: the guard is handed a location whose reload is counted.
const location = { href: 'https://app.test/hashtag/news', reload: () => (reloads += 1) };

beforeEach(() => {
  reloads = 0;
  sessionStorage.clear();
  document.body.innerHTML = '<div id="bloom-connection"></div><div id="root"></div>';
  window.addEventListener = ((
    type: string,
    fn: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ) => {
    listeners.push([type, fn, options]);
    add(type, fn, options);
  }) as typeof window.addEventListener;
  new Function('location', guard)(location);
  window.addEventListener = add;
});

afterEach(() => {
  for (const [type, fn, options] of listeners.splice(0))
    window.removeEventListener(type, fn, options);
});

function scriptFails(): void {
  const script = document.createElement('script');
  document.head.appendChild(script);
  script.dispatchEvent(new Event('error'));
  script.remove();
}

const failure = () => document.querySelector('#root [data-bloom-boot-failure]');

it('loads the page again once when a script fails before anything is drawn, then says the app could not start', () => {
  scriptFails();
  expect(reloads).toBe(1);
  expect(sessionStorage.getItem(KEY)).toBe('https://app.test/hashtag/news');
  expect(failure()).toBeNull();
  // The load after it fails too: no second reload, the line instead.
  scriptFails();
  expect(reloads).toBe(1);
  expect(failure()?.textContent).toContain('The app could not start');
  expect(document.getElementById('bloom-connection')!.textContent).toBe('The app could not start.');
});

it('counts a thrown error and an unhandled rejection, but not a picture that fails to load', () => {
  const img = document.createElement('img');
  document.body.appendChild(img);
  img.dispatchEvent(new Event('error'));
  expect(reloads).toBe(0);
  window.dispatchEvent(new ErrorEvent('error', { message: 'boom' }));
  expect(reloads).toBe(1);
  const rejection = new Event('unhandledrejection');
  window.dispatchEvent(rejection);
  expect(failure()).not.toBeNull();
});

it('leaves a page that has drawn alone, and mount takes the line away when the app draws after all', () => {
  sessionStorage.setItem(KEY, 'https://app.test/hashtag/news');
  scriptFails();
  expect(failure()).not.toBeNull();
  const dispose = mount(() => document.createElement('main'), document.getElementById('root')!);
  expect(failure()).toBeNull();
  scriptFails();
  window.dispatchEvent(new ErrorEvent('error', { message: 'later' }));
  expect(reloads).toBe(0);
  expect(failure()).toBeNull();
  dispose();
});
