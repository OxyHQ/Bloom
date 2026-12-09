/** @jest-environment jsdom */
// How a view fills its room is said by the structure the build made, from the first frame: nothing a script sets later, nothing the content's
// length decides. Mention's Home drew its tab strip and its feed's skeleton 148 px wide on a 412 px phone (205 in an 850 px panel) until the posts
// came: the list sat in a ZStack through `TabContent`'s two boxes that draw no box, and a rule that asked `.bl-z > .bl-vlist` never saw it, so the
// list was as wide as its widest row. These tests build the shapes the apps build (a tab's page, a Group, a navigation stack, a link, a context menu
// around a list, a full-width view or a full-height one, in a column, a row and a ZStack) and resolve the stylesheet's cascade over them as the
// build leaves them, before any microtask or frame, and again with other content: the fill is the same whatever the content and however many boxes
// that draw no box are around it. jsdom lays nothing out, so the tests read what the stylesheet says the box does (its self-alignment, its growth).
import { type Sheet, parseSheet, resolve, substitute, unparsed } from './cascade';
import { navigationTabContent } from '../navigator';
import {
  $signal,
  ContextMenu,
  Group,
  HStack,
  ScrollView,
  Skeleton,
  SkeletonGroup,
  Text,
  VirtualList,
  VStack,
  ZStack,
  m$align,
  m$emptyState,
  m$frame,
  m$headerContent,
  m$link,
  mount,
} from '../index';
import { STYLESHEET } from '../styles.generated';

/** The boxes that draw no box (`display: contents`): the stylesheet hands each child what its stack said through every one of them. */
const PASS_THROUGH = [
  'bl-group-contents',
  'bl-navigation-stack',
  'bl-navigation-screens',
  'bl-context-menu',
  'bl-link',
  'bl-empty-content',
];

const sheet: Sheet = parseSheet(STYLESHEET, { supports: () => true, media: () => false });
const value = (el: Element, prop: string): string | undefined => {
  const v = resolve(sheet, el, prop);
  return v === undefined ? undefined : substitute(sheet, el, v);
};

/** The element that lays `el` out: its parent, through the boxes that draw no box. */
function layoutParent(el: Element): Element | null {
  let up = el.parentElement;
  while (up && PASS_THROUGH.some((c) => up?.classList.contains(c))) up = up.parentElement;
  return up;
}

/** Whether `el` takes its row's free room: a growth of its own (inline, or the stylesheet's `flex-grow` or `flex`). */
function grows(el: HTMLElement): boolean {
  if (Number(el.style.flexGrow || 0) >= 1) return true;
  const grow = value(el, 'flex-grow') ?? value(el, 'flex')?.split(/\s+/)[0];
  return Number(grow ?? 0) >= 1;
}

/** Whether `el` is as wide as the room its layout parent gives it: across a column, its free room in a row, its cell's width in a ZStack. */
function fillsWidth(el: HTMLElement): boolean {
  const parent = layoutParent(el);
  if (!parent) return false;
  if (el.style.width === '100%') return true;
  const l = parent.classList;
  if (l.contains('bl-z')) return value(el, 'justify-self') === 'stretch';
  if (l.contains('bl-h')) return grows(el);
  // A column: its alignment (inline `align-items`, stretch by default) unless the child says its own.
  const self = value(el, 'align-self');
  if (self && self !== 'auto') return self === 'stretch';
  const items =
    (parent as HTMLElement).style.alignItems || value(parent, 'align-items') || 'stretch';
  return items === 'stretch' || items === 'normal';
}

/** The tab strip and the skeleton of a feed, as Mention's Home draws them while its first page is read. */
const strip = () => VStack(m$frame(HStack(Text('For You')), 'full'));
const skeleton = () =>
  m$frame(SkeletonGroup(HStack(m$frame(Skeleton('circle'), 40, 40), Skeleton('box'))), 'full');

