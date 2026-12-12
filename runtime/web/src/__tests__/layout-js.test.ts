// CSS before script (owner rule, 2026-12-12): in the web runtime, what CSS can do is done in CSS. Script that listens to the scroll or to
// sizes, or reads the layout, makes the page slower (a read mid-frame lays the page out again) and is where the bugs were (a caret that
// jumps, a frame of flicker, a sticky offset that is wrong, a press heard twice). This guard counts, in each module of the runtime, the
// scroll listeners, the size listeners and the layout reads, and holds each module to the count `layout-js-allowlist.ts` gives it with its
// reason. A new one fails here: do it in CSS (scroll-driven animations, sticky, container queries, `:has()`, anchor positioning,
// `@starting-style`, `line-clamp`, `color-mix()`, `env()`), or, where CSS cannot (data the program reads, a gesture, a real virtual
// window), raise the module's count with the reason.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { LAYOUT_JS_ALLOWED, type LayoutJsKind } from './layout-js-allowlist';

const SRC = join(__dirname, '..');

/** What is counted, by kind: each match is one. */
export const LAYOUT_JS_PATTERNS: Record<LayoutJsKind, RegExp> = {
  // A listener to the scroll (a scroll, its end, the wheel), by name or in a list of event names; `onscroll`.
  scroll:
    /addEventListener\(\s*['"](?:scroll|scrollend|wheel)['"]|\[[^\]\n]*['"](?:scroll|scrollend|wheel)['"][^\]\n]*\]|\.onscroll\s*=/g,
  // A listener to sizes: the window's (or the visual viewport's) resize, a ResizeObserver.
  resize: /addEventListener\(\s*['"]resize['"]|ResizeObserver\(|\.onresize\s*=/g,
  // A read of the layout: boxes, offsets, client and scroll sizes, computed style, the window's size.
  read: /\.getBoundingClientRect\(|\.getClientRects\(|\.offset(?:Width|Height|Top|Left)\b|\.client(?:Width|Height|Top|Left)\b|\.scroll(?:Width|Height)\b|getComputedStyle\(|\binner(?:Width|Height)\b/g,
};

/** The runtime's own modules: not its tests, not a generated table. */
function modules(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (name !== '__tests__') out.push(...modules(path));
    } else if (/\.ts$/.test(name) && !/\.d\.ts$|\.generated\.ts$|\.test\.ts$/.test(name))
      out.push(path);
  }
  return out;
}

/** The module's counts, its comments left out (a comment that names a read is no read). */
export function layoutJsCounts(source: string): Record<LayoutJsKind, number> {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const count = (pattern: RegExp) => code.match(pattern)?.length ?? 0;
  return {
    scroll: count(LAYOUT_JS_PATTERNS.scroll),
    resize: count(LAYOUT_JS_PATTERNS.resize),
    read: count(LAYOUT_JS_PATTERNS.read),
  };
}

describe('CSS before script in the web runtime', () => {
  const files = modules(SRC).map((path) => relative(SRC, path).split('\\').join('/'));

  it.each(files)(
    '%s listens to the scroll and sizes, and reads the layout, no more than it is allowed',
    (file) => {
      const counts = layoutJsCounts(readFileSync(join(SRC, file), 'utf8'));
      const allowed = LAYOUT_JS_ALLOWED[file];
      for (const kind of Object.keys(counts) as LayoutJsKind[]) {
        const max = allowed?.[kind] ?? 0;
        if (counts[kind] > max)
          throw new Error(
            `${file}: ${counts[kind]} ${kind} (allowed ${max}). Do it in CSS; where CSS cannot, raise ${file}'s ${kind} in src/__tests__/layout-js-allowlist.ts and say why there.`,
          );
      }
    },
  );

  it('gives every module it allows a reason', () => {
    for (const [file, entry] of Object.entries(LAYOUT_JS_ALLOWED)) {
      expect([file, entry.why.trim().length > 20]).toEqual([file, true]);
    }
  });

  it('counts a listener, an observer and a read, and not a comment that names one', () => {
    expect(
      layoutJsCounts(
        [
          "el.addEventListener('scroll', f, { passive: true });",
          "for (const t of ['pointerdown', 'wheel'] as const) el.addEventListener(t, f);",
          'new ResizeObserver(f);',
          "window.addEventListener('resize', f);",
          'const r = el.getBoundingClientRect(); const w = el.offsetWidth + innerHeight;',
          '// el.getBoundingClientRect() in a comment',
          '/* getComputedStyle(el) */',
        ].join('\n'),
      ),
    ).toEqual({ scroll: 2, resize: 2, read: 3 });
  });
});
