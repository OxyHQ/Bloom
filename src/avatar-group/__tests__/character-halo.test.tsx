import { render, waitFor } from '@testing-library/react-native';
import { Platform, View } from 'react-native';
import { Mask, Path } from 'react-native-svg';

import { AvatarGroup } from '..';
import { loadVectorPortrait } from '../../agent-avatar/vector-portrait';
import { defaultVectorAssetLoader } from '../../agent-avatar/default-catalog';
import { MaskedAvatarCircle } from '../../avatar/MaskedAvatarCircle';
import { BloomThemeProvider } from '../../theme/BloomThemeProvider';

const character = { preset: 'blue_beret' } as const;

jest.mock('../../agent-avatar/VectorNativeSurface', () => ({
  ...jest.requireActual('../../agent-avatar/VectorNativeSurface'),
  VectorNativeSurface: () => <View testID="dedicated-native-avatar-surface" />,
}));

function group(
  items: Parameters<typeof AvatarGroup>[0]['items'],
  total?: number,
  ringColor?: string,
) {
  return (
    <BloomThemeProvider>
      <AvatarGroup
        layout="cluster"
        size={64}
        items={items}
        total={total}
        max={3}
        testID="g"
        ringColor={ringColor}
      />
    </BloomThemeProvider>
  );
}

describe('AvatarGroup with characters', () => {
  it.each(['ios', 'android'] as const)(
    'uses live SVG silhouettes on %s for the default gap',
    async (platform) => {
      const originalPlatform = Platform.OS;
      Object.defineProperty(Platform, 'OS', { value: platform, configurable: true });
      const requestFrame = globalThis.requestAnimationFrame;
      const cancelFrame = globalThis.cancelAnimationFrame;
      globalThis.requestAnimationFrame = (callback) =>
        Number(setTimeout(() => callback(performance.now()), 16));
      globalThis.cancelAnimationFrame = clearTimeout;
      const items = [
        { id: 'a', name: 'Alia', kind: 'bot', character },
        { id: 'b', name: 'Codea', kind: 'bot', character },
      ];
      await loadVectorPortrait(character, defaultVectorAssetLoader);
      const view = render(group(items));
      const dedicatedSurfaces = () =>
        view.queryAllByTestId('dedicated-native-avatar-surface', { includeHiddenElements: true });
      try {
        await waitFor(() => {
          expect(view.UNSAFE_getByType(Mask).props.maskType).toBe('luminance');
          const silhouette = view
            .UNSAFE_getAllByType(Path)
            .find((path) => path.props.stroke === 'black');
          expect(silhouette?.props.d).toMatch(/^M/);
        });
        expect(dedicatedSurfaces()).toHaveLength(0);

        view.rerender(group(items, undefined, '#123456'));
        await waitFor(() => {
          expect(dedicatedSurfaces()).toHaveLength(2);
        });
        expect(view.UNSAFE_queryAllByType(Mask)).toHaveLength(0);
      } finally {
        view.unmount();
        globalThis.requestAnimationFrame = requestFrame;
        globalThis.cancelAnimationFrame = cancelFrame;
        Object.defineProperty(Platform, 'OS', { value: originalPlatform, configurable: true });
      }
    },
  );

  it('shows the overflow as a bare count beside characters, a chip beside photos', () => {
    const bots = render(
      group(
        [
          { id: 'a', name: 'Alia', kind: 'bot', character },
          { id: 'b', name: 'Codea', kind: 'bot', character },
          { id: 'c', name: 'Kai', kind: 'bot', character },
        ],
        6,
      ),
    );
    expect(bots.getByLabelText('4 more')).toBeTruthy();
    const bareCount = bots
      .UNSAFE_getAllByType(MaskedAvatarCircle)
      .find((avatar) => avatar.props.text === '+4');
    expect(bareCount).toBeDefined();
    expect(bareCount?.props.background).toBeUndefined();
    expect(bareCount?.props.textColor).not.toBe('#FFFFFF');

    const people = render(
      group(
        [
          { id: 'a', name: 'Ada' },
          { id: 'b', name: 'Bo' },
          { id: 'c', name: 'Cy' },
        ],
        6,
      ),
    );
    expect(people.getByLabelText('4 more')).toBeTruthy();
    const count = people
      .UNSAFE_getAllByType(MaskedAvatarCircle)
      .find((avatar) => avatar.props.text === '+4');
    expect(count?.props.textColor).toBe('#FFFFFF');
    expect(count?.props.maskDefinition).toBeTruthy();
  });
});
