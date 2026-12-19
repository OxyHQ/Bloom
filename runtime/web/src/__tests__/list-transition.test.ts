/** @jest-environment jsdom */
// `.transition(.reveal)` on an item of an id'd list (`transition.ts`, `$each` in `core.ts`): only a change plays. An item the list brings
// in is marked as coming (its CSS starting style plays) until its motion is over; one it takes out stays where it was, marked as going and
// inert, until its height's transition ends or the motion's length passes, and is then taken out. With reduced motion nothing plays.

import { $each, $signal, m$transition, mount, Text, VStack } from '../index';
import { motion } from '../tokens.generated';

const OUT = Math.max(motion.conceal!.duration, motion.concealFade!.duration);
const IN = Math.max(motion.reveal!.duration, motion.revealFade!.duration);

let reduced = false;
beforeEach(() => {
  document.body.innerHTML = '';
  reduced = false;
  (globalThis as { matchMedia?: unknown }).matchMedia = (query: string) => ({
    matches: reduced && query.includes('reduce'),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  });
  jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
});
afterEach(() => jest.useRealTimers());

/** The list's change drawn (its effects run in a microtask). */
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

/** A list of rows keyed by their id, each going `.transition(.reveal)`. */
function rows(initial: string[]) {
  const [ids, setIds] = $signal(initial);
  mount(
    () =>
      VStack(
        $each(
          ids,
          (id) => {
            const e = m$transition(Text(id()), 'reveal') as HTMLElement;
            e.dataset.row = id();
            return e;
          },
          (id) => id(),
        ) as never,
      ),
    document.body,
  );
  const row = (id: string) => document.querySelector<HTMLElement>(`[data-row="${id}"]`);
  const order = () =>
    [...document.querySelectorAll<HTMLElement>('[data-row]')].map((e) => e.dataset.row);
  return { setIds, row, order };
}

it('draws the first rows as they are, with the reveal class', async () => {
  const { row } = rows(['a', 'b']);
  expect(row('a')!.classList.contains('bl-transition-reveal')).toBe(true);
  expect(row('a')!.hasAttribute('data-entering')).toBe(false);
  expect(row('b')!.hasAttribute('data-entering')).toBe(false);
});

it('plays a row the list brings in, until its motion is over', async () => {
  const { setIds, row } = rows(['a']);
  setIds(['b', 'a']);
  await settle();
  expect(row('b')!.hasAttribute('data-entering')).toBe(true);
  expect(row('a')!.hasAttribute('data-entering')).toBe(false);
  jest.advanceTimersByTime(IN);
  expect(row('b')!.hasAttribute('data-entering')).toBe(false);
});

it('keeps a row the list takes out where it was, inert, until it has left', async () => {
  const { setIds, row, order } = rows(['a', 'b', 'c']);
  setIds(['a', 'c']);
  await settle();
  const b = row('b')!;
  expect(order()).toEqual(['a', 'b', 'c']);
  expect(b.hasAttribute('data-leaving')).toBe(true);
  expect(b.inert).toBe(true);
  expect(b.getAttribute('aria-hidden')).toBe('true');
  jest.advanceTimersByTime(OUT - 1);
  expect(row('b')).toBe(b);
  jest.advanceTimersByTime(1);
  expect(row('b')).toBeNull();
  expect(order()).toEqual(['a', 'c']);
});

it("takes a leaving row out as soon as its height's transition ends", async () => {
  const { setIds, row } = rows(['a', 'b']);
  setIds(['a']);
  await settle();
  const b = row('b')!;
  // Another property's end, or a child's, is not the row's way out.
  const other = new Event('transitionend', { bubbles: true }) as TransitionEvent;
  Object.defineProperty(other, 'propertyName', { value: 'opacity' });
  b.dispatchEvent(other);
  expect(row('b')).toBe(b);
  const height = new Event('transitionend', { bubbles: true }) as TransitionEvent;
  Object.defineProperty(height, 'propertyName', { value: 'height' });
  b.dispatchEvent(height);
  expect(row('b')).toBeNull();
});

it('lets the list go on changing while a row leaves', async () => {
  const { setIds, order } = rows(['a', 'b', 'c']);
  setIds(['a', 'c']);
  await settle();
  setIds(['c', 'a', 'd']);
  await settle();
  expect(order()).toContain('b');
  jest.advanceTimersByTime(OUT);
  expect(order()).toEqual(['c', 'a', 'd']);
});

it('draws a list none of whose rows stayed (a page turned) as it is', async () => {
  const { setIds, row, order } = rows(['a', 'b']);
  setIds(['c', 'd']);
  await settle();
  expect(order()).toEqual(['c', 'd']);
  expect(row('c')!.hasAttribute('data-entering')).toBe(false);
});

it('plays nothing with reduced motion', async () => {
  reduced = true;
  const { setIds, row } = rows(['a', 'b']);
  setIds(['c', 'a']);
  await settle();
  expect(row('c')!.hasAttribute('data-entering')).toBe(false);
  expect(row('b')).toBeNull();
});

it('draws a row with no transition as before: taken out at once', async () => {
  const [ids, setIds] = $signal(['a', 'b']);
  mount(
    () =>
      VStack(
        $each(
          ids,
          (id) => {
            const e = Text(id()) as HTMLElement;
            e.dataset.row = id();
            return e;
          },
          (id) => id(),
        ) as never,
      ),
    document.body,
  );
  setIds(['a']);
  await settle();
  expect(document.querySelector('[data-row="b"]')).toBeNull();
});
