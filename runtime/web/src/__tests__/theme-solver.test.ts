/** @jest-environment jsdom */
// A page starts without the engine's solving (`paint-engine/solve.ts`): the app's own preset comes solved with the app (`baked-palette.ts`), the
// page's own colour is kept from its last visit, and any other colour is solved once the solver has come. Nothing is ever drawn in a colour it
// does not have: a view whose colour is being solved is not shown until it is, and the first frame waits for the page's saved colour (`themeReady`).
import { PAGE_THEME_KEY } from '../theme-prepaint';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const solve = require('../paint-engine/solve') as typeof import('../paint-engine/solve');
const at = globalThis as { __bloomPaintSolver?: unknown };

/** A preset's palette as it travels, as the build bakes it and the page keeps it. */
const data = (preset: string) => solve.recipePalette({ preset });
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
  jest.doMock('../baked-palette', () => ({ BAKED_PALETTE: data('mint') }));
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
  // As a palette travels: the engine, and each scheme's colours (the preset's own theme order).
  expect(kept).toEqual({
    key: key('plum'),
    engine: solve.PALETTE_ENGINE,
    seedOrder: false,
    light: data('plum').light,
    dark: data('plum').dark,
  });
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
  jest.doMock('../baked-palette', () => ({ BAKED_PALETTE: data('mint') }));
  localStorage.setItem(
    'bloom.page-palette',
    JSON.stringify({
      key: key('plum'),
      engine: solve.PALETTE_ENGINE,
      seedOrder: false,
      light: data('plum').light,
      dark: data('plum').dark,
    }),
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

it('draws a colour on its first frame from the palette its server solved, with no solving on the page', async () => {
  load();
  const palette = JSON.parse(JSON.stringify(solve.colorPalette('#ff5500')));
  const view = api.m$colorPalette(api.m$seed(api.VStack(api.Text('profile')), '#ff5500'), palette);
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(false);
  expect(view.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  // Drawn from the palette alone: nothing of the view waits for the solver.
  expect(document.querySelector('[data-bloom-colour-pending]')).toBeNull();
  // The scope is the one the page would have solved: the same rules.
  const css = document.head.querySelector(
    `style[data-bloom-scope-style="${view.getAttribute('data-bloom-scope')}"]`,
  )?.textContent;
  jest.resetModules();
  at.__bloomPaintSolver = solve;
  load();
  const solved = api.m$seed(api.VStack(api.Text('solved')), '#ff5500');
  const solvedCss = Array.from(
    document.head.querySelectorAll('style[data-bloom-scope-style]'),
  ).find(
    (s) => s.getAttribute('data-bloom-scope-style') === solved.getAttribute('data-bloom-scope'),
  )?.textContent;
  expect(css).toBe(
    solvedCss?.replaceAll(
      solved.getAttribute('data-bloom-scope')!,
      view.getAttribute('data-bloom-scope')!,
    ),
  );
});

it('draws a view that waited for its colour once its palette is given', async () => {
  load();
  const view = api.m$seed(api.VStack(api.Text('later')), '#00aa88');
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(true);
  theme.givePalette(JSON.parse(JSON.stringify(solve.colorPalette('#00aa88'))));
  expect(view.hasAttribute('data-bloom-colour-pending')).toBe(false);
  expect(view.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
  // A palette of another engine is none.
  theme.givePalette({ ...solve.colorPalette('#123456'), engine: '0' });
  const other = api.m$seed(api.VStack(api.Text('other')), '#123456');
  expect(other.hasAttribute('data-bloom-colour-pending')).toBe(true);
});

it('takes several palettes at once', () => {
  load();
  theme.givePalette([
    JSON.parse(JSON.stringify(solve.colorPalette('#3355ff'))),
    null,
    JSON.parse(JSON.stringify(solve.colorPalette('plum'))),
  ]);
  for (const view of [
    api.m$seed(api.VStack(api.Text('a')), '#3355ff'),
    api.m$colorPreset(api.VStack(api.Text('b')), 'plum'),
  ])
    expect(view.hasAttribute('data-bloom-colour-pending')).toBe(false);
});

it("keeps the shell and the page in the colour they wear while a screen's claim is solved, never hiding them", async () => {
  jest.doMock('../baked-palette', () => ({ BAKED_PALETTE: data('blue') }));
  load();
  const { root } = require('../reactive') as typeof import('../reactive');
  const app = api.m$colorPreset(api.VStack(api.Text('shell')), 'blue') as HTMLElement;
  document.getElementById('root')?.appendChild(app);
  const own = app.getAttribute('data-bloom-scope');
  const host = document.createElement('div');
  host.className = 'bl-top-toolbar-screen';
  app.appendChild(host);
  await settle();
  // Every time the shell or the page is hidden for a colour being solved: a profile opened before the solver came blanked the whole page.
  const hidden: string[] = [];
  const watcher = new MutationObserver((records) => {
    for (const r of records)
      if ((r.target as Element).hasAttribute('data-bloom-colour-pending'))
        hidden.push((r.target as Element).tagName);
  });
  for (const target of [app, document.documentElement])
    watcher.observe(target, { attributes: true, attributeFilter: ['data-bloom-colour-pending'] });
  const screen = document.createElement('div');
  root(() => {
    host.appendChild(screen);
    screen.appendChild(api.m$seed(api.Text('profile'), '#ff5500'));
  });
  expect(app.getAttribute('data-bloom-scope')).toBe(own);
  await settle();
  await settle();
  watcher.disconnect();
  expect(hidden).toEqual([]);
  // The solver came: the shell and the page wear the screen's colour.
  expect(app.getAttribute('data-bloom-scope')).not.toBe(own);
  expect(document.documentElement.getAttribute('data-bloom-scope')).toBe(
    app.getAttribute('data-bloom-scope'),
  );
});

it("asks for the solver at the reader's first press, before the first screen has settled", async () => {
  jest.doMock('../baked-palette', () => ({ BAKED_PALETTE: data('blue') }));
  jest.doMock('../route-views', () => ({
    ...jest.requireActual('../route-views'),
    // A first screen that does not settle (a feed whose video keeps loading).
    afterFirstScreen: () => {},
  }));
  load();
  api.m$colorPreset(api.VStack(api.Text('shell')), 'blue');
  document.dispatchEvent(new Event('pointerdown'));
  await settle();
  await settle();
  // The person a press opens is drawn in their colour at once.
  const profile = api.m$seed(api.VStack(api.Text('profile')), '#ff5500');
  expect(profile.hasAttribute('data-bloom-colour-pending')).toBe(false);
  expect(profile.getAttribute('data-bloom-scope')).toMatch(/^scope-/);
});
