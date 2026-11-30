/**
 * Keyed queries end to end: `@Query(key:)` compiled from `.bloom` reads once per key and draws
 * the value; a `Mutation`'s optimistic edit of `QueryCache.shared` is rolled back when it throws;
 * `QueryCache.shared.fetch(spec)` gives a fresh value without reading.
 */
import { toElement } from '@oxy.so/bloom-language';
import TestRenderer, { act } from 'react-test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Mutation = { isPending: boolean };
// Required, not imported: see bloom.cost.test.tsx.
const q = require('./packages/format-app/Sources/App/KeyedQueries.bloom') as {
  KeyedFeed: (props: {
    feedId: string;
    load: (id: string) => Promise<string[]>;
  }) => Parameters<typeof toElement>[0];
  keyedName: () => string | undefined;
  setKeyedName: (name: string) => void;
  renaming: (send: (name: string) => Promise<string>) => Mutation;
  rename: (m: Mutation, name: string) => Promise<string>;
  renamePending: (m: Mutation) => boolean;
  fetchSpec: (id: string, load: (id: string) => Promise<string[]>) => Promise<string[]>;
};

function text(r: TestRenderer.ReactTestRenderer): string {
  return r.root
    .findAll((node) => typeof node.type === 'string' && typeof node.props.children === 'string')
    .map((node) => node.props.children as string)
    .join('');
}

it('reads a key once for its two readers and draws its value', async () => {
  let resolve!: (items: string[]) => void;
  let calls = 0;
  const load = () => {
    calls++;
    return new Promise<string[]>((r) => {
      resolve = r;
    });
  };
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(toElement(q.KeyedFeed({ feedId: 'home', load })));
  });
  expect(text(r)).toBe('loading');
  expect(calls).toBe(1);
  await act(async () => resolve(['a', 'b']));
  expect(text(r)).toBe('a, b (2)');
  act(() => r.unmount());
});

it("rolls a mutation's optimistic edit back when it throws", async () => {
  q.setKeyedName('before');
  let fail!: (error: Error) => void;
  const m = q.renaming(
    () =>
      new Promise<string>((_, reject) => {
        fail = reject;
      }),
  );
  const done = q.rename(m, 'after');
  expect(q.keyedName()).toBe('after');
  expect(q.renamePending(m)).toBe(true);
  fail(new Error('refused'));
  await expect(done).rejects.toThrow('refused');
  expect(q.keyedName()).toBe('before');
  expect(q.renamePending(m)).toBe(false);
});

it('gives a fresh value from the cache without reading', async () => {
  let calls = 0;
  const load = async (id: string) => {
    calls++;
    return [id];
  };
  await expect(q.fetchSpec('spec', load)).resolves.toEqual(['spec']);
  await expect(q.fetchSpec('spec', load)).resolves.toEqual(['spec']);
  expect(calls).toBe(1);
});
