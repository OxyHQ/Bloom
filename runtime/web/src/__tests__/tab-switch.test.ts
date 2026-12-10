/** @jest-environment jsdom */

// A tab switch never waits: a strip marks the tab pressed before the app has it (`choice.ts`), and `TabContent(of: value)` puts the tab chosen in place
// in the flush that chose it, its own skeleton the first time and the page it left on every visit after, without building anything again.

import { $r, $signal, m$style, mount, Tabs, TabItem, Text, VStack } from '../index';
import { navigationTabContent } from '../navigator';

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
/** The app has a press once the control's mark of it is painted: a frame, or the wait a page without frames gets. */
const painted = () => settle(120);

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('a press on a strip', () => {
  it('marks the tab in the flush after it, and gives the app only the last press made before a frame', async () => {
    const [chosen, choose] = $signal('a');
    const writes: string[] = [];
    const dispose = mount(
      (() =>
        m$style(
          Tabs(
            [
              chosen,
              (id: string) => {
                writes.push(id);
                choose(id);
              },
            ] as never,
            TabItem('a', 'A'),
            TabItem('b', 'B'),
            TabItem('c', 'C'),
          ),
          'underline',
        )) as never,
      document.body,
    );
    try {
      await settle();
      const tabs = document.querySelectorAll<HTMLElement>('.bl-tabitem');
      tabs[1]!.click();
      tabs[2]!.click();
      await Promise.resolve();
      expect(tabs[2]!.getAttribute('aria-selected')).toBe('true');
      expect(tabs[0]!.getAttribute('aria-selected')).toBe('false');
      expect(writes).toEqual([]);
      await painted();
      expect(writes).toEqual(['c']);
      expect(chosen()).toBe('c');
    } finally {
      dispose();
    }
  });

  it('shows the app’s value again when the app writes none for a press', async () => {
    // The flush is a microtask: only the clock is the test's.
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    try {
      const [chosen] = $signal('a');
      const dispose = mount(
        (() => Tabs([chosen, () => {}] as never, TabItem('a', 'A'), TabItem('b', 'B'))) as never,
        document.body,
      );
      const tabs = document.querySelectorAll<HTMLElement>('.bl-tabitem');
      tabs[1]!.click();
      await Promise.resolve();
      expect(tabs[1]!.getAttribute('aria-selected')).toBe('true');
      jest.advanceTimersByTime(1100);
      await Promise.resolve();
      expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
      expect(tabs[1]!.getAttribute('aria-selected')).toBe('false');
      dispose();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('TabContent(of: value)', () => {
  it('switches at once: the first visit draws the tab (its skeleton) in the same flush, a later one shows the page it left', async () => {
    const [feed, setFeed] = $signal('for_you');
    const built: Record<string, number> = {};
    const page = (key: string) => {
      built[key] = (built[key] ?? 0) + 1;
      const node = Text(`skeleton:${key}`);
      node.classList.add('tab-body');
      node.dataset.key = key;
      return node;
    };
    const dispose = mount(
      (() =>
        VStack(
          Text('strip'),
          $r(() => navigationTabContent(feed(), page as never)),
        )) as never,
      document.body,
    );
    const shown = () =>
      [...document.querySelectorAll<HTMLElement>('.tab-body')].filter(
        (body) => !body.closest('[hidden]'),
      );
    try {
      await settle();
      const box = document.querySelector('.bl-tab-content');
      const first = shown()[0];
      expect(shown().map((body) => body.dataset.key)).toEqual(['for_you']);

      setFeed('following');
      await Promise.resolve();
      expect(shown().map((body) => body.dataset.key)).toEqual(['following']);
      expect(document.querySelector('.bl-tab-content')).toBe(box);

      setFeed('for_you');
      await Promise.resolve();
      expect(shown()).toEqual([first]);
      expect(built).toEqual({ for_you: 1, following: 1 });
      expect(document.querySelectorAll('.bl-tab-content')).toHaveLength(1);
    } finally {
      dispose();
    }
  });

  it('lets its tabs go with the view that drew it', async () => {
    const [on, setOn] = $signal(true);
    const [feed, setFeed] = $signal('a');
    const dispose = mount(
      (() =>
        VStack(
          $r(() =>
            on()
              ? navigationTabContent(feed(), ((key: string) => Text(key)) as never)
              : Text('none'),
          ),
        )) as never,
      document.body,
    );
    try {
      await settle();
      setFeed('b');
      await settle();
      expect(document.querySelectorAll('.bl-tab-page')).toHaveLength(2);
      setOn(false);
      await settle();
      expect(document.querySelector('.bl-tab-content')).toBeNull();
      setOn(true);
      await settle();
      expect(document.querySelectorAll('.bl-tab-page')).toHaveLength(1);
    } finally {
      dispose();
    }
  });
});
