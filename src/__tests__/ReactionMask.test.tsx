/** @jest-environment jsdom */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { View } from 'react-native';
import { parseRgba } from '../theme/color-utils';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { useTheme } from '../theme/use-theme';
import { ReactionMask as NativeReactionMask } from '../message-bubble/ReactionMask.native';
import { ReactionMask } from '../message-bubble/ReactionMask';
import { reactionMaskPath } from '../message-bubble/reaction-mask';
import { resolveMessageBubblePaint } from '../message-bubble/shared';

jest.mock('@react-native-masked-view/masked-view', () => ({ default: 'NativeMask' }));

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native-web'),
  UIManager: { hasViewManagerConfig: (name: string) => name === 'RNCMaskedView' },
}));

const pill = (x: number, y = 0) => ({ x, y, width: 32, height: 24 });

it('punches each overlapping chip using its measured position; a wrapped line does not cut the bubble', () => {
  const left = reactionMaskPath(200, 62, [pill(8), pill(44), pill(8, 28)]);
  expect(left).toContain('M20 52H28');
  expect(left).toContain('M56 52H64');
  expect(left?.match(/Z/g)).toHaveLength(3);

  const right = reactionMaskPath(200, 62, [pill(160)]);
  expect(right).toContain('M172 52H180');
  expect(reactionMaskPath(0, 0, [pill(8)])).toBeUndefined();
  expect(reactionMaskPath(200, 62, [pill(8, 28)])).toBeUndefined();
});

it('cuts the entire web surface including a child image, without a simulated ring', () => {
  const host = document.createElement('div');
  const root = createRoot(host);
  const path = reactionMaskPath(200, 62, [pill(8)]);
  act(() =>
    root.render(
      <ReactionMask path={path}>
        <View testID="photo" />
      </ReactionMask>,
    ),
  );
  const mask = host.firstElementChild as HTMLElement;
  expect(mask.style.clipPath).toBe(`path(evenodd, "${path}")`);
  expect(mask.querySelector('[data-testid="photo"]')).not.toBeNull();
  act(() => root.unmount());
});

it('uses the same cutout in the native alpha mask and preserves the message as its child', () => {
  const path = reactionMaskPath(200, 62, [pill(8), pill(44)]);
  const image = <View testID="photo" />;
  const mask = NativeReactionMask({ path, children: image });
  expect(mask.type).toBe('NativeMask');
  expect(mask.props.children).toBe(image);
  expect(mask.props.maskElement.props.children.props).toMatchObject({
    d: path,
    fillRule: 'evenodd',
  });
});

it.each(['light', 'dark'] as const)(
  'makes selected and neutral reaction colours opaque in %s mode',
  (mode) => {
    function Probe() {
      const paint = resolveMessageBubblePaint(useTheme());
      return <div data-mine={paint.reactionMineFill} data-neutral={paint.reactionFill} />;
    }
    const host = document.createElement('div');
    const root = createRoot(host);
    act(() =>
      root.render(
        <BloomThemeProvider mode={mode} colorPreset="teal">
          <Probe />
        </BloomThemeProvider>,
      ),
    );
    const result = host.querySelector('[data-mine]') as HTMLElement;
    expect(parseRgba(result.dataset.mine ?? '')?.a).toBe(1);
    expect(parseRgba(result.dataset.neutral ?? '')?.a).toBe(1);
    act(() => root.unmount());
  },
);
