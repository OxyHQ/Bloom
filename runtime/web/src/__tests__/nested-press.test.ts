/** @jest-environment jsdom */
// The nested-press rule (`inner-press.ts`): the innermost interactive element under a press takes it, as SwiftUI and Compose resolve a
// control inside a pressable row. A trend's ⋯ (a `Menu` whose trigger is a plain view with the button role) opened its menu and the
// trend's screen too: the trigger's click went on up to the row's `.onPress`. Pointer, touch and keyboard each press only the control.

import {
  $signal,
  Action,
  ActionBar,
  Button,
  FollowButton,
  HStack,
  Item,
  ListItem,
  Menu,
  m$link,
  m$loading,
  m$onLongPress,
  m$active,
  m$count,
  m$onDoubleTap,
  m$onPress,
  m$role,
  m$trailing,
  mount,
  Text,
  VStack,
} from '../index';
import { navigationLink, navigationRoot } from '../navigator';
import { installRoutes } from '../index';

let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
  jest.useRealTimers();
});

/** A mouse's click: the press and the release, then the click, at the target. */
function mouse(target: Element): boolean {
  target.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
  target.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, button: 0 }));
  return target.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }),
  );
}

/** A finger's tap: a touch press and release, then the compatibility click the browser sends with it. */
function touch(target: Element): boolean {
  const down = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
  Object.assign(down, { pointerType: 'touch', isPrimary: true, pointerId: 3 });
  target.dispatchEvent(down);
  target.dispatchEvent(new Event('touchstart', { bubbles: true }));
  const up = new MouseEvent('pointerup', { bubbles: true, button: 0 });
  Object.assign(up, { pointerType: 'touch', isPrimary: true, pointerId: 3 });
  target.dispatchEvent(up);
  target.dispatchEvent(new Event('touchend', { bubbles: true, cancelable: true }));
  const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 });
  Object.assign(click, { pointerType: 'touch' });
  return target.dispatchEvent(click);
}

/** A key on the focused control, as the browser sends it: a native button clicks itself on Enter and on Space's release. */
function key(target: HTMLElement, name: 'Enter' | ' '): void {
  target.focus();
  const down = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  const proceed = target.dispatchEvent(down);
  if (proceed && target instanceof HTMLButtonElement) target.click();
}

/** A trend's row: its text, its ⋯ menu (a plain view with the button role, as `WidgetItemMenu`'s trigger), a Follow button. */
function trendRow(row: () => void, menu: () => void) {
  const [following, setFollowing] = $signal(false);
  const view = draw(() =>
    m$onPress(
      HStack(
        VStack(Text('Trending'), Text('#bloom')),
        Menu(m$role(VStack(Text('⋯')), 'button'), m$onPress(Item('Share'), menu)),
        FollowButton([following, setFollowing], { label: 'Follow', followingLabel: 'Following' }),
        m$onPress(Button('Mute'), () => undefined),
        Button('No press'),
      ),
      row,
    ),
  );
  const trigger = view.querySelector<HTMLElement>('.bl-menu-trigger > [role="button"]')!;
  const follow = view.querySelector<HTMLButtonElement>('button.bl-follow-button')!;
  const [mute, plain] = [
    ...view.querySelectorAll<HTMLButtonElement>('button:not(.bl-follow-button)'),
  ] as [HTMLButtonElement, HTMLButtonElement];
  const title = [...view.querySelectorAll<HTMLElement>('*')].find(
    (n) => n.textContent === '#bloom',
  )!;
  return { view, trigger, follow, mute, plain, title, following };
}

