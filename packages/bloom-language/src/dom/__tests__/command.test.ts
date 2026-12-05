/** @jest-environment jsdom */
// `Command` on the DOM (`command.ts`): the palette's search, its listbox and its keys, read from the document. Chromium draws the
// real thing (the layer over the page, focus, the backdrop) in `crates/bloomc/scripts/command-palette-chrome.mjs`.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { Command, CommandGroup, CommandItem, type CommandRecord } from '../command';
import {
  m$disabled,
  m$filter,
  m$keywords,
  m$onPress,
  m$presented,
  m$query,
  m$subtitle,
} from '../modifiers';
import { $signal, root } from '../reactive';

const labels = () =>
  [...document.querySelectorAll<HTMLElement>('.bl-command-item:not([hidden])')].map(
    (item) => item.querySelector('.bl-command-label')?.textContent,
  );
const active = () => document.querySelector('[data-active] .bl-command-label')?.textContent;
const input = () => document.querySelector<HTMLInputElement>('.bl-command-input')!;
const key = (name: string) =>
  input().dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
  );
const type = (text: string) => {
  input().value = text;
  input().dispatchEvent(new Event('input', { bubbles: true }));
};

/** A palette presented now, and what its commands ran. */
function palette(options: { filter?: (item: CommandRecord, query: string) => boolean } = {}) {
  const ran: string[] = [];
  const closed = jest.fn();
  let setOpen!: (open: boolean) => void;
  let setText!: (text: string) => void;
  const typed: string[] = [];
  const dispose = root((stop) => {
    const [open, write] = $signal(true);
    setOpen = write;
    const [text, writeText] = $signal('');
    setText = writeText;
    const item = (label: string) => m$onPress(CommandItem(label), () => ran.push(label));
    let command = Command(
      CommandGroup(
        'Go to',
        item('Open settings'),
        m$keywords(m$subtitle(item('New gemie'), 'Create one'), 'add', 'new'),
      ),
      item('Sign out'),
      m$disabled(item('Locked'), true),
    );
    if (options.filter) command = m$filter(command, options.filter);
    command = m$query(command, [
      text,
      (value: string) => {
        typed.push(value);
        writeText(value);
      },
    ]);
    command = m$presented(command, [
      open,
      (value: boolean) => {
        closed(value);
        write(value);
      },
    ]);
    document.body.appendChild(command);
    return stop;
  });
  return {
    ran,
    closed,
    typed,
    dispose,
    close: () => setOpen(false),
    setText: (t: string) => setText(t),
  };
}

beforeEach(() => {
  document.body.replaceChildren();
});

describe('the palette', () => {
  it('is a modal dialog with a combobox over a listbox, and starts with everything shown', async () => {
    const p = palette();
    await Promise.resolve();
    const panel = document.querySelector('.bl-command')!;
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.getAttribute('aria-label')).toBe('Command palette');
    expect(input().getAttribute('role')).toBe('combobox');
    const list = document.querySelector('[role=listbox]')!;
    expect(input().getAttribute('aria-controls')).toBe(list.id);
    expect(labels()).toEqual(['Open settings', 'New gemie', 'Sign out', 'Locked']);
    expect(document.querySelectorAll('[role=group]')).toHaveLength(1);
    expect(document.querySelector('.bl-command-status')?.textContent).toBe('4 results');
    p.dispose();
  });

  it('makes the first command that can run active, and names it for the combobox', async () => {
    const p = palette();
    await Promise.resolve();
    expect(active()).toBe('Open settings');
    expect(input().getAttribute('aria-activedescendant')).toBe(
      document.querySelector('[data-active]')?.id,
    );
    expect(document.querySelector('[data-active]')?.getAttribute('aria-selected')).toBe('true');
    p.dispose();
  });
});

describe('the keys', () => {
  it('moves with the arrows, skips a disabled command and wraps', async () => {
    const p = palette();
    await Promise.resolve();
    key('ArrowDown');
    expect(active()).toBe('New gemie');
    key('ArrowDown');
    expect(active()).toBe('Sign out');
    key('ArrowDown');
    expect(active()).toBe('Open settings');
    key('ArrowUp');
    expect(active()).toBe('Sign out');
    key('End');
    expect(active()).toBe('Sign out');
    key('Home');
    expect(active()).toBe('Open settings');
    p.dispose();
  });

  it('runs the active command on Enter, after the palette has closed', async () => {
    const p = palette();
    await Promise.resolve();
    key('ArrowDown');
    key('Enter');
    expect(p.closed).toHaveBeenCalledWith(false);
    expect(p.ran).toEqual([]);
    await Promise.resolve();
    expect(p.ran).toEqual(['New gemie']);
    p.dispose();
  });

  it('runs nothing on Enter when nothing matches', async () => {
    const p = palette();
    await Promise.resolve();
    type('zzz');
    key('Enter');
    await Promise.resolve();
    expect(p.ran).toEqual([]);
    expect(p.closed).not.toHaveBeenCalled();
    p.dispose();
  });
});

