/**
 * A press on a native `reveal` drawer moves it before React renders: the open
 * amount starts toward its end (`withTiming`, run on the UI thread) inside the
 * request, and the state follows while it moves. The effect that drives the
 * open amount then leaves that motion to run, so the curve is the one the press
 * started; a controlled parent that declines slides it back.
 *
 * The reanimated mock lands `withTiming` at once and runs a mapper on render,
 * so the order of the calls is what shows "before": the timing toward 1 is
 * asked for before `onDrawerOpenChange` is told.
 *
 * The page's wrapper toggles its accessibility props with the drawer; a view
 * that only paints is flattened by Fabric, and the toggle unflattened it, moving
 * the whole page (a REMOVE and an INSERT of every child) on every open and
 * close. The reveal's hosts stay their own native views.
 */
import type React from 'react';
import * as ReactNative from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';

import { AppShell } from '../app-shell';
import { ScreenActivity } from '../screen/ScreenActivity';
import { useScreenVisible } from '../screen/use-screen-visible';
import { DRAWER_MS } from '../app-shell/use-drawer-swipe';
import { RiHomeLine } from '../icons/remix';
import { PortalOutlet, PortalProvider } from '../portal';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resolvedStyle } from './support/rendered-style';
import { mockWindowSize } from './support/window-size';

const NAV = [{ key: 'home', label: 'Home', icon: RiHomeLine, href: '/' }];
/** The panel the drawer opens (272) less its 12 inset: `reveal` moves the page 272. */
const REVEAL_TRAVEL = 272;

const platform = ReactNative.Platform as { OS: string };
const originalOS = platform.OS;

beforeEach(() => {
  mockWindowSize({ width: 390, height: 900, scale: 1, fontScale: 1 });
});
afterEach(() => {
  platform.OS = originalOS;
  jest.restoreAllMocks();
});

function wrap(ui: React.ReactElement) {
  return (
    <BloomThemeProvider mode="light" colorPreset="teal">
      <PortalProvider>
        {ui}
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>
  );
}

function Reveal(props: Partial<React.ComponentProps<typeof AppShell>>) {
  return (
    <AppShell testID="shell" title="Home" drawer="reveal" sidebar={{ items: NAV }} {...props} />
  );
}

/** Every drawer timing asked for, in order, as its target. */
function recordDrawerTimings(order: string[]) {
  const real = Reanimated.withTiming;
  return jest.spyOn(Reanimated, 'withTiming').mockImplementation(((
    target: number,
    config?: { duration?: number },
    callback?: () => void,
  ) => {
    if (config?.duration === DRAWER_MS) order.push(`timing ${target}`);
    return real(target, config, callback);
  }) as typeof Reanimated.withTiming);
}

function pageShift(screen: ReturnType<typeof render>) {
  const style = resolvedStyle(
    screen.getByTestId('shell-reveal-page', { includeHiddenElements: true }).props.style,
  );
  const transform = style.transform as Array<Record<string, number>> | undefined;
  return transform?.find((item) => 'translateX' in item)?.translateX;
}

