/** @jest-environment jsdom */
import { useContext, type ReactNode } from 'react';
import { I18nManager, Platform, Text } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { render, within } from '@testing-library/react-native';

import { Dialog } from '../dialog/Dialog';
import { Dialog as WebDialog } from '../dialog/Dialog.web';
import {
  NO_CONSUMED_SAFE_AREA,
  SafeAreaConsumedContext,
  useContentSafeAreaInsets,
  WindowSafeAreaInsetsContext,
} from '../layout/safe-area-ownership';
import { PageHeader } from '../page-header/PageHeader';
import { PortalOutlet, PortalProvider } from '../portal';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resolvedStyle } from './support/rendered-style';
import { mockWindowSize } from './support/window-size';

jest.mock('../portal/index.web', () => ({
  Portal: ({ children }: { children: ReactNode }) => children,
}));

const originalOS = Platform.OS;
const i18n = I18nManager as { isRTL: boolean };
const originalRTL = i18n.isRTL;
const portrait = { top: 45, bottom: 24, left: 0, right: 0 };
const cutout = { top: 25, bottom: 20, left: 46, right: 38 };

beforeEach(() => {
  Platform.OS = 'android';
  i18n.isRTL = false;
  mockWindowSize({ width: 400, height: 890 });
});
afterEach(() => {
  Platform.OS = originalOS;
  i18n.isRTL = originalRTL;
  jest.restoreAllMocks();
});

function fixture(content: ReactNode, insets = portrait) {
  return (
    <SafeAreaInsetsContext.Provider value={insets}>
      <BloomThemeProvider fonts={false}>
        <PortalProvider>
          {content}
          <PortalOutlet />
        </PortalProvider>
      </BloomThemeProvider>
    </SafeAreaInsetsContext.Provider>
  );
}

function Reading({ id }: { id: string }) {
  const physical = useContext(SafeAreaInsetsContext);
  const remaining = useContentSafeAreaInsets();
  return <Text testID={id}>{JSON.stringify({ physical, remaining })}</Text>;
}

it.each([false, true])(
  'protects the end header, close action and footer once (scrollable=%s)',
  (scrollable) => {
    const tree = render(
      fixture(
        <Dialog
          open
          placement="end"
          testID="panel"
          header={{ title: 'Sesión local' }}
          scrollable={scrollable}
          footer={<Reading id="footer" />}
        >
          <Reading id="body" />
        </Dialog>,
      ),
    );
    const panel = tree.getByTestId('panel');
    expect(resolvedStyle(panel.props.style)).toMatchObject({
      top: 0,
      bottom: 0,
      width: 376,
      paddingTop: 45,
      paddingBottom: 24,
    });
    const content = within(panel);
    expect(content.getByText('Sesión local')).toBeTruthy();
    expect(content.getByTestId('dialog-nav-close-group')).toBeTruthy();
    expect(resolvedStyle(content.getByTestId('dialog-nav').props.style).paddingTop).toBe(0);
    for (const id of ['body', 'footer']) {
      expect(JSON.parse(content.getByTestId(id).props.children)).toEqual({
        physical: portrait,
        remaining: NO_CONSUMED_SAFE_AREA,
      });
    }
  },
);

it.each([
  ['start', false, 37, 3],
  ['end', false, 13, 27],
  ['start', true, 27, 13],
  ['end', true, 3, 37],
  ['left', true, 3, 37],
  ['right', true, 27, 13],
] as const)(
  'deducts panel insets and the opposite gutter on %s (rtl=%s)',
  (placement, rtl, start, end) => {
    i18n.isRTL = rtl;
    const tree = render(
      fixture(
        <Dialog
          open
          placement={placement}
          testID="panel"
          header={{ title: 'Settings' }}
          inset={{ top: 8, bottom: 32, left: 9, right: 11 }}
        >
          <Text>Content</Text>
        </Dialog>,
        cutout,
      ),
    );
    expect(resolvedStyle(tree.getByTestId('panel').props.style)).toMatchObject({
      width: 356,
      top: 8,
      bottom: 32,
      paddingTop: 17,
      paddingBottom: 0,
      paddingInlineStart: start,
      paddingInlineEnd: end,
    });
  },
);

