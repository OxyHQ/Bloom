/** @jest-environment jsdom */
// The empty texts that bound a region (`core.ts`): a region that follows another's end shares it as its start, and a list's row that is one element
// has no markers at all. Each keeps building, moving and taking away exactly what is its own.
import { $each, $signal, $switch, insert, mount, Text, VStack } from '../index';
import { el, presence } from '../core';

const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const empties = (e: Node) =>
  [...e.childNodes].filter((n) => n.nodeType === 3 && (n as Text).data === '').length;
let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

test('branches that follow one another share a marker: three branches take four, not six, and each builds only its own', async () => {
  const [a, setA] = $signal(true);
  const [b, setB] = $signal(false);
  const [c, setC] = $signal(true);
  let stack!: HTMLElement;
  dispose = mount(() => {
    stack = VStack(
      Text('first'),
      $switch(() => (a() ? 0 : 1), [() => Text('a'), () => null]),
      $switch(() => (b() ? 0 : 1), [() => Text('b'), () => null]),
      $switch(() => (c() ? 0 : 1), [() => Text('c'), () => Text('c2')]),
    );
    return stack;
  }, document.body);
  const texts = () => [...stack.children].map((e) => e.textContent).join(',');
  // after a text, the first branch needs a start of its own; the next two start at the end before them
  expect(empties(stack)).toBe(4);
  expect(texts()).toBe('first,a,c');
  setB(true);
  await tick();
  expect(texts()).toBe('first,a,b,c');
  setA(false);
  setC(false);
  await tick();
  expect(texts()).toBe('first,b,c2');
  setA(true);
  setB(false);
  await tick();
  expect(texts()).toBe('first,a,c2');
  expect(empties(stack)).toBe(4);
});

test("a list's rows that are one element each have no markers: they are kept, moved and taken away as elements", async () => {
  const [items, setItems] = $signal(['a', 'b', 'c']);
  let stack!: HTMLElement;
  dispose = mount(() => {
    stack = VStack(
      $each(
        () => items(),
        (item) => Text(item()),
        (item) => item(),
      ),
    );
    return stack;
  }, document.body);
  await tick();
  const order = () => [...stack.children].map((e) => e.textContent).join('');
  expect(order()).toBe('abc');
  // the list's own start and end, and nothing per row
  expect(empties(stack)).toBe(2);
  const b = stack.children[1];
  setItems(['c', 'b', 'd', 'a']);
  await tick();
  expect(order()).toBe('cbda');
  // a kept row is the same element
  expect(stack.children[1]).toBe(b);
  setItems(['d']);
  await tick();
  expect(order()).toBe('d');
  expect(empties(stack)).toBe(2);
});

test('a row of more than one node keeps its markers', async () => {
  const [items, setItems] = $signal(['a', 'b']);
  let stack!: HTMLElement;
  dispose = mount(() => {
    stack = VStack(
      $each(
        () => items(),
        (item) => [Text(item()), Text(`${item()}!`)],
        (item) => item(),
      ),
    );
    return stack;
  }, document.body);
  await tick();
  expect([...stack.children].map((e) => e.textContent).join('')).toBe('aa!bb!');
  setItems(['b', 'a']);
  await tick();
  expect([...stack.children].map((e) => e.textContent).join('')).toBe('bb!aa!');
});

test('what a branch with a motion takes away stays before it, outside the branch before it', async () => {
  const [first, setFirst] = $signal(0);
  const [second, setSecond] = $signal(0);
  const left: Element[] = [];
  const done: (() => void)[] = [];
  const row = el('div', 'row');
  presence(row, {
    enter: () => {},
    leave: (node, finish) => {
      left.push(node);
      done.push(finish);
    },
  });
  dispose = mount(() => {
    insert(row, [
      $switch(first, [() => Text('one'), () => Text('uno')]),
      $switch(second, [() => Text('two'), () => Text('dos')]),
    ]);
    return row;
  }, document.body);
  const texts = () => [...row.children].map((e) => e.textContent).join(',');
  expect(texts()).toBe('one,two');
  setSecond(1);
  await tick();
  // "two" leaves where it was, after the first branch; the first branch, built again, does not take it with it
  expect(left.map((e) => e.textContent)).toEqual(['two']);
  expect(texts()).toBe('one,two,dos');
  setFirst(1);
  await tick();
  expect(texts()).toBe('one,uno,two,dos');
  for (const finish of done) finish();
  expect(texts()).toBe('uno,dos');
});
