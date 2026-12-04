import { render } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Platform, Text } from 'react-native';
import { ScreenChromeBackdrop } from '../blur/blur-target';
import { useLensFrame } from '../floating/lens/lens-frame';
import { Surface } from '../surface/Surface';
import { SurfacePaint } from '../surface/SurfacePaint';

jest.mock('../surface/SurfacePaint', () => ({ SurfacePaint: jest.fn(() => null) }));

jest.mock('../theme/use-theme', () => ({
  useTheme: () => ({
    isDark: false,
    colors: { card: '#ffffff', background: '#ffffff', text: '#17251e' },
  }),
}));

jest.mock('../floating/lens/lens-frame', () => ({
  useLensFrame: jest.fn((wanted, style) => ({ lens: wanted, style })),
  withLens: (_frame: unknown, content: unknown) => content,
}));

it('keeps the same local surface and content when its Android screen target attaches', () => {
  const os = jest.replaceProperty(Platform, 'OS', 'android');
  let mounts = 0;
  function Child() {
    useEffect(() => {
      mounts += 1;
    }, []);
    return <Text>Input content</Text>;
  }
  function Frame({
    target,
  }: {
    target: React.ComponentProps<typeof ScreenChromeBackdrop>['value'];
  }) {
    return (
      <ScreenChromeBackdrop value={target}>
        <Surface material="lens">
          <Child />
        </Surface>
      </ScreenChromeBackdrop>
    );
  }
  try {
    const screen = render(<Frame target={{ current: null }} />);
    expect(useLensFrame).toHaveBeenLastCalledWith(false, undefined);
    const target = { current: {} as React.ComponentRef<typeof import('react-native').View> };
    screen.rerender(<Frame target={target} />);
    expect(SurfacePaint).toHaveBeenLastCalledWith(
      expect.objectContaining({ siblingTarget: target, neutralSibling: true }),
      undefined,
    );
    expect(mounts).toBe(1);
    screen.rerender(<Frame target={undefined} />);
    expect(useLensFrame).toHaveBeenLastCalledWith(true, undefined);
  } finally {
    os.restore();
  }
});
