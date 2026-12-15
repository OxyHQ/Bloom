/** @jest-environment jsdom */
// Where a portalled surface lives (`overlay.ts`' `mountSurface`): a menu, a popover or a hover card (`floating.ts`) and a dialog or a sheet (`nodes.ts`)
// opened from inside a view with a colour or a scheme of its own (`theme.ts`' `data-bloom-scope`, `data-bloom-scheme`) live inside that view, so its
// theme cascades to them as to the rest of its content, live, and nothing is copied onto them; the page's own theme reaches them at the end of the body.

import {
  $signal,
  Dialog,
  HoverCard,
  m$colorPreset,
  m$colorScope,
  m$padded,
  m$presented,
  Text,
  UserHoverCard,
  VStack,
} from '../index';
import { openFloating } from '../floating';
import { mountSurface, unmountSurface } from '../overlay';

const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

afterEach(() => {
  document.body.innerHTML = '';
});

test('a surface opened inside a themed view lives inside it, and nothing is copied onto it', async () => {
  const anchor = document.createElement('button');
  const app = m$colorScope(m$colorPreset(VStack(anchor), 'gemies'), 'dark');
  document.body.append(document.createElement('div'), app);
  await settle();
  const panel = document.createElement('div');
  const floating = openFloating({ anchor, trigger: anchor, panel, minWidth: 0, dismiss: () => {} });
  expect(app.contains(panel)).toBe(true);
  expect(panel.closest('[data-bloom-scope]')).toBe(app);
  expect(panel.closest('[data-bloom-scheme]')).toBe(app);
  expect(panel.hasAttribute('data-bloom-scope')).toBe(false);
  expect(panel.hasAttribute('data-bloom-scheme')).toBe(false);
  floating.close();
});

test('it follows a change of theme live, by inheritance', async () => {
  const anchor = document.createElement('button');
  const [scheme, setScheme] = $signal('dark');
  const [preset, setPreset] = $signal('gemies');
  const app = m$colorScope(m$colorPreset(VStack(anchor), preset), scheme);
  document.body.append(document.createElement('div'), app);
  await settle();
  const panel = document.createElement('div');
  openFloating({ anchor, trigger: anchor, panel, minWidth: 0, dismiss: () => {} });
  const before = app.getAttribute('data-bloom-scope');
  setScheme('light');
  setPreset('oxy');
  await settle();
  expect(app.getAttribute('data-bloom-scope')).not.toBe(before);
  expect(panel.closest('[data-bloom-scope]')).toBe(app);
  expect(panel.closest('[data-bloom-scheme]')?.getAttribute('data-bloom-scheme')).toBe('light');
});

test('with the theme on the page, or on a view that would hold a fixed surface wrong, the surface is at the end of the body', async () => {
  const plain = document.createElement('button');
  document.body.append(plain);
  const panel = document.createElement('div');
  openFloating({ anchor: plain, trigger: plain, panel, minWidth: 0, dismiss: () => {} }).close();
  expect(panel.parentElement).toBe(document.body);
  const anchor = document.createElement('button');
  const moved = m$colorPreset(VStack(anchor), 'gemies');
  moved.style.transform = 'translateX(4px)';
  document.body.append(moved);
  await settle();
  const second = document.createElement('div');
  openFloating({ anchor, trigger: anchor, panel: second, minWidth: 0, dismiss: () => {} }).close();
  expect(second.parentElement).toBe(document.body);
});

test("a dialog's layer lives inside the view that gives the dialog's place its theme", async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(Dialog(Text('Hi')), [open, setOpen]);
  const app = m$colorScope(m$colorPreset(VStack(dialog), 'gemies'), 'light');
  document.body.append(document.createElement('div'), app);
  await settle();
  setOpen(true);
  await settle();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root');
  expect(root?.closest('[data-bloom-scope]')).toBe(app);
});

