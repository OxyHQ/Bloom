import { act } from 'react-test-renderer';
import { createElement, lazy, Suspense } from 'react';

import { asComponent, lazyLoader } from '../lazy';
import { Text } from '../primitives';
import { inlineView, isViewFactory, view } from '../view';
import { hosts, mount, quietRenderer } from './support/mount';

quietRenderer();

describe('lazy Bloom views', () => {
  it('knows a view factory, and makes one React component of each', () => {
    const Panel = view(({ title }: { title: string }) => Text(title));
    const Row = inlineView(({ title }: { title: string }) => Text(title));
    expect(isViewFactory(Panel)).toBe(true);
    expect(isViewFactory(Row)).toBe(true);
    expect(isViewFactory(() => null)).toBe(false);
    expect(asComponent(Panel)).toBe(asComponent(Panel));
    const other = () => null;
    expect(asComponent(other)).toBe(other);
  });

  it('draws a lazily loaded Bloom view as a component', async () => {
    const Panel = view(({ title }: { title: string }) => Text(title));
    const LazyPanel = lazy(lazyLoader(() => Promise.resolve({ default: Panel })));
    let r!: ReturnType<typeof mount>;
    await act(async () => {
      r = mount(
        createElement(Suspense, { fallback: null }, createElement(LazyPanel, { title: 'Hello' })),
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    const texts = hosts(r, 'Text').map((t) => t.props.children);
    expect(texts).toContain('Hello');
  });
});
