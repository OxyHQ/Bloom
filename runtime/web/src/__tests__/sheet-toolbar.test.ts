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
  m$presentationDetents,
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

test('a handle-only sheet gives its one close to the handle and returns it when hidden', async () => {
  const [indicator, setIndicator] = $signal<'handle-only' | 'visible' | 'hidden'>('handle-only');
  const sheet = present(() =>
    m$dragIndicator(
      BottomSheet(
        m$topToolbar(VStack(Text('Rows')), m$toolbar(TopToolbar(''), Button(Text('Sort')))),
      ),
      indicator,
    ),
  );
  try {
    await flush();
    const panel = sheet.panel();
    const handle = () => panel.querySelector<HTMLElement>('.bl-top-toolbar-grabber[role="button"]');
    expect(handle()?.getAttribute('aria-label')).toBe('Close');
    expect(handle()?.tabIndex).toBe(0);
    expect(panel.querySelector('.bl-top-toolbar-close')).toBeNull();
    expect(panel.textContent).toContain('Sort');
    setIndicator('visible');
    await flush();
    expect(panel.querySelectorAll('[aria-label="Close"]')).toHaveLength(1);
    expect(panel.querySelector('.bl-top-toolbar-grabber')?.hasAttribute('aria-label')).toBe(false);
    setIndicator('hidden');
    await flush();
    expect(handle()).toBeNull();
    expect(panel.querySelectorAll('.bl-top-toolbar-close')).toHaveLength(1);
    setIndicator('handle-only');
    await flush();
    expect(panel.querySelector('.bl-top-toolbar-close')).toBeNull();
    handle()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(sheet.open()).toBe(false);
  } finally {
    sheet.dispose();
  }
});

test('the handle on a sheet with no toolbar is an accessible dismissal action', async () => {
  const sheet = present(() => m$dragIndicator(BottomSheet(Text('Choose')), 'handle-only'));
  try {
    await flush();
    sheet.panel().querySelector<HTMLElement>('.bl-top-toolbar-grabber[role="button"]')!.click();
    expect(sheet.open()).toBe(false);
  } finally {
    sheet.dispose();
  }
});

test("a sheet that holds a screen: the grabber is the first member of that screen's top chrome stack, in its toolbar's box, one chrome with one edge", async () => {
  const sheet = present(() =>
    BottomSheet(
      m$topToolbar(VStack(Text('Rows')), m$toolbar(TopToolbar('Replies'), Button(Text('Sort')))),
    ),
  );
  try {
    await flush();
    const panel = sheet.panel();
    // The sheet's own bare toolbar holds nothing and is not drawn: the screen's toolbar speaks for the sheet.
    const bare = panel.firstElementChild as HTMLElement;
    expect(bare.classList.contains('bl-sheet-toolbar')).toBe(true);
    expect(bare.hidden).toBe(true);
    expect(bare.hasAttribute('data-grabber')).toBe(false);
    // The screen's toolbar: the grabber its first row, then its row (its title, its action and the sheet's close), one box.
    const toolbar = panel.querySelector<HTMLElement>(
      '.bl-sheet-content .bl-top-toolbar-screen > .bl-top-toolbar',
    )!;
    expect(toolbar.hasAttribute('data-sheet-header')).toBe(true);
    expect(toolbar.hasAttribute('data-grabber')).toBe(true);
    expect(toolbar.firstElementChild?.classList.contains('bl-top-toolbar-grabber')).toBe(true);
    expect(
      toolbar.firstElementChild?.nextElementSibling?.classList.contains('bl-top-toolbar-row'),
    ).toBe(true);
    expect(toolbar.querySelector('.bl-top-toolbar-title-name')?.textContent).toBe('Replies');
    expect(
      [...toolbar.querySelectorAll('.bl-top-toolbar-trailing > button')].map(
        (b) => b.getAttribute('aria-label') ?? b.textContent,
      ),
    ).toEqual(['Sort', 'Close']);
    expect(panel.querySelectorAll('.bl-top-toolbar-grabber')).toHaveLength(1);
    expect(panel.querySelector('.bl-sheet-grip')).toBeNull();
    // One chrome: the toolbar's edge and fill are its own box's layers (from its top, the grabber's, to its foot), so the fade starts at the chrome's foot and never
    // under the grabber; the room the toolbar reserves counts the grabber's strip, so the content starts under the whole.
    expect(STYLESHEET).toContain('inset:0 0 calc(-1 * var(--bl-reading-transition))');
    expect(STYLESHEET).toContain(
      '.bl-top-toolbar-screen:has(>.bl-top-toolbar[data-grabber]){--bl-stack-grabber: var(--bl-toolbar-grabber, 16px)}',
    );
    // Only the intrinsic sheet measures its un-stretched content during a step change.
    expect(STYLESHEET).toContain(
      '.bl-sheet-root:not([data-edge],.bl-sheet-fill,.bl-sheet-full,.bl-sheet-detents,.bl-sheet-own-scroll)>.bl-dialog>.bl-dialog-body>.bl-dialog-content{flex-grow:0}',
    );
    // A screen's content pads itself in a sheet: nothing of the sheet's between the panel's top and the screen's toolbar.
    expect(STYLESHEET).toContain(
      '.bl-sheet-root:has(.bl-sheet-content :is(.bl-top-toolbar-screen,.bl-bottom-toolbar-screen)) .bl-dialog-body>.bl-dialog-content{flex:1 0 auto;padding:0}',
    );
  } finally {
    sheet.dispose();
  }
});

