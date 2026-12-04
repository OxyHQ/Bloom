import type { BlurViewProps } from 'expo-blur';
import { render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ReducedTransparencyProvider } from '../theme/reduced-transparency';
import { ProgressiveBlur } from '../progressive-blur/ProgressiveBlur';

jest.mock('react-native', () => {
  const rn = jest.requireActual('react-native');
  return {
    ...rn,
    Platform: { ...rn.Platform, OS: 'android', Version: 35 },
    UIManager: { hasViewManagerConfig: (name: string) => name === 'BloomProgressiveBlurMaskV1' },
    requireNativeComponent: (name: string) => name,
  };
});

const target: NonNullable<BlurViewProps['blurTarget']> = { current: null };

function band(direction: 'top' | 'bottom', reduced = false, source?: typeof target) {
  return (
    <BloomThemeProvider mode="light" colorPreset="oxy">
      <ReducedTransparencyProvider value={reduced}>
        <ProgressiveBlur direction={direction} blurTarget={source} />
      </ReducedTransparencyProvider>
    </BloomThemeProvider>
  );
}

it('masks a single GPU blur of the sibling and flips the mask without replacing the source', () => {
  const frame = render(band('top', false, target));
  for (const direction of ['top', 'bottom'] as const) {
    frame.rerender(band(direction, false, target));
    const mask = frame.UNSAFE_root.findByType('BloomProgressiveBlurMaskV1' as never);
    expect(mask.props.fromBottom).toBe(direction === 'bottom');
    const effects = mask.findAllByType('BlurView' as never);
    expect(effects).toHaveLength(1);
    expect(effects[0].props.blurTarget).toBe(target);
    expect(effects[0].props.blurMethod).toBe('dimezisBlurViewSdk31Plus');
  }
  frame.rerender(band('top', true, target));
  expect(frame.UNSAFE_queryAllByType('BlurView' as never)).toHaveLength(0);
  frame.rerender(band('top'));
  expect(frame.UNSAFE_queryAllByType('BlurView' as never)).toHaveLength(0);
});
