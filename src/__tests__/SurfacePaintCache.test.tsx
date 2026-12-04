import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SurfacePaint } from '../surface/SurfacePaint';
import { resolvedStyle } from './support/rendered-style';

// Jest resolves no `.native` files: the surface's native paint is its `.native` module.
jest.mock('../surface/native-lens-paint', () =>
  jest.requireActual('../surface/native-lens-paint.native'),
);
jest.mock('expo', () => ({
  requireNativeView: (name: string) => name,
  requireOptionalNativeModule: (name: string) => (name === 'BloomLensSurface' ? {} : null),
}));

const original = { os: Platform.OS, version: Platform.Version };
afterEach(() => {
  Platform.OS = original.os;
  Object.defineProperty(Platform, 'Version', { configurable: true, value: original.version });
});

it('reuses the same Android Lens and updates its paint and geometry without an extra cached texture', () => {
  Platform.OS = 'android';
  Object.defineProperty(Platform, 'Version', { configurable: true, value: 35 });
  const fixture = (mode: 'light' | 'dark', fill: string, radius: number, material = true) => (
    <BloomThemeProvider mode={mode} fonts={false}>
      <SurfacePaint testID="paint" fill={fill} radius={radius} rim={material} sheen={material} />
    </BloomThemeProvider>
  );
  const nativeType = 'BloomLensSurface' as never;
  const tree = render(fixture('light', 'rgba(238, 238, 238, 0.4)', 12));
  const pane = tree.getByTestId('paint');
  const host = tree.UNSAFE_getByType(nativeType);
  expect(pane.props.renderToHardwareTextureAndroid).toBeFalsy();
  expect(host.props).toMatchObject({
    colorScheme: 'light',
    cornerRadius: 12,
    triggerConfig: { tintColor: 'rgb(238, 238, 238)', tintOpacity: 0.4, rim: 1, shine: 1 },
  });
  tree.rerender(fixture('dark', '#202020', 24));
  expect(tree.getByTestId('paint')).toBe(pane);
  expect(tree.UNSAFE_getByType(nativeType)).toBe(host);
  expect(host.props).toMatchObject({
    colorScheme: 'dark',
    cornerRadius: 24,
    triggerConfig: { tintColor: 'rgb(32, 32, 32)', tintOpacity: 0.72, rim: 1, shine: 1 },
  });
  tree.rerender(fixture('dark', '#202020', 24, false));
  expect(tree.UNSAFE_queryAllByType(nativeType)).toHaveLength(0);
  expect(resolvedStyle(tree.getByTestId('paint').props.style)).toMatchObject({
    borderRadius: 24,
    backgroundColor: '#202020',
  });
});

it('keeps a hardware texture out of iOS fallback paint', () => {
  Platform.OS = 'ios';
  const tree = render(
    <BloomThemeProvider fonts={false}>
      <SurfacePaint testID="paint" fill="#fff" />
    </BloomThemeProvider>,
  );
  const paint = tree.getByTestId('paint');
  expect(paint.props.renderToHardwareTextureAndroid).toBeFalsy();
  expect(paint.children).toHaveLength(0);
});
