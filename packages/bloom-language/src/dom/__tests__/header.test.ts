/** @jest-environment jsdom */
import {
  $signal,
  Button,
  Dialog,
  Header,
  m$backLabel,
  m$header,
  m$headerPlacement,
  m$headingLevel,
  m$onBack,
  m$presentation,
  m$scrollEdge,
  m$toolbar,
  ScrollView,
  Text,
} from '../index';

test('the floating header and action share one viewport, keeping focus and reactive labels', async () => {
  const back = jest.fn();
  const [name, rename] = $signal('Back');
  const scroller = ScrollView(Text('First message'));
  const header = m$toolbar(
    m$headingLevel(m$onBack(m$backLabel(Header('Conversation'), name), back), 2),
    Button('More'),
  );
  const panel = m$headerPlacement(m$header(scroller, header), 'overlay');
  document.body.append(panel);
  expect(panel.querySelectorAll('.bl-scroll')).toHaveLength(1);
  expect(panel.querySelector('header [role=heading]')?.getAttribute('aria-level')).toBe('2');
  const control = panel.querySelector('button')!;
  control.focus();
  rename('Return');
  await Promise.resolve();
  expect(control.getAttribute('aria-label')).toBe('Return');
  expect(document.activeElement).toBe(control);
  control.click();
  expect(back).toHaveBeenCalledTimes(1);
  expect(panel.querySelector('header')?.contains(scroller)).toBe(false);
  expect(panel.querySelector('.bl-header-trailing')?.textContent).toBe('More');
  panel.remove();
});

test('conventional bars, explicit edge modes, disabled chrome and sheet headers stay distinct', () => {
  const s = ScrollView();
  const h = m$scrollEdge(m$presentation(Header('Bar'), 'bar'), 'none');
  const host = m$header(m$headerPlacement(s, 'overlay'), h);
  expect(host.dataset.headerPlacement).toBe('overlay');
  expect(h.dataset.presentation).toBe('bar');
  expect(h.dataset.scrollEdge).toBe('none');
  expect(m$header(ScrollView(), false).querySelector('header')).toBeNull();
  const dialog = Dialog();
  expect(m$header(dialog, { title: 'Actions' })).toBe(dialog);
});
