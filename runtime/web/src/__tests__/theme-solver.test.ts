/** @jest-environment jsdom */
// A page starts without the engine's solving (`paint-engine/solve.ts`): the app's own preset comes solved with the app (`baked-palette.ts`), the
// page's own colour is kept from its last visit, and any other colour is solved once the solver has come. Nothing is ever drawn in a colour it
// does not have: a view whose colour is being solved is not shown until it is, and the first frame waits for the page's saved colour (`themeReady`).
import { PAGE_THEME_KEY } from '../theme-prepaint';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const solve = require('../paint-engine/solve') as typeof import('../paint-engine/solve');
const at = globalThis as { __bloomPaintSolver?: unknown };

/** A preset's palette as data, as the build bakes it and the page keeps it. */
function data(preset: string) {
  const vars = (mode: 'light' | 'dark') =>
    Object.fromEntries(
      Object.entries(solve.buildScopeVars(preset as never, mode)).filter(
        ([k]) => k.startsWith('--') && !k.startsWith('--color-'),
      ),
    );
  return {
    theme: {
      light: solve.buildTheme(preset as never, 'light'),
      dark: solve.buildTheme(preset as never, 'dark'),
    },
    vars: { light: vars('light'), dark: vars('dark') },
  };
}
const key = (preset: string) => JSON.stringify([preset, null, null, null, null, null]);

let api: typeof import('../index');
let theme: typeof import('../theme');
beforeEach(() => {
  const html = document.createElement('html');
  html.append(document.createElement('head'), document.createElement('body'));
  document.replaceChild(html, document.documentElement);
  document.body.innerHTML = '<div id="root"></div>';
  localStorage.clear();
  jest.resetModules();
  delete at.__bloomPaintSolver;
});
afterAll(() => {
  at.__bloomPaintSolver = solve;
});

const load = () => {
  api = require('../index');
  theme = require('../theme');
};

it('draws the app’s own preset at once, from the palette the build solved, without the solver', () => {
  jest.doMock('../baked-palette', () => ({ BAKED_PALETTE: { preset: 'mint', ...data('mint') } }));
  load();
  const view = api.m$colorPreset(api.VStack(api.Text('a')), 'mint');
  expect(view.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(false);
  const css = document.head.querySelector('style[data-bloom-scope-style]')?.textContent ?? '';
  expect(css).toContain('--primary:light-dark(');
});

it('does not show a view whose colour is being solved, and draws it in its colour once the solver has come', async () => {
  load();
  const view = api.m$seed(api.VStack(api.Text('b')), '#ff5500');
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(true);
  expect(view.hasAttribute('data-bloom-scope')).toBe(false);
  await settle();
  await settle();
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(false);
  expect(view.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  // Once it is here, another colour is drawn at once.
  const other = api.m$colorPreset(api.VStack(api.Text('c')), 'navy');
  expect(other.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
});

it('keeps the page’s own colour for its next load, which draws it at once without the solver', async () => {
  at.__bloomPaintSolver = solve;
  load();
  api.mount(
    () => api.m$colorPreset(api.VStack(api.Text('app')), 'plum'),
    document.getElementById('root')!,
  );
  await settle();
  const kept = JSON.parse(localStorage.getItem(theme.PAGE_PALETTE_KEY)!);
  expect(kept.key).toBe(key('plum'));
  expect(kept.palette.vars.light['--primary']).toBe(data('plum').vars.light['--primary']);
  // The next load: no solver, and the page's colour is had at once.
  jest.resetModules();
  delete at.__bloomPaintSolver;
  load();
  await theme.themeReady();
  const view = api.m$colorPreset(api.VStack(api.Text('again')), 'plum');
  expect(view.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(false);
});

it('keeps nothing for the app’s own preset, which comes with the app', async () => {
  at.__bloomPaintSolver = solve;
  jest.doMock('../baked-palette', () => ({ BAKED_PALETTE: { preset: 'mint', ...data('mint') } }));
  localStorage.setItem(
    'bloom.page-palette',
    JSON.stringify({ key: key('plum'), palette: data('plum') }),
  );
  load();
  api.mount(
    () => api.m$colorPreset(api.VStack(api.Text('app')), 'mint'),
    document.getElementById('root')!,
  );
  await settle();
  expect(localStorage.getItem(theme.PAGE_PALETTE_KEY)).toBeNull();
});

it('makes the first frame wait for the solver when the page saved a colour it cannot draw yet', async () => {
  localStorage.setItem(PAGE_THEME_KEY, JSON.stringify({ recipe: { seed: '#ff6a00' } }));
  load();
  await theme.themeReady();
  const view = api.m$seed(api.VStack(api.Text('app')), '#ff6a00');
  expect(view.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(false);
});
