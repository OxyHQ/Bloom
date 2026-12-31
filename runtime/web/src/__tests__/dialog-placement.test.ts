/** @jest-environment jsdom */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveDialogPlacement } from '../dialog-placement';
import {
  $deferred,
  $signal,
  $task,
  Dialog,
  m$dialog,
  m$dismissOnBackdrop,
  m$frame,
  m$presentAt,
  m$presented,
  m$topToolbar,
  mount,
  Text,
} from '../index';
import { openLayers } from '../overlay';

/** The window `width` wide, for one opening. */
function widen(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
}

afterEach(async () => {
  // Removing a panel's DOM alone would leave the next test behind a modal layer.
  for (const layer of [...openLayers()].reverse()) layer.dismiss();
  await Promise.resolve();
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

test.each(['start', 'end'] as const)(
  'a %s panel honours its physical edge, its maximum and its uncapped width',
  async (placement) => {
    document.documentElement.dir = 'rtl';
    const styles = document.createElement('style');
    styles.textContent = readFileSync(join(__dirname, '../dialog.css'), 'utf8');
    document.head.append(styles);
    const [open, setOpen] = $signal(false);
    const [frame, setFrame] = $signal<{ width?: number; maxWidth?: number }>({});
    const view = m$frame(m$presentAt(Dialog(Text('Details')), placement), frame);
    document.body.append(m$presented(view, [open, setOpen] as const));
    try {
      setOpen(true);
      await Promise.resolve();
      const panel = document.querySelector<HTMLElement>('.bl-dialog')!;
      const edge = placement === 'start' ? 'right' : 'left';
      expect(getComputedStyle(panel.parentElement!).justifyContent).toBe(edge);
      // jsdom leaves custom properties unresolved, so check both the cascade and bindings.
      expect(getComputedStyle(panel).width).toContain('var(--bl-dialog-width, 460px)');
      expect(getComputedStyle(panel).maxWidth).toBe('var(--bl-dialog-max-width, none)');
      const cap = () => panel.style.getPropertyValue('--bl-dialog-max-width');
      expect(cap()).toBe('');
      setFrame({ maxWidth: 264 });
      await Promise.resolve();
      expect(cap()).toBe('264px');
      setFrame({ width: 600 });
      await Promise.resolve();
      expect(panel.style.getPropertyValue('--bl-dialog-width')).toBe('600px');
      expect(cap()).toBe('');
    } finally {
      setOpen(false);
      styles.remove();
    }
  },
);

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

test('clicking a focused backdrop restores its opener and removes both stops during exit', async () => {
  const [open, setOpen] = $signal(false);
  const toggle = document.createElement('button');
  document.body.append(toggle, m$presented(Dialog(Text('Mailbox')), [open, setOpen] as const));
  toggle.focus();
  setOpen(true);
  await Promise.resolve();
  const backdrop = document.querySelector<HTMLButtonElement>('.bl-dialog-backdrop')!;
  backdrop.focus();
  expect(document.activeElement).toBe(backdrop);
  backdrop.click();
  await Promise.resolve();
  expect(document.activeElement).toBe(toggle);
  expect(backdrop.inert).toBe(true);
  setOpen(true);
  await Promise.resolve();
  expect(backdrop.inert).toBe(false);
  setOpen(false);
});

test('replacing a sheet with a dialog keeps the original focus target', async () => {
  const [compact, showSheet] = $signal(false);
  const [wide, showDialog] = $signal(false);
  const trigger = document.createElement('button');
  document.body.append(
    trigger,
    m$presented(Dialog(Text('Sheet')), [compact, showSheet] as const),
    m$presented(Dialog(Text('Dialog')), [wide, showDialog] as const),
  );
  trigger.focus();
  showSheet(true);
  await Promise.resolve();
  expect(document.activeElement?.textContent).toContain('Sheet');
  // The new presenter can observe the width before the old one.
  showDialog(true);
  await Promise.resolve();
  showSheet(false);
  await Promise.resolve();
  expect(document.activeElement?.textContent).toContain('Dialog');
  showDialog(false);
  await Promise.resolve();
  expect(document.activeElement).toBe(trigger);
});

test('a closing dialog leaves focus order and can be reopened during its exit', async () => {
  const [open, setOpen] = $signal(false);
  document.body.append(m$presented(Dialog(Text('Profile')), [open, setOpen] as const));
  setOpen(true);
  await Promise.resolve();
  const panel = document.querySelector<HTMLElement>('[role="dialog"]')!;
  setOpen(false);
  await Promise.resolve();
  expect(panel.isConnected).toBe(true);
  expect(panel.inert).toBe(true);
  expect(panel.getAttribute('aria-hidden')).toBe('true');
  setOpen(true);
  await Promise.resolve();
  expect(panel.inert).toBe(false);
  expect(panel.hasAttribute('aria-hidden')).toBe(false);
  setOpen(false);
});

test('only the mounted branch takes a modal layer when cached views share a binding', async () => {
  const [open, setOpen] = $signal(false);
  const view = () =>
    m$presented(m$presentAt(Dialog(Text('Navigation')), 'start'), [open, setOpen] as const);
  const cache = document.createElement('div');
  const live = document.createElement('div');
  const opener = document.createElement('button');
  document.body.append(opener, live);
  const releaseCache = mount(view, cache);
  const releaseLive = mount(view, live);
  try {
    opener.focus();
    setOpen(true);
    await Promise.resolve();
    expect(document.querySelectorAll('[role=dialog]')).toHaveLength(1);
    setOpen(false);
    await Promise.resolve();
    expect(document.activeElement).toBe(opener);
    document.body.append(cache);
    await Promise.resolve();
    expect(document.querySelector('[role=dialog]:not([aria-hidden=true])')).toBeNull();
  } finally {
    releaseLive();
    releaseCache();
  }
});

test.each(['standalone', 'attached', 'group'] as const)(
  'an initially open %s dialog presents once the view mounts',
  async (kind) => {
    const [open, setOpen] = $signal(true);
    const host = document.createElement('div');
    const dispose = mount(() => {
      const panel = Dialog(Text('Welcome'));
      const state = [open, setOpen] as const;
      if (kind === 'standalone') return m$presented(panel, state);
      return m$dialog(
        kind === 'group' ? [Text('First'), Text('Second')] : Text('Host'),
        state,
        panel,
      );
    }, host);
    try {
      if (kind !== 'group') expect(document.querySelector('[role=dialog]')).toBeNull();
      document.body.append(host);
      await Promise.resolve();
      expect(document.querySelector('[role=dialog]')?.textContent).toBe('Welcome');
    } finally {
      dispose();
    }
  },
);

test('an open child waits for its cached parent dialog to appear', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const [outer, setOuter] = $signal(false);
  const [inner, setInner] = $signal(true);
  const dispose = mount(() => {
    const child = m$presented(Dialog(Text('Confirm')), [inner, setInner] as const);
    return m$presented(Dialog(child), [outer, setOuter] as const);
  }, host);
  try {
    await Promise.resolve();
    expect(openLayers()).toHaveLength(0);
    setOuter(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(openLayers()).toHaveLength(2);
    expect(openLayers()[1]?.panel.textContent).toBe('Confirm');
    expect(document.activeElement).toBe(openLayers()[1]?.panel);
  } finally {
    dispose();
  }
});

test('discarding a pending dialog prevents a late mount from taking focus', async () => {
  const host = document.createElement('div');
  const [open, setOpen] = $signal(true);
  const dispose = mount(
    () => m$presented(Dialog(Text('Dismissed')), [open, setOpen] as const),
    host,
  );
  const panel = host.querySelector('.bl-dialog-anchor')!;
  dispose();
  document.body.append(panel);
  await Promise.resolve();
  expect(document.querySelector('[role=dialog]')).toBeNull();
});

test('a closed dialog skips the work in its Deferred body until presentation and aborts it after exit', async () => {
  const [open, setOpen] = $signal(false);
  const [user, setUser] = $signal('guest');
  const requests: Array<[string, AbortSignal]> = [];
  const host = document.createElement('main');
  document.body.append(host);
  const release = mount(() => {
    const dialog = Dialog(() => [
      $deferred(() => {
        $task(
          async (signal) => {
            requests.push([user(), signal]);
          },
          () => [user()],
        );
        return Text('Usage details');
      }),
    ]);
    return m$presented(m$topToolbar(dialog, { title: 'Account' } as never), [
      open,
      setOpen,
    ] as const);
  }, host);
  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };
  const panel = () => document.querySelector('.bl-dialog');
  await settle();
  setUser('Lina');
  await settle();
  expect(requests).toHaveLength(0);
  setOpen(true);
  await settle();
  expect(requests.map(([person]) => person)).toEqual(['Lina']);
  expect(panel()?.textContent).toContain('Usage details');
  expect(panel()?.textContent).toContain('Account');
  // Opening again during the exit retains both the body and its active work.
  setOpen(false);
  await settle();
  setOpen(true);
  await settle();
  expect(requests).toHaveLength(1);
  expect(requests[0]![1].aborted).toBe(false);
  setOpen(false);
  await new Promise((r) => setTimeout(r, 220));
  expect(requests[0]![1].aborted).toBe(true);
  expect(panel()).toBeNull();
  setUser('Ada');
  await settle();
  expect(requests).toHaveLength(1);
  setOpen(true);
  await settle();
  expect(requests.map(([person]) => person)).toEqual(['Lina', 'Ada']);
  expect(panel()?.textContent?.match(/Usage details/g)).toHaveLength(1);
  release();
  expect(requests[1]![1].aborted).toBe(true);
});
