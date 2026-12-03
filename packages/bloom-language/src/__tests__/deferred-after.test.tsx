import { act } from 'react-test-renderer';
import { createElement, useState } from 'react';

import { DeferredAfter } from '../deferred-after';
import { lazyView } from '../lazy-view';
import { Text } from '../primitives';
import { view } from '../view';
import { hosts, mount, quietRenderer } from './support/mount';

quietRenderer();

/** A promise settled from outside. */
function pending() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

/** A lazily loaded view whose module is already there. */
function lazyPanel() {
  const Panel = view(({ title }: { title: string }) => Text(title));
  return lazyView(() => Promise.resolve(Panel));
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
}

/** What `Deferred(after: after()) { Panel(title:) } placeholder: { Loading }` compiles to. */
function deferred(after: () => unknown, title = 'Hello') {
  const Panel = lazyPanel();
  return (t = title) =>
    createElement(DeferredAfter, {
      after,
      fallback: createElement('Loading'),
      children: createElement(Panel, { title: t }),
    });
}

const texts = (r: ReturnType<typeof mount>) => hosts(r, 'Text').map((t) => t.props.children);

describe('DeferredAfter', () => {
  it('keeps the placeholder until the extra promise has settled, after the lazy view loaded', async () => {
    const extra = pending();
    const draw = deferred(() => extra.promise);
    let r!: ReturnType<typeof mount>;
    await act(async () => {
      r = mount(draw());
    });
    await settle();
    // The lazy view has loaded, the extra promise has not: still the placeholder.
    expect(hosts(r, 'Loading')).toHaveLength(1);
    expect(texts(r)).toEqual([]);
    await act(async () => {
      extra.resolve();
    });
    await settle();
    expect(hosts(r, 'Loading')).toHaveLength(0);
    expect(texts(r)).toContain('Hello');
  });

  it('draws the content once the extra promise rejects', async () => {
    const extra = pending();
    const draw = deferred(() => extra.promise);
    let r!: ReturnType<typeof mount>;
    await act(async () => {
      r = mount(draw());
    });
    await settle();
    expect(hosts(r, 'Loading')).toHaveLength(1);
    await act(async () => {
      extra.reject(new Error('offline'));
    });
    await settle();
    expect(hosts(r, 'Loading')).toHaveLength(0);
    expect(texts(r)).toContain('Hello');
  });

  it('calls `after` once per mount, not on each render', async () => {
    const extra = pending();
    const after = jest.fn(() => extra.promise);
    const draw = deferred(after);
    let setTitle!: (title: string) => void;
    function Host() {
      const [title, set] = useState('A');
      setTitle = set;
      return draw(title);
    }
    let r!: ReturnType<typeof mount>;
    await act(async () => {
      r = mount(createElement(Host));
    });
    await act(async () => {
      setTitle('B');
    });
    await act(async () => {
      extra.resolve();
    });
    await settle();
    expect(texts(r)).toContain('B');
    await act(async () => {
      setTitle('C');
    });
    await settle();
    expect(texts(r)).toContain('C');
    expect(hosts(r, 'Loading')).toHaveLength(0);
    expect(after).toHaveBeenCalledTimes(1);
  });
});
