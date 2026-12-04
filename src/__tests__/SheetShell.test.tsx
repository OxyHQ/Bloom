import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { act, render } from '@testing-library/react-native';

import BottomSheet, { type BottomSheetRef } from '../bottom-sheet';
import { useDialogControl } from '../dialog/context';
import { SheetShell } from '../dialog/SheetShell';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { PlatformSurfaceProvider } from '../platform-surface/context';
import type { PlatformSurfaceAdapter } from '../platform-surface/types';
import { resolvedStyle } from './support/rendered-style';

/**
 * `BottomSheet` draws a decorative drag handle by default; `SheetShell` draws
 * its own PRESSABLE one (tap to dismiss). Leaving both on painted two pills
 * 2dp apart in every Bloom sheet menu, select, popover and context menu, so
 * `SheetShell` turns the built-in one off.
 */
function renderWithTheme(ui: React.ReactElement) {
  return render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      {ui}
    </BloomThemeProvider>,
  );
}

function OpenSheetShell({
  contentStyle,
  contentTestID,
}: {
  contentStyle?: { minWidth: number };
  contentTestID?: string;
} = {}) {
  const control = useDialogControl();
  React.useEffect(() => {
    control.open();
  }, [control]);
  return (
    <SheetShell
      control={control}
      label="Menu"
      contentStyle={contentStyle}
      contentTestID={contentTestID}
    >
      <Text>Row</Text>
    </SheetShell>
  );
}

describe('SheetShell drag handle', () => {
  it('renders exactly one handle — its own pressable one', () => {
    const { queryByTestId, getByHintText, getByText } = renderWithTheme(<OpenSheetShell />);
    act(() => {});

    expect(getByText('Row')).toBeTruthy();
    // SheetShell's own handle: a Pressable that dismisses the sheet on tap.
    // Matched on the hint rather than the label, which the backdrop shares.
    expect(getByHintText('Tap to close')).toBeTruthy();
    // BottomSheet's built-in decorative handle must be suppressed.
    expect(queryByTestId('bloom-sheet-handle')).toBeNull();
  });

  it('forwards the content style and testID to the sheet body', () => {
    const { getByTestId } = renderWithTheme(
      <OpenSheetShell contentStyle={{ minWidth: 224 }} contentTestID="menu-content" />,
    );
    act(() => {});

    const body = getByTestId('menu-content');
    expect(resolvedStyle(body.props.style).minWidth).toBe(224);
  });

  describe('control case', () => {
    it('finds the built-in handle on a plain BottomSheet, which leaves it on', () => {
      const ref = React.createRef<BottomSheetRef>();
      const { getByTestId } = renderWithTheme(
        <BottomSheet ref={ref}>
          <Text>Row</Text>
        </BottomSheet>,
      );
      act(() => {
        ref.current?.present();
      });

      expect(getByTestId('bloom-sheet-handle')).toBeTruthy();
    });
  });
});

describe('SheetShell screen-reader focus', () => {
  const focusRequests = AccessibilityInfo.sendAccessibilityEvent as jest.Mock;
  // Host refs resolve to null in the test renderer unless told what a node is.
  const nodes = { createNodeMock: () => ({}) };

  function requests(adapter: PlatformSurfaceAdapter | null) {
    focusRequests.mockClear();
    jest.useFakeTimers();
    try {
      render(
        <PlatformSurfaceProvider value={adapter}>
          <BloomThemeProvider mode="light" colorPreset="teal">
            <OpenSheetShell />
          </BloomThemeProvider>
        </PlatformSurfaceProvider>,
        nodes,
      );
      act(() => {
        jest.advanceTimersByTime(500);
      });
      return focusRequests.mock.calls.length;
    } finally {
      jest.useRealTimers();
    }
  }

  it('moves the reader into the sheet once it has settled', () => {
    expect(requests(null)).toBeGreaterThan(0);
  });

  it('leaves that move to a platform that gives Bloom the keys, which makes it as the sheet comes', () => {
    // OxyOS: its keyboard and its reader go onto the sheet's first control (a
    // picker's chosen option); a later move onto the sheet would say only its title.
    const oxyos: PlatformSurfaceAdapter = {
      platform: 'desktop',
      capabilities: new Set(['window', 'pointer']),
      keyboard: { subscribe: () => () => {} },
    };
    expect(requests(oxyos)).toBe(0);
  });
});