describe('AppShell reveal: a press moves the drawer first', () => {
  it('starts the open amount before the state, and the render does not restart it', () => {
    const order: string[] = [];
    recordDrawerTimings(order);
    const onDrawerOpenChange = jest.fn((open: boolean) => order.push(`state ${open}`));
    const screen = render(wrap(<Reveal onDrawerOpenChange={onDrawerOpenChange} />));
    order.length = 0;

    fireEvent.press(screen.getByTestId('shell-header-menu'));
    expect(order).toEqual(['timing 1', 'state true']);
    expect(pageShift(screen)).toBe(REVEAL_TRAVEL);
  });

  it('closes the same way from the veil', () => {
    const order: string[] = [];
    recordDrawerTimings(order);
    const onDrawerOpenChange = jest.fn((open: boolean) => order.push(`state ${open}`));
    const screen = render(wrap(<Reveal onDrawerOpenChange={onDrawerOpenChange} />));
    fireEvent.press(screen.getByTestId('shell-header-menu'));
    order.length = 0;

    // The open drawer is modal, so the veil beside it is hidden from a reader.
    fireEvent.press(screen.getByTestId('shell-veil', { includeHiddenElements: true }));
    expect(order).toEqual(['timing 0', 'state false']);
    expect(pageShift(screen)).toBeUndefined();
  });

  it('retains the visible rows during close, including when another press interrupts it', () => {
    const screen = render(wrap(<Reveal />));
    const row = () => screen.queryByTestId('sidebar-item-home', { includeHiddenElements: true });
    const menu = () => fireEvent.press(screen.getByTestId('shell-header-menu'));
    const close = () =>
      fireEvent.press(screen.getByTestId('shell-veil', { includeHiddenElements: true }));
    const real = Reanimated.withTiming;
    let finishClose: ((finished: boolean) => void) | undefined;
    jest.spyOn(Reanimated, 'withTiming').mockImplementation((target, config, callback) => {
      if (config?.duration === DRAWER_MS && target === 0) {
        finishClose = callback;
        return real(target, config);
      }
      return real(target, config, callback);
    });
    expect(row()).toBeNull();
    menu();
    close();
    expect(row()).toBeTruthy();
    menu();
    act(() => finishClose!(false));
    expect(row()).toBeTruthy();
    close();
    act(() => finishClose!(true));
    expect(row()).toBeNull();
  });

  it('slides back when a controlled parent declines the request', () => {
    const order: string[] = [];
    recordDrawerTimings(order);
    const declined = () => <Reveal drawerOpen={false} onDrawerOpenChange={() => {}} />;
    const screen = render(wrap(declined()));
    order.length = 0;

    fireEvent.press(screen.getByTestId('shell-header-menu'));
    expect(order).toEqual(['timing 1', 'timing 0']);
    // The mock's mapper reads the open amount on render.
    screen.rerender(wrap(declined()));
    expect(pageShift(screen)).toBeUndefined();
  });

  it('leaves the web to its CSS transition', () => {
    platform.OS = 'web';
    const order: string[] = [];
    recordDrawerTimings(order);
    const screen = render(wrap(<Reveal />));
    fireEvent.press(screen.getByTestId('shell-header-menu'));
    expect(order).toEqual([]);
  });
});

describe('AppShell reveal: the hosts stay native views', () => {
  it.each([false, true])('keeps the page wrapper and the veil unflattened (open %s)', (open) => {
    const screen = render(wrap(<Reveal drawerOpen={open} />));
    const page = screen.getByTestId('shell-reveal-page', { includeHiddenElements: true });
    const hosts = page.findAll(
      (node) => typeof node.type === 'string' && node.props.collapsable === false,
      { deep: true },
    );
    // The page itself, its wrapper (whose accessibility toggles) and the veil.
    expect(hosts.length).toBeGreaterThanOrEqual(3);
    for (const id of ['shell-navigation-drawer', 'shell-reveal-bars']) {
      expect(screen.getByTestId(id, { includeHiddenElements: true }).props.collapsable).toBe(false);
    }
  });
});

it('insets the open panel workspace outside its page and inside the native safe frame', () => {
  const screen = render(
    wrap(
      <SafeAreaInsetsContext.Provider value={{ top: 27, right: 4, bottom: 20, left: 2 }}>
        <Reveal panels safeArea scroll="fixed">
          <ReactNative.Text testID="retained-route">Route</ReactNative.Text>
        </Reveal>
      </SafeAreaInsetsContext.Provider>,
    ),
  );
  const get = (part: string) =>
    screen.getByTestId(`shell-${part}`, { includeHiddenElements: true });
  const page = get('reveal-page');
  const route = screen.getByTestId('retained-route');
  expect(resolvedStyle(page.props.style)).toMatchObject({ marginTop: 0, marginBottom: 0 });

  fireEvent.press(get('header-menu'));

  expect(get('reveal-page')).toBe(page);
  expect(screen.getByTestId('retained-route', { includeHiddenElements: true })).toBe(route);
  expect(resolvedStyle(page.props.style)).toMatchObject({
    flexShrink: 1,
    minHeight: 0,
    marginTop: 12,
    marginBottom: 12,
    borderRadius: 32,
  });
  expect(resolvedStyle(get('safe-area').props.style)).toMatchObject({
    paddingTop: 27,
    paddingBottom: 20,
  });
  expect(resolvedStyle(get('navigation-drawer').props.style)).toMatchObject({
    paddingTop: 12,
    paddingBottom: 12,
  });
  expect(resolvedStyle(get('reveal-bars').props.style)).toMatchObject({ top: 12, bottom: 12 });

  fireEvent.press(get('veil'));
  expect(get('reveal-page')).toBe(page);
  expect(resolvedStyle(page.props.style)).toMatchObject({ marginTop: 0, marginBottom: 0 });
});

