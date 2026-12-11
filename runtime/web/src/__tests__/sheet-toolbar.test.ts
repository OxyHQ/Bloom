/** @jest-environment jsdom */
// One header for screens, sheets and dialogs (toolbar contract §5): a sheet's and a dialog's header is Bloom's TopToolbar, and the sheet's grabber is
// that toolbar's top, never a block of its own. jsdom lays nothing out, so the geometry is held by the rules that make it (the strip is the toolbar's
// first row, the room the toolbar reserves counts it) and measured on the Pixel (`docs/toolbar-contract.md` §5).
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  $r,
  $signal,
  BottomSheet,
  Button,
  Dialog,
  m$dragIndicator,
  m$presented,
  m$sizing,
  m$toolbar,
  m$topToolbar,
  mount,
  Text,
  TopToolbar,
  VStack,
} from '../index';
import { m$sheet } from '../sheet';
import { STYLESHEET } from '../styles.generated';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const dialogCss = readFileSync(join(__dirname, '../dialog.css'), 'utf8');

function present(content: () => Node) {
  const [open, setOpen] = $signal(true);
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () =>
      m$sheet(
        Button(Text('Open')),
        open,
        content as never,
        $r(() => ({ onDismiss: () => setOpen(false) })),
      ),
    app,
  );
  const panel = () => document.querySelector<HTMLElement>('.bl-bottom-sheet-root > .bl-dialog')!;
  return { open, panel, dispose: () => (dispose(), app.remove()) };
}

test("a sheet that holds a screen draws its grabber as the top of the screen's toolbar, right above the title, and no block of its own", async () => {
  const sheet = present(() =>
    BottomSheet(
      m$topToolbar(VStack(Text('Rows')), m$toolbar(TopToolbar('Replies'), Button(Text('Sort')))),
    ),
  );
  try {
    await flush();
    const panel = sheet.panel();
    const toolbar = panel.querySelector<HTMLElement>(
      '.bl-sheet-content .bl-top-toolbar-screen > .bl-top-toolbar',
    )!;
    // The grabber is the toolbar's first child, the row (the title, the actions, the sheet's close) right after it: one header.
    expect(toolbar.firstElementChild?.classList.contains('bl-top-toolbar-grabber')).toBe(true);
    expect(
      toolbar.firstElementChild?.nextElementSibling?.classList.contains('bl-top-toolbar-row'),
    ).toBe(true);
    expect(toolbar.hasAttribute('data-grabber')).toBe(true);
    expect(toolbar.querySelector('.bl-top-toolbar-title-name')?.textContent).toBe('Replies');
    expect(
      [...toolbar.querySelectorAll('.bl-top-toolbar-trailing > button')].map(
        (b) => b.getAttribute('aria-label') ?? b.textContent,
      ),
    ).toEqual(['Sort', 'Close']);
    // One grabber in the sheet, and the sheet's own bare toolbar steps aside.
    expect(panel.querySelectorAll('.bl-top-toolbar-grabber')).toHaveLength(1);
    expect(panel.querySelector<HTMLElement>(':scope > .bl-sheet-toolbar')!.hidden).toBe(true);
    expect(panel.querySelector('.bl-sheet-grip')).toBeNull();
  } finally {
    sheet.dispose();
  }
});

test('a sheet with no toolbar of its own shows just the grabber, in its bare TopToolbar: no title, no close, no row', async () => {
  const sheet = present(() => BottomSheet(Text('Copy link')));
  try {
    await flush();
    const panel = sheet.panel();
    const bare = panel.firstElementChild as HTMLElement;
    expect(bare.classList.contains('bl-top-toolbar')).toBe(true);
    expect(bare.classList.contains('bl-sheet-toolbar')).toBe(true);
    expect(bare.hidden).toBe(false);
    expect(bare.firstElementChild?.classList.contains('bl-top-toolbar-grabber')).toBe(true);
    expect(bare.hasAttribute('data-bare')).toBe(true);
    // Nothing scrolls under it: no edge over the panel's top (a dark band over the grabber on the Pixel).
    expect(bare.dataset.scrollEdge).toBe('none');
    expect(bare.querySelector('button')).toBeNull();
    // Its row takes no room: the bare toolbar is the grabber's strip alone. Empty as it is, it is drawn: a toolbar with nothing in it is not
    // (`nodes.css`), one that holds the grabber is (the bare sheet's grabber was hidden with it on the Pixel).
    await flush();
    expect(bare.hasAttribute('data-empty')).toBe(true);
    expect(STYLESHEET).toContain('.bl-top-toolbar[data-grabber][data-empty]{display:flex}');
    expect(STYLESHEET).toContain(
      '.bl-top-toolbar:is([data-bare],[data-grabber][data-empty])>.bl-top-toolbar-row{display:none}',
    );
  } finally {
    sheet.dispose();
  }
});

