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

  it('the guard catches a declaration (its own mutation check)', () => {
    const probe = code('.bl-card { --primary: red; }\n/* --surface: blue; */');
    expect(/(^|[{;\s"'`])--primary\s*:/m.test(probe)).toBe(true);
    expect(/(^|[{;\s"'`])--surface\s*:/m.test(probe)).toBe(false);
  });
});
