import { PortalProvider, PortalOutlet } from '../portal';
import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { render } from '@testing-library/react-native';
// Explicit native owner: the web dispatcher must not stand in for this coverage.
import { Dialog } from '../dialog/Dialog';
import { ScrollArea } from '../layout/ScrollArea';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

let mockReduced = false;
jest.mock('../hooks/use-prefers-reduced-motion', () => ({
  usePrefersReducedMotion: () => mockReduced,
}));

const originalOS = Platform.OS;

afterEach(() => {
  Platform.OS = originalOS;
  mockReduced = false;
});

it('retains only the outgoing Android panel for an immediate fullscreen handoff', () => {
  Platform.OS = 'android';
  const panel = (duration?: number) => (
    <BloomThemeProvider fonts={false}>
      <PortalProvider>
        <Dialog
          presentation="fullscreen"
          open
          testID="film"
          transition={duration === undefined ? undefined : { duration }}
        >
          <Text>Film</Text>
        </Dialog>
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>
  );
  const screen = render(panel());
  const exit = () => screen.getByTestId('film').props.exiting;
  expect(exit()).toBeDefined();
  screen.rerender(panel(0));
  expect(exit()).toBeUndefined();
  screen.rerender(panel(100));
  expect(exit()).toBeDefined();
  mockReduced = true;
  screen.rerender(panel(100));
  expect(exit()).toBeUndefined();
  mockReduced = false;
  Platform.OS = 'ios';
  screen.unmount();
  expect(render(panel()).getByTestId('film').props.exiting).toBeUndefined();
});

it('fills the native overlay instead of retaining side width or detached-sheet bounds', () => {
  const { getByTestId, getByText } = render(
    <BloomThemeProvider fonts={false}>
      <PortalProvider>
        <Dialog
          presentation="fullscreen"
          open
          placement="bottom"
          scrollable={false}
          contentPadding={0}
          width={200}
          inset={{ top: 24, bottom: 32 }}
          testID="history"
          label="Version history"
        >
          <Text>Version preview</Text>
        </Dialog>
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>,
  );
  const panel = getByTestId('history');
  const style = StyleSheet.flatten(panel.props.style);
  // Yoga must fill the rotating root even before JS receives new window metrics.
  expect(style.width).toBe('100%');
  expect(style.borderRadius).toBe(0);
  expect(style.top).toBe(0);
  expect(style.bottom).toBe(0);
  expect(panel.props.accessibilityViewIsModal).toBe(true);
  expect(getByText('Version preview')).toBeTruthy();
});

it.each([true, false])('delegates native scrolling only when requested: %s', (scrollable) => {
  const view = render(
    <BloomThemeProvider fonts={false}>
      <PortalProvider>
        <Dialog presentation="fullscreen" open scrollable={scrollable} label="Version history">
          <Text>Version preview</Text>
        </Dialog>
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>,
  );
  expect(view.UNSAFE_queryAllByType(ScrollArea)).toHaveLength(scrollable ? 1 : 0);
});

it('does not reserve a native View for an inactive dialog theme scope', () => {
  const view = render(
    <BloomThemeProvider fonts={false}>
      <PortalProvider>
        {null}
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>,
  );
  const before = view.UNSAFE_getAllByType(View).length;
  view.rerender(
    <BloomThemeProvider fonts={false}>
      <PortalProvider>
        <Dialog label="Closed">
          <Text>Hidden</Text>
        </Dialog>
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>,
  );
  expect(view.UNSAFE_getAllByType(View)).toHaveLength(before);
  expect(view.queryByText('Hidden')).toBeNull();
});
