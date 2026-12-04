import { Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SurfacePaint } from '../surface/SurfacePaint';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { useBakedMaterial } from '../surface/baked-material';
import { useSurfacePaintLayer } from '../surface/use-surface-paint-layer';

// Jest's resolver does not select Metro's native fork.
jest.mock('../surface/use-surface-paint-layer', () => ({
  useSurfacePaintLayer: jest.fn(
    jest.requireActual('../surface/use-surface-paint-layer.native').useSurfacePaintLayer,
  ),
}));
jest.mock('../surface/baked-material', () => ({
  ...jest.requireActual('../surface/baked-material'),
  useBakedMaterial: jest.fn(jest.requireActual('../surface/baked-material').useBakedMaterial),
}));
jest.mock('../styles/adopt-style-sheet', () => ({
  ...jest.requireActual('../styles/adopt-style-sheet'),
  adoptStyleSheet: jest.fn(jest.requireActual('../styles/adopt-style-sheet').adoptStyleSheet),
}));

const originalOS = Platform.OS;
afterEach(() => {
  Platform.OS = originalOS;
  jest.clearAllMocks();
});

it.each(['ios', 'android'] as const)(
  'keeps DOM material observation and stylesheets out of %s',
  (os) => {
    Platform.OS = os;
    render(
      <BloomThemeProvider fonts={false}>
        <SurfacePaint fill="#fff" />
      </BloomThemeProvider>,
    );
    const layer = jest.mocked(useSurfacePaintLayer);
    expect(layer.mock.calls.length).toBeGreaterThan(0);
    expect(layer.mock.calls.every(([enabled]) => !enabled)).toBe(true);
    expect(layer.mock.results.every(({ value }) => value === null)).toBe(true);
    expect(useBakedMaterial).not.toHaveBeenCalled();
    expect(adoptStyleSheet).not.toHaveBeenCalledWith(
      'bloom-surface-paint-web-css',
      expect.anything(),
    );
  },
);
