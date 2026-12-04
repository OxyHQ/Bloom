import { render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import { ProgressiveBlur } from '../progressive-blur';
import { ProgressiveBlur as WebProgressiveBlur } from '../progressive-blur/ProgressiveBlur.web';
import { buildMaskGradient } from '../progressive-blur/shared';
import { hostNodes, resolvedStyle } from './support/rendered-style';

it.each(['top', 'bottom'] as const)(
  'leaves the original background untouched with no native sample at the %s edge',
  (direction) => {
    const scene = render(
      <BloomThemeProvider>
        <SurfaceLevelProvider level={1} fill="#ac1379">
          <ProgressiveBlur testID="edge" direction={direction} />
        </SurfaceLevelProvider>
      </BloomThemeProvider>,
    );
    expect(scene.getByTestId('edge').props.pointerEvents).toBe('none');
    for (const node of hostNodes(scene.toJSON())) {
      if (node.props.testID !== 'edge') continue;
      expect(resolvedStyle(node.props.style)).not.toHaveProperty('experimental_backgroundImage');
    }
    expect(scene.UNSAFE_queryAllByType('BlurView' as never)).toHaveLength(0);
  },
);
it.each(['top', 'bottom'] as const)(
  'uses one masked CSS blur without a colour overlay at the %s edge',
  (direction) => {
    const scene = render(
      <BloomThemeProvider>
        <WebProgressiveBlur testID="edge" direction={direction} />
      </BloomThemeProvider>,
    );
    const paint = resolvedStyle(scene.getByTestId('edge').props.style);
    expect(paint.backdropFilter).toBe('blur(12px)');
    expect(paint.maskImage).toBe(buildMaskGradient(direction));
    expect(paint.maskImage).toContain('max(0%, calc(100% - 48px))');
    expect(paint.backgroundImage).toBeUndefined();
  },
);
