/** @jest-environment jsdom */
import { TypingBubble } from '../index';

// One line, and no padding inside parentheses: the rules as written, whatever Biome's line breaks.
const css = () =>
  (
    require('node:fs').readFileSync(
      require('node:path').join(__dirname, '../nodes.css'),
      'utf8',
    ) as string
  )
    .replace(/\s+/g, ' ')
    .replace(/\( /g, '(')
    .replace(/ \)/g, ')');

test("a code block or a table scrolls in its own box and takes no part in its container's width", () => {
  const rule = css().match(/\.bl-md-codescroll,\s*\.bl-md-tablescroll \{([^}]*)\}/)?.[1] ?? '';
  expect(rule).toContain('overflow-x: auto');
  expect(rule).toContain('contain: inline-size');
  // Alone in a shrink-wrapped box it keeps a width worth reading, and never passes the column.
  const block = css().match(/\.bl-md-codeblock \{\s*min-width: 16rem;\s*max-width: 100%;/);
  expect(block).not.toBeNull();
  expect(css()).toMatch(/\.bl-md img \{\s*max-width: 100%;/);
});

test("the typing bubble is a pill inside its node, so the node's padding is room around it", () => {
  const node = TypingBubble('Typing');
  expect(node.firstElementChild?.className).toBe('bl-typing-pill');
  expect(node.querySelectorAll('.bl-typing-pill > .bl-typing-dot')).toHaveLength(3);
  expect(css()).toMatch(/\.bl-typing-pill \{[^}]*padding: 14px;[^}]*background: var\(--muted\)/);
});

test('a settings section fills its column whatever the column aligns to', () => {
  expect(css()).toMatch(/\.bl-settings-section \{[^}]*align-self: stretch/);
});

test('a ZStack that holds screens, and a page with an underlay, fill their cell like a screen does', () => {
  // the runtime marks the ZStack that holds a screen (`marks.ts`, `marks.test.ts`)
  expect(css()).toMatch(/\.bl-z > \.bl-z\.bl-z-screens,/);
});

test('a top toolbar in a column spans it whatever the column aligns to (a sheet that centres its view)', () => {
  // the grid cell's `align-self: start` would shrink it to its title and its actions in a column, the close by the title
  expect(css()).toMatch(/\.bl-v > \.bl-top-toolbar \{\s*align-self: stretch;\s*\}/);
});

