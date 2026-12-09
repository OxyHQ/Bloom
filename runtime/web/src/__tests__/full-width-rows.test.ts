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
  Text,
  VStack,
  m$background,
  m$frame,
  m$padding,
  m$spacing,
} from '../index';
import { STYLESHEET } from '../styles.generated';

test('a grouped section is as wide as it is offered, and widens the stacks around it', () => {
  const section = GroupedSection(GroupedSectionItem('Manage'));
  expect(section.classList.contains('bl-wide')).toBe(true);
  const column = VStack(section);
  expect(column.classList.contains('bl-wide')).toBe(true);
});

test("a button's label around a row that fills the width takes the button's room, with no label padding", () => {
  const row = m$frame(HStack(Text('Nate')), 'full');
  const button = Button(row);
  const label = button.querySelector('.bl-button-label');
  expect(label?.classList.contains('bl-wide')).toBe(true);
  expect(STYLESHEET).toMatch(
    /\.bl-button-label\.bl-wide\{flex:1 1 auto;min-width:0;align-self:stretch;padding:0\}/,
  );
  // A label of text keeps its own size.
  expect(Button('Sign in').querySelector('.bl-button-label')?.classList.contains('bl-wide')).toBe(
    false,
  );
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
  expect(STYLESHEET).toContain(
    '.bl-v>.bl-group-contents.bl-wide>.bl-group-contents.bl-wide>:is(.bl-wide,.bl-fill-w)',
  );
  expect(STYLESHEET).toContain('.bl-gapped>.bl-group-contents>.bl-section');
});
