/** @jest-environment jsdom */
// A disabled grouped row (`GroupedSection.tsx`): it fades only when it takes a press, as the kit's `Pressable` branch does; a row
// that does nothing (this device's session, a method already in use) keeps its ink and is only announced as disabled.
import { GroupedSectionItem, m$disabled, m$onPress } from '../index';

test('a disabled row that takes no press keeps its ink', () => {
  const row = m$disabled(GroupedSectionItem('This device'), true);
  expect(row.getAttribute('aria-disabled')).toBe('true');
  expect(row.classList.contains('bl-disabled')).toBe(false);
});

test('a disabled row that takes a press fades, whichever comes first', () => {
  const first = m$onPress(m$disabled(GroupedSectionItem('Email'), true), () => {});
  expect(first.classList.contains('bl-disabled')).toBe(true);
  const after = m$disabled(
    m$onPress(GroupedSectionItem('Email'), () => {}),
    true,
  );
  expect(after.classList.contains('bl-disabled')).toBe(true);
  expect(
    m$disabled(
      m$onPress(GroupedSectionItem('Email'), () => {}),
      false,
    ).classList.contains('bl-disabled'),
  ).toBe(false);
});
