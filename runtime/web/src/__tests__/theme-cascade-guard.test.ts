/** @jest-environment node */
// The theme cascades: its colour variables are set by the theme engine alone (`:root` for the page, a scope for a view with a colour of its own,
// `theme.ts`), and every node reads them by inheritance. A node's stylesheet or script that declares one of them (`--primary: …`,
// `style.setProperty('--surface', …)`) breaks the cascade where it sits: a preset, a scheme or a profile's colour set above it no longer reaches
// what is under it, and a portalled surface takes the wrong one. This holds the runtime to it.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as engine from '../paint-engine.generated';

const SRC = join(__dirname, '..');
/** The theme engine: what sets the variables (`theme.ts`' scopes, `paint.ts`' page and scope rules, the prepaint before the first frame). */
const ENGINE = new Set(['theme.ts', 'paint.ts', 'theme-prepaint.ts']);

const themeVariables = (): string[] => {
  const names = new Set<string>();
  for (const mode of ['light', 'dark'] as const) {
    const vars = (
      engine as unknown as { buildScopeVars: (p: string, m: string) => Record<string, string> }
    ).buildScopeVars('oxy', mode);
    for (const name of Object.keys(vars))
      if (name.startsWith('--') && !name.startsWith('--color-')) names.add(name);
  }
  return [...names];
};

const sources = () =>
  readdirSync(SRC).filter(
    (f) =>
      (f.endsWith('.css') || f.endsWith('.ts')) &&
      !f.includes('.generated.') &&
      !ENGINE.has(f) &&
      !f.endsWith('.d.ts'),
  );

/** Strips comments, so a comment that names a variable never counts as declaring it. */
const code = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/** The bodies of the `@media (prefers-color-scheme: …)` blocks of a stylesheet. */
function keyedOnSystemScheme(css: string): string[] {
  const out: string[] = [];
  const pattern = /@media[^{]*prefers-color-scheme[^{]*\{/g;
  for (let m = pattern.exec(css); m; m = pattern.exec(css)) {
    let depth = 1;
    let end = m.index + m[0].length;
    while (end < css.length && depth > 0) {
      if (css[end] === '{') depth += 1;
      else if (css[end] === '}') depth -= 1;
      end += 1;
    }
    out.push(css.slice(m.index + m[0].length, end - 1));
  }
  return out;
}

/** The selectors of a block's rules, one by one. */
const selectorsOf = (block: string): string[] =>
  [...block.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap((rule) =>
    rule[1]!
      .split(/,(?![^(]*\))/)
      .map((s) => s.trim())
      .filter(Boolean),
  );

describe('the theme cascades from the theme engine', () => {
  const names = themeVariables();

  it('knows the variables it guards (a guard that reads none holds nothing)', () => {
    expect(names).toEqual(
      expect.arrayContaining([
        '--background',
        '--foreground',
        '--primary',
        '--surface',
        '--popover',
      ]),
    );
    expect(sources().length).toBeGreaterThan(50);
  });

  it('no node declares a theme variable: each reads the one in scope', () => {
    const offences: string[] = [];
    for (const file of sources()) {
      const text = code(readFileSync(join(SRC, file), 'utf8'));
      for (const name of names) {
        const escaped = name.replace(/[-]/g, '\\-');
        const declared = new RegExp(`(^|[{;\\s"'\`])${escaped}\\s*:`, 'm');
        const set = new RegExp(`setProperty\\(\\s*['"\`]${escaped}['"\`]`);
        if (declared.test(text) || set.test(text)) offences.push(`${file}: ${name}`);
      }
    }
    expect(offences).toEqual([]);
  });

  it("no node's paint follows the system's scheme over the theme's: a `prefers-color-scheme` rule only sets the page's own (`:root`)", () => {
    // A rule under `@media (prefers-color-scheme: dark)` that styles a node draws it dark in a light app, and in a light-scoped screen of a dark system:
    // the scheme in scope is the node's `color-scheme` (`light-dark()`), or an inherited property the page and each scheme scope set.
    const offences: string[] = [];
    for (const file of sources().filter((f) => f.endsWith('.css'))) {
      const text = code(readFileSync(join(SRC, file), 'utf8'));
      for (const block of keyedOnSystemScheme(text)) {
        for (const selector of selectorsOf(block)) {
          if (!/^:root(:not\([^)]*\))*$/.test(selector)) offences.push(`${file}: ${selector}`);
        }
      }
    }
    expect(offences).toEqual([]);
  });

  it('the guard catches a declaration (its own mutation check)', () => {
    const probe = code('.bl-card { --primary: red; }\n/* --surface: blue; */');
    expect(/(^|[{;\s"'`])--primary\s*:/m.test(probe)).toBe(true);
    expect(/(^|[{;\s"'`])--surface\s*:/m.test(probe)).toBe(false);
  });
});
