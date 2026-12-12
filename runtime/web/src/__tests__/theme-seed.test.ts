/** @jest-environment jsdom */
// A seed's palette is the paint engine's `seed.ts`, which a page loads by need (`theme.ts`): a view that names a seed is drawn in it once it
// has come, a page whose own colour is a seed asks for it before its first frame, and what the page saved of its colour stays meanwhile.
import { PAGE_THEME_KEY } from '../theme-prepaint';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

let api: typeof import('../index');
beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div id="root"></div>';
  localStorage.clear();
  jest.resetModules();
});

it('draws a seed’s view in its colour once the seed engine has come, and a preset’s at once', async () => {
  api = require('../index');
  const preset = api.m$colorPreset(api.VStack(api.Text('a')), 'mint');
  expect(preset.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  const seeded = api.m$seed(api.VStack(api.Text('b')), '#ff5500');
  await settle();
  const scope = seeded.getAttribute('data-bloom-scope');
  expect(scope).toMatch(/^scope-/);
  expect(
    document.head.querySelector(`style[data-bloom-scope-style="${scope}"]`)?.textContent,
  ).toContain('--primary:light-dark(');
  // Once it is here, another seed is drawn at once.
  const other = api.m$seed(api.VStack(api.Text('c')), '#0055ff');
  expect(other.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  expect(other.getAttribute('data-bloom-scope')).not.toBe(scope);
});

it('keeps what the page saved of a seed colour while its engine comes, and saves it again once drawn', async () => {
  const before = {
    recipe: { seed: '#ff6a00' },
    bg: ['rgb(1 2 3)', 'rgb(4 5 6)'],
    fg: ['rgb(0 0 0)', 'rgb(255 255 255)'],
  };
  localStorage.setItem(PAGE_THEME_KEY, JSON.stringify(before));
  api = require('../index');
  api.mount(
    () => api.m$seed(api.VStack(api.Text('app')), '#ff6a00'),
    document.getElementById('root')!,
  );
  // Nothing of it was forgotten before the engine came.
  expect(JSON.parse(localStorage.getItem(PAGE_THEME_KEY)!).recipe).toEqual({ seed: '#ff6a00' });
  await settle();
  await settle();
  const after = JSON.parse(localStorage.getItem(PAGE_THEME_KEY)!);
  expect(after.recipe).toEqual({ seed: '#ff6a00' });
  expect(after.bg[0]).toMatch(/^rgb\(/);
  expect(after.bg[0]).not.toBe('rgb(1 2 3)');
});
