/** @jest-environment jsdom */
// The shell's footer (the sign-in banner at the foot of the main panel) is ONE mechanism for Mention and Gemies: the panel's bottom toolbar (`.bottomToolbar(…, { placement: "overlay", scope: "panel", … })`),
// the original's panel `bottomBar` (the route Screen's bottom bar). jsdom cannot measure layout, so these assert the structure the page is built with and the rules of the stylesheet that decide
// where it is held, number by number against the original (`src/screen/ScreenBase.tsx`): what is asserted here is checked in a browser by `ui/checks/shell-deck.mjs`.
import {
  $signal,
  BottomToolbar,
  Group,
  ScrollView,
  Text,
  VStack,
  m$background,
  m$bottomToolbar,
  m$id,
  mount,
} from '../index';

import { STYLESHEET } from '../styles.generated';
import { parseSheet, resolve } from './cascade';

const read = (...parts: string[]) =>
  require('node:fs').readFileSync(require('node:path').join(__dirname, ...parts), 'utf8') as string;
const sheet = read('..', 'nodes.css');
const rule = (selector: string) => {
  // a rule that starts a line (not the end of a longer selector)
  const at = sheet.indexOf('\n' + selector + ' {') + 1;
  expect(at).toBeGreaterThan(0);
  return sheet.slice(at, sheet.indexOf('}', at));
};

test.each([false, true])('a panel dock counts the safe inset once, with a Group: %s', (wrapped) => {
  const rules = parseSheet(STYLESHEET);
  const dock = m$id(BottomToolbar(Text('Editor')), 'app-shell-dock');
  const host = m$bottomToolbar(VStack(), wrapped ? Group(dock) : dock, {
    placement: 'overlay',
    scope: 'panel',
  });
  document.body.append(host);
  try {
    expect(resolve(rules, dock, '--bl-dock-foot')).toBe('0px');
    expect(resolve(rules, dock, 'padding-block')).toContain('var(--bl-dock-foot');
    host.dataset.bottomToolbarFoot = 'bleed';
    expect(resolve(rules, dock, '--bl-panel-controls-padding')).toBe('0px');
  } finally {
    host.remove();
  }
});

test('the panel toolbar is one host: the screens in a viewport, the toolbar after it, its options as data the rules read', () => {
  const screens = VStack(ScrollView(Text('Posts')));
  const host = m$bottomToolbar(screens, Text('Banner'), {
    placement: 'overlay',
    scrollEdge: 'none',
    foot: 'bleed',
    scope: 'panel',
  });
  expect([...host.children].map((c) => c.className)).toEqual([
    'bl-bottom-toolbar-viewport',
    'bl-screen-bottom-toolbar',
  ]);
  expect(host.querySelector('.bl-bottom-toolbar-viewport')?.contains(screens)).toBe(true);
  expect(host.dataset.bottomToolbarPlacement).toBe('overlay');
  expect(host.dataset.bottomToolbarScrollEdge).toBe('none');
  expect(host.dataset.bottomToolbarFoot).toBe('bleed');
  expect(host.dataset.bottomToolbarScope).toBe('panel');
  // the language's own parameter is `foot`, as Android's host reads it: no second spelling of the same thing
  expect(host.dataset.bottomToolbarPadding).toBeUndefined();
  expect(sheet).not.toContain('data-bottom-toolbar-padding');
});

test('the bottom edge follows the screen’s opaque background and clears it for a translucent surface', async () => {
  const [paint, setPaint] = $signal('#112233');
  const root = document.createElement('div');
  const dispose = mount(() => {
    const content = m$background(ScrollView(Text('Songs')), '#ffee00');
    return m$background(m$bottomToolbar(content, Text('Player'), { placement: 'overlay' }), paint);
  }, root);
  try {
    const screen = root.querySelector<HTMLElement>('.bl-bottom-toolbar-screen');
    const canvas = () => screen?.style.getPropertyValue('--bl-edge-canvas');
    expect(canvas()).toBe('rgb(17, 34, 51)');
    setPaint('#abcdef');
    await Promise.resolve();
    expect(canvas()).toBe('rgb(171, 205, 239)');
    setPaint('rgba(1, 2, 3, 0.4)');
    await Promise.resolve();
    expect(canvas()).toBe('');
    expect(screen?.style.getPropertyValue('--bloom-surface')).toBe('');
    expect(rule('.bl-bottom-toolbar-screen')).toContain('--bl-edge-canvas: initial;');
  } finally {
    dispose();
  }
});

