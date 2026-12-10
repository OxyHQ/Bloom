/** @jest-environment jsdom */
import {
  $r,
  $signal,
  Dialog,
  m$onBack,
  m$presented,
  m$subtitle,
  m$titleDisplay,
  m$topToolbar,
  ScrollView,
  Text,
  TopToolbar,
} from '../index';

test("a screen's top toolbar in a dialog ends with the dialog's close, given when it opens and to a screen that comes in later", async () => {
  const [open, setOpen] = $signal(false);
  const holder = ScrollView();
  const first = m$topToolbar(ScrollView(Text('Body')), TopToolbar('First'));
  holder.appendChild(first);
  const dialog = m$presented(Dialog(holder), [open, setOpen] as const);
  document.body.append(dialog);
  setOpen(true);
  await Promise.resolve();
  const close = document.querySelector<HTMLButtonElement>('.bl-dialog .bl-top-toolbar-close');
  expect(close?.getAttribute('aria-label')).toBe('Close');
  // A screen pushed in while the dialog is open gets its close too, once.
  const second = m$topToolbar(ScrollView(Text('Next')), TopToolbar('Second'));
  holder.replaceChildren(second);
  await new Promise((r) => setTimeout(r, 0));
  expect(second.querySelectorAll('.bl-top-toolbar-close')).toHaveLength(1);
  second.querySelector<HTMLButtonElement>('.bl-top-toolbar-close')!.click();
  expect(open()).toBe(false);
  dialog.remove();
});

test("a large title is the screen's first row with its second line, and the bar's title waits for it to scroll under the bar", () => {
  const bar = m$subtitle(
    m$titleDisplay(TopToolbar('Manage your account'), 'large'),
    'Your Oxy account',
  );
  const screen = m$topToolbar(ScrollView(Text('Rows')), bar);
  document.body.append(screen);
  const large = screen.querySelector<HTMLElement>(':scope > .bl-top-toolbar-large')!;
  expect(large.hidden).toBe(false);
  expect(large.querySelector('[role=heading]')?.getAttribute('aria-level')).toBe('1');
  expect(large.querySelector('.bl-top-toolbar-large-title')?.textContent).toBe(
    'Manage your account',
  );
  expect(large.querySelector('.bl-top-toolbar-large-subtitle')?.textContent).toBe(
    'Your Oxy account',
  );
  const small = bar.querySelector<HTMLElement>('.bl-top-toolbar-title')!;
  expect(small.getAttribute('aria-level')).toBe('2');
  expect(small.style.opacity).toBe('0');
  screen.remove();
});

test('a toolbar with no title draws no large one, and a Back the program computes comes and goes with its action', async () => {
  const [way, setWay] = $signal<(() => void) | undefined>(undefined);
  const bar = m$onBack(m$titleDisplay(TopToolbar(''), 'large'), $r(() => way()) as never);
  const screen = m$topToolbar(ScrollView(Text('Menu')), bar);
  document.body.append(screen);
  expect(screen.querySelector<HTMLElement>(':scope > .bl-top-toolbar-large')?.hidden).toBe(true);
  expect(bar.querySelector('.bl-top-toolbar-back')).toBeNull();
  const back = jest.fn();
  setWay(back);
  await Promise.resolve();
  bar.querySelector<HTMLButtonElement>('.bl-top-toolbar-back')!.click();
  expect(back).toHaveBeenCalledTimes(1);
  setWay(undefined);
  await Promise.resolve();
  expect(bar.querySelector('.bl-top-toolbar-back')).toBeNull();
  screen.remove();
});
