import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
jest.mock('../theme/use-theme', () => ({
  useTheme: () => ({
    isDark: false,
    colors: { card: '#ffffff', background: '#ffffff', text: '#17251e' },
  }),
}));
import { Surface } from '../surface/Surface';
import Svg from 'react-native-svg';
import { SurfacePaint } from '../surface/SurfacePaint';
import { hostNodes, resolvedStyle } from './support/rendered-style';

beforeAll(() => {
  jest.spyOn(StyleSheet, 'flatten').mockImplementation((style) => resolvedStyle(style));
});
afterAll(() => {
  jest.restoreAllMocks();
});

it('keeps caller layout and clipped paint radius on the same native root', () => {
  const { getByTestId, UNSAFE_queryAllByType } = render(
    <Surface testID="surface" style={{ borderRadius: 13, paddingHorizontal: 16 }} />,
  );
  const root = getByTestId('surface');
  expect(resolvedStyle(root.props.style).paddingHorizontal).toBe(16);
  expect(UNSAFE_queryAllByType(Svg)).toHaveLength(0);
  const clipped = root.findAll((node) => resolvedStyle(node.props.style).overflow === 'hidden');
  expect(clipped.length).toBeGreaterThan(0);
  for (const layer of clipped) expect(resolvedStyle(layer.props.style).borderRadius).toBe(13);
  expect(resolvedStyle(root.props.style).overflow).toBeUndefined();
});

it('keeps a single opaque body on the decorative layer when a native material is unavailable', () => {
  const { UNSAFE_queryAllByType, getByTestId, toJSON } = render(
    <Surface fill="#123456" testID="surface" />,
  );
  expect(UNSAFE_queryAllByType(Svg)).toHaveLength(0);
  const paint = hostNodes(toJSON()).filter(
    (node) => resolvedStyle(node.props.style).backgroundColor === '#123456',
  );
  expect(paint).toHaveLength(1);
  expect(resolvedStyle(paint[0]!.props.style)).toMatchObject({
    pointerEvents: 'none',
    overflow: 'hidden',
  });
  expect(resolvedStyle(paint[0]!.props.style).boxShadow).toBeUndefined();
  expect(resolvedStyle(getByTestId('surface').props.style).backgroundColor).toBe('transparent');
});

it('composites a translucent body onto its backing once in the opaque fallback', () => {
  const { getByTestId } = render(
    <SurfacePaint testID="paint" fill="rgba(18, 52, 86, 0.5)" backing="#ffffff" radius={12} />,
  );
  const pane = getByTestId('paint');
  const style = resolvedStyle(pane.props.style);
  expect(style.backgroundColor).toBe('rgb(137, 154, 171)');
  expect(style.borderRadius).toBe(12);
  expect(style.experimental_backgroundImage).toBeUndefined();
  expect(style.boxShadow).toBeUndefined();
  expect(pane.children).toHaveLength(0);
});

it('leaves a host-owned background visible in a decoration-only fallback', () => {
  const { getByTestId } = render(<SurfacePaint testID="paint" radius={12} />);
  const pane = getByTestId('paint');
  expect(resolvedStyle(pane.props.style).backgroundColor).toBe('transparent');
  expect(resolvedStyle(pane.props.style).boxShadow).toBeUndefined();
  expect(pane.children).toHaveLength(0);
});

it('keeps explicit radius authoritative on both native host and paint', () => {
  const { getByTestId } = render(
    <Surface testID="radius" radius={20} style={{ borderRadius: 8 }} />,
  );
  expect(resolvedStyle(getByTestId('radius').props.style).borderRadius).toBe(20);
  const paint = getByTestId('radius').find(
    (node) => node.props.radius !== undefined && node.props.fill !== undefined,
  );
  expect(paint.props.radius).toBe(20);
});
