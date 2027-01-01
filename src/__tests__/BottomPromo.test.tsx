import { Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { SafeAreaConsumedContext } from '../layout/safe-area-ownership';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { BottomPromo, useBottomPromoFits } from '../bottom-promo';
import { mockWindowSize } from './support/window-size';

const insets = { top: 0, right: 0, bottom: 34, left: 0 };

function Shell() {
  return <Text>{useBottomPromoFits() ? 'Promo' : 'Navigation'}</Text>;
}

describe('BottomPromo', () => {
  it.each([
    [245, 0, 0, false],
    [320, 0, 0, true],
    [363, 10, 34, false],
    [364, 10, 34, true],
    [844, 59, 34, true],
  ])(
    'lets a shell choose a short-window fallback at %i points with insets %i / %i',
    (height, top, bottom, fits) => {
      const dimensions = mockWindowSize({ width: 812, height });
      try {
        render(
          <SafeAreaInsetsContext.Provider value={{ ...insets, top, bottom }}>
            <Shell />
          </SafeAreaInsetsContext.Provider>,
        );
        expect(screen.getByText(fits ? 'Promo' : 'Navigation')).toBeTruthy();
      } finally {
        dimensions.mockRestore();
      }
    },
  );

  it('shows the centred copy and presses the full-width action', () => {
    const onAction = jest.fn();
    render(
      <BloomThemeProvider>
        <SafeAreaInsetsContext.Provider value={insets}>
          <BottomPromo
            testID="promo"
            title="Don’t miss what’s happening"
            description="People on Mention are the first to know."
            supportingContent={<Text>Terms</Text>}
            actionMaxWidth={400}
            actionLabel="Sign In"
            onAction={onAction}
          />
        </SafeAreaInsetsContext.Provider>
      </BloomThemeProvider>,
    );

    const promo = screen.getByTestId('promo');
    expect(promo.props.pointerEvents).toBe('box-none');
    expect(screen.getByText('Don’t miss what’s happening')).toBeTruthy();
    expect(screen.getByText('People on Mention are the first to know.')).toBeTruthy();
    expect(screen.getByText('Terms')).toBeTruthy();
    fireEvent.press(screen.getByTestId('promo-action'));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0, 42],
    [4, 38],
    [34, 20],
  ])(
    'respects the part of the gesture edge already cleared by the frame (%i)',
    (bottom, expected) => {
      const dimensions = mockWindowSize({ width: 390, height: 844 });
      try {
        render(
          <BloomThemeProvider>
            <SafeAreaInsetsContext.Provider value={insets}>
              <SafeAreaConsumedContext.Provider value={{ ...insets, bottom }}>
                <BottomPromo testID="promo" title="Start" actionLabel="Open" onAction={jest.fn()} />
              </SafeAreaConsumedContext.Provider>
            </SafeAreaInsetsContext.Provider>
          </BloomThemeProvider>,
        );
        const promo = screen.getByTestId('promo');
        const panel = promo.find(
          (node) => typeof node.type === 'string' && node.props.style?.paddingBottom != null,
        );
        expect(panel).toHaveStyle({ paddingBottom: expected });
      } finally {
        dimensions.mockRestore();
      }
    },
  );

  it.each([
    [320, 12],
    [380, 54],
    [440, 96],
    [900, 96],
  ])('shares the available height with the screen at %i points', (height, fade) => {
    const dimensions = mockWindowSize({
      width: 812,
      height: height + insets.bottom,
      scale: 2,
      fontScale: 1,
    });
    try {
      render(
        <BloomThemeProvider>
          <SafeAreaInsetsContext.Provider value={insets}>
            <BottomPromo testID="promo" title="Start" actionLabel="Open" onAction={jest.fn()} />
          </SafeAreaInsetsContext.Provider>
        </BloomThemeProvider>,
      );

      const promo = screen.getByTestId('promo');
      const scrim = promo.findByProps({ pointerEvents: 'none' });
      expect(scrim.props.style).toEqual({ height: fade });
    } finally {
      dimensions.mockRestore();
    }
  });
});
