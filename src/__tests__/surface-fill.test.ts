import { Platform } from 'react-native';
import {
  resolveSurfaceFill,
  resolveSurfaceOptics,
  resolveSurfaceTint,
  surfaceRimColor,
} from '../surface/shared';
import { surfacePresenceStyle } from '../surface/use-surface-presence';

afterEach(() => jest.restoreAllMocks());

it('keeps opaque material backing independent of its parent', () => {
  expect(resolveSurfaceFill('#123456', '#ffffff')).toBe('#123456');
  expect(resolveSurfaceFill('#123456', '#000000')).toBe('#123456');
});
it('publishes explicit transparency against the actual backing', () => {
  expect(resolveSurfaceFill('rgba(255,255,255,0.25)', '#000000')).toBe('rgb(64, 64, 64)');
  expect(resolveSurfaceFill('transparent', '#123456')).toBe('#123456');
  expect(resolveSurfaceFill('rgba(255,255,255,0)', '#123456')).toBe('rgb(18, 52, 86)');
});

it('uses one subtle tint on the web and never compounds caller alpha', () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  expect(resolveSurfaceTint('#123456')).toBe('rgba(18, 52, 86, 0.72)');
  expect(resolveSurfaceTint(resolveSurfaceTint('#123456'))).toBe('rgba(18, 52, 86, 0.72)');
  expect(resolveSurfaceTint('rgba(18,52,86,0.2)')).toBe('rgba(18,52,86,0.2)');
  expect(resolveSurfaceTint('transparent')).toBe('transparent');
});
it('keeps an opaque fill opaque on native, which has no blur beneath it', () => {
  expect(resolveSurfaceTint('#123456')).toBe('#123456');
});

describe('the native material', () => {
  it('lifts the tint on all four edges and resolves transparency over its backing', () => {
    expect(surfaceRimColor('#000', '#fff', false)).toBe('rgba(38, 38, 38, 0.55)');
    expect(surfaceRimColor('#000', '#fff', true)).toBe('rgba(38, 38, 38, 1)');
    expect(surfaceRimColor('rgba(0, 0, 0, 0.5)', '#fff', false)).toBe(
      surfaceRimColor('#808080', '#fff', false),
    );
    expect(surfaceRimColor('#fff', '#000', true)).toBe('rgba(255, 255, 255, 1)');
  });

  it('preserves a continuous stroke even on the sides of a capsule', () => {
    expect(resolveSurfaceOptics(false).rimMask).toContain('rgba(0,0,0,0.55)');
    expect(resolveSurfaceOptics(true).rimMask).toBe('linear-gradient(#000 0 0)');
  });

  it('leaves a fully present host without an opacity of its own', () => {
    expect(surfacePresenceStyle(1)).toEqual({});
    expect(surfacePresenceStyle(0.5)).toEqual({ opacity: 0.5 });
    expect(surfacePresenceStyle(0)).toEqual({ opacity: 0 });
  });
});
