import { Platform } from 'react-native';
import { hostNodes } from './rendered-style';

// Stand in only for the Expo view registration. The production SurfacePaint and
// NativeLensPaint still resolve geometry, appearance, tint and optical flags.
jest.mock('expo', () => ({
  requireNativeView: (name: string) => name,
  requireOptionalNativeModule: (name: string) => (name === 'BloomLensSurface' ? {} : null),
}));

export function withAndroidSurfaceLens() {
  const original = { os: Platform.OS, version: Platform.Version };
  beforeEach(() => {
    Platform.OS = 'android';
    Object.defineProperty(Platform, 'Version', { configurable: true, value: 35 });
  });
  afterEach(() => {
    Platform.OS = original.os;
    Object.defineProperty(Platform, 'Version', { configurable: true, value: original.version });
  });
}

export const surfaceLenses = (tree: unknown) =>
  hostNodes(tree).filter((node) => node.type === 'BloomLensSurface');