test('a hidden drag indicator and a full-screen sheet draw no grabber, and a screen that comes in later takes it from the bare toolbar', async () => {
  const hidden = present(() => m$dragIndicator(BottomSheet(Text('Story')), 'hidden'));
  try {
    await flush();
    const panel = hidden.panel();
    expect(panel.querySelector('.bl-top-toolbar-grabber')).toBeNull();
    expect(panel.querySelector<HTMLElement>(':scope > .bl-sheet-toolbar')!.hidden).toBe(true);
  } finally {
    hidden.dispose();
  }
  const full = present(() => m$sizing(BottomSheet(Text('Camera')), 'full-screen'));
  try {
    await flush();
    expect(full.panel().querySelector('.bl-top-toolbar-grabber')).toBeNull();
  } finally {
    full.dispose();
  }
  const holder = VStack(Text('Loading'));
  const later = present(() => BottomSheet(holder));
  try {
    await flush();
    const panel = later.panel();
    expect(panel.querySelector('.bl-sheet-toolbar > .bl-top-toolbar-grabber')).not.toBeNull();
    holder.replaceChildren(m$topToolbar(VStack(Text('Rows')), TopToolbar('Share')));
    await flush();
    expect(
      panel.querySelector('.bl-top-toolbar-screen > .bl-top-toolbar > .bl-top-toolbar-grabber'),
    ).not.toBeNull();
    expect(panel.querySelector<HTMLElement>(':scope > .bl-sheet-toolbar')!.hidden).toBe(true);
  } finally {
    later.dispose();
  }
});

test('a drag on the header (the grabber or the title, not its controls) drags the sheet, however far the body has scrolled', async () => {
  const sheet = present(() =>
    BottomSheet(m$topToolbar(VStack(Text('Rows')), TopToolbar('Replies'))),
  );
  try {
    await flush();
    const panel = sheet.panel();
    const body = panel.querySelector<HTMLElement>('.bl-dialog-body')!;
    Object.defineProperty(body, 'scrollTop', { value: 200, configurable: true });
    const touch = (target: Element, type: string, y: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { touches: type === 'touchend' ? [] : [{ clientX: 0, clientY: y }] });
      return target.dispatchEvent(event);
    };
    const title = panel.querySelector('.bl-top-toolbar-title-name')!;
    touch(title, 'touchstart', 0);
    expect(touch(title, 'touchmove', 80)).toBe(false);
    expect(panel.style.translate).toBe('0 80px');
    touch(title, 'touchcancel', 80);
    const close = panel.querySelector('.bl-top-toolbar-close')!;
    touch(close, 'touchstart', 0);
    expect(touch(close, 'touchmove', 80)).toBe(true);
  } finally {
    sheet.dispose();
  }
});

test("the grabber's strip is the toolbar's first row: the room the toolbar reserves counts it, and nothing pads between it and the title", () => {
  expect(dialogCss).toContain(
    '.bl-top-toolbar[data-grabber] {\n  display: flex;\n  flex-direction: column;',
  );
  expect(dialogCss).toMatch(
    /\.bl-top-toolbar-screen:has\(> \.bl-top-toolbar\[data-grabber\]\) \{\s+--bl-top-toolbar-inset: calc\(\s+var\(--bl-toolbar-grabber\) \+\s+var\(--bl-top-toolbar-row\)/,
  );
  // The strip is the grabber's own box (its pill drawn inside), not a margin, a gap or a padding of the toolbar's.
  const toolbarRules = dialogCss.match(/\.bl-top-toolbar\[data-grabber\] \{[^}]*\}/)![0];
  expect(toolbarRules).not.toMatch(/padding|margin|gap|position|z-index/);
  const grabberRules = dialogCss.match(/\.bl-top-toolbar-grabber \{[^}]*\}/)![0];
  expect(grabberRules).toContain('height: var(--bl-toolbar-grabber);');
  expect(grabberRules).not.toMatch(/margin|position|z-index/);
});

test("a dialog's header is the same TopToolbar, ending with the dialog's close; the old `{ title, largeTitle }` is that toolbar too", async () => {
  const [open, setOpen] = $signal(false);
  const dialog = m$presented(
    m$topToolbar(Dialog(Text('Your settings')), { title: 'Settings', largeTitle: false } as never),
    [open, setOpen] as const,
  );
  document.body.append(dialog);
  try {
    setOpen(true);
    await flush();
    const panel = document.querySelector<HTMLElement>('.bl-dialog')!;
    const toolbar = panel.querySelector<HTMLElement>(
      '.bl-dialog-content > .bl-top-toolbar-screen > .bl-top-toolbar',
    )!;
    expect(toolbar.querySelector('.bl-top-toolbar-title-name')?.textContent).toBe('Settings');
    expect(toolbar.querySelector('.bl-top-toolbar-close')).not.toBeNull();
    expect(panel.querySelector('.bl-top-toolbar-viewport')?.textContent).toBe('Your settings');
    toolbar.querySelector<HTMLButtonElement>('.bl-top-toolbar-close')!.click();
    expect(open()).toBe(false);
  } finally {
    dialog.remove();
  }
});

test('no runtime draws a header of its own for a sheet or a dialog: no grip block, no dialog bar', () => {
  const src = join(__dirname, '..');
  for (const file of readdirSync(src).filter(
    (f) => /\.(ts|css)$/.test(f) && !f.includes('generated'),
  )) {
    const text = readFileSync(join(src, file), 'utf8');
    expect([file, /bl-sheet-grip|bl-dialog-bar|bl-dialog-title-block/.test(text)]).toEqual([
      file,
      false,
    ]);
  }
});
