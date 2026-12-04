import React from 'react';
import { render } from '@testing-library/react-native';
import { SurfacePaint } from '../surface/SurfacePaint';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { resolvedStyle } from './support/rendered-style';

// Fallback paint follows the layout of its host without measuring the host.
describe('native surface paint', () => {
  it('has no layout-dependent state: one view, no SVG, no onLayout', () => {
    const view = render(
      <BloomThemeProvider mode="light">
        <SurfacePaint testID="paint" fill="#ffffff" radius={24} />
      </BloomThemeProvider>,
    );
    const paint = view.getByTestId('paint');
    expect(paint.props.onLayout).toBeUndefined();
    expect(resolvedStyle(paint.props.style).pointerEvents).toBe('none');
    expect(paint.children).toHaveLength(0);
  });

  it('recomposites an explicit alpha against its backing when the backing changes', () => {
    const view = render(
      <BloomThemeProvider mode="light">
        <SurfacePaint testID="paint" fill="rgba(10, 20, 30, 0.4)" backing="#ffffff" sheen={false} />
      </BloomThemeProvider>,
    );
    const style = resolvedStyle(view.getByTestId('paint').props.style);
    expect(style.backgroundColor).toBe('rgb(157, 161, 165)');
    view.rerender(
      <BloomThemeProvider mode="light">
        <SurfacePaint testID="paint" fill="rgba(10, 20, 30, 0.4)" backing="#000000" sheen={false} />
      </BloomThemeProvider>,
    );
    expect(resolvedStyle(view.getByTestId('paint').props.style).backgroundColor).toBe(
      'rgb(4, 8, 12)',
    );
    expect(style.experimental_backgroundImage).toBeUndefined();
  });
});
