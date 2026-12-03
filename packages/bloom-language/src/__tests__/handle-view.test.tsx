import {
  createElement,
  createRef,
  type ReactElement,
  type Ref,
  useImperativeHandle,
  useState,
} from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { Text, VStack } from '../primitives';
import { toElement } from '../render';
import { handleView, isViewFactory, view } from '../view';

// A view's handle (`public func`s in `.bloom`): `handleView` is what the compiler emits for one,
// and `.ref(r)` on it hands `r` to its component as React's `ref`.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

function mount(element: ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(createElement(PaintContext.Provider, { value: LIGHT }, element));
  });
  return renderer;
}

function drawn(renderer: ReactTestRenderer): string {
  return JSON.stringify(renderer.toJSON());
}

type CounterHandle = { add: (by: number) => void; total: () => number };

let renders = 0;
const Counter = handleView(function Counter(props: { label: string }, ref: Ref<CounterHandle>) {
  renders += 1;
  const [count, setCount] = useState(0);
  const add = (by: number): void => setCount((c) => c + by);
  const total = (): number => count;
  // No dependencies: the handle is filled again after each render, with that render's functions.
  useImperativeHandle(ref, () => ({ add, total }));
  return Text(`${props.label}:${count}`);
});

// A view that forwards its caller's ref to the counter it draws (`@Forwarded`).
const Labeled = handleView(function Labeled(
  _props: Record<string, never>,
  ref: Ref<CounterHandle>,
) {
  return VStack(Text('label'), Counter({ label: 'inner' }).ref(ref));
});

const parentRef = createRef<CounterHandle>();
const Parent = view(function Parent({ tick }: { tick: number }) {
  return VStack(Text(`tick ${tick}`), Counter({ label: 'p' }).ref(parentRef));
});

const Plain = view(function Plain() {
  return Text('plain');
});

describe('handleView', () => {
  beforeEach(() => {
    renders = 0;
  });

  it('is a Bloom view', () => {
    expect(isViewFactory(Counter)).toBe(true);
  });

  it("fills the caller's ref with its handle, whose functions read the latest state", () => {
    const ref = createRef<CounterHandle>();
    const renderer = mount(toElement(Counter({ label: 'n' }).ref(ref)));
    expect(drawn(renderer)).toContain('n:0');
    act(() => ref.current?.add(2));
    expect(drawn(renderer)).toContain('n:2');
    expect(ref.current?.total()).toBe(2);
    act(() => renderer.unmount());
    expect(ref.current).toBeNull();
  });

  it('takes the ref after other modifiers, and inside a stack', () => {
    const ref = createRef<CounterHandle>();
    const renderer = mount(
      toElement(VStack(Text('head'), Counter({ label: 'm' }).padding('md').ref(ref))),
    );
    act(() => ref.current?.add(3));
    expect(drawn(renderer)).toContain('m:3');
  });

  it('takes a callback ref', () => {
    const seen: (CounterHandle | null)[] = [];
    const renderer = mount(
      toElement(
        Counter({ label: 'c' }).ref((h: CounterHandle | null) => {
          seen.push(h);
        }),
      ),
    );
    expect(seen[0]?.total()).toBe(0);
    act(() => renderer.unmount());
    expect(seen[seen.length - 1]).toBeNull();
  });

  it('passes a ref on to another view (`@Forwarded`)', () => {
    const ref = createRef<CounterHandle>();
    const renderer = mount(toElement(Labeled().ref(ref)));
    act(() => ref.current?.add(5));
    expect(drawn(renderer)).toContain('inner:5');
  });

  it('is memoised as a view is: an equal parent render does not draw it again', () => {
    const renderer = mount(toElement(Parent({ tick: 0 })));
    const before = renders;
    act(() =>
      renderer.update(
        createElement(PaintContext.Provider, { value: LIGHT }, toElement(Parent({ tick: 1 }))),
      ),
    );
    expect(drawn(renderer)).toContain('tick 1');
    expect(renders).toBe(before);
    expect(parentRef.current?.total()).toBe(0);
  });

  it('keeps a plain view a plain view: its `.ref` stays a modifier', () => {
    const node = Plain().ref(createRef());
    expect((node.props as { props?: { ref?: unknown } }).props?.ref).toBeUndefined();
  });
});
