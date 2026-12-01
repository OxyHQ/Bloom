import { HStack, Text } from '../primitives';
import { addModifiers, beginModifiers, endModifiers, modifierList, type Node } from '../node';

// What the language compiler writes for a chain of modifiers (`emit.rs`, `open_chain`): constant
// runs built once (`modifierList`), the rest added in place to one open node. Mention's feed rows
// measured +6 % JS allocation on Hermes when every call built a node and copied the list.

const keys = (node: { modifiers: readonly { key: string }[] }) => node.modifiers.map((m) => m.key);

const plain = (label: string, onPress: () => void) =>
  HStack(Text(label))
    .padding('horizontal', 'md')
    .background('mutedFill')
    .corner('lg')
    .when('pressed', (v) => v.opacity('80'))
    .onPress(onPress)
    .role('button')
    .label(label);

const $mods0 = modifierList((node) =>
  node
    .padding('horizontal', 'md')
    .background('mutedFill')
    .corner('lg')
    .when('pressed', (v) => v.opacity('80')),
);
const $mods1 = modifierList((node) => node.role('button'));

const compiled = (label: string, onPress: () => void) =>
  endModifiers(
    addModifiers(beginModifiers(HStack(Text(label)), $mods0).onPress(onPress), $mods1).label(label),
  );

describe('a compiled chain', () => {
  it('holds the modifiers a plain chain holds, in order', () => {
    const onPress = () => {};
    expect(keys(compiled('Hi', onPress))).toEqual(keys(plain('Hi', onPress)));
    expect(compiled('Hi', onPress).modifiers.map((m) => m.kind)).toEqual(
      plain('Hi', onPress).modifiers.map((m) => m.kind),
    );
  });

  it('is one node: each call adds to it in place, with no node and no copy per modifier', () => {
    const open = beginModifiers(HStack(), $mods0);
    const list = open.modifiers;
    expect(open.onPress(() => {})).toBe(open);
    expect(addModifiers(open, $mods1)).toBe(open);
    expect(open.label('x')).toBe(open);
    expect(open.modifiers).toBe(list);
    expect(endModifiers(open)).toBe(open);
  });

  it('shares the constant records, built once', () => {
    const a = compiled('a', () => {});
    const b = compiled('b', () => {});
    expect(a.modifiers[0]).toBe($mods0[0]);
    expect(b.modifiers[0]).toBe($mods0[0]);
    expect(a.modifiers[3]).toBe(b.modifiers[3]);
  });

  it('never changes the node it starts from, and is a value once closed', () => {
    const base = Text('x').padding('md');
    const chained = endModifiers(beginModifiers(base, $mods1).label('y'));
    expect(keys(base)).toEqual(['p:all:md']);
    const further = chained.opacity('80');
    expect(further).not.toBe(chained);
    expect(chained.modifiers).toHaveLength(3);
    expect(further.modifiers).toHaveLength(4);
  });

  it('adds a constant run to a closed node as a new node', () => {
    const base = Text('x');
    const added = addModifiers(base, $mods1);
    expect(added).not.toBe(base);
    expect(base.modifiers).toEqual([]);
    expect(keys(added)).toEqual(keys(Text('x').role('button')));
  });

  it("gives a ViewModifier's body a value, never a chain still being built", () => {
    let given: Node | undefined;
    const open = beginModifiers(Text('x') as unknown as Node, $mods1);
    open.modifier({
      apply(content: unknown) {
        given = content as Node;
        return HStack(content as Node, content as Node);
      },
    } as never);
    expect(given?.buildingChain).toBe(false);
    expect(given?.padding('md')).not.toBe(given);
  });

  it('refuses a builder that does more than add modifiers', () => {
    expect(() => modifierList(() => Text('other'))).toThrow(/only adds modifiers/);
  });
});
