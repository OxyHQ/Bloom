/** @jest-environment jsdom */
import {
  $signal,
  $switch,
  Dialog,
  m$buttons,
  m$presentAt,
  m$presented,
  m$role,
  mount,
} from '../index';
import { acquireRank, openLayers, releaseRank, restoreFocus } from '../overlay';

(globalThis as { CSS?: unknown }).CSS ??= { escape: (value: string) => value };

function action(name = 'Compose') {
  const button = document.createElement('button');
  button.dataset.blId = 'sidebar-fab';
  button.setAttribute('aria-label', name);
  document.body.appendChild(button);
  return button;
}

afterEach(() => document.body.replaceChildren());

test('closing after a responsive remount returns focus to the same action', () => {
  const opener = action();
  const dialog = action('Dialog');
  const target = action();
  const rail = document.createElement('div');
  rail.hidden = true;
  rail.style.display = 'flex';
  rail.appendChild(target);
  document.body.appendChild(rail);
  opener.remove();
  action('Other').hidden = true;
  action('Another action');
  action().disabled = true;
  action().setAttribute('inert', '');
  dialog.focus();
  restoreFocus(opener, dialog);
  expect(document.activeElement).toBe(target);
});

test('ambiguous, unnamed, unrelated, hidden and superseded controls are left alone', () => {
  const opener = action();
  const dialog = action('Dialog');
  const target = action();
  const second = action();
  opener.remove();
  dialog.focus();
  restoreFocus(opener, dialog);
  expect(document.activeElement).toBe(dialog);
  second.remove();
  target.style.display = 'none';
  restoreFocus(opener, dialog);
  expect(document.activeElement).toBe(dialog);
  target.style.display = '';
  target.setAttribute('role', 'switch');
  restoreFocus(opener, dialog);
  expect(document.activeElement).toBe(dialog);
  target.removeAttribute('role');
  const other = action('Elsewhere');
  other.focus();
  restoreFocus(opener, dialog);
  expect(document.activeElement).toBe(other);
  dialog.focus();
  opener.removeAttribute('aria-label');
  target.removeAttribute('aria-label');
  restoreFocus(opener, dialog);
  expect(document.activeElement).toBe(dialog);
});

test('a navigation remount just after dismissal forwards the action restored by the dialog', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const [rail, setRail] = $signal(false);
  const column = () => {
    const group = document.createElement('div');
    group.setAttribute('aria-label', 'Mailbox');
    group.append(action());
    return m$role(group, 'navigation');
  };
  const dispose = mount(() => $switch(() => (rail() ? 1 : 0), [column, column]), host);
  const opener = host.querySelector('button')!;
  const dialog = action('Dialog');
  dialog.focus();
  restoreFocus(opener, dialog);
  setRail(true);
  await settle();
  expect(opener.isConnected).toBe(false);
  expect(document.activeElement).toBe(host.querySelector('button'));
  setRail(false);
  const other = action('Elsewhere');
  other.focus();
  await settle();
  expect(document.activeElement).toBe(other);
  dispose();
});