test('one screen, one chrome: of two toolbars one is the screen and the other draws nothing', () => {
  const sheet = css();
  // a toolbar with its own content in an inner screen replaces the outer; one that only has Back gives way to any inner and to a contentful outer
  expect(sheet).toMatch(
    /\.bl-top-toolbar-screen:has\(\.bl-top-toolbar-viewport \.bl-top-toolbar-screen\[data-toolbar="content"\]\) > \.bl-top-toolbar,[^{]*\{\s*display: none;/,
  );
  expect(sheet).toMatch(
    /\.bl-top-toolbar-screen\[data-toolbar="content"\] \.bl-top-toolbar-screen\[data-toolbar="back"\] > \.bl-top-toolbar \{\s*display: none;/,
  );
  expect(sheet).toMatch(
    /\.bl-top-toolbar-screen\[data-toolbar="none"\],[^{]*\{\s*display: contents;/,
  );
  expect(sheet).toMatch(/\[data-no-back\] \.bl-top-toolbar-back \{\s*display: none;/);
});

test("a bounded host's pane scrolls its screens: a box the shell sizes, with the frame's gap outside it", () => {
  const sheet = css();
  expect(sheet).toMatch(
    /\[data-bl-id="app-shell-bounded"\] > \.bl-chat-pane,\s*\.bl-deck-part \{[^}]*overflow-y: auto;[^}]*--bl-frame-top: 0px;\s*--bl-frame-bottom: 0px;/,
  );
  expect(sheet).toMatch(
    /\[data-bl-id="app-shell-bounded"\] \{\s*grid-template-rows: minmax\(0, 1fr\);/,
  );
  // the tabs are a column that grows with its screens; the tab bar is sticky at the foot of whatever scrolls them
  expect(sheet).toMatch(
    /\.bl-navigation-tabs \{\s*display: flex;\s*flex-direction: column;\s*flex: 1 0 auto;/,
  );
  expect(sheet).toMatch(
    /\.bl-navigation-tabs > \.bl-bottom-bar \{\s*position: sticky;\s*inset-block-end: 0;/,
  );
});

test('a root that fills the height is the window: its panels are bounded viewports, split in rows and columns of grow cells', () => {
  const sheet = css();
  // the runtime marks the root whose view fills the height (`marks.ts`, `marks.test.ts`)
  expect(sheet).toMatch(/#root\.bl-root-fill \{\s*block-size: 100vh;/);
  expect(sheet).toMatch(/#root > \.bl-fill-h \{\s*flex: 1 1 0;\s*min-height: 0;/);
});

test('a shell does not translate or fade the whole panel and its permanent bars on entry', () => {
  expect(css()).not.toMatch(
    /\[data-bl-id="app-shell-panels"\] > \.bl-card-panel\s*\{[^}]*animation:/,
  );
});

test('a screen is a column in the flow in every host: the bars are sticky and nothing pads the content for them', () => {
  const sheet = css();
  // the frame (the card) is ONE piece for every shell (`card-frame.ts`): a sticky layer behind the content (`::before`) and a veil with a hole of the same
  // shape over it (the panel's first child), never a pair of fixed pseudo-elements of the shell
  expect(sheet).toMatch(/\.bl-card-pinned::before \{[^}]*position: sticky;/);
  expect(sheet).toContain('@property --bl-frame-outside {');
  expect(sheet).toContain(':has(> .bl-card-pinned)) {');
  expect(sheet).toMatch(/\.bl-card-veil \{[^}]*box-shadow: 0 0 0 100vmax var\(--bl-frame-outside,/);
  // the screen: toolbar, content, bottom toolbar, one after the other; the bars sticky at the edges of whatever scrolls the screen
  expect(sheet).toMatch(
    /\.bl-top-toolbar-screen \{\s*position: relative;\s*display: flex;\s*flex-direction: column;/,
  );
  expect(sheet).toMatch(
    /\.bl-top-toolbar-screen > \.bl-top-toolbar \{\s*position: sticky;\s*inset-block-start: var\(--bl-frame-top, 0px\);/,
  );
  expect(sheet).toMatch(
    /\.bl-screen-bottom-toolbar \{\s*position: sticky;\s*inset-block-end: var\(--bl-frame-bottom, 0px\);/,
  );
  // the content is its own stacking context: the bars after it are over what it raises, with no z-index of theirs
  expect(sheet).toMatch(/\.bl-top-toolbar-viewport \{[^}]*isolation: isolate;/);
  expect(sheet).toMatch(/\.bl-bottom-toolbar-viewport \{[^}]*isolation: isolate;/);
  // a list or a scroll area in a screen is in the flow of what scrolls the screen, unless it fills the height (`full-height.test.ts`)
  expect(sheet).toMatch(
    /:is\(\.bl-top-toolbar-screen, \.bl-bottom-toolbar-screen\) :is\(\.bl-vlist, \.bl-scroll\):not\(\[style\*="height"\], \.bl-fill-h, \.bl-tall, \.bl-scroll-area-horizontal,?\) \{[^}]*overflow: visible;/,
  );
  // nothing makes room for a bar: no padding by the toolbar's height, no clearance past the banner, no second offset for a pinned row
  expect(sheet).not.toMatch(/padding-block-start: var\(--bl-top-toolbar-inset/);
  expect(sheet).not.toMatch(/--bl-bottom-clearance|--bl-pin-top|--bl-scroll-lead/);
  // the chrome's foot is a token the content pins to, and a scroll margin
  expect(sheet).toMatch(
    /--bl-chrome-top: calc\(var\(--bl-frame-top, 0px\) \+ var\(--bl-reading-top/,
  );
  expect(sheet).toMatch(
    /scroll-margin-block: var\(--bl-chrome-stack, var\(--bl-chrome-top, 0px\)\) var\(--bl-chrome-bottom, 0px\);/,
  );
  // a row the list pins and a view `.sticky(.top)` pins hold right under the toolbar: ONE rule
  expect(sheet).toMatch(
    /\[data-sticky="top"\] \{\s*position: sticky;\s*top: var\(--bl-chrome-top, var\(--bl-frame-top, 0px\)\);\s*z-index: 1;/,
  );
  // a strip is as wide as its container in every parent, as the kit's `w-full` strip is: the baseline runs the whole width
  expect(sheet).toMatch(/\.bl-tabs \{[^}]*min-width: 0;\s*width: 100%;\s*max-width: 100%;/);
  // the deck's timeline is the root's in the document
  expect(sheet).toMatch(/scroll-timeline: --bloom-deck block;\s*scroll-snap-type: y mandatory;/);
});

test('the document does not stretch at the end of its scroll, a panel inside it may', () => {
  const file = (name: string) =>
    require('node:fs').readFileSync(
      require('node:path').join(__dirname, '..', name),
      'utf8',
    ) as string;
  // html and body: no rubber band, no glow, no pull-to-refresh
  expect(file('page.css')).toMatch(/html,\s*body \{[^}]*overscroll-behavior: none;/);
  const sheet = css();
  // a scroller of a panel bounces natively and the sidebar keeps its scroll to itself
  expect(sheet).toMatch(/\.bl-scroll \{[^}]*overscroll-behavior: auto;/);
  expect(sheet).toMatch(/\.bl-vlist \{[^}]*overscroll-behavior: auto;/);
  expect(sheet).toMatch(/\.bl-chat-nav \{[^}]*overscroll-behavior: contain;/);
  // the lists in floating boxes and the dialog's body keep theirs to themselves
  expect(file('menu.css')).toMatch(/\.bl-menu-list \{[^}]*overscroll-behavior: contain;/);
  expect(file('listbox.css')).toMatch(/\.bl-listbox-list \{[^}]*overscroll-behavior: contain;/);
  expect(file('dialog.css')).toMatch(/\.bl-dialog-body \{[^}]*overscroll-behavior: contain;/);
});

test('more tabs than the room: the strip scrolls along itself, with no bar, and keeps the line under it inside its box', () => {
  const sheet = css();
  expect(sheet).toMatch(/\.bl-tabs \{[^}]*max-width: 100%;/);
  // The row of tabs in the strip scrolls and fades at its ends; the strip itself (its fill, its baseline) is not masked, so nothing shows through a pinned strip's end.
  expect(sheet).toMatch(
    /\.bl-tabs-scroll \{[^}]*overflow-x: auto;[^}]*scrollbar-width: none;[^}]*mask-image:/,
  );
  expect(sheet).toMatch(/\.bl-tabs-scroll::-webkit-scrollbar \{\s*display: none;/);
  expect(
    sheet.slice(sheet.indexOf('.bl-tabs {'), sheet.indexOf('}', sheet.indexOf('.bl-tabs {'))),
  ).not.toContain('mask');
  expect(sheet).toMatch(/\.bl-tabs-underline \{[^}]*box-shadow: inset 0 -1px 0 var\(--border\);/);
});
