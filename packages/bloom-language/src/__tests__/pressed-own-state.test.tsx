import { createElement } from 'react';
import TestRenderer, {
  act,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { HStack, Text, VStack } from '../primitives';
import { toElement } from '../render';
import type { Child } from '../node';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

function mount(node: Child): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      createElement(PaintContext.Provider, { value: LIGHT }, toElement(node)),
    );
  });
  return renderer;
}

const pressable = (r: ReactTestRenderer): ReactTestInstance =>
  r.root.findAll((instance) => (instance.type as unknown) === 'Pressable')[0] as ReactTestInstance;

interface Fiber {
  tag: number;
  return: Fiber | null;
  stateNode: { current?: Fiber } | null;
  child: Fiber | null;
  sibling: Fiber | null;
  memoizedState: { next?: unknown } | null;
  dependencies?: { firstContext?: { next?: unknown } | null } | null;
}

// Function, ForwardRef, Memo, SimpleMemo: the fibers that hold hooks.
const HOOKS = new Set([0, 11, 14, 15]);
// HostRoot, HostComponent, HostText: what is not a component.
const NOT_COMPONENTS = new Set([3, 5, 6]);

/** The committed tree's components (a context provider included), hook slots and context reads, as Mention's row-cost bench reads them. */
function cost(r: ReactTestRenderer): { components: number; hooks: number; contexts: number } {
  let top = (r.root as unknown as { _fiber: Fiber })._fiber;
  while (top.return) top = top.return;
  const root = top.stateNode?.current ?? top;
  const found = { components: 0, hooks: 0, contexts: 0 };
  const stack: Fiber[] = [root];
  while (stack.length > 0) {
    const fiber = stack.pop() as Fiber;
    if (!NOT_COMPONENTS.has(fiber.tag)) found.components += 1;
    if (HOOKS.has(fiber.tag))
      for (let hook = fiber.memoizedState; hook; hook = (hook.next as typeof hook) ?? null)
        found.hooks += 1;
    for (let dep = fiber.dependencies?.firstContext; dep; dep = (dep.next as typeof dep) ?? null)
      found.contexts += 1;
    if (fiber.child) stack.push(fiber.child);
    if (fiber.sibling && fiber !== root) stack.push(fiber.sibling);
  }
  return found;
}

/** A chip as Mention's CommunityNoteCard writes it: a pressable pill on a role's fill. */
const chip = (pressed: boolean): Child => {
  const node = HStack(Text('Helpful'))
    .padding('vertical', 'sm')
    .border('border', 'thin')
    .background('background')
    .corner('full')
    .onPress(() => {});
  return pressed ? node.when('pressed', (v) => v.opacity('70')) : node;
};

describe('a pressed variant on the pressable itself is drawn by its own Pressable', () => {
  it('costs no component, hook or context read over the same pressable without it, at rest or pressed', () => {
    const bare = mount(chip(false));
    const varied = mount(chip(true));
    expect(cost(varied)).toEqual(cost(bare));
    act(() => pressable(varied).props.onPressIn());
    expect(cost(varied)).toEqual(cost(bare));
  });

  it('two chips in a row cost what two bare chips do', () => {
    const row = (pressed: boolean) => VStack(chip(pressed), chip(pressed));
    expect(cost(mount(row(true)))).toEqual(cost(mount(row(false))));
  });

  it('draws the same style at rest and pressed, the fill painted from the theme', () => {
    const r = mount(chip(true));
    const rest = pressable(r).props.style;
    expect(rest).toMatchObject({ backgroundColor: LIGHT.background, borderRadius: 9999 });
    expect(rest).not.toHaveProperty('opacity');
    act(() => pressable(r).props.onPressIn());
    expect(pressable(r).props.style).toEqual({ ...rest, opacity: 0.7 });
    act(() => pressable(r).props.onPressOut());
    expect(pressable(r).props.style).toEqual(rest);
  });

  it('the press still reaches the view’s own handlers', () => {
    const calls: string[] = [];
    const r = mount(
      VStack(Text('a'))
        .onPress(() => calls.push('press'))
        .when('pressed', (v) => v.opacity('70')),
    );
    act(() => pressable(r).props.onPressIn());
    act(() => pressable(r).props.onPressOut());
    act(() => pressable(r).props.onPress());
    expect(calls).toEqual(['press']);
  });

  it('a pressed text trait still reaches the text inside (that view keeps its state host)', () => {
    const r = mount(
      HStack(Text('Open'))
        .onPress(() => {})
        .when('pressed', (v) => v.foreground('primary')),
    );
    const text = () =>
      r.root.findAll((instance) => (instance.type as unknown) === 'Text')[0] as ReactTestInstance;
    expect(text().props.style).toBeUndefined();
    act(() => pressable(r).props.onPressIn());
    expect(text().props.style).toEqual({ color: LIGHT.primary });
  });
});
