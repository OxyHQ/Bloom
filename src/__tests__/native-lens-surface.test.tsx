import { render } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import { Surface } from '../surface/Surface';
import { SurfacePaint } from '../surface/SurfacePaint';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

// Jest resolves no `.native` files: the surface's native paint is its `.native` module.
jest.mock('../surface/native-lens-paint', () =>
  jest.requireActual('../surface/native-lens-paint.native'),
);
jest.mock('expo', () => ({
  requireNativeView: (name: string) => name,
  requireOptionalNativeModule: (name: string) => (name === 'BloomLensSurface' ? {} : null),
}));
jest.mock(
  'expo-glass-effect',
  () => ({
    isLiquidGlassAvailable: () => true,
    GlassView: 'AppleGlass',
  }),
  { virtual: true },
);

const original = { os: Platform.OS, version: Platform.Version };
afterEach(() => {
  Platform.OS = original.os;
  Object.defineProperty(Platform, 'Version', { configurable: true, value: original.version });
});

describe.each(['ios', 'android'] as const)('the %s native lens', (os) => {
  beforeEach(() => {
    Platform.OS = os;
    Object.defineProperty(Platform, 'Version', { configurable: true, value: 35 });
  });
  const host = (os === 'ios' ? 'AppleGlass' : 'BloomLensSurface') as never;

  it.each(['light', 'dark'] as const)(
    'paints the default Surface in %s behind its content',
    (mode) => {
      const screen = render(
        <BloomThemeProvider mode={mode} fonts={false}>
          <Surface radius={24} testID="capsule">
            <Text>Agent</Text>
          </Surface>
        </BloomThemeProvider>,
      );
      const lens = screen.UNSAFE_getByType(host);
      expect(lens.props.colorScheme).toBe(mode);
      expect(lens.props.pointerEvents).toBe('none');
      expect(lens.findAllByType(Text)).toHaveLength(0);
      expect(screen.getByText('Agent')).toBeTruthy();
      if (os === 'android') expect(lens.props.cornerRadius).toBe(24);
    },
  );
  it('preserves attached sheet corners, and drops material when accessibility requests an opaque surface', () => {
    const paint = (
      <SurfacePaint
        testID="sheet"
        floating
        fill="#779922"
        geometryStyle={{
          borderTopLeftRadius: 48,
          borderTopRightRadius: 12,
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
        }}
      />
    );
    const screen = render(<BloomThemeProvider fonts={false}>{paint}</BloomThemeProvider>);
    const lens = screen.UNSAFE_getByType(host);
    if (os === 'android') expect(lens.props.corners).toEqual([48, 12, 0, 0]);
    screen.rerender(
      <BloomThemeProvider fonts={false} reduceTransparency>
        {paint}
      </BloomThemeProvider>,
    );
    expect(screen.UNSAFE_queryAllByType(host)).toHaveLength(0);
    expect(screen.getByTestId('sheet')).toBeTruthy();
  });
});
