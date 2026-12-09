/** @jest-environment jsdom */
// A person's row (the kit's `ListPerson`): the name, the handle on its own line under it, then the supporting lines.
import { ListItem, m$subtitle, m$supporting } from '../index';

test("a list row's subtitle is its own line between the title and the supporting text", () => {
  const row = m$supporting(m$subtitle(ListItem('Lady'), '@lady'), 'A bio');
  const lines = [...row.querySelectorAll('.bl-li-body > span')].map((e) => e.textContent);
  expect(lines).toEqual(['Lady', '@lady', 'A bio']);
});

test('an empty subtitle draws no line', () => {
  const row = m$subtitle(ListItem('Lady'), '');
  expect(row.querySelectorAll('.bl-li-body > span')).toHaveLength(1);
});