describe('the search', () => {
  it('matches the label, the subtitle and the keywords, and hides a group left empty', async () => {
    const p = palette();
    await Promise.resolve();
    type('gemie');
    expect(labels()).toEqual(['New gemie']);
    type('create');
    expect(labels()).toEqual(['New gemie']);
    type('ADD');
    expect(labels()).toEqual(['New gemie']);
    expect(document.querySelector<HTMLElement>('.bl-command-group')!.hidden).toBe(false);
    type('sign');
    expect(labels()).toEqual(['Sign out']);
    expect(document.querySelector<HTMLElement>('.bl-command-group')!.hidden).toBe(true);
    expect(document.querySelector('.bl-command-status')?.textContent).toBe('1 result');
    type('');
    expect(labels()).toHaveLength(4);
    p.dispose();
  });

  it('says so when nothing matches, and keeps the active command a command that can run', async () => {
    const p = palette();
    await Promise.resolve();
    type('zzz');
    expect(document.querySelector<HTMLElement>('.bl-command-empty')!.hidden).toBe(false);
    expect(document.querySelector('.bl-command-status')?.textContent).toBe('No results found.');
    expect(document.querySelector('[data-active]')).toBeNull();
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
    type('lock');
    // The only match is disabled: it is shown and cannot be active.
    expect(labels()).toEqual(['Locked']);
    expect(document.querySelector('[data-active]')).toBeNull();
    p.dispose();
  });

  it("takes the app's filter in place of its own, with the kit's item shape", async () => {
    const seen: CommandRecord[] = [];
    const p = palette({
      filter: (item, query) => {
        seen.push(item);
        return item.group === 'Go to' && item.label.toLowerCase().startsWith(query.toLowerCase());
      },
    });
    await Promise.resolve();
    type('o');
    expect(labels()).toEqual(['Open settings']);
    const settings = seen.find((item) => item.label === 'Open settings')!;
    expect(settings).toMatchObject({
      label: 'Open settings',
      group: 'Go to',
      keywords: [],
      description: '',
    });
    const gemie = seen.find((item) => item.label === 'New gemie')!;
    expect(gemie).toMatchObject({ description: 'Create one', keywords: ['add', 'new'] });
    p.dispose();
  });

  it("writes the query to the app's binding, and shows what the app writes", async () => {
    const p = palette();
    await Promise.resolve();
    type('sign');
    expect(p.typed[p.typed.length - 1]).toBe('sign');
    p.setText('settings');
    await Promise.resolve();
    expect(input().value).toBe('settings');
    expect(labels()).toEqual(['Open settings']);
    p.dispose();
  });
});

describe('a command', () => {
  it('runs when it is pressed, closes the palette, and a disabled one does nothing', async () => {
    const p = palette();
    await Promise.resolve();
    const rows = [...document.querySelectorAll<HTMLElement>('.bl-command-item')];
    rows[3]!.click();
    await Promise.resolve();
    expect(p.ran).toEqual([]);
    expect(p.closed).not.toHaveBeenCalled();
    rows[2]!.click();
    await Promise.resolve();
    expect(p.closed).toHaveBeenCalledWith(false);
    expect(p.ran).toEqual(['Sign out']);
    p.dispose();
  });

  it('draws its subtitle, its shortcut hint and its icon only when it has them', async () => {
    const p = palette();
    await Promise.resolve();
    const gemie = [...document.querySelectorAll('.bl-command-item')].find((r) =>
      r.textContent?.includes('New gemie'),
    )!;
    expect(gemie.querySelector<HTMLElement>('.bl-command-subtitle')!.hidden).toBe(false);
    expect(gemie.querySelector<HTMLElement>('.bl-command-kbd')!.hidden).toBe(true);
    expect(gemie.querySelector<HTMLElement>('.bl-command-icon')!.hidden).toBe(true);
    p.dispose();
  });
});
