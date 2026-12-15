/** @jest-environment jsdom */
import {
  Card,
  GroupedSection,
  GroupedSectionItem,
  m$colorPalette,
  m$seed,
  m$style,
  VStack,
} from '../index';
import { ownCall } from '../environment';
import { domStyleParts } from '../paint';
import * as engine from '../paint-engine';
import {
  APP_COLOR_NAMES,
  buildTheme,
  buildThemeFromSeed,
  colorPalette,
} from '../paint-engine/solve';
import { contrastRatio } from '../paint-engine/styles/color-contrast';
import { STYLESHEET } from '../styles.generated';

// Exercise the same depth rules a profile injects, without repeating the button palettes.
function paints(theme: engine.Theme) {
  const css = domStyleParts(
    {
      spec: { buttonStyle: [], tone: [], controlSize: [], buttonSize: [] },
      theme: () => theme,
      active: { root: '.scope', scope: true, mode: theme.isDark ? 'dark' : 'light' },
    },
    engine,
  );
  return css
    .filter((part) => part.includes('--bl-under:'))
    .map((part) => {
      const [selector, body] = part.split('{');
      const vars = Object.fromEntries((body ?? '').split(';').map((d) => d.split(':')));
      return { selector, vars };
    });
}

const rows = () =>
  GroupedSection(GroupedSectionItem('Account details'), GroupedSectionItem('Network'));

test('a saved palette on a screen inside a panel preserves the backing of its groups and their separators', () => {
  const group = rows();
  const view = m$colorPalette(m$seed(VStack(group), '#ff5500'), colorPalette('#ff5500'));
  const panel = Card(view);
  ownCall(panel, 'pinned', [true]);
  document.body.append(panel);
  try {
    expect(panel.classList.contains('bl-surface')).toBe(true);
    const scope = view.getAttribute('data-bloom-scope');
    expect(scope).toBeTruthy();
    const css =
      document.head.querySelector(`[data-bloom-scope-style="${scope}"]`)?.textContent ?? '';
    const section = group.querySelector('.bl-grouped');
    const selector = `:where(.bl-surface .bl-surface:is([data-bloom-scope="${scope}"] *))`;
    expect(css.includes(selector)).toBe(true);
    expect(section?.matches(selector)).toBe(true);
    expect(STYLESHEET).toMatch(/\.bl-grouped\{[^}]*--bl-fill: *var\(--bl-surface\)/);
    expect(STYLESHEET).toContain('solid var(--bl-grouped-parent)');
    expect(STYLESHEET).toMatch(/\.bl-grouped\{[^}]*--bl-grouped-parent: *var\(--bl-under\)/);
  } finally {
    panel.remove();
  }
});

test('plain containers leave depth untouched, including inside an overlay', () => {
  const section = rows();
  const plain = m$style(Card(section), 'plain');
  expect(plain.classList.contains('bl-surface')).toBe(false);
  const scope = VStack(plain);
  scope.classList.add('scope');
  const overlay = VStack(scope);
  overlay.classList.add('bl-dialog');
  const group = section.querySelector('.bl-grouped');
  const rules = paints(buildTheme('blue', 'dark', false));
  const winning = () => {
    const matches = rules.filter((r) => r.selector && group?.matches(r.selector));
    return matches[matches.length - 1]?.vars;
  };
  expect(winning()?.['--bl-under']).toBe(rules[4]?.vars['--bl-surface']);
  m$style(plain, 'solid');
  expect(winning()?.['--bl-under']).toBe(rules[5]?.vars['--bl-surface']);
});

test('panel, group and inner surface share one hierarchy and retain readable text in each scheme', () => {
  for (const mode of ['light', 'dark'] as const) {
    const themes = [
      ...APP_COLOR_NAMES.map((name) => buildTheme(name, mode, false)),
      ...['#ff5500', '#000000', '#ffffff', '#1d9bf0'].map((seed) =>
        buildThemeFromSeed(seed, mode, 'vivid', undefined, {}),
      ),
    ];
    for (const theme of themes) {
      const rules = paints(theme);
      const page = rules[0]?.vars;
      const panel = rules[1]?.vars;
      expect(page?.['--bl-panel-body']).toBe(panel?.['--bl-surface']);
      for (const [parent, child] of [
        [1, 2],
        [2, 3],
        [4, 5],
        [5, 6],
      ] as const) {
        const surface = rules[child]?.vars;
        const backing = rules[parent]?.vars;
        const fill = surface?.['--bl-surface'];
        const under = surface?.['--bl-under'];
        expect(under).toBe(backing?.['--bl-surface']);
        expect(engine.parseRgba(fill)).toEqual(
          engine.parseRgba(backing?.['--bloom-surface-raised']),
        );
        expect(contrastRatio(fill, under)).toBeGreaterThan(1.08);
        expect(contrastRatio(fill, surface?.['--surface-hairline'])).toBeGreaterThan(1.1);
        for (const ink of [
          theme.colors.text,
          surface?.['--muted-foreground'],
          surface?.['--faint-foreground'],
        ])
          expect(contrastRatio(fill, ink)).toBeGreaterThanOrEqual(4.5);
      }
    }
  }
});
