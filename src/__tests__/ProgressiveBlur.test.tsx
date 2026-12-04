/**
 * `ProgressiveBlur` is a platform fork whose native side stacks ten thin blur
 * layers because iOS has no variable-blur API. What a jest run can see is that
 * the stack IS the implementation (one `BlurView` would be a hard blur line,
 * which reads as "the gradient looks wrong" rather than as a missing feature)
 * and that `direction` moves the anchor rather than only the gradient.
 */
import type React from 'react';
import { render } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { ProgressiveBlur } from '../progressive-blur';
import { ProgressiveBlur as WebProgressiveBlur } from '../progressive-blur/ProgressiveBlur.web';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import { buildTailGradient } from '../progressive-blur/shared';
import { hostNodes, resolvedStyle } from './support/rendered-style';

function renderWithTheme(ui: React.ReactElement) {
  return render(
    <BloomThemeProvider mode="light" colorPreset="oxy">
      {ui}
    </BloomThemeProvider>,
  );
}

describe('ProgressiveBlur', () => {
  it.each([ProgressiveBlur, WebProgressiveBlur])(
    'fades into the enclosing surface fill',
    (Blur) => {
      const tree = renderWithTheme(
        <SurfaceLevelProvider level={1} fill="#abc123">
          <Blur direction="bottom" />
        </SurfaceLevelProvider>,
      );
      const gradients = hostNodes(tree.toJSON())
        .map((node) => resolvedStyle(node.props.style))
        .map((style) => style.backgroundImage ?? style.experimental_backgroundImage)
        .filter(Boolean);
      expect(gradients).toContain(buildTailGradient('#abc123', 'bottom'));
    },
  );
  it('composites the target-free Android tint stack in one gradient in each direction', () => {
    const os = Platform.OS;
    try {
      Platform.OS = 'android';
      for (const direction of ['top', 'bottom'] as const) {
        const tree = renderWithTheme(<ProgressiveBlur direction={direction} intensity={50} />);
        expect(tree.UNSAFE_queryAllByType('BlurView' as never)).toHaveLength(0);
        const gradients = hostNodes(tree.toJSON())
          .map((node) => resolvedStyle(node.props.style).experimental_backgroundImage)
          .filter(Boolean);
        expect(gradients).toHaveLength(2);
        const to = direction === 'top' ? 'bottom' : 'top';
        // Android paints a single layer at the far edge and ten at the anchor.
        expect(gradients[0]).toMatch(`linear-gradient(to ${to}, rgba(249, 249, 249, 0.993) 0%`);
        expect(gradients[0]).toMatch('rgba(249, 249, 249, 0.388) 100%)');
      }
    } finally {
      Platform.OS = os;
    }
  });

  it('stacks several layers rather than drawing one blur with a hard edge', () => {
    const { UNSAFE_root } = renderWithTheme(<ProgressiveBlur />);
    const layers = UNSAFE_root.findAllByType('BlurView' as never);
    expect(layers.length).toBeGreaterThan(1);
  });

  it('applies the intensity per layer, so the falloff reads as continuous', () => {
    const { UNSAFE_root } = renderWithTheme(<ProgressiveBlur intensity={9} />);
    const layers = UNSAFE_root.findAllByType('BlurView' as never);
    for (const layer of layers) {
      expect(layer.props.intensity).toBe(9);
    }
  });

  it('anchors to the edge it is told to, not always the top', () => {
    const top = renderWithTheme(<ProgressiveBlur direction="top" />);
    const bottom = renderWithTheme(<ProgressiveBlur direction="bottom" />);

    const anchorsOf = (tree: unknown) =>
      hostNodes(tree)
        .map((node) => resolvedStyle(node.props.style))
        .filter((style) => style.top === 0 || style.bottom === 0)
        .map((style) => (style.top === 0 ? 'top' : 'bottom'));

    expect(anchorsOf(top.toJSON())).toContain('top');
    expect(anchorsOf(bottom.toJSON())).toContain('bottom');
  });
});
