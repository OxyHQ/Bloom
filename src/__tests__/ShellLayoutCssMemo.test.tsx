import { render } from '@testing-library/react-native';
import { Text } from 'react-native';

import * as geometry from '../sidebar/geometry';
import { SIDEBAR_METRICS } from '../sidebar/metrics';
import { useCssShellLayout } from '../app-shell/shell-layout-css';

it('retains the shell sheet across chat updates and recompiles changed panel geometry', () => {
  const compile = jest.spyOn(geometry, 'resolveSidebarGeometry');
  let css: string | undefined;
  function Shell({ message, width }: { message: string; width: number }) {
    css = useCssShellLayout('chat', {
      sidebar: { surface: 'plain', content: <Text>{message}</Text> },
      topBar: <Text>{message}</Text>,
      panels: true,
      frameInset: { end: 12 },
      layout: {
        mode: 'split',
        panels: [{ id: 'conversation', width, content: <Text>{message}</Text> }],
      },
      metrics: SIDEBAR_METRICS.md,
      gap: 12,
      gutter: 12,
      navigationGap: 0,
      contentWidth: 1100,
      userCollapsed: false,
    })?.css;
    return null;
  }
  const renderer = render(<Shell message="" width={440} />);
  try {
    const initial = css;
    for (let index = 0; index < 100; index++) {
      renderer.rerender(<Shell message={String(index)} width={440} />);
    }
    expect(compile).toHaveBeenCalledTimes(1);
    renderer.rerender(<Shell message="done" width={540} />);
    expect(compile).toHaveBeenCalledTimes(2);
    expect(css).not.toBe(initial);
  } finally {
    renderer.unmount();
    compile.mockRestore();
  }
});
