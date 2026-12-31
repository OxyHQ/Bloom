/** @jest-environment jsdom */
// The full width of the kit's rows: a grouped section is as wide as its column (the kit's stretched child), a button's label around a row
// that fills the width takes the button's room (the kit's content span, `flexGrow: 1`), a padding outside a paint keeps the width of what it
// pads, and a stack that spaces its children owns the room between its sections.
import {
  Button,
  Group,
  GroupedSection,
  GroupedSectionItem,
  HStack,
  Icon,
  ListItem,
  Text,
  VStack,
  m$background,
  m$frame,
  m$grow,
  m$padding,
  m$spacing,
  m$trailing,
} from '../index';
import { STYLESHEET } from '../styles.generated';

test('a grouped section is as wide as it is offered, and widens the stacks around it', () => {
  const section = GroupedSection(GroupedSectionItem('Manage'));
  expect(section.classList.contains('bl-wide')).toBe(true);
  const column = VStack(section);
  expect(column.classList.contains('bl-wide')).toBe(true);
});

test("a full-width button's label around a row that fills the width takes the button's room, with no label padding", () => {
  const row = m$frame(HStack(Text('Nate')), 'full');
  // ProfileButton's row: `Button(row).frame(width: .full)`.
  const button = m$frame(Button(row), 'full');
  const label = button.querySelector('.bl-button-label');
  expect(label?.classList.contains('bl-wide')).toBe(true);
  expect(button.classList.contains('bl-fill-w')).toBe(true);
  expect(STYLESHEET).toContain(
    '.bl-button:is(.bl-fill-w,.bl-wide,[data-grows])>.bl-button-label.bl-wide{flex:1 1 auto;min-width:0;align-self:stretch;padding:0}',
  );
  // No rule fills a label by its own mark alone: a button that hugs its label keeps its size and its padding, whatever the label holds.
  expect(STYLESHEET).not.toMatch(/(^|[},])\.bl-button-label\.bl-wide\{/);
  // A label of text keeps its own size.
  expect(Button('Sign in').querySelector('.bl-button-label')?.classList.contains('bl-wide')).toBe(
    false,
  );
});

test("a full-width button whose label's own view grows is that row: the label takes the button's room and the views start at its edge", () => {
  // A search bar's glyph and placeholder (`Button { Icon(.search); Text("Search").grow() }.frame(width: .full)`): the grown text is the room
  // left after the glyph, as a row with a weighted text is, not a word hugged by the glyph in the button's middle.
  const words = m$grow(Text('Search Oxy Account'));
  const button = m$frame(Button(Icon('M1 1'), words), 'full');
  const label = button.querySelector('.bl-button-label');
  expect(label?.contains(words)).toBe(true);
  expect(label?.classList.contains('bl-wide')).toBe(true);
  // Told to grow once it is in the label, the same.
  const later = Text('Later');
  const other = Button(Icon('M1 1'), later);
  m$grow(later);
  expect(other.querySelector('.bl-button-label')?.classList.contains('bl-wide')).toBe(true);
  // A label of views that do not grow keeps hugging them.
  expect(
    Button(Icon('M1 1'), Text('Chip'))
      .querySelector('.bl-button-label')
      ?.classList.contains('bl-wide'),
  ).toBe(false);
});

test('a padding outside a paint keeps the width of the view it pads', () => {
  const bar = m$background(m$frame(HStack(), 'full'), 'muted');
  const padded = m$padding(bar, 'top', '6');
  expect(padded).not.toBe(bar);
  expect(padded.classList.contains('bl-wide')).toBe(true);
});

test('a stack that spaces its children keeps no room of a section of its own', () => {
  const spaced = m$spacing(VStack(GroupedSection()), 'md');
  expect(spaced.classList.contains('bl-gapped')).toBe(true);
  expect(m$spacing(VStack(), 'none').classList.contains('bl-gapped')).toBe(false);
  expect(STYLESHEET).toMatch(/\.bl-gapped>\.bl-section,[^{]*\{margin-bottom:0\}/);
});

test("a Group passes a section's width on to the stack above it, and the stylesheet sees through it", () => {
  const group = Group(Group(GroupedSection()));
  expect(group.classList.contains('bl-wide')).toBe(true);
  expect(VStack(group).classList.contains('bl-wide')).toBe(true);
  // A box that draws no box hands its children what its stack told it, at any depth (`first-paint-layout.test.ts` resolves it).
  expect(STYLESHEET).toMatch(/--bl-w-self: ?inherit/);
  expect(STYLESHEET).toContain('.bl-gapped>.bl-group-contents>.bl-section');
});

test('a list row is as wide as its column, and the columns around it as wide as they are offered', () => {
  // Mention's right rail: "Who to follow" (a column that hugs its rows) of rows with a nowrap name and a Follow pill.
  const row = m$trailing(ListItem('The Global World Journal'), Button('Follow'));
  expect(row.classList.contains('bl-wide')).toBe(true);
  const list = VStack(row);
  const widget = VStack(Text('Who to follow'), list);
  expect(list.classList.contains('bl-wide')).toBe(true);
  expect(widget.classList.contains('bl-wide')).toBe(true);
  // The pill keeps its own size: its label holds only text.
  const label = row.querySelector('.bl-button-label');
  expect(label?.classList.contains('bl-wide')).toBe(false);
  expect(STYLESHEET).toContain('.bl-v>:is(.bl-wide,.bl-fill-w){align-self:stretch');
});

test('a full frame with a maximum fills its column up to the cap and then follows its alignment', () => {
  const grid = m$frame(VStack(Text('One'), Text('Two')), { width: 'full', maxWidth: 420 });
  const parent = VStack(grid);
  expect(parent.classList.contains('bl-wide')).toBe(true);
  expect(grid.style.width).toBe('100%');
  expect(grid.style.maxWidth).toBe('420px');
  expect(grid.classList.contains('bl-capped-w')).toBe(true);
  expect(grid.classList.contains('bl-max-w')).toBe(false);
  expect(STYLESHEET).toContain('.bl-v>.bl-fill-w.bl-capped-w{align-self:auto}');
  expect(STYLESHEET).toContain('.bl-z>.bl-fill-w.bl-capped-w{justify-self:auto}');

  for (const frame of [
    { width: 'full' },
    { width: 'full', maxWidth: 'full' },
    { maxWidth: '420' },
  ]) {
    expect(m$frame(VStack(), frame).classList.contains('bl-capped-w')).toBe(false);
  }
  m$frame(grid, 'full');
  expect(grid.classList.contains('bl-capped-w')).toBe(false);
});
