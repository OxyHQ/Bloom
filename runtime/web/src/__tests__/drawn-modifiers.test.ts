/** @jest-environment jsdom */
// Modifiers the DOM took and did nothing with (scripts/check-modifier-coverage.mjs), each drawn now: a bottom dialog's `.detached()`, a
// list header's `.headerFitsContent()` and a scroll view's `.onEndReached(…)`.
import { STYLESHEET as styles } from '../styles.generated';
import {
  $r,
  $signal,
  Dialog,
  m$detached,
  m$headerContent,
  m$headerFitsContent,
  m$onEndReached,
  m$presentAt,
  m$presented,
  ScrollView,
  Text,
  VirtualList,
} from '../index';

function widen(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
}

afterEach(() => {
  document.body.replaceChildren();
});

test('a detached dialog floats above the safe area where it presents from the bottom, and is the card elsewhere', async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(
    m$detached(m$presentAt(Dialog(Text('Later')), 'bottom', { md: 'center' })),
    [open, setOpen] as const,
  );
  document.body.append(dialog);
  widen(390);
  setOpen(true);
  await Promise.resolve();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root')!;
  expect(root.dataset.placement).toBe('bottom');
  expect(root.classList.contains('bl-sheet-detached')).toBe(true);
  setOpen(false);
  await new Promise((r) => setTimeout(r, 200));
  widen(1024);
  setOpen(true);
  await Promise.resolve();
  expect(root.dataset.placement).toBe('center');
  expect(root.classList.contains('bl-sheet-detached')).toBe(false);
});

test('a dialog that is not detached keeps the window sheet from the bottom', async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(m$presentAt(Dialog(Text('Now')), 'bottom'), [open, setOpen] as const);
  document.body.append(dialog);
  widen(390);
  setOpen(true);
  await Promise.resolve();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root')!;
  expect(root.classList.contains('bl-bottom-sheet-root')).toBe(true);
  expect(root.classList.contains('bl-sheet-detached')).toBe(false);
});

test("a list's header that fits its content is marked for the stylesheet; one that does not is not", () => {
  const fits = m$headerFitsContent(
    m$headerContent(
      VirtualList(['a'], () => Text('row')),
      Text('Results'),
    ),
  );
  const plain = m$headerContent(
    VirtualList(['a'], () => Text('row')),
    Text('Results'),
  );
  expect(fits.querySelector('.bl-vlist-header')?.hasAttribute('data-fits-content')).toBe(true);
  expect(plain.querySelector('.bl-vlist-header')?.hasAttribute('data-fits-content')).toBe(false);
});

/** The observers made, each with its options, the targets it observes and a way to tell it an entry. */
const observers: {
  options: IntersectionObserverInit | undefined;
  targets: Set<Element>;
  tell: (intersecting: boolean, bottom?: number) => void;
}[] = [];

class FakeObserver {
  readonly record;
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    const targets = new Set<Element>();
    this.record = {
      options,
      targets,
      tell: (intersecting: boolean, bottom = 0) =>
        callback(
          [
            {
              isIntersecting: intersecting,
              boundingClientRect: { bottom } as DOMRectReadOnly,
              rootBounds: { top: 0 } as DOMRectReadOnly,
            } as IntersectionObserverEntry,
          ],
          this as unknown as IntersectionObserver,
        ),
    };
    observers.push(this.record);
  }
  observe(target: Element) {
    this.record.targets.add(target);
  }
  unobserve(target: Element) {
    this.record.targets.delete(target);
  }
  disconnect() {
    this.record.targets.clear();
  }
}

describe('a scroll view that asks for more', () => {
  const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  beforeEach(() => {
    observers.length = 0;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
  });
  afterEach(() => {
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
  });

  test("watches its content's last view against a band from the threshold below what shows, with no box of its own", () => {
    const last = Text('b');
    const view = m$onEndReached(ScrollView(Text('a'), last), () => {}, 0.5) as HTMLElement;
    document.body.append(view);
    const mark = view.lastElementChild!;
    // The mark only says the view is in the page: no box (so no gap after the content of a spaced view).
    expect(mark.classList.contains('bl-scroll-end')).toBe(true);
    expect(styles).toContain('.bl-scroll>.bl-scroll-end{display:none}');
    expect(observers).toHaveLength(1);
    expect([...observers[0]!.targets]).toEqual([last]);
    expect(observers[0]!.options?.rootMargin).toBe('-150% 0px 10000% 0px');
  });

  test('asks once each time its end comes within reach, once for each length of its content', () => {
    const asked: number[] = [];
    const view = m$onEndReached(ScrollView(Text('a')), () => asked.push(1)) as HTMLElement;
    document.body.append(view);
    const end = observers[0]!;
    expect(end.options?.rootMargin).toBe('-300% 0px 10000% 0px');
    // The last view reaches into the band: the end is not in reach.
    end.tell(true, 2400);
    expect(asked).toHaveLength(0);
    // It left the band above: in reach.
    end.tell(false, 900);
    expect(asked).toHaveLength(1);
    // The same length in reach again (a scroll down and up) asks nothing.
    end.tell(true, 900);
    end.tell(false, 900);
    expect(asked).toHaveLength(1);
    // A page landed: the end is further down, and in reach once more.
    end.tell(false, 1600);
    expect(asked).toHaveLength(2);
  });

  test('a view appended to its content is the one watched', async () => {
    const [more, setMore] = $signal(false);
    const view = m$onEndReached(
      ScrollView(
        Text('a'),
        $r(() => (more() ? Text('page 2') : null)),
      ),
      () => {},
    ) as HTMLElement;
    document.body.append(view);
    setMore(true);
    await new Promise((r) => setTimeout(r, 0));
    const watched = [...observers[0]!.targets];
    expect(watched).toHaveLength(1);
    expect(watched[0]!.textContent).toBe('page 2');
  });

  test('a handler that is none (a page being read) asks nothing', () => {
    const asked: number[] = [];
    const [handler, setHandler] = $signal<(() => unknown) | undefined>(undefined);
    const view = m$onEndReached(ScrollView(Text('a')), handler, 2) as HTMLElement;
    document.body.append(view);
    const end = observers[0]!;
    end.tell(false, 300);
    expect(asked).toHaveLength(0);
    setHandler(() => asked.push(1));
    end.tell(false, 300);
    expect(asked).toHaveLength(1);
  });
});