it('uses physical insets from an inset launcher, then adapts to the rotated window', () => {
  const view = (windowInsets: typeof portrait) =>
    fixture(
      <WindowSafeAreaInsetsContext.Provider value={windowInsets}>
        <SafeAreaInsetsContext.Provider value={NO_CONSUMED_SAFE_AREA}>
          <SafeAreaConsumedContext.Provider value={windowInsets}>
            <Dialog open placement="end" testID="outer" width={320}>
              <PageHeader title="Outer" testID="inner-header" />
              <Reading id="outer-body" />
              <Dialog open placement="start" testID="inner" header={{ title: 'Nested' }}>
                <Reading id="inner-body" />
              </Dialog>
            </Dialog>
          </SafeAreaConsumedContext.Provider>
        </SafeAreaInsetsContext.Provider>
      </WindowSafeAreaInsetsContext.Provider>,
      windowInsets,
    );
  const tree = render(view(portrait));
  // The outer dialog is deliberately hidden from accessibility while the
  // inner dialog is on top. Both still need correct geometry on rotation.
  const panel = (id: string) => tree.getByTestId(id, { includeHiddenElements: true });
  const style = (id: string) => resolvedStyle(panel(id).props.style);
  expect(style('outer').paddingTop).toBe(45);
  expect(style('inner-header').paddingTop).toBe(0);
  expect(style('inner').paddingTop).toBe(45);
  mockWindowSize({ width: 890, height: 400 });
  tree.rerender(view(cutout));
  expect(style('outer')).toMatchObject({
    width: 320,
    paddingTop: 25,
    paddingBottom: 20,
    paddingInlineStart: 0,
    paddingInlineEnd: 38,
  });
  expect(style('inner')).toMatchObject({ width: 460, paddingInlineStart: 46, paddingInlineEnd: 0 });
  for (const id of ['outer-body', 'inner-body']) {
    expect(JSON.parse(panel(id).props.children)).toEqual({
      physical: cutout,
      remaining: NO_CONSUMED_SAFE_AREA,
    });
  }
});

it.each(['custom', 'fullscreen', 'default'] as const)(
  'leaves own-inset content unpadded in %s presentation',
  (presentation) => {
    const tree = render(
      fixture(
        <Dialog
          open
          placement="end"
          testID="panel"
          presentation={presentation}
          contentPadding={0}
          scrollable={false}
        >
          <Reading id="body" />
        </Dialog>,
      ),
    );
    const style = resolvedStyle(tree.getByTestId('panel').props.style);
    expect(style.paddingTop).toBeUndefined();
    expect(style.paddingBottom).toBeUndefined();
    expect(JSON.parse(tree.getByTestId('body').props.children)).toEqual({
      physical: portrait,
      remaining: portrait,
    });
  },
);

it('keeps the fullscreen frame edge-to-edge while clearing a Dialog-owned header', () => {
  const tree = render(
    fixture(
      <Dialog
        open
        presentation="fullscreen"
        testID="panel"
        header={{ title: 'Account' }}
        contentPadding={0}
      >
        <Reading id="body" />
      </Dialog>,
      cutout,
    ),
  );
  expect(resolvedStyle(tree.getByTestId('panel').props.style)).toMatchObject({
    width: '100%',
    top: 0,
    bottom: 0,
    paddingTop: 25,
    paddingBottom: 20,
    paddingInlineStart: 46,
    paddingInlineEnd: 38,
  });
});

it('does not add native frame padding to the web portal', () => {
  Platform.OS = 'web';
  const tree = render(
    fixture(
      <WebDialog
        open
        placement="end"
        inset={{ top: 6, bottom: 12 }}
        testID="web"
        header={{ title: 'Account' }}
      >
        <Text>Content</Text>
      </WebDialog>,
    ),
  );
  const style = resolvedStyle(tree.getByTestId('web').props.style);
  expect(style).toMatchObject({ top: 6, bottom: 12 });
  expect(style.paddingTop).toBeUndefined();
  expect(style.paddingBottom).toBeUndefined();
});
