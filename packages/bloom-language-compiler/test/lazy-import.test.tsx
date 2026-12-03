/**
 * `import lazy` run end to end: bloomc's `lazyView(() => import("./lazy-panel.bloom")…)` and
 * `Deferred`'s `Suspense` draw the placeholder, then the lazily loaded Bloom view once its module
 * has loaded.
 */
import { toElement } from '@oxy.so/bloom-language';
import TestRenderer, { act } from 'react-test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Node = Parameters<typeof toElement>[0];
// Required, not imported: see bloom.cost.test.tsx.
const m = require('./bloom/lazy-host.bloom') as {
  LazyHost: (props: { title: string }) => Node;
};

const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root
    .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
    .map((n) => n.props.children as string);

it('draws the placeholder, then the lazy view once its module loads', async () => {
  let r!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    r = TestRenderer.create(toElement(m.LazyHost({ title: 'one' })));
  });
  // The module may load within the first act; wait for it either way.
  for (let i = 0; i < 5 && !texts(r).includes('panel one'); i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  expect(texts(r)).toEqual(['above', 'panel one']);
});