let host: HTMLElement;
let dispose: (() => void) | undefined;
beforeEach(() => {
  host = document.createElement('div');
  host.id = 'root';
  document.body.append(host);
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

test("Home's feed fills its ZStack through TabContent's boxes from the build, its skeleton as its posts", () => {
  let list!: HTMLElement;
  const [rows, setRows] = $signal<readonly string[]>([]);
  dispose = mount(
    () =>
      VStack(
        ZStack(
          navigationTabContent('for_you', () => {
            list = m$emptyState(
              m$headerContent(
                VirtualList(rows, ({ item }) => Text(item)),
                strip(),
              ),
              skeleton(),
            );
            return list;
          }),
        ),
      ),
    host,
  );
  // Synchronously, before any microtask or frame: the list is across its cell, the stacks around it wide.
  expect(list.closest('.bl-z')).not.toBeNull();
  expect(fillsWidth(list)).toBe(true);
  expect(list.closest('.bl-z')?.classList.contains('bl-wide')).toBe(true);
  // Loaded: the same fill, the content says nothing of it.
  setRows(['A post whose words run far wider than the skeleton ever was']);
  expect(fillsWidth(list)).toBe(true);
  // Every rule about filling was read (jsdom parses all but a few pseudo-elements and fullscreen rules).
  expect(
    [...unparsed].filter((s) => /bl-(wide|fill|tall|vlist|scroll|group-contents)/.test(s)),
  ).toEqual([]);
});

const wrappers: Record<string, (child: HTMLElement) => Node> = {
  none: (child) => child,
  Group: (child) => Group(child),
  'three Groups': (child) => Group(Group(Group(child))),
  'four Groups': (child) => Group(Group(Group(Group(child)))),
  link: (child) => m$link(child, '/somewhere'),
  'context menu': (child) => ContextMenu(child, Text('Copy')),
  'Group in a link': (child) => m$link(Group(child), '/somewhere'),
};
const fillers: Record<string, () => HTMLElement> = {
  list: () => VirtualList([] as string[], ({ item }) => Text(item)),
  scroll: () => ScrollView(Text('short')),
  'full-width view': () => m$frame(VStack(Text('short')), 'full'),
  'stack around a full-width view': () => VStack(m$frame(HStack(Text('short')), 'full')),
};
const parents: Record<string, (child: Node) => HTMLElement> = {
  column: (child) => VStack(child),
  'leading column': (child) => m$align(VStack(child, Text('a sibling')), 'leading'),
  ZStack: (child) => ZStack(child),
  row: (child) => HStack(Text('a sibling'), child),
};

describe.each(Object.entries(parents))('in a %s', (_p, parent) => {
  describe.each(Object.entries(wrappers))('through %s', (_w, wrap) => {
    // A scroll view in a row is as wide as its content, as React Native's (the originals'): only the others take the row's free room.
    const own = Object.entries(fillers).filter(([f]) => _p !== 'row' || f !== 'scroll');
    test.each(own)('a %s fills the width at once', (_f, make) => {
      const filler = make();
      dispose = mount(() => VStack(parent(wrap(filler))), host);
      expect(fillsWidth(filler)).toBe(true);
    });
  });
});

test('a full-height view fills its column through the boxes that draw no box, and its row and cell across', () => {
  for (const wrap of Object.values(wrappers)) {
    const inColumn = m$frame(VStack(Text('x')), undefined, 'full');
    const inRow = m$frame(VStack(Text('x')), undefined, 'full');
    const inCell = m$frame(VStack(Text('x')), undefined, 'full');
    dispose = mount(
      () => VStack(VStack(wrap(inColumn)), HStack(wrap(inRow)), ZStack(wrap(inCell))),
      host,
    );
    expect(value(inColumn, 'flex-grow')).toBe('1');
    expect(value(inRow, 'align-self')).toBe('stretch');
    expect(value(inCell, 'align-self')).toBe('stretch');
    dispose();
    dispose = undefined;
  }
});

test('every box that draws no box hands its children the fill', () => {
  for (const c of PASS_THROUGH) {
    expect(STYLESHEET).toMatch(new RegExp(`\\.${c}[^{]*\\{[^}]*display:contents`));
    expect(STYLESHEET).toMatch(new RegExp(`\\.${c}[,)][^{]*>\\*[^{]*\\{--bl-w-self: ?inherit`));
  }
});
