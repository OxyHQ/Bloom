/** @jest-environment jsdom */
// `.sticky()` holds a view with one rule of the stylesheet (`[data-sticky]`, `nodes.css`), in a part a page keeps only when its bundle names
// what the part needs (`/*needs:…*/`, the compiler's `prune_stylesheet`). The part needed `bl-dock-mark`, a class only a list's pins bring in:
// a page whose only sticky views were the shell's side columns (`AppShell`'s `.sticky()` sidebar and context panel in the document) lost the
// rule, and the columns scrolled away with the page (the shell browser checks: the sidebar's top 12 -> -944). The part is kept for any page
// that sets `data-sticky`, which the modifier's own module names.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STYLESHEET } from '../styles.generated';

/** The stylesheet as `bloom build` keeps it for a bundle (`prune_stylesheet`): a part stays when the bundle names all it needs. */
function pruned(bundle: string): string {
  const words = new Set(bundle.split(/[^A-Za-z0-9_-]+/).filter(Boolean));
  const present = (name: string) =>
    name.startsWith('bl-')
      ? words.has(name)
      : ['"', "'", '`'].some((q) => bundle.includes(`${q}${name}${q}`));
  return STYLESHEET.replace(
    /\/\*needs:([^*]+)\*\/([\s\S]*?)\/\*end\*\//g,
    (_, needs: string, css: string) =>
      needs
        .split(',')
        .map((n) => n.trim())
        .every(present)
        ? css
        : '',
  );
}

describe('the sticky rule', () => {
  // What a page with `.sticky()` and nothing else of the kind bundles: the modifier's module.
  const modifiers = readFileSync(join(__dirname, '..', 'modifiers.ts'), 'utf8');

  it('is kept for a page whose only sticky view is `.sticky()` (no list pins, no dock mark)', () => {
    expect(modifiers).not.toContain('bl-dock-mark');
    const css = pruned(modifiers);
    expect(css).toMatch(/\[data-sticky="?top"?\]\s*\{[^}]*position:\s*sticky/);
    expect(css).toMatch(/\[data-sticky="?bottom"?\]\s*\{[^}]*position:\s*sticky/);
  });

  it('holds a view at either edge at one level, so one held at the foot is over a sticky column beside it', () => {
    // AppShell's corner (`GetTheAppQR`) is held at the foot after the right rail, itself a column held at the top: at the page's own level the
    // corner's card was drawn under the rail's widgets.
    const css = pruned(modifiers);
    expect(css).toMatch(/\[data-sticky="?top"?\]\s*\{[^}]*z-index:\s*1/);
    expect(css).toMatch(/\[data-sticky="?bottom"?\]\s*\{[^}]*z-index:\s*1/);
  });

  it('is dropped for a page that sets no `data-sticky`', () => {
    expect(pruned('const x = 1;')).not.toMatch(
      /\[data-sticky="?top"?\]\s*\{[^}]*position:\s*sticky/,
    );
  });
});
