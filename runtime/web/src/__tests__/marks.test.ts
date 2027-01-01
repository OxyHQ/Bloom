/** @jest-environment jsdom */
// The structural marks (`marks.ts`): the classes the runtime sets where the stylesheet once asked `:has()` of the structure it built. Each is
// set after the build that changed it (a microtask) and read again when a branch builds again.
import {
  $signal,
  $switch,
  EmptyState,
  HStack,
  m$frame,
  m$cutout,
  m$grow,
  m$lines,
  m$id,
  mount,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
} from '../index';
import { el } from '../core';
import { childrenChanged, coveredChanged, COVERED } from '../marks';

const settle = () => new Promise<void>((r) => setTimeout(r, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

beforeEach(() => {
  host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  document.documentElement.className = '';
});

test('a ZStack around one screen, or one ZStack with nothing of its own, gives way; one with a screen or a scroller in it is marked', async () => {
  const screen = () => el('div', 'bl-top-toolbar-screen');
  let through!: HTMLElement;
  let wrapper!: HTMLElement;
  let two!: HTMLElement;
  let scroller!: HTMLElement;
  dispose = mount(() => {
    through = ZStack(screen());
    wrapper = ZStack(ZStack(Text('a')));
    two = ZStack(screen(), Text('over'));
    scroller = ZStack(ScrollView(Text('rows')));
    return VStack(through, wrapper, two, scroller);
  }, host);
  await settle();
  expect(through.classList.contains('bl-z-through')).toBe(true);
  expect(through.classList.contains('bl-z-screens')).toBe(true);
  expect(wrapper.classList.contains('bl-z-through')).toBe(true);
  // two children: it holds a screen (the size of its cell), but it does not give way
  expect(two.classList.contains('bl-z-through')).toBe(false);
  expect(two.classList.contains('bl-z-screens')).toBe(true);
  expect(scroller.classList.contains('bl-z-scroller')).toBe(true);
});

test('a bounded shell fits the space below a call, a document keeps its content height', async () => {
  let panel!: HTMLElement;
  let page!: HTMLElement;
  dispose = mount(() => {
    panel = ZStack(m$id(el('div', 'bl-chat-shell'), 'app-shell-bounded'));
    page = ZStack(m$id(el('div', 'bl-chat-shell'), 'app-shell-document'));
    return VStack(Text('Call'), panel, page);
  }, host);
  await settle();
  expect(panel.classList.contains('bl-z-scroller')).toBe(true);
  expect(page.classList.contains('bl-z-scroller')).toBe(false);
});

test('an inner ZStack with an inline style of its own keeps the outer one from giving way', async () => {
  let outer!: HTMLElement;
  dispose = mount(() => {
    const inner = ZStack(Text('a'));
    inner.style.setProperty('--x', '1');
    outer = ZStack(inner);
    return outer;
  }, host);
  await settle();
  expect(outer.classList.contains('bl-z-through')).toBe(false);
});

test('a branch that changes what a ZStack holds reads its marks again', async () => {
  const [screened, setScreened] = $signal(true);
  let z!: HTMLElement;
  dispose = mount(() => {
    z = ZStack(
      $switch(
        () => (screened() ? 0 : 1),
        [() => el('div', 'bl-top-toolbar-screen'), () => Text('plain')],
      ),
    );
    return z;
  }, host);
  await settle();
  expect(z.classList.contains('bl-z-through')).toBe(true);
  setScreened(false);
  await settle();
  expect(z.classList.contains('bl-z-through')).toBe(false);
  expect(z.classList.contains('bl-z-screens')).toBe(false);
});

test('a stack with a Spacer, a child that grows and one that is the column wide is marked, and the stacks above a Spacer and a scroller', async () => {
  let row!: HTMLElement;
  let column!: HTMLElement;
  let outerRow!: HTMLElement;
  let grows!: HTMLElement;
  let wide!: HTMLElement;
  let holder!: HTMLElement;
  dispose = mount(() => {
    row = HStack(Text('a'), Spacer());
    column = VStack(Text('b'), Spacer());
    outerRow = HStack(VStack(column));
    grows = HStack(m$grow(Text('c')));
    wide = HStack(m$frame(Text('d'), { width: 'full' }));
    holder = VStack(HStack(ScrollView(Text('rows'))));
    return VStack(row, outerRow, grows, wide, holder);
  }, host);
  await settle();
  expect(row.classList.contains('bl-spaced')).toBe(true);
  expect(column.classList.contains('bl-spaced')).toBe(true);
  // a row that holds a column with a Spacer, anywhere below it
  expect(outerRow.classList.contains('bl-holds-column-spacer')).toBe(true);
  expect(grows.classList.contains('bl-holds-grow')).toBe(true);
  expect(wide.classList.contains('bl-holds-full-width')).toBe(true);
  expect(holder.classList.contains('bl-holds-scroll')).toBe(true);
  expect((holder.firstElementChild as HTMLElement).classList.contains('bl-holds-scroll')).toBe(
    true,
  );
});

test('a truncation limit preserves intrinsic trailing alignment, an explicit flexible frame fills', async () => {
  let time!: HTMLElement;
  let wide!: HTMLElement;
  let minimum!: HTMLElement;
  dispose = mount(() => {
    time = HStack(m$lines(Text('14:00'), 1));
    wide = HStack(m$frame(Text('ok'), { maxWidth: 'full' }));
    minimum = HStack(m$frame(Text('ok'), { minWidth: 'full' }));
    return VStack(time, wide, minimum);
  }, host);
  await settle();
  expect(time.classList.contains('bl-holds-full-width')).toBe(false);
  expect(wide.classList.contains('bl-holds-full-width')).toBe(true);
  expect(minimum.classList.contains('bl-holds-full-width')).toBe(true);
});

test('a stack loses the mark of a Spacer taken out of it', async () => {
  const [spaced, setSpaced] = $signal(true);
  let row!: HTMLElement;
  let outer!: HTMLElement;
  dispose = mount(() => {
    row = VStack($switch(() => (spaced() ? 0 : 1), [() => Spacer(), () => Text('none')]));
    outer = HStack(row);
    return outer;
  }, host);
  await settle();
  expect(row.classList.contains('bl-spaced')).toBe(true);
  expect(outer.classList.contains('bl-holds-column-spacer')).toBe(true);
  setSpaced(false);
  await settle();
  expect(row.classList.contains('bl-spaced')).toBe(false);
  expect(outer.classList.contains('bl-holds-column-spacer')).toBe(false);
});

test('a ZStack holds the mark of a cutout below it while the cutout is there', async () => {
  const [cut, setCut] = $signal(true);
  let z!: HTMLElement;
  dispose = mount(() => {
    z = ZStack(
      VStack(
        $switch(
          () => (cut() ? 0 : 1),
          [() => m$cutout(Text('ring'), { diameter: 40 }), () => Text('none')],
        ),
      ),
      Text('badge'),
    );
    return z;
  }, host);
  await settle();
  expect(z.classList.contains('bl-holds-cutout')).toBe(true);
  setCut(false);
  await settle();
  expect(z.classList.contains('bl-holds-cutout')).toBe(false);
});

test('the root says what its view is: one that fills the height bounds the page, as the shell bounded host does', async () => {
  dispose = mount(() => m$frame(VStack(Text('panels')), { maxHeight: 'full' }), host);
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(true);
  expect(document.documentElement.classList.contains('bl-bounded')).toBe(true);
  dispose();
  dispose = mount(() => VStack(m$id(VStack(Text('pane')), 'app-shell-bounded')), host);
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(false);
  expect(document.documentElement.classList.contains('bl-bounded')).toBe(true);
  dispose();
  dispose = mount(() => VStack(Text('a page')), host);
  await settle();
  expect(document.documentElement.classList.contains('bl-bounded')).toBe(false);
});

test('only the visible screen through boxless navigation and groups bounds the page', async () => {
  const stack = el('div', 'bl-navigation-stack');
  const screens = el('div', 'bl-navigation-screens');
  const active = el('div', 'bl-navigation-screens bl-navigation-screen');
  const group = el('div', 'bl-group-contents');
  host.append(stack);
  stack.append(screens);
  screens.append(active);
  active.append(group);
  childrenChanged(host);
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(false);

  // The app becomes ready inside a mounted route.
  group.append(m$frame(VStack(Text('inbox')), { maxHeight: 'full' }));
  childrenChanged(group);
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(true);
  expect(document.documentElement.classList.contains('bl-bounded')).toBe(true);
  active.setAttribute(COVERED, '');
  active.hidden = true;
  coveredChanged();
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(false);
  expect(document.documentElement.classList.contains('bl-bounded')).toBe(false);
  active.removeAttribute(COVERED);
  active.hidden = false;
  coveredChanged();
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(true);

  // A tab bar makes its stack a column with its own height.
  stack.classList.add('bl-navigation-tabs');
  childrenChanged(stack);
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(false);
});

test('a panel in an ordinary column does not bind a scrolling page to the viewport', async () => {
  dispose = mount(
    () => VStack(Text('above'), m$frame(VStack(Text('panel')), { maxHeight: 'full' })),
    host,
  );
  await settle();
  expect(host.classList.contains('bl-root-fill')).toBe(false);
  expect(document.documentElement.classList.contains('bl-bounded')).toBe(false);
});

test('an EmptyState hides its text block while its title and its line are both hidden', async () => {
  const [title, setTitle] = $signal<string | null>(null);
  let empty!: HTMLElement;
  dispose = mount(() => {
    empty = EmptyState(title);
    return empty;
  }, host);
  const text = () => empty.querySelector('.bl-empty-text') as HTMLElement;
  expect(text().hidden).toBe(true);
  setTitle('Nothing here');
  await settle();
  expect(text().hidden).toBe(false);
});

test('the stylesheet asks no `:has()` of the root, a ZStack, a stack that holds a Spacer or a scroller, an inline style or `hidden`', () => {
  const fs = require('node:fs') as typeof import('node:fs');
  const path = require('node:path') as typeof import('node:path');
  const css = ['nodes.css', 'dialog.css']
    .map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  const members = (css.match(/[^{}]*:has\([^{]*\{/g) ?? [])
    .flatMap((list) => list.replace(/\{$/, '').split(/,(?![^(]*\))/))
    .filter((member) => member.includes(':has('));
  expect(members.length).toBeGreaterThan(0);
  for (const member of members) {
    const args = member.slice(member.indexOf(':has('));
    expect(args).not.toMatch(/style|hidden|bl-spacer|bl-scroll\b|bl-vlist\b/);
    expect(member.trim()).not.toMatch(/^(html|body|#root)\b/);
    expect(member).not.toMatch(/\.bl-z(:not\([^)]*\))?:has\(/);
  }
});
