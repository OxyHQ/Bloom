import type { BlurViewProps } from 'expo-blur';
import { render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ReducedTransparencyProvider } from '../theme/reduced-transparency';
import { ScreenChromeUnderlay } from '../blur/blur-target';
import { ProgressiveBlur } from '../progressive-blur/ProgressiveBlur';

jest.mock('react-native', () => {
  const rn = jest.requireActual('react-native');
  return {
    ...rn,
    Platform: { ...rn.Platform, OS: 'android', Version: 35 },
    UIManager: { hasViewManagerConfig: (name: string) => name === 'BloomProgressiveSiblingBlurV2' },
    requireNativeComponent: (name: string) => name,
    findNodeHandle: (node: { id: number }) => node.id,
  };
});

const target = { current: { id: 21 } } as unknown as NonNullable<BlurViewProps['blurTarget']>;
const underlay = { current: { id: 43 } } as unknown as typeof target;

function band(direction: 'top' | 'bottom', reduced = false, source?: typeof target) {
  return (
    <BloomThemeProvider mode="light" colorPreset="oxy">
      <ReducedTransparencyProvider value={reduced}>
        <ScreenChromeUnderlay value={source && underlay}>
          <ProgressiveBlur direction={direction} blurTarget={source} />
        </ScreenChromeUnderlay>
      </ReducedTransparencyProvider>
    </BloomThemeProvider>
  );
}

it('masks a single GPU blur of the sibling and flips the mask without replacing the source', () => {
  const frame = render(band('top', false, target));
  for (const direction of ['top', 'bottom'] as const) {
    frame.rerender(band(direction, false, target));
    const samples = frame.UNSAFE_root.findAllByType('BloomProgressiveSiblingBlurV2' as never);
    expect(samples).toHaveLength(1);
    expect(samples[0]!.props).toMatchObject({
      fromBottom: direction === 'bottom',
      sourceId: 21,
      underlayId: 43,
    });
    expect(samples[0]!.props).not.toHaveProperty('overlayColor');
    expect(samples[0]!.props).not.toHaveProperty('backingColor');
  }
  frame.rerender(band('top', true, target));
  expect(frame.UNSAFE_queryAllByType('BloomProgressiveSiblingBlurV2' as never)).toHaveLength(0);
  frame.rerender(band('top'));
  expect(frame.UNSAFE_queryAllByType('BloomProgressiveSiblingBlurV2' as never)).toHaveLength(0);
});
