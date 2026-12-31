// Who may say how a view fills its room on the DOM. The classes that do (a full or own width or height, a wide or tall stack, the structural marks) are
// written by three modules only, each during the build that made the view: `core.ts` as a node is put in its parent (`widen`, `heighten`), `modifiers.ts`
// as `.frame` is applied, `marks.ts` in the microtask after the build (before the frame is drawn). Any other module that set one would set it after the
// first frame (an observer, a timer, a measure), and the page would be drawn once the wrong size: Mention's Home drew its feed 148 px wide on a phone
// until its posts came. A component that needs another geometry says it in the stylesheet or through `.frame`.
import fs from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');
const ALLOWED = new Set(['core.ts', 'modifiers.ts', 'marks.ts']);
const LAYOUT =
  /^bl-(wide|tall|w|own-h|fill-w|fill-h|capped-w|spaced|holds-[a-z-]+|z-through|z-screens|z-scroller|root-fill|root-chat|bounded)$/;
// A class list changed with a layout class written out (`classList.add('bl-wide')`, `.toggle("bl-fill-w", …)`), or a class name assigned whole.
const WRITE = /classList\.(add|toggle|remove|replace)\(([^)]*)\)|\.className\s*\+?=\s*([^;]*)/g;

test('only core.ts, modifiers.ts and marks.ts write the classes that say how a view fills its room', () => {
  const offenders: string[] = [];
  for (const file of fs.readdirSync(SRC)) {
    if (!file.endsWith('.ts') || ALLOWED.has(file)) continue;
    const source = fs.readFileSync(path.join(SRC, file), 'utf8');
    for (const m of source.matchAll(WRITE)) {
      const args = m[2] ?? m[3] ?? '';
      const named = args.match(/['"`]([^'"`]*)['"`]/g) ?? [];
      if (named.some((name) => name.split(/\s+/).some((c) => LAYOUT.test(c.replace(/['"`]/g, '')))))
        offenders.push(`${file}: ${m[0].slice(0, 100)}`);
    }
  }
  expect(offenders).toEqual([]);
});

test('the modules that write them write them during the build: no frame, timer or observer sets one later', () => {
  const late = /(requestAnimationFrame|setTimeout|ResizeObserver|IntersectionObserver)\s*\(/;
  for (const file of ['core.ts', 'modifiers.ts']) {
    const source = fs.readFileSync(path.join(SRC, file), 'utf8');
    for (const fn of ['widen', 'heighten']) {
      const at = source.indexOf(`export function ${fn}(`);
      if (at < 0) continue;
      const body = source.slice(at, source.indexOf('\n}\n', at));
      expect(body).not.toMatch(late);
    }
  }
  const frame = fs.readFileSync(path.join(SRC, 'modifiers.ts'), 'utf8');
  const at = frame.indexOf('export function m$frame(');
  expect(frame.slice(at, frame.indexOf('\n}\n', at))).not.toMatch(late);
  // marks.ts settles in a microtask; its one frame is the fallback for an element put in the page by something other than `insert` (it is marked in the
  // frame it is shown, before that frame is drawn).
  const marks = fs.readFileSync(path.join(SRC, 'marks.ts'), 'utf8');
  expect(marks.match(/requestAnimationFrame\(/g)?.length ?? 0).toBeLessThanOrEqual(1);
  expect(marks).not.toMatch(
    /setTimeout\(|ResizeObserver|getBoundingClientRect|offsetWidth|clientWidth/,
  );
});
