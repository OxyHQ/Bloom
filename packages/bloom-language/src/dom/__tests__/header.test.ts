/** @jest-environment jsdom */
import {
  $signal,
  Button,
  Search,
  m$search,
  m$collapsible,
  m$toolbarLeading,
  Dialog,
  Header,
  m$backLabel,
  m$footer,
  m$glass,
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

test('a transparent overlay footer retains its mounted scroller and glass action', async () => {
  const [options, change] = $signal({ placement: 'overlay', scrollEdge: 'auto' });
  const scroller = ScrollView(Text('Reading'));
  const reply = m$glass(Button('Reply'));
  const host = m$footer(scroller, reply, options);
  document.body.append(host);
  reply.focus();
  scroller.scrollTop = 80;
  change({ placement: 'overlay', scrollEdge: 'none' });
  await Promise.resolve();
  expect(host.dataset.footerScrollEdge).toBe('none');
  expect(host.dataset.footerPlacement).toBe('overlay');
  expect(host.querySelector('.bl-scroll')).toBe(scroller);
  expect(scroller.scrollTop).toBe(80);
  expect(reply.classList.contains('bl-material')).toBe(true);
  expect(document.activeElement).toBe(reply);
  host.remove();
});

test('search replaces the header title for editing and returns focus and its draft on Escape', async () => {
  const draft = $signal('Existing');
  const search = m$collapsible(Search(draft));
  const menu = Button('Menu');
  const header = m$search(m$toolbarLeading(Header('Agents'), menu), search);
  document.body.append(header);
  await Promise.resolve();
  const trigger = search.querySelector<HTMLButtonElement>('.bl-search-toggle')!;
  const input = search.querySelector('input')!;
  expect(trigger.getAttribute('aria-expanded')).toBe('false');
  trigger.click();
  await Promise.resolve();
  expect(document.activeElement).toBe(input);
  expect(header.querySelector('.bl-header-search [data-search-open]')).toBe(search);
  input.value = 'Alia';
  input.dispatchEvent(new Event('input', {bubbles: true}));
  input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
  await Promise.resolve();
  expect(document.activeElement).toBe(trigger);
  expect(draft[0]()).toBe('Alia');
  expect(header.querySelector('.bl-header-leading button')).toBe(menu);
  trigger.click();
  await Promise.resolve();
  expect(input.value).toBe('Alia');
  header.remove();
});
