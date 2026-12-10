/** @jest-environment jsdom */
// A stack's tabs read where they are drawn (`NavigationStack(root:, tabs: [… .badge(Store.shared.unread > 0 ? .dot : none)])`): the compiler hands
// the standard library's `NavigationStack` its tabs as a getter, which hands the stack a function that reads them, inside the call's region. A
// badge, a title or a picture that changes is that tab's alone: the region never runs again, and the screens, what they hold (a field's text,
// where they were scrolled) and each tab's kept page stay the same nodes.

import { $nodes, installRoutes, m$tabBarStyle, mount, Text, VStack } from '../index';
import { $r, $signal } from '../reactive';
import { navigationRoot } from '../navigator';

const table = {
  root: 'home',
  routes: { home: [], activity: [], more: [] },
  tabs: [
    { case: 'home', title: 'Home', icon: 'home' },
    { case: 'activity', title: 'Activity', icon: 'bell' },
  ],
};

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
/** The app has a press once the control's mark of it is painted (`choice.ts`). */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

let built: Record<string, number>;
// Routes with no values are their names (`plainRoutes`).
const screen = (given: string | { kind: string }) => {
  const route = typeof given === 'string' ? { kind: given } : given;
  built[route.kind] = (built[route.kind] ?? 0) + 1;
  const field = document.createElement('input');
  field.className = 'field';
  const view = VStack(Text(route.kind), field);
  view.classList.add('screen');
  view.dataset.name = route.kind;
  return view;
};

const screenOf = (name: string) =>
  document.querySelector<HTMLElement>(`.screen[data-name="${name}"]`);
const buttons = () => [...document.querySelectorAll<HTMLElement>('.bl-bottom-tab')];

beforeEach(() => {
  installRoutes(table as never, { home: ['M1 1'], bell: ['M2 2'], more: ['M3 3'] });
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  built = {};
});

describe("a stack's tabs read where they are drawn", () => {
  it('a badge and a title that change are that tab alone: the screens, their text, their scroll and the kept tabs stay', async () => {
    const [unread, setUnread] = $signal(0);
    const [locale, setLocale] = $signal('en');
    let regionRuns = 0;
    // What the compiler writes for `NavigationStack(…).tabBarStyle(.bare)` with a reactive tab: the call's region, its tabs a getter.
    const tabs = $r(() => [
      { route: { kind: 'home' }, title: locale() === 'en' ? 'Home' : 'Inicio', icon: 'home' },
      {
        route: { kind: 'activity' },
        title: locale() === 'en' ? 'Activity' : 'Actividad',
        icon: 'bell',
        marker: unread() > 0 ? { count: 0, tone: 'accent' } : undefined,
      },
    ]);
    const dispose = mount(
      (() =>
        $nodes(
          $r(() => {
            regionRuns += 1;
            return m$tabBarStyle(
              navigationRoot(
                () => tabs(),
                () => [],
                () => undefined,
                screen,
              ),
              'bare',
            );
          }),
        )) as never,
      document.body,
    );
    try {
      await settle();
      const home = screenOf('home')!;
      const field = home.querySelector<HTMLInputElement>('.field')!;
      field.value = 'a draft';
      home.parentElement!.scrollTop = 120;
      // The second tab's page, kept once shown; back to the first.
      buttons()[1]!.click();
      await painted();
      const activity = screenOf('activity')!;
      activity.querySelector<HTMLInputElement>('.field')!.value = 'another';
      buttons()[0]!.click();
      await painted();
      const host = document.querySelector('.bl-navigation-stack');
      const bar = document.querySelector('.bl-bottom-bar');

      // The badge comes: drawn on its tab, and announced with it.
      setUnread(3);
      await settle();
      expect(buttons()[1]!.querySelector('.bl-bottom-tab-badge')).not.toBeNull();
      expect(buttons()[1]!.getAttribute('aria-label')).toBe('Activity, New activity');
      // The language changes: the tabs' names follow.
      setLocale('es');
      await settle();
      expect(buttons()[0]!.getAttribute('aria-label')).toBe('Inicio');
      expect(buttons()[1]!.getAttribute('aria-label')).toBe('Actividad, New activity');
      setUnread(0);
      await settle();
      expect(buttons()[1]!.querySelector('.bl-bottom-tab-badge')).toBeNull();

      // Nothing was built again: the region ran once, and the stack, its bar, each screen and what it holds are the same.
      expect(regionRuns).toBe(1);
      expect(document.querySelector('.bl-navigation-stack')).toBe(host);
      expect(document.querySelector('.bl-bottom-bar')).toBe(bar);
      expect(document.querySelector('.bl-bottom-bar')?.getAttribute('data-appearance')).toBe(
        'bare',
      );
      expect(screenOf('home')).toBe(home);
      expect(screenOf('activity')).toBe(activity);
      expect(home.querySelector<HTMLInputElement>('.field')!.value).toBe('a draft');
      expect(activity.querySelector<HTMLInputElement>('.field')!.value).toBe('another');
      expect(home.parentElement!.scrollTop).toBe(120);
      expect(built).toEqual({ home: 1, activity: 1 });
    } finally {
      dispose();
    }
  });

  it("a tab added or taken away draws the bar again, and only the bar: the screens stay and the bar keeps the stack's style", async () => {
    const [more, setMore] = $signal(false);
    const tabs = $r(() => [
      { route: { kind: 'home' }, title: 'Home', icon: 'home' },
      { route: { kind: 'activity' }, title: 'Activity', icon: 'bell' },
      ...(more() ? [{ route: { kind: 'more' }, title: 'More', icon: 'more' }] : []),
    ]);
    const dispose = mount(
      (() =>
        $nodes(
          $r(() =>
            m$tabBarStyle(
              navigationRoot(
                () => tabs(),
                () => [],
                () => undefined,
                screen,
              ),
              'bare',
            ),
          ),
        )) as never,
      document.body,
    );
    try {
      await settle();
      const home = screenOf('home')!;
      home.querySelector<HTMLInputElement>('.field')!.value = 'kept';
      expect(buttons()).toHaveLength(2);
      setMore(true);
      await settle();
      expect(buttons()).toHaveLength(3);
      expect(document.querySelectorAll('.bl-bottom-bar')).toHaveLength(1);
      expect(document.querySelector('.bl-bottom-bar')?.getAttribute('data-appearance')).toBe(
        'bare',
      );
      expect(screenOf('home')).toBe(home);
      expect(home.querySelector<HTMLInputElement>('.field')!.value).toBe('kept');
      // The new tab works: its page is drawn when it is chosen.
      buttons()[2]!.click();
      await painted();
      expect(screenOf('more')).not.toBeNull();
      expect(built).toEqual({ home: 1, more: 1 });
    } finally {
      dispose();
    }
  });
});