test('a body portal follows a panel’s local scheme independently of its preset', async () => {
  const [mode, setMode] = $signal<string | undefined>('dark');
  const [preset, setPreset] = $signal('mono');
  const trigger = document.createElement('button');
  const section = m$colorPreset(VStack(trigger), preset);
  const panel = m$colorScope(VStack(section), mode);
  panel.style.isolation = 'isolate';
  const other = m$colorScope(VStack(Text('Other')), 'light');
  document.body.append(panel, other);
  const menu = document.createElement('div');
  const floating = openFloating({
    anchor: trigger,
    trigger,
    panel: menu,
    minWidth: 0,
    dismiss: () => {},
  });
  expect(menu.parentElement).toBe(document.body);
  expect(menu.style.colorScheme).toBe('dark');
  expect(menu.dataset.bloomScheme).toBe('dark');
  expect(menu.dataset.bloomScope).toBe(section.dataset.bloomScope);
  const before = menu.dataset.bloomScope;
  setMode('light');
  setPreset('orange');
  await settle();
  expect(menu.dataset.bloomScheme).toBe('light');
  expect(menu.dataset.bloomScope).not.toBe(before);
  expect(menu.dataset.bloomScope).toBe(section.dataset.bloomScope);
  setMode(undefined);
  await settle();
  expect(menu.dataset.bloomScheme).toBeUndefined();
  expect(other.dataset.bloomScheme).toBe('light');
  floating.close();
});

test('reusing a portal releases its previous source and respects its own scheme', async () => {
  const [mode, setMode] = $signal('dark');
  const source = m$colorScope(m$colorPreset(VStack(), 'mono'), mode);
  source.style.transform = 'translateY(4px)';
  const plain = document.createElement('button');
  document.body.append(source, plain);
  const menu = document.createElement('div');
  mountSurface(menu, source);
  expect(menu.dataset.bloomScheme).toBe('dark');
  mountSurface(menu, plain);
  setMode('light');
  await settle();
  expect(menu.dataset.bloomScheme).toBeUndefined();
  expect(menu.dataset.bloomScope).toBeUndefined();
  unmountSurface(menu);
  const custom = m$colorScope(VStack(), 'dark');
  mountSurface(custom, source);
  expect(custom.style.colorScheme).toBe('dark');
  expect(custom.dataset.bloomScope).toBe(source.dataset.bloomScope);
  unmountSurface(custom);
  expect(custom.dataset.bloomScheme).toBe('dark');
  expect(custom.dataset.bloomScope).toBeUndefined();
});

test('a dialog escaping an isolated panel gets the panel theme on its own layer', async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(Dialog(Text('Details')), [open, setOpen]);
  const panel = m$colorScope(VStack(dialog), 'dark');
  panel.style.isolation = 'isolate';
  document.body.append(panel);
  setOpen(true);
  await settle();
  const root = document.querySelector<HTMLElement>('.bl-dialog-root');
  expect(root?.parentElement).toBe(document.body);
  expect(root?.dataset.bloomScheme).toBe('dark');
  expect(root?.style.colorScheme).toBe('dark');
  setOpen(false);
});

test("in a bare hover card a person's card is its own surface, in the colour it wears", async () => {
  const [open, setOpen] = $signal(false);
  const person = () => [m$colorPreset(UserHoverCard('Ada', { username: 'ada' }), 'oxy')];
  const card = m$padded(m$presented(HoverCard(Text('@ada'), person), [open, setOpen]), false);
  document.body.append(card);
  setOpen(true);
  await settle();
  const panel = document.querySelector<HTMLElement>('.bl-hover-card-panel');
  expect(panel?.classList.contains('bl-hover-card-bare')).toBe(true);
  const own = panel?.querySelector<HTMLElement>('.bl-user-card');
  expect(own?.hasAttribute('data-bloom-scope')).toBe(true);
});

test('an open sheet follows a local scheme acquired as the stack changes shells', async () => {
  const page = document.createElement('div');
  page.dataset.bloomScheme = 'light';
  const source = page.appendChild(document.createElement('div'));
  document.body.appendChild(page);
  const layer = document.createElement('div');
  mountSurface(layer, source);
  expect(page.contains(layer)).toBe(true);
  expect(layer.dataset.bloomScheme).toBeUndefined();
  source.dataset.bloomScheme = 'dark';
  await settle();
  expect(layer.dataset.bloomScheme).toBe('dark');
  delete source.dataset.bloomScheme;
  await settle();
  expect(layer.dataset.bloomScheme).toBeUndefined();
  unmountSurface(layer);
  page.remove();
});
