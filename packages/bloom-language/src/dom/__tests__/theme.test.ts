/**
 * @jest-environment jsdom
 */
// The reader's saved theme on a DOM page (`$theme`): the mode Bloom's provider persisted, and a
// preset other than the app's, whose sheet the page links before it mounts.
import { $theme } from '../theme';

const KEY = 'app.bloom.theme';
const THEME = {
  key: KEY,
  preset: 'blue',
  presets: ['teal', 'oxy'],
  base: 'https://example.test/_dom/page/entry.js',
};

afterEach(() => {
  localStorage.clear();
  const root = document.documentElement;
  root.removeAttribute('data-bloom-theme-mode');
  root.removeAttribute('data-bloom-theme-preset');
  root.classList.remove('dark');
  for (const link of document.head.querySelectorAll('link')) link.remove();
});

const sheet = () => document.head.querySelector<HTMLLinkElement>('link[rel=stylesheet]');

test('nothing saved: the app’s own theme, at once', async () => {
  await $theme(THEME);
  expect(sheet()).toBeNull();
  expect(document.documentElement.hasAttribute('data-bloom-theme-mode')).toBe(false);
});

test('a saved preset other than the app’s links its sheet, and the page waits for it', async () => {
  localStorage.setItem(KEY, JSON.stringify({ mode: 'system', colorPreset: 'teal' }));
  let done = false;
  const applied = $theme(THEME).then(() => {
    done = true;
  });
  const link = sheet();
  expect(link?.href).toBe('https://example.test/_dom/page/bloom-theme-teal.css');
  expect(document.documentElement.getAttribute('data-bloom-theme-preset')).toBe('teal');
  // `system` leaves the system's scheme live.
  expect(document.documentElement.hasAttribute('data-bloom-theme-mode')).toBe(false);
  await Promise.resolve();
  expect(done).toBe(false);
  link?.dispatchEvent(new Event('load'));
  await applied;
  expect(done).toBe(true);
});

test('the app’s own preset, or one with no sheet, links nothing', async () => {
  localStorage.setItem(KEY, JSON.stringify({ colorPreset: 'blue' }));
  await $theme(THEME);
  localStorage.setItem(KEY, JSON.stringify({ colorPreset: 'nope' }));
  await $theme(THEME);
  expect(sheet()).toBeNull();
});

test('a saved light or dark mode is the page’s, unless its bootstrap set one', async () => {
  localStorage.setItem(KEY, JSON.stringify({ mode: 'dark' }));
  await $theme(THEME);
  const root = document.documentElement;
  expect(root.getAttribute('data-bloom-theme-mode')).toBe('dark');
  expect(root.classList.contains('dark')).toBe(true);
  root.setAttribute('data-bloom-theme-mode', 'light');
  root.classList.remove('dark');
  await $theme(THEME);
  expect(root.getAttribute('data-bloom-theme-mode')).toBe('light');
});

test('a value that is not JSON is nothing saved', async () => {
  localStorage.setItem(KEY, '{');
  await expect($theme(THEME)).resolves.toBeUndefined();
});
