import { createRef } from 'react';
import { act, render } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import BottomSheet, { type BottomSheetRef } from '../bottom-sheet';
import { SheetCard } from '../bottom-sheet/OriginSheetCard';
import { NativeGlassMorph } from '../bottom-sheet/native-glass-morph';
import { BloomThemeProvider } from '../theme';
import { resolvedStyle } from './support/rendered-style';

jest.mock('../lens/expo', () => ({
  getLensExpo: () => ({
    requireOptionalNativeModule: (name: string) => name === 'BloomGlassSheetMorph' || null,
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
