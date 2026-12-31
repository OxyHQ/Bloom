/** @jest-environment jsdom */

import { $signal, AiChatShell, m$navOpen, mount } from '../index';
import { onCleanup } from '../reactive';
import { STYLESHEET } from '../styles.generated';

it('constructs only the active layout and keeps an opened mobile sidebar stable on reveal', async () => {
  const media = new EventTarget();
  let width = 390;
  const query = Object.defineProperty(media, 'matches', { get: () => width >= 1024 });
  const original = window.matchMedia;
  window.matchMedia = () => query as MediaQueryList;
  const [open, setOpen] = $signal(false);
  const mounted: string[] = [];
  const removed: string[] = [];
  const sidebar = (kind: string) => {
    mounted.push(kind);
    onCleanup(() => removed.push(kind));
    const field = document.createElement('input');
    field.setAttribute('aria-label', kind);
    return field;
  };
  const options = {
    get sidebar() {
      return sidebar('desktop');
    },
    get mobileSidebar() {
      return sidebar('mobile');
    },
  };
  const dispose = mount(
    () => m$navOpen(AiChatShell('Conversation', options), [open, setOpen]),
    document.body,
  );
  try {
    const input = () => document.querySelector('nav input') as HTMLInputElement | null;
    expect(input()).toBeNull();
    expect(mounted).toEqual([]);
    width = 1180;
    media.dispatchEvent(new Event('change'));
    expect(input()?.getAttribute('aria-label')).toBe('desktop');
    width = 390;
    media.dispatchEvent(new Event('change'));
    expect(input()).toBeNull();
    expect(removed).toEqual(['desktop']);
    setOpen(true);
    await Promise.resolve();
    const field = input()!;
    expect(field.getAttribute('aria-label')).toBe('mobile');
    field.value = 'History';
    setOpen(false);
    await Promise.resolve();
    expect(document.querySelector('nav')?.inert).toBe(true);
    setOpen(true);
    await Promise.resolve();
    expect(input()).toBe(field);
    expect(input()?.value).toBe('History');
    expect(mounted).toEqual(['desktop', 'mobile']);
  } finally {
    dispose();
    window.matchMedia = original;
  }
  expect(removed).toEqual(['desktop', 'mobile']);
});

it('folds a docked sidebar with the option, keeping it mounted but out of reach, and leaves the narrow drawer alone', async () => {
  const original = window.matchMedia;
  let docked = true;
  window.matchMedia = () =>
    ({
      matches: docked,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
  const [folded, fold] = $signal(false);
  const options = {
    get sidebar() {
      const field = document.createElement('input');
      field.setAttribute('aria-label', 'sidebar');
      return field;
    },
    get sidebarCollapsed() {
      return folded();
    },
    collapsedSidebarWidth: 0,
  };
  const dispose = mount(() => AiChatShell('Conversation', options), document.body);
  try {
    const shell = document.querySelector('.bl-chat-shell') as HTMLElement;
    const nav = document.querySelector('nav') as HTMLElement;
    expect(shell.dataset.collapsed).toBe('false');
    expect(nav.inert).toBe(false);
    fold(true);
    await Promise.resolve();
    expect(shell.dataset.collapsed).toBe('true');
    expect(shell.style.getPropertyValue('--bl-chat-collapsed-width')).toBe('0px');
    expect(nav.inert).toBe(true);
    expect(nav.querySelector('input')).not.toBeNull();
    fold(false);
    await Promise.resolve();
    expect(nav.inert).toBe(false);
    // Narrow: the drawer is `navOpen`'s, whatever was folded.
    docked = false;
    fold(true);
    await Promise.resolve();
    expect(nav.inert).toBe(true);
  } finally {
    dispose();
    window.matchMedia = original;
  }
});

it('sizes the docked column from a variable the fold changes, and animates it', () => {
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  expect(css).toContain(
    'grid-template-columns: var(--bl-chat-dock-width, 260px) minmax(0, var(--bl-chat-page-max, 1fr))',
  );
  expect(css).toMatch(
    /\.bl-chat-shell\[data-sidebar-docked\]\[data-collapsed="true"\] \{\s*--bl-chat-dock-width: var\(--bl-chat-collapsed-width, 0px\)/,
  );
  expect(css).toContain('transition: grid-template-columns 200ms ease-out');
});

// A flat shell's page (BloomUI's `AppShell(presentation: .flat)`) is the window's own colour, not the card Gemies' pane is: the shell says so
// (`data-plain`) and the stylesheet paints the page, its frame and the surface its views take in the theme's background.
it('draws a plain page in the window colour, and a card by default', () => {
  const original = window.matchMedia;
  window.matchMedia = () =>
    ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as MediaQueryList;
  const [open, setOpen] = $signal(false);
  const host = document.createElement('div');
  document.body.append(host);
  const dispose = mount(
    () => [
      m$navOpen(AiChatShell('Flat', { sidebar: 'Menu', plain: true } as never), [open, setOpen]),
      m$navOpen(AiChatShell('Card', { sidebar: 'Menu' } as never), [open, setOpen]),
    ],
    host,
  );
  try {
    const [flat, card] = [...host.querySelectorAll('.bl-chat-shell')];
    expect(flat?.hasAttribute('data-plain')).toBe(true);
    expect(card?.hasAttribute('data-plain')).toBe(false);
    expect(STYLESHEET).toContain(
      '.bl-chat-shell[data-plain]{--bl-chat-pane-fill: var(--background)}',
    );
    expect(STYLESHEET).toContain(
      '.bl-chat-shell[data-plain]>.bl-chat-pane{--bl-panel-body: var(--background);--bl-panel-fill: var(--background)}',
    );
  } finally {
    dispose();
    host.remove();
    window.matchMedia = original;
  }
});
