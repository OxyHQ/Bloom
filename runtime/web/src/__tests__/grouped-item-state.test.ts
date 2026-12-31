/** @jest-environment jsdom */
import {
  $signal,
  GroupedSectionItem,
  m$accessibilityState,
  m$onPress,
  m$role,
  mount,
} from '../index';

test.each(['radio', 'checkbox'])('a grouped %s reports its live checked state', async (role) => {
  const host = document.createElement('div');
  const [checked, setChecked] = $signal(false);
  const dispose = mount(() => {
    const row = m$role(GroupedSectionItem('Family'), role);
    m$accessibilityState(row, { checked });
    return m$onPress(row, () => setChecked(!checked()));
  }, host);
  const row = host.querySelector<HTMLElement>(`[role="${role}"]`);
  if (!row) throw new Error(`The grouped ${role} is missing`);
  expect(row.getAttribute('aria-checked')).toBe('false');
  row.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(row.getAttribute('aria-checked')).toBe('true');
  dispose();
});
