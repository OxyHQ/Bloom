/** @jest-environment jsdom */
// A strip pinned in a tab (`_tabs.bloom`'s `TabContent`, a profile's strip) sticks under the screen's toolbar while the document scrolls: nothing the
// navigation adds between the screen and the strip is a box of its own (a stack's screen box, the tab content's box, each kept tab's page are
// `display: contents`), and none clips, transforms or contains what is in it, before a tab change, after it and after Back.

import { installRoutes, mount, Text, VStack } from '../index';
import {
  navigationAddress,
  navigationBack,
  navigationRoot,
  navigationTabContent,
} from '../navigator';
import { STYLESHEET } from '../styles.generated';
import { traversed } from './traversal';

const table = {
  root: 'home',
  routes: {
    home: [],
    posts: [{ label: 'username', type: 'String' }],
    media: [{ label: 'username', type: 'String' }],
  },
  paths: { posts: '/@:username', media: '/@:username/media' },
  tabOf: { posts: '/@:username', media: '/@:username' },
  tabs: [],
};
type Route = { kind: string; username?: string };
// A Back on the page's stack lands in a later task, with its `popstate`: wait for it, then `ms`.
const settle = (ms = 0) => traversed(ms);

/** What would stop `position: sticky` from holding against the document: a box between that clips, transforms or contains. */
function breaks(from: Element): string[] {
  const out: string[] = [];
  for (let e = from.parentElement; e && e !== document.body; e = e.parentElement) {
    const style = getComputedStyle(e);
    if (!/^(visible|)$/.test(style.overflowY) || !/^(visible|)$/.test(style.overflowX))
      out.push(`${e.className}: overflow`);
    if (style.transform && style.transform !== 'none') out.push(`${e.className}: transform`);
    if (style.contain && style.contain !== 'none') out.push(`${e.className}: contain`);
  }
  return out;
}

/**
 * The stylesheet less its `@scope` blocks (`.when(.dark)`'s, `theme.ts`): jsdom's CSS parser reads no `@scope` and drops the whole sheet over one,
 * so nothing of it would apply. None of them touches what this test reads.
 */
function withoutScopes(css: string): string {
  let out = '';
  let depth = 0;
  let start = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) {
      const block = css.slice(start, i + 1);
      if (!block.includes('@scope')) out += block;
      start = i + 1;
    }
  }
  return out;
}

beforeAll(() => {
  const style = document.createElement('style');
  style.textContent = withoutScopes(STYLESHEET);
  document.head.appendChild(style);
  // The sheet applied: a box the navigation adds is `display: contents` only through it.
  expect(style.sheet?.cssRules.length).toBeGreaterThan(0);
});

beforeEach(() => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.replaceChildren();
});

it('keeps the strip pinned in a tab sticky against the document, before a tab change, after it and after Back', async () => {
  let strip: HTMLElement | undefined;
  /** What each tab's list does when its pinned row goes. */
  const lists: (() => void)[] = [];
  const screen = (route: Route) => {
    if (route.kind === 'posts' || route.kind === 'media') {
      // The strip the screen builds once and hands to each tab, which pins it in its own list.
      strip = strip ?? Text('strip');
      return VStack(
        navigationTabContent(route, (tab: Route) => {
          // Each tab's list pins the strip itself, as a VirtualList pins its row's content (`data-sticky`), and takes the mark back as its row goes.
          const row = VStack(strip as HTMLElement);
          row.style.display = 'contents';
          (strip as HTMLElement).setAttribute('data-sticky', 'top');
          // As a VirtualList's pinned row does when it goes: only a content still in its row loses the mark.
          lists.push(() => {
            if (strip?.parentElement === row) strip.removeAttribute('data-sticky');
          });
          return VStack(row, Text(`rows:${tab.kind}`));
        }),
      );
    }
    return VStack(Text(route.kind));
  };
  const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
  const pinned = () => strip;
  const wrappers = () =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '.bl-navigation-screen, .bl-tab-content, .bl-tab-page',
      ),
    ]
      .filter((box) => !box.hidden)
      .map((box) => getComputedStyle(box).display);
  try {
    await settle();
    navigationAddress('/@ada');
    await settle();
    expect(breaks(pinned()!)).toEqual([]);
    expect(wrappers().every((display) => display === 'contents')).toBe(true);
    navigationAddress('/@ada/media');
    await settle();
    expect(pinned()?.closest('.bl-tab-page:not([hidden])')?.textContent).toContain('rows:media');
    expect(breaks(pinned()!)).toEqual([]);
    expect(wrappers().every((display) => display === 'contents')).toBe(true);
    // The media tab's list lets its pinned row go while it is covered (its rows change): the mark leaves the strip.
    navigationBack();
    await settle();
    lists[1]?.();
    expect(pinned()?.closest('.bl-tab-page:not([hidden])')?.textContent).toContain('rows:posts');
    expect(breaks(pinned()!)).toEqual([]);
    // Shown again, each tab has the strip as it had it: pinned.
    navigationAddress('/@ada/media');
    await settle();
    lists[1]?.();
    navigationBack();
    await settle();
    expect(pinned()?.getAttribute('data-sticky')).toBe('top');
    expect(getComputedStyle(pinned()!).position).toBe('sticky');
  } finally {
    dispose();
  }
});