function Visibility() {
  return <ReactNative.View testID={useScreenVisible() ? 'visible-slot' : 'idle-slot'} />;
}

describe('AppShell reveal preparation', () => {
  const idle = globalThis.requestIdleCallback;
  const cancel = globalThis.cancelIdleCallback;
  const jobs = new Map<number, IdleRequestCallback>();
  let id = 0;
  beforeEach(() => {
    jobs.clear();
    globalThis.requestIdleCallback = (callback) => {
      jobs.set(++id, callback);
      return id;
    };
    globalThis.cancelIdleCallback = (handle) => {
      if (handle != null) jobs.delete(handle);
    };
  });
  afterEach(() => {
    globalThis.requestIdleCallback = idle;
    globalThis.cancelIdleCallback = cancel;
  });

  function flush() {
    const pending = Array.from(jobs.values());
    jobs.clear();
    act(() => {
      for (const run of pending) run({ didTimeout: false, timeRemaining: () => 10 });
    });
  }

  it('prepares one inactive rail and keeps the same rows on press and dismissal', () => {
    const screen = render(
      wrap(<Reveal drawerPreload sidebar={{ items: NAV, footer: <Visibility /> }} />),
    );
    const hidden = { includeHiddenElements: true };
    const item = () => screen.queryByTestId('sidebar-item-home', hidden);
    expect(item()).toBeNull();
    flush();
    const row = item();
    expect(row).toBeTruthy();
    expect(screen.getByTestId('idle-slot', hidden)).toBeTruthy();
    expect(screen.queryByTestId('sidebar-item-home')).toBeNull();
    const frame = screen.getByTestId('shell-navigation-drawer', hidden);
    expect(frame.props.pointerEvents).toBe('none');
    expect(frame.props.importantForAccessibility).toBe('no-hide-descendants');
    fireEvent.press(screen.getByTestId('shell-header-menu'));
    expect(screen.getByTestId('visible-slot')).toBeTruthy();
    expect(screen.getByTestId('sidebar-item-home')).toBe(row);
    fireEvent.press(screen.getByTestId('shell-veil', hidden));
    expect(item()).toBe(row);
    expect(screen.getByTestId('idle-slot', hidden)).toBeTruthy();
    expect(frame.props.pointerEvents).toBe('none');
    screen.unmount();
  });

  it('cancels idle work on blur, releases prepared rows and still opens before idle', () => {
    const scene = (active: boolean) =>
      wrap(
        <ScreenActivity active={active}>
          <Reveal drawerPreload />
        </ScreenActivity>,
      );
    const screen = render(scene(true));
    const row = () => screen.queryByTestId('sidebar-item-home', { includeHiddenElements: true });
    expect(jobs.size).toBeGreaterThan(0);
    screen.rerender(scene(false));
    expect(jobs.size).toBe(0);
    screen.rerender(scene(true));
    flush();
    expect(row()).toBeTruthy();
    screen.rerender(scene(false));
    expect(row()).toBeNull();
    screen.rerender(scene(true));
    fireEvent.press(screen.getByTestId('shell-header-menu'));
    expect(row()).toBeTruthy();
    screen.unmount();
    expect(jobs.size).toBe(0);
  });

  it('leaves custom renderers and an on-demand sidebar unmounted at rest', () => {
    const custom = jest.fn(() => null);
    const screen = render(wrap(<Reveal drawerPreload sidebar={{ items: NAV, render: custom }} />));
    flush();
    expect(custom).not.toHaveBeenCalled();
    screen.rerender(wrap(<Reveal />));
    flush();
    expect(screen.queryByTestId('sidebar-item-home', { includeHiddenElements: true })).toBeNull();
    screen.unmount();
  });
});