function stepDialog(placement: 'center' | 'start' = 'center') {
  const host = document.createElement('div');
  const page = document.createElement('div');
  const next = document.createElement('button');
  page.append(next);
  document.body.append(host);
  const [open, setOpen] = $signal(false);
  const dispose = mount(
    () => m$presented(m$presentAt(Dialog(page), placement), [open, setOpen] as const),
    host,
  );
  return { page, next, setOpen, dispose };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function tab(shiftKey = false) {
  const event = new KeyboardEvent('keydown', {
    key: 'Tab',
    shiftKey,
    bubbles: true,
    cancelable: true,
  });
  document.activeElement?.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
}

test.each(['center', 'start'] as const)(
  'a %s dialog keeps focus at the new heading when a step replaces the focused control',
  async (placement) => {
    const opener = action();
    const { page, next, setOpen, dispose } = stepDialog(placement);
    try {
      opener.focus();
      setOpen(true);
      await settle();
      next.focus();
      const title = document.createElement('span');
      title.setAttribute('role', 'heading');
      title.textContent = 'Review';
      const hidden = document.createElement('h2');
      hidden.hidden = true;
      hidden.textContent = 'Old step';
      const clipped = document.createElement('h2');
      clipped.textContent = 'Scrolled out of view';
      clipped.getBoundingClientRect = () => new DOMRect(0, -24, 100, 20);
      const confirm = document.createElement('button');
      const cancel = document.createElement('button');
      page.replaceChildren(hidden, clipped, title, confirm, cancel);
      await settle();
      expect(document.activeElement).toBe(title);
      expect(title.tabIndex).toBe(-1);
      tab(true);
      expect(document.activeElement).toBe(cancel);
      expect(title.hasAttribute('tabindex')).toBe(false);
      tab();
      expect(document.activeElement).toBe(confirm);
      // With no heading, wait for a deliberate Tab instead of arming Confirm.
      const pay = document.createElement('button');
      page.replaceChildren(pay);
      await settle();
      expect(document.activeElement).toBe(page.closest('[role=dialog]'));
      tab();
      expect(document.activeElement).toBe(pay);
      setOpen(false);
      await settle();
      expect(document.activeElement).toBe(opener);
    } finally {
      dispose();
    }
  },
);

test('updates respect a live field, deliberate blur, explicit replacement focus and a higher surface', async () => {
  const { page, next, setOpen, dispose } = stepDialog();
  try {
    setOpen(true);
    await settle();
    next.focus();
    const field = document.createElement('input');
    const title = document.createElement('h2');
    title.textContent = 'Choose';
    page.replaceChildren(title, field);
    field.focus();
    await settle();
    expect(document.activeElement).toBe(field);
    title.textContent = 'Choose again';
    await settle();
    expect(document.activeElement).toBe(field);
    field.blur();
    title.remove();
    await settle();
    expect(document.activeElement).toBe(document.body);
    field.focus();
    const rank = acquireRank();
    try {
      page.replaceChildren(next);
      await settle();
      expect(document.activeElement).toBe(document.body);
    } finally {
      releaseRank(rank);
    }
  } finally {
    dispose();
  }
});

test('an inner dialog closes to the parent when its opener disappeared between steps', async () => {
  const outer = stepDialog('start');
  const inner = stepDialog();
  try {
    outer.setOpen(true);
    await settle();
    outer.next.focus();
    inner.setOpen(true);
    await settle();
    inner.next.focus();
    const heading = document.createElement('h2');
    heading.textContent = 'Result';
    outer.page.replaceChildren(heading);
    await settle();
    expect(document.activeElement).toBe(inner.next);
    inner.setOpen(false);
    await settle();
    expect(document.activeElement).toBe(heading);
  } finally {
    inner.dispose();
    outer.dispose();
  }
});

test('an unavailable initial action keeps the focus inside without arming another action', async () => {
  const [open, setOpen] = $signal(false);
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = mount(
    () =>
      m$presented(
        m$buttons(Dialog(), [
          { label: 'Delete', color: 'destructive' },
          { label: 'Later', initialFocus: true, disabled: true },
        ]),
        [open, setOpen] as const,
      ),
    host,
  );
  try {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    setOpen(true);
    await settle();
    expect(document.activeElement).toBe(document.querySelector('[role=dialog]'));
  } finally {
    dispose();
  }
});

test.each(['button', 'input'] as const)(
  'Escape handled by a nested %s never closes the parent',
  async (tag) => {
    const outer = stepDialog('start');
    const inner = stepDialog();
    try {
      outer.setOpen(true);
      await settle();
      outer.next.focus();
      inner.setOpen(true);
      await settle();
      const child = document.createElement(tag);
      inner.page.replaceChildren(child);
      child.focus();
      child.addEventListener(
        'keydown',
        (event) => {
          if (tag === 'input') event.stopPropagation();
          inner.dispose();
        },
        { once: true },
      );
      child.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
      );
      await settle();
      expect(document.activeElement).toBe(outer.next);
      expect(openLayers()).toHaveLength(1);
      expect(openLayers()[0]?.panel.contains(outer.page)).toBe(true);
    } finally {
      inner.dispose();
      outer.dispose();
    }
  },
);
