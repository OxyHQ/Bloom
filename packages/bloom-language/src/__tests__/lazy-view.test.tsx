import { act } from 'react-test-renderer';
import { createElement, Suspense } from 'react';

import { lazyView, preload } from '../lazy-view';
import { Text } from '../primitives';
import { view } from '../view';
import { hosts, mount, quietRenderer } from './support/mount';

quietRenderer();

/** What `import lazy { Panel } from "./Panel"` compiles to: one component, its loader memoised. */
function lazyPanel() {
  const Panel = view(({ title }: { title: string }) => Text(title));
  const load = jest.fn(() => Promise.resolve({ Panel }));
  const LazyPanel = lazyView(() => load().then((module) => module.Panel));
  return { LazyPanel, load };
}

async function settle() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe('lazyView and preload', () => {
  it('draws a lazily loaded Bloom view in Suspense once its module loads', async () => {
    const { LazyPanel, load } = lazyPanel();
    let r!: ReturnType<typeof mount>;
    await act(async () => {
      r = mount(
        createElement(
          Suspense,
          { fallback: createElement('Loading') },
          createElement(LazyPanel, { title: 'Hello' }),
        ),
      );
    });
    await settle();
    expect(hosts(r, 'Text').map((t) => t.props.children)).toContain('Hello');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shares one load between preload and the draw', async () => {
    const { LazyPanel, load } = lazyPanel();
    preload(LazyPanel);
    preload(LazyPanel);
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      mount(createElement(Suspense, { fallback: null }, createElement(LazyPanel, { title: 'A' })));
    });
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('forgets a failed load, so the next one tries again', async () => {
    const Panel = view(({ title }: { title: string }) => Text(title));
    const load = jest
      .fn<Promise<typeof Panel>, []>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(Panel);
    const LazyPanel = lazyView(load);
    preload(LazyPanel);
    await settle();
    preload(LazyPanel);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does nothing for a value that is not a lazy view', () => {
    expect(() => preload({})).not.toThrow();
  });
});
