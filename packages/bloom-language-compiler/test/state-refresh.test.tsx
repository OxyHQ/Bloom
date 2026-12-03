/**
 * A `@State` instance's callbacks follow the render (`crate::refresh`, `useLatest`): a
 * `Mutation`'s `onSuccess:` that reads a prop reports to the current props, even for a call
 * started before they changed (its handlers are read when it ends, as TanStack Query's), while
 * the instance, built once, keeps its `isPending` across renders.
 */
import { toElement } from '@oxy.so/bloom-language';
import TestRenderer, { act } from 'react-test-renderer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Node = Parameters<typeof toElement>[0];
interface Props {
  label: string;
  fetch: (id: string) => Promise<string>;
  done: (s: string) => void;
}
// Required, not imported: see bloom.cost.test.tsx.
const m = require('./packages/state-refresh/Sources/App/LikeProbe.bloom') as {
  LikeProbe: (props: Props) => Node;
};

const texts = (r: TestRenderer.ReactTestRenderer) =>
  r.root
    .findAll((n) => typeof n.type === 'string' && typeof n.props.children === 'string')
    .map((n) => n.props.children as string);

const press = (r: TestRenderer.ReactTestRenderer) => {
  const target = r.root.findAll((n) => typeof n.props.onPress === 'function')[0];
  if (!target) throw new Error('no pressable');
  target.props.onPress();
};

it("calls the current render's onSuccess for a call started before the props changed", async () => {
  const reported: string[] = [];
  let resolve!: (v: string) => void;
  const fetch = (_id: string) =>
    new Promise<string>((r) => {
      resolve = r;
    });
  const done = (s: string) => reported.push(s);
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(toElement(m.LikeProbe({ label: 'first', fetch, done })));
  });
  await act(async () => {
    press(r);
  });
  expect(texts(r)).toContain('pending');
  act(() => {
    r.update(toElement(m.LikeProbe({ label: 'second', fetch, done })));
  });
  // The same instance: still pending after the render that gave it new closures.
  expect(texts(r)).toContain('pending');
  await act(async () => {
    resolve('ok');
  });
  expect(reported).toEqual(['second:ok']);
  expect(texts(r)).toContain('idle');
});
