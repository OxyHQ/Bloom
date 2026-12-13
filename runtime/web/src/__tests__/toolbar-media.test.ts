/** @jest-environment jsdom */
import { TOOLBAR_MEDIA_DURATION, toolbarMediaRules } from '../../design-tokens/toolbar-media';
import {
  m$titleReveal,
  m$tone,
  m$topToolbar,
  m$topToolbarPlacement,
  ScrollView,
  TopToolbar,
} from '../index';

/** A stand-in IntersectionObserver: the test says when a target crosses the root. */
class FakeObserver {
  static last: FakeObserver | undefined;
  readonly targets = new Set<Element>();
  constructor(
    readonly callback: (entries: Array<{ target: Element; isIntersecting: boolean }>) => void,
    readonly options: { rootMargin?: string },
  ) {
    FakeObserver.last = this;
  }
  observe(target: Element) {
    this.targets.add(target);
  }
  unobserve(target: Element) {
    this.targets.delete(target);
  }
  disconnect() {
    this.targets.clear();
  }
  cross(target: Element, isIntersecting: boolean) {
    this.callback([{ target, isIntersecting }]);
  }
}

const frames = () => new Promise((resolve) => setTimeout(resolve, 40));

beforeEach(() => {
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeObserver;
  FakeObserver.last = undefined;
});

afterEach(() => {
  delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  document.body.replaceChildren();
});

test("a toolbar is over media while a video of its screen covers its foot's line, and no longer once none does", async () => {
  const player = document.createElement('video');
  const page = ScrollView(player);
  const toolbar = m$titleReveal(m$tone(TopToolbar('Video'), 'onImage'), 'onScroll');
  const screen = m$topToolbarPlacement(m$topToolbar(page, toolbar), 'overlay');
  document.body.append(screen);
  toolbar.getBoundingClientRect = () => ({ bottom: 68 }) as DOMRect;
  await frames();
  expect(toolbar.dataset.tone).toBe('onImage');
  const observer = FakeObserver.last!;
  // The root is the line of the toolbar's foot: the window less the 67 above it and what is below it.
  expect(observer.options.rootMargin).toBe(`-67px 0px ${-(window.innerHeight - 68)}px 0px`);
  expect([...observer.targets]).toEqual([player]);
  observer.cross(player, true);
  expect(toolbar.hasAttribute('data-over-media')).toBe(true);
  // The player scrolls away from under the row: the toolbar is its own again.
  observer.cross(player, false);
  expect(toolbar.hasAttribute('data-over-media')).toBe(false);
  // A video the screen draws later (a reel's next page) is watched too, and one it removes is let go.
  const next = document.createElement('video');
  page.appendChild(next);
  await frames();
  expect(observer.targets.has(next)).toBe(true);
  observer.cross(next, true);
  expect(toolbar.hasAttribute('data-over-media')).toBe(true);
  next.remove();
  await frames();
  expect(observer.targets.has(next)).toBe(false);
  expect(toolbar.hasAttribute('data-over-media')).toBe(false);
});

test('a toolbar that is not over media watches nothing', async () => {
  const toolbar = TopToolbar('Feed');
  document.body.append(m$topToolbar(ScrollView(document.createElement('video')), toolbar));
  await frames();
  expect(FakeObserver.last).toBeUndefined();
  expect(toolbar.hasAttribute('data-over-media')).toBe(false);
});

test('the rules: over media the controls keep their glass and ink, the edge goes, a title that waits for the scroll is not there, and the change is opacity', () => {
  const rules = toolbarMediaRules();
  const over = '.bl-top-toolbar[data-tone="onImage"][data-over-media]';
  expect(rules).toContain(`${over}::before,${over}::after{opacity:0}`);
  // No clear material (ADR 0015): nothing over media takes a control's glass, fill or ink away, and nothing casts a shadow.
  expect(rules).not.toContain('.bl-button');
  expect(rules).not.toContain('.bl-glass');
  expect(rules).not.toContain('shadow');
  expect(rules).toContain(`${over}[data-title-reveal="onScroll"] .bl-top-toolbar-title{opacity:0;`);
  // Its controls, which take the pointer back from the strip, go with it: a title that is not there is pressed by nobody.
  expect(rules).toContain(
    `${over}[data-title-reveal="onScroll"] .bl-top-toolbar-title *{pointer-events:none}`,
  );
  expect(rules).toContain(`transition:opacity ${TOOLBAR_MEDIA_DURATION}ms ease-out`);
  // Not over media, `.titleReveal(.onScroll)` brings the title over the scroll's first 20 px.
  expect(rules).toContain(
    '.bl-top-toolbar[data-title-reveal="onScroll"]:not([data-tone="onImage"]) .bl-top-toolbar-title{animation:bl-title-in linear both;animation-timeline:scroll(nearest block);animation-range:0px 20px}',
  );
});
