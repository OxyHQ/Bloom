/**
 * `Embed(x)` where a TS component takes a `ReactNode` (`GroupedSectionItem`'s `rightElement`)
 * reaches React as one element: a TS component's own, a Bloom view's `toElement`, alone or chosen
 * by a ternary, and `none` as nothing. It was the `Embed` node itself ("Objects are not valid as
 * a React child"). The emitted TS is checked in `crates/lang/tests/embed_reactnode_prop.rs`.
 */
import { toElement } from '@oxy.so/bloom-language';
import TestRenderer, { act } from 'react-test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Node = Parameters<typeof toElement>[0];
// Required, not imported: see bloom.cost.test.tsx.
const m = require('./bloom/embed-element-props.bloom') as {
  Rows: (props: { on: boolean; n: number }) => Node;
};

const texts = (node: Node) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(toElement(node));
  });
  return r.root
    .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
    .map((n) => n.props.children as string);
};

it('draws each embedded view where the TS component takes a node', () => {
  expect(texts(m.Rows({ on: true, n: 3 }))).toEqual([
    'a',
    'badge 3',
    'b',
    'badge 3',
    'c',
    'chip 3',
    'd',
    'chip 3',
    'e',
    'badge 7',
    'badge 3',
  ]);
});

it('draws nothing for a none', () => {
  expect(texts(m.Rows({ on: false, n: 1 }))).toEqual([
    'a',
    'b',
    'badge 1',
    'c',
    'd',
    'chip 1',
    'e',
    'badge 7',
    'badge 1',
  ]);
});
