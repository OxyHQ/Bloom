/** @jest-environment jsdom */
import { resolveDialogPlacement } from '../dialog-placement';
import {
  $signal,
  Dialog,
  m$dialog,
  m$dismissOnBackdrop,
  m$presentAt,
  m$presented,
  Text,
} from '../index';

/** The window `width` wide, for one opening. */
function widen(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
}

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.removeAttribute('dir');
});

test('a placement map resolves to the widest breakpoint the window reaches, else its base', () => {
  expect(resolveDialogPlacement('bottom', { md: 'right' }, 390, false)).toBe('bottom');
  expect(resolveDialogPlacement('bottom', { md: 'right' }, 768, false)).toBe('right');
  expect(resolveDialogPlacement('bottom', { md: 'center', xl: 'right' }, 1100, false)).toBe(
    'center',
  );
  expect(resolveDialogPlacement('bottom', { md: 'center', xl: 'right' }, 1280, false)).toBe(
    'right',
  );
  expect(resolveDialogPlacement(undefined, undefined, 1280, false)).toBe('center');
  // `start` and `end` are the writing direction's edges.
  expect(resolveDialogPlacement('start', undefined, 1280, false)).toBe('left');
  expect(resolveDialogPlacement('start', undefined, 1280, true)).toBe('right');
  expect(resolveDialogPlacement('end', undefined, 1280, true)).toBe('left');
});

test('from the bottom below md the dialog is the bottom sheet, its grabber the first row; from md the side sheet', async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(m$presentAt(Dialog(Text('Details')), 'bottom', { md: 'right' }), [
    open,
    setOpen,
  ] as const);
  document.body.append(dialog);
  widen(390);
  setOpen(true);
  await Promise.resolve();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root')!;
  expect(root.dataset.placement).toBe('bottom');
  expect(root.classList.contains('bl-bottom-sheet-root')).toBe(true);
  const panel = root.querySelector<HTMLElement>(':scope > .bl-dialog')!;
  expect(panel.firstElementChild?.classList.contains('bl-dialog-grabber')).toBe(true);
  setOpen(false);
  await new Promise((r) => setTimeout(r, 200));
  // A later opening in a wide window is the side sheet, with no grabber.
  widen(1024);
  setOpen(true);
  await Promise.resolve();
  expect(root.dataset.placement).toBe('right');
  expect(root.classList.contains('bl-bottom-sheet-root')).toBe(false);
  expect(root.classList.contains('bl-sheet-root')).toBe(false);
  expect(panel.querySelector(':scope > .bl-dialog-grabber')).toBeNull();
});

test('an adaptive dialog follows a panning keyboard only on its bottom presentation', async () => {
  const original = Object.getOwnPropertyDescriptor(window, 'visualViewport');
  const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0 });
  Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  try {
    const [open, setOpen] = $signal(false);
    const dialog = m$presented(m$presentAt(Dialog(Text('Send')), 'bottom', { md: 'center' }), [
      open,
      setOpen,
    ] as const);
    document.body.append(dialog);
    widen(390);
    setOpen(true);
    await Promise.resolve();
    const root = document.querySelector<HTMLElement>('.bl-dialog-root')!;
    const inset = () => root.style.getPropertyValue('--bl-sheet-keyboard');
    expect(inset()).toBe('0px');
    viewport.height -= 290;
    viewport.dispatchEvent(new Event('resize'));
    expect(inset()).toBe('290px');
    viewport.offsetTop = 20;
    viewport.dispatchEvent(new Event('scroll'));
    expect(inset()).toBe('270px');
    setOpen(false);
    await new Promise((r) => setTimeout(r, 200));
    widen(1024);
    setOpen(true);
    await Promise.resolve();
    expect(root.dataset.placement).toBe('center');
    viewport.dispatchEvent(new Event('resize'));
    expect(inset()).toBe('');
    setOpen(false);
  } finally {
    if (original) Object.defineProperty(window, 'visualViewport', original);
    else Reflect.deleteProperty(window, 'visualViewport');
  }
});

test('the placement holds through the opening: a window crossing a breakpoint does not swap the surface', async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(m$presentAt(Dialog(Text('Details')), 'bottom', { md: 'right' }), [
    open,
    setOpen,
  ] as const);
  document.body.append(dialog);
  widen(1024);
  setOpen(true);
  await Promise.resolve();
  widen(390);
  window.dispatchEvent(new Event('resize'));
  expect(document.querySelector<HTMLElement>('.bl-dialog-root')?.dataset.placement).toBe('right');
});

test('a side sheet stays up for its 280 ms slide out, then goes', async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(m$presentAt(Dialog(Text('Trail')), 'end'), [open, setOpen] as const);
  document.body.append(dialog);
  widen(1280);
  setOpen(true);
  await Promise.resolve();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root')!;
  expect(root.dataset.placement).toBe('right');
  setOpen(false);
  await new Promise((r) => setTimeout(r, 200));
  expect(root.isConnected).toBe(true);
  await new Promise((r) => setTimeout(r, 120));
  expect(root.isConnected).toBe(false);
});

test('in a right-to-left page `end` is the left edge', async () => {
  document.documentElement.setAttribute('dir', 'rtl');
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(m$presentAt(Dialog(Text('Trail')), 'end'), [open, setOpen] as const);
  document.body.append(dialog);
  setOpen(true);
  await Promise.resolve();
  expect(document.querySelector<HTMLElement>('.bl-dialog-root')?.dataset.placement).toBe('left');
});

test('a dialog with no placement is the centred card, as before', async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(Dialog(Text('Card')), [open, setOpen] as const);
  document.body.append(dialog);
  setOpen(true);
  await Promise.resolve();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root')!;
  expect(root.dataset.placement).toBeUndefined();
  expect(root.classList.contains('bl-sheet-root')).toBe(false);
});

test('.dialog($open, Dialog(…)) presents the dialog from the view, which keeps its place', async () => {
  const [open, setOpen] = $signal(false);
  const view = Text('Open');
  const host = document.createElement('div');
  host.append(
    m$dialog(
      view,
      [open, setOpen] as const,
      m$dismissOnBackdrop(Dialog(Text('Body')), true),
    ) as HTMLElement,
  );
  document.body.append(host);
  expect(host.children).toHaveLength(1);
  setOpen(true);
  await Promise.resolve();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root')!;
  expect(root.querySelector('.bl-dialog-content')?.textContent).toBe('Body');
  root.querySelector<HTMLButtonElement>('.bl-dialog-backdrop')!.click();
  expect(open()).toBe(false);
});