describe('a control inside a pressable row', () => {
  it('a pointer on the ⋯ opens the menu and never the row', () => {
    const row = jest.fn();
    const { trigger } = trendRow(row, jest.fn());
    mouse(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(row).not.toHaveBeenCalled();
  });

  it('a finger on the ⋯ opens the menu and never the row', () => {
    const row = jest.fn();
    const { trigger } = trendRow(row, jest.fn());
    touch(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(row).not.toHaveBeenCalled();
  });

  it('Enter and Space on the ⋯ open the menu and never press the row', () => {
    const row = jest.fn();
    const { trigger } = trendRow(row, jest.fn());
    key(trigger, 'Enter');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    key(trigger, ' ');
    expect(row).not.toHaveBeenCalled();
  });

  it('a button with or without a press of its own, and a Follow button, take the click alone', () => {
    const row = jest.fn();
    const { follow, mute, plain, following } = trendRow(row, jest.fn());
    for (const press of [mouse, touch]) {
      press(follow);
      press(mute);
      press(plain);
    }
    key(follow, 'Enter');
    key(mute, ' ');
    expect(following()).toBe(true);
    expect(row).not.toHaveBeenCalled();
  });

  it("the row's own content still presses the row, by pointer, finger and keyboard", () => {
    const row = jest.fn();
    const { view, title } = trendRow(row, jest.fn());
    mouse(title);
    touch(title);
    key(view.firstElementChild as HTMLElement, 'Enter');
    expect(row).toHaveBeenCalledTimes(3);
  });

  it('a disabled control is still the control: it takes the press and does nothing, and the row does not run', () => {
    const row = jest.fn();
    const view = draw(() =>
      m$onPress(HStack(Text('Row'), m$role(VStack(Text('x')), 'button')), row),
    );
    const inner = view.querySelector<HTMLElement>(
      '[role="button"] [role="button"], .bl-hstack > [role="button"]',
    )!;
    inner.setAttribute('aria-disabled', 'true');
    mouse(inner);
    touch(inner);
    expect(row).not.toHaveBeenCalled();
  });

  it('a linked row neither opens its link nor presses for its ⋯, and opens for its own content', () => {
    const view = draw(() =>
      m$link(
        HStack(Text('Post'), Menu(m$role(VStack(Text('⋯')), 'button'), Item('Share'))),
        '/p/1',
      ),
    );
    const trigger = view.querySelector<HTMLElement>('.bl-menu-trigger > [role="button"]')!;
    const stop = (event: Event) => event.preventDefault();
    let followed = 0;
    const seen = (event: Event) => {
      if (!event.defaultPrevented) followed += 1;
      stop(event);
    };
    document.addEventListener('click', seen);
    try {
      expect(mouse(trigger)).toBe(false);
      expect(trigger.getAttribute('aria-expanded')).toBe('true');
      expect(followed).toBe(0);
    } finally {
      document.removeEventListener('click', seen);
    }
  });

  it('a row that also takes a double tap gives a control its tap at once, with no wait and no row press', () => {
    jest.useFakeTimers();
    const row = jest.fn();
    const twice = jest.fn();
    const inner = jest.fn();
    const view = draw(() =>
      m$onDoubleTap(m$onPress(HStack(Text('Reel'), m$onPress(Button('Like'), inner)), row), twice),
    );
    const like = view.querySelector('button')!;
    mouse(like);
    expect(inner).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(400);
    expect(row).not.toHaveBeenCalled();
    expect(twice).not.toHaveBeenCalled();
  });

  it("a list row's trailing ⋯ opens its menu and not the row", () => {
    const row = jest.fn();
    const view = draw(() =>
      m$onPress(
        m$trailing(ListItem('Nate'), Menu(m$role(VStack(Text('⋯')), 'button'), Item('Mute'))),
        row,
      ),
    );
    const trigger = view.querySelector<HTMLElement>('.bl-menu-trigger > [role="button"]')!;
    mouse(trigger);
    key(trigger, 'Enter');
    expect(row).not.toHaveBeenCalled();
    mouse(view.querySelector('.bl-li') ?? view.firstElementChild!);
    expect(row).toHaveBeenCalledTimes(1);
  });
});

/**
 * A post's row as Mention draws it (`PostItem`'s Pressable over `PostActionRow`): its body, its ⋯, and the action bar, whose like is
 * written at once (the optimistic like: the heart turns on and its count goes up the moment the press lands).
 */
function postRow(row: () => void) {
  const [liked, setLiked] = $signal(false);
  const pressed: string[] = [];
  const action = (glyph: string, label: string) =>
    m$onPress(Action(glyph, label), () => pressed.push(label));
  const view = draw(() =>
    m$onPress(
      VStack(
        HStack(Text('Nate'), Menu(m$role(VStack(Text('⋯')), 'button'), Item('Mute'))),
        Text('A post'),
        ActionBar(
          m$onPress(
            m$count(m$active(Action('M1 1', 'Like'), liked), () => (liked() ? 1 : 0)),
            () => {
              pressed.push('Like');
              setLiked(!liked());
            },
          ),
          action('M2 2', 'Reply'),
          action('M3 3', 'Repost'),
          action('M4 4', 'Share'),
        ),
      ),
      row,
    ),
  );
  const named = (label: string) =>
    view.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!;
  const glyph = (label: string) => named(label).querySelector('.bl-icon path, .bl-icon svg')!;
  const trigger = view.querySelector<HTMLElement>('.bl-menu-trigger > [role="button"]')!;
  return { view, named, glyph, trigger, pressed, liked };
}

/**
 * A person's click on `target` that redraws the control it pressed. The browser calls each listener as a callback of its own and runs
 * the microtasks after each one, so the redraw the control's press queued (Bloom's flush: the heart drawn on, the bar drawn again) has
 * happened by the time the row hears the same click. jsdom drains no microtasks inside `dispatchEvent`, so `redraw` is that flush,
 * run right after the control's own listener.
 */
function pressRedrawing(target: Element, control: Element, redraw: () => void, press = mouse) {
  control.addEventListener('click', redraw, { once: true });
  press(target);
}

describe("a post row's actions", () => {
  it('like, reply, repost, share and ⋯ each run alone, by pointer, finger and keyboard, and never open the post', () => {
    const row = jest.fn();
    const { named, glyph, trigger, pressed } = postRow(row);
    for (const press of [mouse, touch]) {
      for (const label of ['Like', 'Reply', 'Repost', 'Share']) press(glyph(label));
      for (const label of ['Like', 'Reply', 'Repost', 'Share']) press(named(label));
    }
    for (const label of ['Like', 'Reply', 'Repost', 'Share']) key(named(label), 'Enter');
    mouse(trigger);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(pressed.filter((p) => p === 'Share')).toHaveLength(5);
    expect(row).not.toHaveBeenCalled();
  });

  it('a like updates the heart in place without activating the surrounding post', async () => {
    const row = jest.fn();
    const { glyph, liked } = postRow(row);
    const heart = glyph('Like');
    mouse(heart);
    await Promise.resolve();
    expect(liked()).toBe(true);
    expect(glyph('Like')).toBe(heart);
    expect(row).not.toHaveBeenCalled();
  });

  it('the optimistic like never opens the post when its heart is redrawn before the row hears the click', () => {
    const row = jest.fn();
    const { named, glyph, pressed } = postRow(row);
    for (const press of [mouse, touch]) {
      const heart = glyph('Like');
      const icon = heart.closest('.bl-icon')!;
      pressRedrawing(
        heart,
        named('Like'),
        () => icon.replaceChildren(heart.cloneNode(true)),
        press,
      );
    }
    expect(pressed).toEqual(['Like', 'Like']);
    expect(row).not.toHaveBeenCalled();
  });

  it('an action the row draws again under the press (the whole button replaced) never opens the post', () => {
    const row = jest.fn();
    const { named, glyph, pressed } = postRow(row);
    for (const label of ['Like', 'Reply', 'Repost', 'Share']) {
      const button = named(label);
      pressRedrawing(glyph(label), button, () => button.replaceWith(button.cloneNode(true)));
    }
    expect(pressed).toEqual(['Like', 'Reply', 'Repost', 'Share']);
    expect(row).not.toHaveBeenCalled();
  });

  it("the post's own body still opens it", () => {
    const row = jest.fn();
    const { view } = postRow(row);
    const body = [...view.querySelectorAll<HTMLElement>('*')].find(
      (n) => n.textContent === 'A post',
    )!;
    mouse(body);
    touch(body);
    expect(row).toHaveBeenCalledTimes(2);
  });
});

/**
 * A person's row in Mention's Search (`ProfileCard`): a list row that opens the profile, with Oxy's Follow (`OxyFollowButton`) in its
 * trailing slot. Follow is busy (disabled, its spinner on) while its status is read and while a follow is sent; a press on it turned it
 * busy before the row heard the click, and the row took the click for its own and opened the profile.
 */
function personRow(row: () => void, known = true) {
  const [following, setFollowing] = $signal(false);
  const [busy, setBusy] = $signal(!known);
  const view = draw(() =>
    m$onPress(
      m$trailing(
        ListItem('Nate'),
        m$loading(
          FollowButton(
            [
              following,
              (on: boolean) => {
                // `OxyFollows.toggle`: pending at once, the follow written at once.
                setBusy(true);
                setFollowing(on);
              },
            ],
            { label: 'Follow', followingLabel: 'Following', disabled: busy },
          ),
          busy,
        ),
      ),
      row,
    ),
  );
  const follow = view.querySelector<HTMLButtonElement>('button.bl-follow-button')!;
  return { view, follow, following, setBusy };
}

describe("a person's row in Search: Follow never opens the profile", () => {
  it('a press on Follow follows, turns it busy under the press, and the row never runs, by pointer, finger and keyboard', async () => {
    for (const press of [mouse, touch]) {
      const row = jest.fn();
      const { follow, following } = personRow(row);
      // The browser's flush between the button's listener and the row's: Follow is drawn busy (disabled) before the row hears it.
      pressRedrawing(
        follow.querySelector('.bl-follow-label')!,
        follow,
        () => {
          follow.disabled = true;
          follow.setAttribute('aria-busy', 'true');
        },
        press,
      );
      await Promise.resolve();
      expect(following()).toBe(true);
      expect(follow.disabled).toBe(true);
      expect(row).not.toHaveBeenCalled();
      dispose?.();
      host.remove();
    }
    const row = jest.fn();
    const { follow, following } = personRow(row);
    key(follow, 'Enter');
    expect(following()).toBe(true);
    expect(row).not.toHaveBeenCalled();
  });

  it('a busy Follow (its status still read, or a follow in flight) takes the press and does nothing; the row does not run', () => {
    const row = jest.fn();
    const { follow, following } = personRow(row, false);
    expect(follow.disabled).toBe(true);
    // A browser sends no click to a disabled button; its pointer events and a click on what it holds still reach the row.
    follow.toggleAttribute('disabled', false);
    follow.setAttribute('aria-disabled', 'true');
    mouse(follow);
    touch(follow.querySelector('.bl-follow-label')!);
    expect(following()).toBe(false);
    expect(row).not.toHaveBeenCalled();
  });

  it("the row's own content still opens the profile", () => {
    const row = jest.fn();
    const { view } = personRow(row);
    mouse(view.querySelector('.bl-li-body')!);
    expect(row).toHaveBeenCalledTimes(1);
  });

  it("a hold on Follow is Follow's: a row's hold (its menu) does not open", () => {
    jest.useFakeTimers();
    const hold = jest.fn();
    const view = draw(() =>
      m$onLongPress(
        m$onPress(
          HStack(
            Text('Nate'),
            m$onPress(Button('Follow'), () => undefined),
          ),
          () => undefined,
        ),
        hold,
      ),
    );
    const button = view.querySelector('button')!;
    const down = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
    Object.assign(down, { isPrimary: true, pointerId: 1 });
    button.dispatchEvent(down);
    jest.advanceTimersByTime(800);
    button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(hold).not.toHaveBeenCalled();
    const name = [...view.querySelectorAll<HTMLElement>('*')].find(
      (n) => n.textContent === 'Nate',
    )!;
    const again = new MouseEvent('pointerdown', { bubbles: true, button: 0 });
    Object.assign(again, { isPrimary: true, pointerId: 2 });
    name.dispatchEvent(again);
    jest.advanceTimersByTime(800);
    expect(hold).toHaveBeenCalledTimes(1);
  });
});

describe('a NavigationLink around a row with controls', () => {
  const table = {
    root: 'home',
    paths: {},
    routes: { home: [], p: [{ label: 'id', type: 'String' }] },
    tabs: [],
  };

  it('a Follow, a ⋯ and a plain button in the row take the click: the link neither pushes nor opens', async () => {
    installRoutes(table, {});
    history.replaceState(null, '', '/');
    const pressed: string[] = [];
    const [following, setFollowing] = $signal(false);
    draw(() =>
      navigationRoot([], [], undefined, () =>
        navigationLink(
          { kind: 'p', id: '1' },
          HStack(
            Text('A post'),
            FollowButton([following, setFollowing], {
              label: 'Follow',
              followingLabel: 'Following',
            }),
            Menu(m$role(VStack(Text('⋯')), 'button'), Item('Mute')),
            m$onPress(Button('Like'), () => pressed.push('Like')),
          ),
        ),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    const link = host.querySelector('a.bl-nav-link')!;
    const follow = link.querySelector('button.bl-follow-button')!;
    const like = [...link.querySelectorAll('button')].find((b) => b.textContent === 'Like')!;
    const trigger = link.querySelector<HTMLElement>('.bl-menu-trigger > [role="button"]')!;
    for (const target of [follow, like, trigger]) {
      for (const press of [mouse, touch]) expect(press(target)).toBe(false);
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(location.pathname).toBe('/');
    expect(following()).toBe(true);
    expect(pressed).toEqual(['Like', 'Like']);
    mouse([...link.querySelectorAll<HTMLElement>('*')].find((n) => n.textContent === 'A post')!);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(location.pathname).toBe('/p/1');
  });
});