test('a filling sheet gives a soft inset composer and its welcome one continuous, bounded surface', () => {
  expect(STYLESHEET).toContain(
    '.bl-sheet-fill .bl-sheet-content>.bl-underlaid::before{content:none}',
  );
  expect(STYLESHEET).toContain(
    '.bl-sheet-fill.bl-sheet-own-scroll .bl-sheet-content>.bl-underlaid>.bl-underlay{position:static;align-self:stretch;height:auto;margin:0}',
  );
  expect(STYLESHEET).toContain(
    '.bl-sheet-fill .bl-bottom-toolbar-screen[data-bottom-toolbar-placement=inset][data-bottom-toolbar-scroll-edge=soft]>.bl-screen-bottom-toolbar{background-color:transparent}',
  );
});

test('a deck in a bounded sheet keeps its own scroll timeline above a measured bottom toolbar', () => {
  expect(STYLESHEET).toContain(
    '.bl-sheet-fill.bl-sheet-own-scroll .bl-scroll.bl-suggestion-deck{min-height:0;overflow-y:auto;--deck-header: var(--bl-reading-top, 0px)}',
  );
  expect(STYLESHEET).toContain(
    '.bl-sheet-own-scroll .bl-bottom-toolbar-screen[data-bottom-toolbar-placement=inset] .bl-suggestion-deck{--deck-foot: 0px}',
  );
  expect(STYLESHEET).toContain(
    '.bl-sheet-root:not(.bl-sheet-own-scroll) .bl-suggestion-deck{container-type:normal;scroll-timeline:none;overflow-x:clip}',
  );
  expect(STYLESHEET).not.toContain('.bl-sheet-root .bl-suggestion-deck{container-type:normal;');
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

test('a hidden drag indicator and a full-screen sheet draw no grabber, and a screen that comes in later is the row under it', async () => {
  // No grabber in the panel at all and no toolbar holding one: a toolbar that holds the grabber is drawn though it is empty, which outranked
  // `[hidden]` and drew the strip over Mention's full-screen stories viewer. The hidden rule comes after that one, so it wins the tie.
  const noGrabber = (panel: HTMLElement) => {
    const bare = panel.querySelector<HTMLElement>(':scope > .bl-sheet-toolbar')!;
    expect(bare.hidden).toBe(true);
    expect(bare.hasAttribute('data-grabber')).toBe(false);
    expect(panel.querySelector('.bl-top-toolbar-grabber')).toBeNull();
    expect(panel.querySelector('[data-grabber]')).toBeNull();
  };
  const hiddenRule = STYLESHEET.indexOf('.bl-dialog>.bl-sheet-toolbar[hidden]{display:none}');
  expect(hiddenRule).toBeGreaterThan(
    STYLESHEET.indexOf('.bl-top-toolbar[data-grabber][data-empty]{display:flex}'),
  );
  const hidden = present(() => m$dragIndicator(BottomSheet(Text('Story')), 'hidden'));
  try {
    await flush();
    noGrabber(hidden.panel());
  } finally {
    hidden.dispose();
  }
  const full = present(() => m$sizing(BottomSheet(Text('Stories')), 'full-screen'));
  try {
    await flush();
    noGrabber(full.panel());
  } finally {
    full.dispose();
  }
  // A full-screen sheet that holds a screen (the story viewer's own toolbar): that toolbar gets no grabber either.
  const fullScreen = present(() =>
    m$sizing(BottomSheet(m$topToolbar(VStack(Text('Story')), TopToolbar('Nate'))), 'full-screen'),
  );
  try {
    await flush();
    noGrabber(fullScreen.panel());
  } finally {
    fullScreen.dispose();
  }
  // A sheet with detents still draws it.
  const detented = present(() =>
    m$presentationDetents(BottomSheet(Text('Share')), ['medium', 'large']),
  );
  try {
    await flush();
    const panel = detented.panel();
    const bare = panel.querySelector<HTMLElement>(':scope > .bl-sheet-toolbar')!;
    expect(bare.hidden).toBe(false);
    expect(bare.hasAttribute('data-grabber')).toBe(true);
    expect(bare.firstElementChild?.classList.contains('bl-top-toolbar-grabber')).toBe(true);
  } finally {
    detented.dispose();
  }
  const holder = VStack(Text('Loading'));
  const later = present(() => BottomSheet(holder));
  try {
    await flush();
    const panel = later.panel();
    expect(panel.querySelector('.bl-sheet-toolbar > .bl-top-toolbar-grabber')).not.toBeNull();
    holder.replaceChildren(m$topToolbar(VStack(Text('Rows')), TopToolbar('Share')));
    await flush();
    // The screen that came in speaks for the sheet: the grabber moves into its toolbar, and the bare one is no longer drawn.
    expect(
      panel.querySelector(
        '.bl-top-toolbar-screen > .bl-top-toolbar[data-sheet-header][data-grabber] > .bl-top-toolbar-grabber',
      ),
    ).not.toBeNull();
    expect(panel.querySelector<HTMLElement>(':scope > .bl-sheet-toolbar')!.hidden).toBe(true);
    expect(panel.querySelectorAll('.bl-top-toolbar-grabber')).toHaveLength(1);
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

test("the grabber's strip is the sheet toolbar's own row with no edge over it, and nothing pads between it and the screen's toolbar", () => {
  expect(dialogCss).toContain(
    '.bl-top-toolbar[data-grabber] {\n  display: flex;\n  flex-direction: column;',
  );
  // The screen's toolbar under it is the sheet's handle; the content scrolls under that row only, its edge from the row's own top.
  expect(dialogCss).toMatch(
    /\.bl-top-toolbar\[data-sheet-header\] \{\s+pointer-events: auto;\s+touch-action: none;/,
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