test('a toolbar of a screen is the same host without the panel options', () => {
  const host = m$bottomToolbar(VStack(Text('Thread')), Text('Reply'), { placement: 'overlay' });
  expect(host.dataset.bottomToolbarFoot).toBeUndefined();
  expect(host.dataset.bottomToolbarScope).toBeUndefined();
  expect(host.dataset.bottomToolbarScrollEdge).toBe('auto');
});

test("in every host the toolbar is the column's last row, sticky at the foot of what scrolls the screen, and the content ends where it starts", () => {
  // the host is a column: the viewport (the screens) and the toolbar after it, each as tall as it is
  expect(rule('.bl-bottom-toolbar-screen')).toMatch(
    /position: relative;\s*display: flex;\s*flex-direction: column;/,
  );
  expect(rule('.bl-bottom-toolbar-viewport')).toMatch(/flex: 1 0 auto;/);
  // the bar: sticky at the foot (the frame's gap in the document, 0 in a bounded pane), with no z-index (it is after the content, which is its own stacking context)
  const bar = rule('.bl-screen-bottom-toolbar');
  expect(bar).toMatch(
    /position: sticky;\s*inset-block-end: var\(--bl-frame-bottom, 0px\);\s*flex: none;/,
  );
  expect(bar).not.toContain('z-index');
  // a banner that pads its own foot (the original's `paddingBottom: max(20, inset)`): the host adds none
  expect(
    rule('.bl-bottom-toolbar-screen[data-bottom-toolbar-foot="bleed"] > .bl-screen-bottom-toolbar'),
  ).toContain('padding-bottom: 0;');
  // nothing keeps room for the bar: no clearance, no padding by its measured height, in any host
  expect(sheet).not.toContain('--bl-bottom-clearance');
  expect(read('..', 'styles.generated.ts')).not.toContain('--bl-bottom-clearance');
  expect(sheet).not.toMatch(/padding-block-end: calc\(var\(--bl-reading-bottom/);
  // its fade goes out as the end of the scroll comes, on whatever scrolls the screen
  expect(read('..', 'styles.generated.ts')).toMatch(
    /animation-timeline:scroll\(nearest block\);animation-range:calc\(100% - 72px\) 100%/,
  );
});

test("the shell draws the footer through ONE view with no bounded fork, and the same options Android draws a screen's footer with", () => {
  const shell = read('..', '..', '..', '..', 'ui', 'Sources', 'AppShell', 'AppShell.bloom');
  const main = shell.slice(
    shell.indexOf('struct ShellMain'),
    shell.indexOf('public struct AppShell'),
  );
  // the view has no layout parameter: where the toolbar is held is the page's rule, not an `if bounded`
  expect(main).not.toMatch(/\bbounded\b/);
  expect(main).not.toMatch(/\.sticky\(/);
  // one toolbar per shape: the footer with the screen's action, the footer alone, the action alone
  expect(main.match(/\.bottomToolbar\(/g)).toHaveLength(3);
  // the footer is the panel's bottom bar (the original's `bottomBar` slot) unless the app says it is a strip
  expect(
    main.match(
      /\{ placement: "overlay", foot: "bleed", scope: "panel", role: footerBar \? "bar" : "toolbar" \}/g,
    ),
  ).toHaveLength(2);
  // the footer opts out of no edge: what runs under the banner is faded by its layer like under any overlay bottom toolbar; only the action alone draws none
  expect(main.match(/scrollEdge: "none"/g)).toHaveLength(1);
  // every place the shell draws the main panel goes through it: no `footer` is placed by hand
  expect(shell).not.toMatch(/footer\s*\.\s*frame\(/);
  expect(shell).not.toMatch(/ShellMain\([^)]*bounded:/);
  expect(
    shell.match(/ShellMain\(main: screen, footer: footer, footerBar: footerBar, /g)!.length,
  ).toBeGreaterThanOrEqual(6);
  // the main screen fills what holds it, so the toolbar is at the panel's foot whatever the screen has yet
  expect(shell).toMatch(
    /@State private var kept: View = VStack\(spacing: \.none\) \{ main \}\.grow\(\)\./,
  );
});

test("the screen's bottom bar (`role: \"bar\"`) reserves what the original's slot does: the band, the 96 of fade above it and the page's 16 of clearance", () => {
  const host = m$bottomToolbar(VStack(Text('Posts')), Text('Banner'), {
    placement: 'overlay',
    foot: 'bleed',
    scope: 'panel',
    role: 'bar',
  });
  expect(host.dataset.bottomToolbarRole).toBe('bar');
  expect(
    m$bottomToolbar(VStack(Text('Posts')), Text('Strip'), { placement: 'overlay', role: 'toolbar' })
      .dataset.bottomToolbarRole,
  ).toBeUndefined();
  // the reservation is the toolbar's own box, so its measured height (`--bl-reading-bottom`) is the content's inset; an empty bar (a session resolving) reserves nothing
  const bar = rule(
    '.bl-bottom-toolbar-screen[data-bottom-toolbar-role="bar"] > .bl-screen-bottom-toolbar:not(:empty)',
  );
  expect(bar).toContain('--bl-bar-reserve: 112px;');
  expect(bar).toContain('padding-top: var(--bl-bar-reserve);');
  // the room takes no presses (what scrolls under it does); the band does
  expect(bar).toContain('pointer-events: none;');
  expect(sheet).toMatch(
    /\.bl-screen-bottom-toolbar:not\(:empty\)\s*> \* \{\s*pointer-events: auto;/,
  );
  // the edge is the owner's 72, directly above the band, inside the reserved room
  expect(sheet).toContain('inset: calc(var(--bl-bar-reserve) - var(--bl-reading-transition)) 0 0;');
});

describe('bounded panel interactions', () => {
  const styles = parseSheet(STYLESHEET);
  const node = (classes: string, parent?: HTMLElement) => {
    const el = document.createElement('div');
    el.className = classes;
    parent?.append(el);
    return el;
  };

  test('blank space passes through layout layers but a scroll gesture reaches the entire viewport', () => {
    const layer = node('bl-h', node('bl-z'));
    expect(resolve(styles, layer, 'pointer-events')).toBe('none');
    for (const kind of ['bl-scroll', 'bl-vlist', 'bl-top-toolbar-screen']) {
      const pane = node(kind, layer);
      expect(resolve(styles, pane, 'pointer-events')).toBe('auto');
      const disabled = node(kind, node('bl-disabled', layer));
      expect(resolve(styles, disabled, 'pointer-events')).not.toBe('auto');
    }
  });

  test('an overlay shares the cell with its reading surface and only controls take presses', () => {
    const row = node('bl-h');
    row.dataset.blId = 'app-shell-panels';
    const host = m$bottomToolbar(ScrollView(Text('Body')), Text('Player'), {
      placement: 'overlay',
      scope: 'panel',
      scrollEdge: 'always',
    });
    row.append(host);
    const toolbar = host.querySelector<HTMLElement>('.bl-screen-bottom-toolbar')!;
    const viewport = host.querySelector<HTMLElement>('.bl-bottom-toolbar-viewport')!;
    const button = document.createElement('button');
    toolbar.append(button);
    expect(resolve(styles, host, 'display')).toBe('grid');
    expect(resolve(styles, toolbar, 'grid-area')).toBe(resolve(styles, viewport, 'grid-area'));
    expect(resolve(styles, toolbar, 'align-self')).toBe('end');
    expect(resolve(styles, toolbar, 'pointer-events')).toBe('none');
    expect(resolve(styles, button, 'pointer-events')).toBe('auto');
    const list = node('bl-vlist', node('bl-underlaid bl-fill-h', viewport));
    list.dataset.anchor = 'bottom';
    const body = node('bl-vlist-body', list);
    const floating = node('bl-vlist-floating', list);
    const jump = node('bl-glass', floating);
    expect(resolve(styles, floating, 'top')).toContain('--bl-panel-foot');
    expect(resolve(styles, floating, 'align-items')).toBe('flex-end');
    expect(resolve(styles, floating, 'max-inline-size')).toContain('--bl-vlist-column');
    expect(resolve(styles, jump, '--glass-veil')).toBe('var(--glass-overlay-veil)');
    expect(resolve(styles, jump, '--glass-body')).toBe('var(--glass-overlay-body)');
    expect(resolve(styles, body, 'padding-block-end')).toContain('--bl-panel-foot');
    const art = node('bl-underlay', list.parentElement!);
    expect(resolve(styles, art, 'margin')).toBe('0');
    expect(resolve(styles, art, 'height')).toBe('auto');
    host.dataset.bottomToolbarPlacement = 'inset';
    expect(resolve(styles, host, 'display')).toBe('flex');
    expect(resolve(styles, body, 'padding-block-end')).toBeUndefined();
    expect(resolve(styles, floating, 'top')).toContain('--bl-chrome-stack');
    expect(resolve(styles, toolbar, 'pointer-events')).not.toBe('none');
  });

  test('only a bounded panel with a composer supplies a conversation height', () => {
    const row = node('bl-h');
    row.dataset.blId = 'app-shell-panels';
    const host = m$bottomToolbar(ScrollView(Text('Body')), Text('Footer'), {
      placement: 'overlay',
      scope: 'panel',
    });
    row.append(host);
    host.classList.add('bl-fill-h');
    const container = () => resolve(styles, host, 'container');
    expect(container()).toBeUndefined();
    node('bl-composer', host.querySelector<HTMLElement>('.bl-screen-bottom-toolbar')!);
    expect(container()).toBe('bl-conversation / size');
    host.classList.remove('bl-fill-h');
    expect(container()).toBeUndefined();
  });

  test.each([
    [299, 'row', '1lh'],
    [390, 'row', 'min(var(--bl-editor-max, 2lh), 2lh)'],
    [782, 'column', 'var(--bl-editor-max, none)'],
  ] as const)('the editor and its sizing mirror agree in a %i px reader', (height, layout, cap) => {
    const style = parseSheet(STYLESHEET, {
      container: (query) => {
        const match = /^bl-conversation \(max-height: (\d+)px\)$/.exec(query);
        return !!match && height <= Number(match[1]);
      },
    });
    const header = node('bl-top-toolbar');
    header.dataset.titleLayout = 'stacked';
    const editor = node('bl-tf bl-editor bl-editor-auto', node('bl-composer'));
    const text = document.createElement('textarea');
    text.className = 'bl-tf-input';
    editor.append(text);
    expect(resolve(style, node('bl-top-toolbar-title', header), 'flex-direction')).toBe(layout);
    const compact = (value?: string) => value?.replace(/\s+/g, '');
    expect(compact(resolve(style, text, 'max-height'))).toBe(compact(cap));
    expect(compact(resolve(style, editor, 'max-height', 'after'))).toBe(compact(cap));
  });

  test('an adaptive sheet with its own toolbar sizes to content inside a bounded shell', () => {
    const shell = node('bl-v');
    shell.dataset.blId = 'app-shell-bounded';
    const screen = node('bl-top-toolbar-screen', shell);
    const dialog = node('bl-dialog', node('bl-dialog-root bl-sheet-root', shell));
    const content = node('bl-dialog-content', node('bl-dialog-body', dialog));
    const toolbar = node('bl-top-toolbar-screen', content);
    expect(resolve(styles, toolbar, 'flex')).not.toBe(resolve(styles, screen, 'flex'));
    expect(resolve(styles, content, 'padding')).toMatch(/padding,\s*0\)/);
    const group = node('bl-group-contents', content);
    group.append(toolbar);
    expect(resolve(styles, content, 'padding')).toMatch(/padding,\s*0\)/);
    toolbar.remove();
    expect(resolve(styles, content, 'padding')).toMatch(/padding,\s*20px\)/);
  });
});
