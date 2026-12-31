/** @jest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOCKED_MIN_WIDTH } from '../chat-shell';
import {
  FLUSH_SHARPNESS,
  SAFE_TOP,
  TOP_INSET,
  topInsetAfterGap,
  topInsetRules,
} from '../../design-tokens/top-edge-inset';
import { $signal, m$safeArea, TopToolbar } from '../index';
import { DOM_STRUCTURE } from '../structure.generated';
import { STYLESHEET } from '../styles.generated';

// A top toolbar's box is its effect's box (the blur and the gradient are its `::before`), so the effect starts at the top of
// the window, behind the status bar and the camera cut-out, exactly when the toolbar's box does: when the toolbar is at the
// window's top it pads by the safe area (and its title and buttons sit below it); in a panel a gap from the edge it pads by
// nothing. jsdom cannot lay anything out, so these assert the rules and the variables, and evaluate the one formula.

const nodes = readFileSync(join(__dirname, '../nodes.css'), 'utf8');
const compiler = join(__dirname, '../../../../compiler/crates/bloomc/src');
const flat = (css: string) => css.replace(/\s+/g, ' ');

/** `max(0px, calc(var(--bl-safe-top) - 100 * var(--bl-panel-gap)))` for a safe area and a gap, in px, as a browser reads it. */
function evaluate(expression: string, vars: Record<string, number>): number {
  const js = expression
    .replace(/var\((--[a-z-]+)\)/g, (_m, name: string) => String(vars[name]))
    .replace(/(\d)px/g, '$1')
    .replace(/calc\(/g, '(')
    .replace(/max\(/g, 'Math.max(');
  return Function(`return ${js}`)() as number;
}

const SAFE_AREAS = [0, 8, 20, 47, 59, 62];

describe.each([
  ['the stylesheet', STYLESHEET],
  ['the structure table', DOM_STRUCTURE],
])('where a top toolbar sits, in %s', (_name, sheet) => {
  it('gives the page the device safe area, less what the connection notice above it consumed', () => {
    expect(sheet).toContain(
      `body{${SAFE_TOP}:var(--bl-unconsumed-safe-top,env(safe-area-inset-top,0px));${TOP_INSET}:var(${SAFE_TOP})}`,
    );
  });

  it('keeps every frame that is a gap from the window under the one formula, and the rest flush', () => {
    // The rules are in the sheet as the engine minified them (whitespace only), so compare without it.
    const bare = (css: string) => css.replace(/\s+/g, '');
    for (const rule of topInsetRules().split('\n').filter(Boolean)) {
      expect(bare(sheet)).toContain(bare(rule));
    }
    const rules = topInsetRules().split('\n');
    expect(bare(rules[1] as string)).toBe(
      bare(
        '.bl-deck-panel,.bl-card-panel{--bl-top-inset:max(0px, calc(var(--bl-safe-top) - 100 * var(--bl-panel-gap)))}',
      ),
    );
    expect(bare(rules[3] as string)).toBe(
      bare(
        '.bl-chat-shell[data-sidebar-docked]>.bl-chat-pane{--bl-top-inset:max(0px, calc(var(--bl-safe-top) - 100 * var(--bl-chat-pane-gap)))}',
      ),
    );
    expect(sheet).toContain(
      '.bl-card:not(.bl-card-panel),.bl-dialog-root,.bl-floating{--bl-top-inset:0px}',
    );
  });
});

it('insets both toolbar control rows on physical edges without moving their backgrounds', () => {
  const css = flat(nodes);
  expect(css).toContain(
    '.bl-top-toolbar:not([data-safe-area="off"]), .bl-bottom-toolbar-screen:not([data-bottom-toolbar-foot="bleed"]) > .bl-screen-bottom-toolbar { padding-left: env(safe-area-inset-left, 0px); padding-right: env(safe-area-inset-right, 0px); }',
  );
});

describe('the formula', () => {
  const formula = topInsetAfterGap('var(--bl-panel-gap)');

  it('is the whole safe area at a gap of 0 and nothing from a gap of a pixel, for every cut-out', () => {
    for (const safe of SAFE_AREAS) {
      expect(evaluate(formula, { [SAFE_TOP]: safe, '--bl-panel-gap': 0 })).toBe(safe);
      for (const gap of [1, 4, 8, 12, 16, 24]) {
        expect(evaluate(formula, { [SAFE_TOP]: safe, '--bl-panel-gap': gap })).toBe(0);
      }
    }
    // The sharpness is what turns a comparison the language does not have into a step: any gap of the inset's 1/100th is "not flush".
    expect(FLUSH_SHARPNESS).toBe(100);
    for (const safe of SAFE_AREAS) {
      expect(
        evaluate(formula, { [SAFE_TOP]: safe, '--bl-panel-gap': safe / FLUSH_SHARPNESS }),
      ).toBe(0);
    }
  });

  it('never gives a toolbar more than the device has, nor less than nothing', () => {
    for (const safe of SAFE_AREAS) {
      for (const gap of [0, 0.25, 12, 400]) {
        const inset = evaluate(formula, { [SAFE_TOP]: safe, '--bl-panel-gap': gap });
        expect(inset).toBeGreaterThanOrEqual(0);
        expect(inset).toBeLessThanOrEqual(safe);
      }
    }
  });

  it("a docked page at 768 is the same formula over the shell's own gap token", () => {
    expect(DOCKED_MIN_WIDTH).toBe(768);
    const docked = topInsetRules()
      .split('\n')
      .find((rule) => rule.startsWith('.bl-chat-shell[data-sidebar-docked]'))!;
    expect(docked).toContain(topInsetAfterGap('var(--bl-chat-pane-gap)'));
    for (const safe of SAFE_AREAS) {
      expect(
        evaluate(
          topInsetAfterGap('var(--bl-chat-pane-gap)').replace(
            '--bl-chat-pane-gap',
            '--bl-panel-gap',
          ),
          { [SAFE_TOP]: safe, '--bl-panel-gap': 12 },
        ),
      ).toBe(0);
      // A shell that keeps no gap (a flat page, `paneGap: 0`) is flush with the window, docked too.
      expect(
        evaluate(topInsetAfterGap('var(--bl-panel-gap)'), {
          [SAFE_TOP]: safe,
          '--bl-panel-gap': 0,
        }),
      ).toBe(safe);
    }
  });
});

describe('the toolbar reads the tokens', () => {
  const css = flat(nodes);

  it('pads its box by the inset its place owes, and `.safeArea()` states its own', () => {
    expect(css).toContain('.bl-top-toolbar { padding-top: var(--bl-top-inset, 0px); }');
    expect(css).toContain(
      '.bl-top-toolbar[data-safe-area="on"] { padding-top: var(--bl-safe-top, 0px); }',
    );
    expect(css).toContain('.bl-top-toolbar[data-safe-area="off"] { padding-top: 0; }');
    // The old attribute, which was only ever "on" and only the page's, is gone.
    expect(css).not.toContain('.bl-top-toolbar[data-safe-area] {');
  });

  it('reserves the same room above the content that its box takes', () => {
    // The room the toolbar reserves over the content is that same number, so nothing measures a bar's row (an app's own view as the bar is the one that publishes it).
    expect(css).toContain(
      '.bl-top-toolbar-screen { --bl-top-toolbar-row: 56px; --bl-top-toolbar-inset: calc( var(--bl-top-toolbar-row) + var(--bl-pull-stretch, 0px) + var(--bl-stack-grabber) + var(--bl-top-inset, 0px) ); --bl-reading-top: var(--bl-top-toolbar-inset); --bl-stack-grabber: 0px; }',
    );
    expect(css).toContain(
      '.bl-top-toolbar-screen:has(> .bl-top-toolbar[data-empty]), .bl-top-toolbar-screen[data-toolbar="none"] { --bl-reading-top: 0px; }',
    );
    expect(css).toContain(
      '.bl-top-toolbar:not([data-presentation="content"]) > .bl-top-toolbar-row { height: calc(var(--bl-top-toolbar-row, 56px) + var(--bl-pull-stretch, 0px)); min-height: 0; }',
    );
    expect(css).toContain(
      '.bl-top-toolbar-screen:has(> .bl-top-toolbar[data-safe-area="on"]) { --bl-top-toolbar-inset: calc( var(--bl-top-toolbar-row) + var(--bl-pull-stretch, 0px) + var(--bl-stack-grabber) + var(--bl-safe-top, 0px) ); }',
    );
    expect(css).toContain(
      '.bl-top-toolbar-screen:has(> .bl-top-toolbar[data-safe-area="off"]) { --bl-top-toolbar-inset: calc( var(--bl-top-toolbar-row) + var(--bl-pull-stretch, 0px) + var(--bl-stack-grabber) ); }',
    );
    // A floating toolbar with a title or with Back is the original's: 12 above and below a control-high row (68 under a finger, 60 under a fine pointer),
    // at the root of its stack or pushed; one whose middle is a visual and whose controls are groups (Mention's Home) stays 56, as the original's.
    expect(css).toContain(
      '--bl-top-toolbar-row: max(56px, calc(var(--bl-control-regular) + 24px));',
    );
    expect(css).toMatch(
      /\.bl-top-toolbar-screen:has\(\s*> \.bl-top-toolbar:not\([^)]*\)\[data-titled\]\s*\),/,
    );
    // Back counts where it is drawn: a pushed screen that hides it (`[data-no-back]`) still holds it, undrawn, and keeps the bar it draws.
    expect(css).toMatch(
      /\.bl-top-toolbar-screen:not\(\[data-no-back\], \[data-no-back\] \*\):has\(\s*> \.bl-top-toolbar:not\([^)]*\[data-no-back\]\s*\)\s*> \.bl-top-toolbar-row\s*> \.bl-top-toolbar-leading\s*> \.bl-top-toolbar-back\s*\)/,
    );
    // What the content pins to before the toolbar is measured is the same room, not a second reading of the device.
    expect(css).toContain('var(--bl-reading-top, var(--bl-top-toolbar-inset, 56px))');
  });

  it('does not read the device directly for the top of a toolbar or its reserved room', () => {
    // What is left of `env(safe-area-inset-top` in the rules is the token's own definition and the `.soft` scroll edge's
    // mask, which is the safe area's fade by definition (a window-wide effect, not the toolbar's box).
    expect(css).not.toMatch(/padding-top:[^;]*env\(/);
    expect(css).not.toMatch(/--bl-top-toolbar-inset:[^;]*env\(/);
    expect(css).not.toMatch(/--bl-chrome-top:[^;]*env\(/);
    expect(css).not.toMatch(/--bl-reading-top[^;]*env\(safe-area-inset-top/);
  });

  it("keeps the effect on the toolbar's box, which is now the window's top", () => {
    // `.bl-top-toolbar` is the effect's containing block (relative, or sticky in the page's flow) and its `::before` is the whole box.
    expect(css).toMatch(/\.bl-top-toolbar \{ position: relative;/);
    expect(css).toContain('inset: 0 0 calc(-1 * var(--bl-reading-transition));');
  });

  it('covers every rule that keeps a panel a gap from the window with the one formula', () => {
    // A panel that takes `--bl-panel-gap` as its own margin is not at the window's top: it names the formula.
    const panels = [
      ...nodes.matchAll(/^(\.bl-[\w-]+)\s*\{[^}]*?margin:\s*var\(--bl-panel-gap\)/gm),
    ].map((m) => m[1] as string);
    expect(panels.sort()).toEqual(['.bl-card-panel', '.bl-deck-panel']);
    const rule = topInsetRules().split('\n')[1] as string;
    for (const panel of panels) expect(rule).toContain(panel);
  });
});

describe('the page that holds the app', () => {
  it('reaches under the status bar and the camera, and a notice above the app takes the inset for itself', () => {
    const page = readFileSync(join(compiler, 'dom.rs'), 'utf8');
    expect(page).toContain(
      '<meta name=\\"viewport\\" content=\\"width=device-width,initial-scale=1,viewport-fit=cover\\">',
    );
    const application = readFileSync(join(compiler, 'dom/application.css'), 'utf8');
    // The notice pads itself by the inset and tells what is below it that the inset is spent: the variable `--bl-safe-top` reads.
    expect(application).toMatch(
      /body:has\(> #bloom-connection:not\(:empty\)\) \{[^}]*--bl-unconsumed-safe-top: 0px;/,
    );
    expect(application).toMatch(
      /#bloom-connection:not\(:empty\) \{\s*padding: calc\(env\(safe-area-inset-top, 0px\) \+ 4px\)/,
    );
  });
});

describe('`.safeArea()` on the DOM toolbar', () => {
  it('says nothing by default, so the toolbar pads by what its place owes', () => {
    const bar = TopToolbar('Home');
    expect(bar.dataset.safeArea).toBeUndefined();
    expect(bar.hasAttribute('data-safe-area')).toBe(false);
  });

  it("opts out with false, forces the device's safe area with true, and follows a signal", async () => {
    expect(m$safeArea(TopToolbar('Home'), false).dataset.safeArea).toBe('off');
    expect(m$safeArea(TopToolbar('Home'), true).dataset.safeArea).toBe('on');
    expect(m$safeArea(TopToolbar('Home')).dataset.safeArea).toBe('on');
    const [flush, setFlush] = $signal(false);
    const bar = m$safeArea(TopToolbar('Home'), flush as never);
    expect(bar.getAttribute('data-safe-area')).toBe('off');
    setFlush(true);
    await Promise.resolve();
    expect(bar.getAttribute('data-safe-area')).toBe('on');
  });

  it('keeps the title and the buttons in the row, which the inset pushes down by padding the box', () => {
    const bar = TopToolbar('Home');
    expect(bar.children).toHaveLength(1);
    const row = bar.firstElementChild as HTMLElement;
    expect(row.className).toBe('bl-top-toolbar-row');
    expect(row.querySelector('.bl-top-toolbar-title')?.textContent).toBe('Home');
  });
});
