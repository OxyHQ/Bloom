import { createRef } from 'react';
import { act, render } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import BottomSheet, { type BottomSheetRef } from '../bottom-sheet';
import { SheetCard } from '../bottom-sheet/OriginSheetCard';
import { NativeGlassMorph } from '../bottom-sheet/native-glass-morph.native';

jest.mock('../bottom-sheet/native-glass-morph', () =>
  jest.requireActual('../bottom-sheet/native-glass-morph.native'),
);
import { BloomThemeProvider } from '../theme';
import { resolvedStyle } from './support/rendered-style';

jest.mock('../lens/expo', () => ({
  getLensExpo: () => ({
    requireOptionalNativeModule: (name: string) =>
      name === 'BloomGlassSheetMorph' ? { interactiveBack: true } : null,
    requireNativeView: () => 'GlassTransition',
  }),
}));

it('hands the visible destination to Fabric when the lens settles and restores the trigger after the return', () => {
  jest.replaceProperty(Platform, 'Version', '18');
  const covered = jest.fn();
  const dismissed = jest.fn();
  const ref = createRef<BottomSheetRef>();
  const tree = (
    <BloomThemeProvider mode="light" colorPreset="teal">
      <BottomSheet
        open
        ref={ref}
        presentationTransition="matchedGeometry"
        presentationOrigin={{ x: 16, y: 32, width: 100, height: 44 }}
        presentationOriginNativeTag={20}
        onPresentationOriginCovered={covered}
        onDismiss={dismissed}
      >
        <Text>Live conversation</Text>
      </BottomSheet>
    </BloomThemeProvider>
  );
  try {
    const screen = render(tree, { createNodeMock: () => ({}) });
    const transition = () => screen.UNSAFE_getByType(NativeGlassMorph);
    const host = () =>
      transition().findByProps({ importantForAccessibility: 'no-hide-descendants' });
    const opacity = () => resolvedStyle(screen.UNSAFE_getByType(SheetCard).props.style).opacity;
    expect(opacity()).toBe(0);
    expect(covered).not.toHaveBeenCalled();
    act(() => {
      host().props.onSheetCaptured();
      host().props.onSheetCaptured();
      host().props.onSheetProgress({ progress: 0.45 });
    });
    expect(covered.mock.calls).toEqual([[true, 'native']]);
    expect(transition().props.progress.value).toBe(0.45);
    act(() => host().props.onSheetSettled({ nativeEvent: { expanded: true } }));
    expect(opacity()).toBe(1);
    act(() => ref.current?.dismiss());
    expect(transition().props.expanded).toBe(false);
    expect(dismissed).not.toHaveBeenCalled();
    act(() => host().props.onSheetSettled({ nativeEvent: { expanded: false } }));
    expect(covered.mock.calls).toEqual([
      [true, 'native'],
      [false, 'native'],
    ]);
    expect(dismissed).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Live conversation')).toBeNull();
  } finally {
    jest.restoreAllMocks();
  }
});

it('resumes the sheet after a vetoed predictive back and dismisses once when accepted', () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest.replaceProperty(Platform, 'Version', 36);
  const attempt = jest.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  const dismissed = jest.fn();
  try {
    const screen = render(
      <BloomThemeProvider mode="dark">
        <BottomSheet
          open
          presentationTransition="matchedGeometry"
          presentationOrigin={{ x: 10, y: 24, width: 80, height: 40 }}
          presentationOriginNativeTag={20}
          onDismissAttempt={attempt}
          onDismiss={dismissed}
        >
          <Text>Conversation draft</Text>
        </BottomSheet>
      </BloomThemeProvider>,
      { createNodeMock: () => ({}) },
    );
    const host = () =>
      screen
        .UNSAFE_getByType(NativeGlassMorph)
        .findByProps({ importantForAccessibility: 'no-hide-descendants' });
    act(() => host().props.onSheetSettled({ nativeEvent: { expanded: true } }));
    act(() => host().props.onSheetBackRequest());
    expect(host().props.cancelBackToken).toBe(1);
    expect(host().props.expanded).toBe(true);
    expect(screen.getByText('Conversation draft')).toBeTruthy();
    act(() => host().props.onSheetBackRequest());
    expect(host().props.expanded).toBe(false);
    expect(attempt.mock.calls).toEqual([['back'], ['back']]);
    act(() => host().props.onSheetSettled({ nativeEvent: { expanded: false } }));
    expect(dismissed).toHaveBeenCalledTimes(1);
  } finally {
    jest.restoreAllMocks();
  }
});
