/** @jest-environment jsdom */

// The compact window's REVEAL drawer, the one both Mention (BloomUI's `AppShell(drawer: .reveal)`) and Gemies (`AiChatShell` itself) draw: the sidebar waits under the page, the
// page slides aside by the sidebar's width as a card (200 ms, ease-out), and what is left of it is the scrim that closes it. ONE implementation: `AiChatShell` (`chat-shell.ts`) and the
// `.bl-chat-*` rules of `nodes.css`; the shell of an app is a configuration of it (the slots below), never a second drawer.
//
// jsdom cannot measure, so this asserts what the page is built with (the structure, the state it takes, the focus, the keys) and the rules of the stylesheet that decide where the page is,
// rule by rule, in the source and in the generated tables the compiler ships. `ui/checks/shell-deck.mjs` checks the geometry in a browser (CI).
//
// Semantics, as they are drawn:
// - open / close: the app's `navOpen` binding is the state (`data-open`); the menu button flips it, the scrim, Escape and a destination close it.
// - gesture: the web has none of its own (a press on the scrim closes it); Android's `AiChatShell.kt` adds the edge swipe and predictive back for the same state.
// - scrim: `.bl-chat-shield`, over what is left of the page (from the sidebar's width and the gap), `aria-hidden`; a press closes.
// - focus: it goes into the sidebar (`<nav tabindex=-1>`) when it opens, is held there (Tab wraps), and goes back to what had it when it closes.
// - the page is `inert` while the drawer is open under 768 (and the sidebar is `inert` while it is shut): nothing under the scrim takes a key or a press.
// - scroll: the shell is a clipped box (`overflow: clip`) and the page under the scrim is inert, so nothing scrolls while it is open; in the document (Gemies) the page's own scroll is
//   locked while the page says the drawer is open (`html.bl-drawer-open`, set by the shell: `overflow: hidden`).
// - reduced motion: no transition on the shell or the page.
// - safe area: the page keeps `--bl-top-inset: var(--bl-safe-top)` while the drawer is open, so its title does not jump while it slides (`design-tokens/top-edge-inset.ts`).
import { $signal, AiChatShell, m$navOpen, mount } from '../index';

const read = (...parts: string[]) =>
  require('node:fs').readFileSync(require('node:path').join(__dirname, ...parts), 'utf8') as string;
const sheet = read('..', 'nodes.css');
const generated = read('..', 'styles.generated.ts');
const chatShell = read('..', 'chat-shell.ts');
const shellSource = read('..', '..', '..', '..', 'ui', 'Sources', 'AppShell', 'AppShell.bloom');

interface Rule {
  readonly media: string;
  readonly selector: string;
  readonly body: string;
}

/** Every rule of `nodes.css` (an `@media` block is its rules' `media`), by a brace walk: the stylesheet nests nothing but `@media` and `@supports`. */
function rules(css: string): Rule[] {
  const out: Rule[] = [];
  const stack: string[] = [];
  let buffer = '';
  let comment = false;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i]!;
    if (comment) {
      if (ch === '*' && css[i + 1] === '/') {
        comment = false;
        i++;
      }
      continue;
    }
    if (ch === '/' && css[i + 1] === '*') {
      comment = true;
      i++;
      continue;
    }
    if (ch === '{') {
      stack.push(buffer.trim().replace(/\s+/g, ' '));
      buffer = '';
    } else if (ch === '}') {
      const body = buffer.trim().replace(/\s+/g, ' ');
      if (body) {
        out.push({
          media: stack
            .slice(0, -1)
            .filter((s) => s.startsWith('@'))
            .join(' '),
          selector: stack[stack.length - 1]!,
          body,
        });
      }
      stack.pop();
      buffer = '';
    } else if (ch === ';' && stack.length === 0) {
      buffer = '';
    } else {
      buffer += ch;
    }
  }
  return out;
}

const all = rules(sheet);
/** The declarations of the rules written `selector` (exactly) in the `media` block ('' for none). */
const declared = (selector: string, media = '') => {
  const found = all.filter((r) => r.selector === selector && r.media === media);
  expect(found.length).toBeGreaterThan(0);
  return found.map((r) => r.body).join(' ');
};

/** What `AppShell` hands `AiChatShell` in a compact window (Mention's numbers: `Shell.bloom`'s `compactGutter` and the main panel's width; the drawer itself takes none). */
const slots = (calls: string[], drawerOnly = false) => ({
  drawerOnly,
  get sidebar() {
    calls.push('sidebar');
    return Object.assign(document.createElement('button'), { textContent: 'Docked sidebar' });
  },
  get mobileSidebar() {
    calls.push('mobileSidebar');
    const drawer = document.createElement('div');
    drawer.innerHTML = '<button id="first">Home</button><button id="last">Settings</button>';
    return drawer;
  },
  get rail() {
    calls.push('rail');
    return Object.assign(document.createElement('button'), { textContent: 'Rail' });
  },
  railWidth: 64,
  pageMaxWidth: 628,
  paneGap: 8,
  // A framed shell's page (Mention's): the card. A flat one passes `true` (accounts').
  plain: false,
});

/** A window `width` wide: `matchMedia` answers each `(min-width: N)` for it and tells its listeners when the window is resized. */
function window$(width: number) {
  const original = window.matchMedia;
  const listeners = new Set<() => void>();
  const state = { width };
  window.matchMedia = ((query: string) => {
    const min = /min-width:\s*([\d.]+)px/.exec(query);
    return {
      get matches() {
        return min ? state.width >= Number(min[1]) : false;
      },
      media: query,
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
  return {
    resize(next: number) {
      state.width = next;
      for (const listener of [...listeners]) listener();
    },
    restore: () => {
      window.matchMedia = original;
    },
  };
}

const tick = () => Promise.resolve();

describe('the reveal drawer in a compact window (the structure AppShell and Gemies both build)', () => {
  let win: ReturnType<typeof window$>;
  let dispose: (() => void) | undefined;
  beforeEach(() => {
    win = window$(390);
  });
  afterEach(() => {
    dispose?.();
    dispose = undefined;
    win.restore();
    document.body.replaceChildren();
  });

  function build(calls: string[] = [], drawerOnly = false) {
    const [open, setOpen] = $signal(false);
    const menu = document.createElement('button');
    menu.id = 'menu';
    document.body.append(menu);
    const host = document.createElement('div');
    document.body.append(host);
    dispose = mount(
      () => m$navOpen(AiChatShell('Page', slots(calls, drawerOnly)), [open, setOpen]),
      host,
    );
    const shell = host.querySelector('.bl-chat-shell') as HTMLElement;
    return { shell, open, setOpen, menu, calls };
  }

  it('is a nav, the page and the scrim in one grid, with the page the app gave, and no docked sidebar', () => {
    const { shell, calls } = build();
    expect([...shell.children].map((c) => `${c.tagName.toLowerCase()}.${c.className}`)).toEqual([
      'nav.bl-chat-nav',
      'div.bl-chat-pane bl-card-pinned bl-surface',
      'div.bl-chat-shield',
    ]);
    const nav = shell.querySelector('nav') as HTMLElement;
    const pane = shell.querySelector('.bl-chat-pane') as HTMLElement;
    expect(pane.textContent).toBe('Page');
    expect(shell.dataset.open).toBe('false');
    // no docked sidebar below 768: none of the sidebars is built while the drawer is shut, and the shut nav is out of reach
    expect(calls).toEqual([]);
    expect(nav.childElementCount).toBe(0);
    expect(nav.inert).toBe(true);
    expect(pane.inert).toBe(false);
    expect(shell.querySelector('.bl-chat-shield')?.getAttribute('aria-hidden')).toBe('true');
  });

  it("takes the app's configuration as variables of the shell (the numbers are the app's, the rules are the shell's)", () => {
    const { shell } = build();
    const style = (name: string) => shell.style.getPropertyValue(name);
    expect(style('--bl-chat-pane-gap')).toBe('8px');
    expect(style('--bl-chat-page-max')).toBe('628px');
    expect(style('--bl-chat-dock-width')).toBe('64px');
    // the compact drawer takes no number of the app's: nothing of it is a variable of the shell, nothing is flat
    for (const name of ['--bl-chat-reveal-gap', '--bl-chat-nav-inset', '--bl-chat-nav-inset-block'])
      expect(style(name)).toBe('');
    expect(shell.dataset.revealFlat).toBeUndefined();
  });

  it("opens with the app's binding: the drawer's sidebar is built, the page is inert and the focus goes into the sidebar", async () => {
    const { shell, setOpen, menu, calls } = build();
    menu.focus();
    setOpen(true);
    await tick();
    const nav = shell.querySelector('nav') as HTMLElement;
    const pane = shell.querySelector('.bl-chat-pane') as HTMLElement;
    expect(shell.dataset.open).toBe('true');
    // the page says the drawer is open (the document's scroll is locked under it), and stops saying it when it shuts
    expect(document.documentElement.classList.contains('bl-drawer-open')).toBe(true);
    expect(calls).toEqual(['mobileSidebar']);
    expect(nav.querySelector('#first')).not.toBeNull();
    expect(nav.inert).toBe(false);
    expect(pane.inert).toBe(true);
    expect(document.activeElement).toBe(nav);
  });

  it('closes with Escape (focus back where it was) and with a press on the scrim, and keeps the sidebar built while it is shut', async () => {
    const { shell, open, setOpen, menu } = build();
    const nav = shell.querySelector('nav') as HTMLElement;
    menu.focus();
    setOpen(true);
    await tick();
    nav.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await tick();
    expect(open()).toBe(false);
    expect(shell.dataset.open).toBe('false');
    expect(document.documentElement.classList.contains('bl-drawer-open')).toBe(false);
    expect(nav.inert).toBe(true);
    expect((shell.querySelector('.bl-chat-pane') as HTMLElement).inert).toBe(false);
    expect(document.activeElement).toBe(menu);
    // the sidebar stays built (its state, its scroll) for the next time
    expect(nav.querySelector('#first')).not.toBeNull();
    setOpen(true);
    await tick();
    (shell.querySelector('.bl-chat-shield') as HTMLElement).click();
    await tick();
    expect(open()).toBe(false);
  });

  it('holds the focus in the sidebar while it is open (Tab wraps at both ends)', async () => {
    const { shell, setOpen } = build();
    setOpen(true);
    await tick();
    const nav = shell.querySelector('nav') as HTMLElement;
    const first = nav.querySelector('#first') as HTMLElement;
    const last = nav.querySelector('#last') as HTMLElement;
    last.focus();
    const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    last.dispatchEvent(forward);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    const back = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    first.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it('reveals the drawer even above 768 when a short landscape window has no room for a rail', async () => {
    win.resize(844);
    const { shell, setOpen, open, calls, menu } = build([], true);
    menu.focus();
    expect(shell.hasAttribute('data-sidebar-docked')).toBe(false);
    expect(calls).toEqual([]);
    setOpen(true);
    await tick();
    const nav = shell.querySelector('nav') as HTMLElement;
    const pane = shell.querySelector('.bl-chat-pane') as HTMLElement;
    expect(calls).toEqual(['mobileSidebar']);
    expect(nav.querySelector('#first')).not.toBeNull();
    expect(document.activeElement).toBe(nav);
    expect(pane.inert).toBe(true);
    expect(document.documentElement.classList.contains('bl-drawer-open')).toBe(true);
    nav.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
    expect(open()).toBe(false);
    expect(pane.inert).toBe(false);
    expect(document.activeElement).toBe(menu);
    expect(document.documentElement.classList.contains('bl-drawer-open')).toBe(false);
  });

  it('is the docked rail from 768 (no drawer: the page is never inert, the sidebar is not shut) and the drawer again when it narrows', async () => {
    const calls: string[] = [];
    const { shell, setOpen } = build(calls);
    const nav = shell.querySelector('nav') as HTMLElement;
    const pane = shell.querySelector('.bl-chat-pane') as HTMLElement;
    win.resize(900);
    await tick();
    expect(calls).toEqual(['rail']);
    expect(shell.hasAttribute('data-sidebar-docked')).toBe(true);
    expect(nav.textContent).toBe('Rail');
    expect(nav.inert).toBe(false);
    setOpen(true);
    await tick();
    expect(shell.dataset.open).toBe('false');
    expect(document.documentElement.classList.contains('bl-drawer-open')).toBe(false);
    expect(pane.inert).toBe(false);
    setOpen(false);
    await tick();
    win.resize(390);
    await tick();
    expect(nav.childElementCount).toBe(0);
    expect(nav.inert).toBe(true);
  });
});

describe('the rules that draw the reveal (nodes.css, and the tables the compiler ships)', () => {
  it("slides the page by the sidebar's width, the other way in right-to-left, and uncovers the sidebar under it", () => {
    expect(declared('.bl-chat-shell[data-open="true"] > .bl-chat-pane')).toContain(
      'transform: translateX(var(--bl-chat-nav-width))',
    );
    expect(declared('.bl-chat-shell:dir(rtl)[data-open="true"] > .bl-chat-pane')).toContain(
      'transform: translateX(calc(-1 * var(--bl-chat-nav-width)))',
    );
    // nav and page share the one cell: the sidebar waits under the page
    expect(declared('.bl-chat-nav')).toMatch(/grid-area: 1 \/ 1;/);
    expect(declared('.bl-chat-pane')).toMatch(/grid-area: 1 \/ 1;/);
    expect(declared('.bl-chat-nav')).toContain('visibility: hidden;');
    expect(declared('.bl-chat-shell[data-open="true"] > .bl-chat-nav')).toContain(
      'visibility: visible;',
    );
    // shut, the sidebar stays in sight for the 200 ms the page slides back over it, then goes
    expect(declared('.bl-chat-nav')).toContain('transition: visibility 0s linear 200ms;');
    expect(declared('.bl-chat-pane')).toMatch(/transition: transform 200ms ease-out,/);
    // the scrim is what is left of the page
    expect(declared('.bl-chat-shield')).toContain('display: none;');
    const shield = declared('.bl-chat-shell[data-open="true"] > .bl-chat-shield');
    expect(shield).toContain('display: block;');
    expect(shield).toContain('inset-inline-start: var(--bl-chat-nav-width);');
  });

  it('keeps the page and its chrome over the sidebar in every host, shut, open and while it slides: their order decides, never a z-index', () => {
    // The page is one layer: its sticky toolbar, its bars and its buttons are ordered inside it, never against the sidebar or the scrim.
    expect(declared('.bl-chat-pane')).toContain('isolation: isolate;');
    // No rule, in any host (the document, a bounded window) and at any width, raises the sidebar or the page: the sidebar comes first, so the page is
    // over it as it slides (the document's sidebar at z-index 3 drew its Home pill and its New Post over the page mid-slide, on Mention and Gemies).
    const subject = (selector: string, name: string) =>
      selector.split(',').some((part) => part.trim().endsWith(name));
    const raised = all.filter(
      (r) =>
        (subject(r.selector, '.bl-chat-nav') || subject(r.selector, '.bl-chat-pane')) &&
        /(^|[;\s])z-index:/.test(r.body),
    );
    expect(raised.map((r) => `${r.media} ${r.selector}`)).toEqual([]);
    // the same in the stylesheet the compiler ships
    const shipped = [...generated.matchAll(/([^{}]*\.bl-chat-(?:nav|pane))\{([^}]*)\}/g)].filter(
      ([, , body]) => /(^|;)z-index:/.test(body!),
    );
    expect(shipped.map(([, selector]) => selector)).toEqual([]);
    // and the order that decides: the sidebar, the page over it, the scrim over the page
    expect(chatShell).toContain('shell.append(navigation, pane, shield);');
  });

  it('is a clipped box, so nothing scrolls under the scrim', () => {
    const shell = declared('.bl-chat-shell');
    expect(shell).toContain('display: grid;');
    expect(shell).toContain('overflow: clip;');
    expect(shell).toContain('isolation: isolate;');
    // the document (Gemies) locks the page's own scroll while a narrow window's drawer is open
    expect(sheet.replace(/\s+/g, ' ').replace(/\( /g, '(').replace(/ \)/g, ')')).toMatch(
      /html:not\([^)]*\)\.bl-drawer-open \{\s*overflow: hidden;/,
    );
  });

  it('draws no docked sidebar in a compact window: the two columns exist only from 768', () => {
    const columns = all.filter((r) =>
      r.body.includes('grid-template-columns: var(--bl-chat-dock-width'),
    );
    expect(columns).toHaveLength(1);
    expect(columns[0]!.selector).toBe('.bl-chat-shell[data-sidebar-docked]');
    expect(declared('.bl-chat-shell[data-sidebar-docked] > .bl-chat-pane')).toContain(
      'transform: none !important;',
    );
    // the drawer's column is the sidebar's own width in every app (no inset, no gap of the app's)
    expect(declared('.bl-chat-shell')).toContain('--bl-chat-nav-width: min(272px, 86%);');
    expect(sheet).not.toMatch(/data-reveal-flat|bl-chat-nav-inset|bl-chat-reveal-gap/);
  });

  it("is the card while it slides, in every app: the theme's gap above and below, the theme's radius, and no rule an app can turn flat", () => {
    const open = declared('.bl-chat-shell[data-open="true"] > .bl-chat-pane');
    expect(open).toContain('border-radius: var(--bl-chat-pane-radius);');
    expect(open).toContain('margin-block: var(--bl-chat-reveal-inset);');
    expect(declared('.bl-chat-shell')).toContain('--bl-chat-reveal-inset: var(--bl-panel-gap);');
  });

  it('has no motion with reduced motion', () => {
    expect(
      declared('.bl-chat-shell, .bl-chat-pane', '@media (prefers-reduced-motion: reduce)'),
    ).toContain('transition: none;');
  });

  it("keeps the page's top inset while the drawer is open (the title does not jump), and the card's gap from 768", () => {
    const { topInsetRules } =
      require('../../design-tokens/top-edge-inset') as typeof import('../../design-tokens/top-edge-inset');
    const text = topInsetRules();
    expect(text).toContain('.bl-chat-pane{--bl-top-inset:var(--bl-safe-top)}');
    // no rule of the inset names `data-open`: the same inset shut and open
    expect(text).not.toContain('data-open');
    expect(text).toContain(
      '.bl-chat-shell[data-sidebar-docked]>.bl-chat-pane{--bl-top-inset:max(0px, calc(var(--bl-safe-top) - 100 * var(--bl-chat-pane-gap)))}',
    );
  });
});

describe("the pane's frame is the shell's state in every host (the document and a bounded window)", () => {
  it("has the frame's gap and radius at 0 for a narrow window with the drawer shut, the card's while it is open, and the card's from 768", () => {
    // the frame reads the state's two typed lengths
    const shut = declared('.bl-chat-shell > .bl-chat-pane');
    expect(shut).toMatch(/--bl-chat-frame-gap: 0px;\s*--bl-chat-frame-radius: 0px;/);
    expect(shut).toContain('--bl-panel-gap: var(--bl-chat-frame-gap);');
    expect(shut).toContain('--bl-card-radius: var(--bl-chat-frame-radius);');
    const open = declared('.bl-chat-shell[data-open="true"] > .bl-chat-pane');
    expect(open).toContain('--bl-chat-frame-gap: var(--bl-chat-reveal-inset);');
    expect(open).toContain('--bl-chat-frame-radius: var(--bl-chat-pane-radius);');
    expect(declared('.bl-chat-shell[data-sidebar-docked] > .bl-chat-pane')).toMatch(
      /--bl-chat-frame-gap: var\(--bl-chat-pane-gap\);\s*--bl-chat-frame-radius: var\(--bl-chat-pane-radius\);/,
    );
  });

  it("eases the frame's gap and curve with the slide, so the toolbar held at the gap arrives with the card instead of jumping 12", () => {
    // typed lengths, so the browser interpolates them (an untyped custom property flips at once)
    for (const name of ['--bl-chat-frame-gap', '--bl-chat-frame-radius']) {
      const registered = declared(`@property ${name}`);
      expect(registered).toContain('syntax: "<length>";');
      expect(registered).toContain('initial-value: 0px;');
    }
    // with the slide's own timing: the pane's transform, margin and radius, 200 ms ease-out
    const pane = declared('.bl-chat-pane');
    for (const what of [
      'transform',
      'margin',
      'border-radius',
      '--bl-chat-frame-gap',
      '--bl-chat-frame-radius',
    ])
      expect(pane).toMatch(new RegExp(`${what} 200ms ease-out[,;]`));
    // the toolbar's sticky top is the frame's gap, so it eases with it
    expect(declared('.bl-card-pinned')).toContain('--bl-frame-top: var(--bl-panel-gap);');
    // no rule sets the frame's variables of the pane at once around the typed state
    for (const rule of all.filter((r) =>
      /\.bl-chat-shell(\[[^\]]*\])? > \.bl-chat-pane$/.test(r.selector),
    )) {
      expect(rule.body).not.toMatch(/--bl-panel-gap: (?!var\(--bl-chat-frame-gap\))/);
      expect(rule.body).not.toMatch(/--bl-card-radius: (?!var\(--bl-chat-frame-radius\))/);
    }
    expect(generated).toContain(
      '@property --bl-chat-frame-gap{syntax: "<length>"; inherits: false; initial-value: 0px;}',
    );
    expect(generated).toContain(
      'margin 200ms ease-out,--bl-chat-frame-gap 200ms ease-out,--bl-chat-frame-radius 200ms ease-out}',
    );
  });

  it("is not the document's alone: a bounded window (`app-shell-bounded`, Mention's compact page) draws the same frame", () => {
    // the frame's variables are in no `html:not(...)` rule (those are the document's; a bounded shell is not the document)
    for (const rule of all) {
      if (/^(:where\()?html:not\(/.test(rule.selector) && /\.bl-chat-pane\b/.test(rule.selector)) {
        expect(rule.body).not.toContain('--bl-panel-gap:');
        expect(rule.body).not.toContain('--bl-card-radius:');
      }
    }
    // and the pinned panel reads the frame from exactly these variables
    expect(declared('.bl-card-pinned')).toContain('--bl-frame-top: var(--bl-panel-gap);');
    expect(declared('.bl-card-pinned::before')).toContain('border-radius: var(--bl-card-radius);');
    expect(declared('.bl-card-veil')).toContain('border-radius: var(--bl-card-radius);');
  });

  it('is in the generated tables the compiler ships, as it is in the source', () => {
    for (const piece of [
      '.bl-chat-shell>.bl-chat-pane{--bl-chat-frame-gap: 0px;--bl-chat-frame-radius: 0px;--bl-panel-gap: var(--bl-chat-frame-gap);--bl-card-radius: var(--bl-chat-frame-radius)}',
      '.bl-chat-shell[data-open=true]>.bl-chat-pane{--bl-chat-frame-gap: var(--bl-chat-reveal-inset);--bl-chat-frame-radius: var(--bl-chat-pane-radius)}',
      '.bl-chat-shell[data-sidebar-docked]>.bl-chat-pane{--bl-chat-frame-gap: var(--bl-chat-pane-gap);--bl-chat-frame-radius: var(--bl-chat-pane-radius)}',
      '.bl-chat-shell[data-open=true]>.bl-chat-pane{transform:translateX(var(--bl-chat-nav-width))',
      '.bl-chat-shell[data-open=true]>.bl-chat-shield{display:block;position:absolute;inset:0;inset-inline-start:var(--bl-chat-nav-width)}',
      '.bl-chat-shell:dir(rtl)[data-open=true]>.bl-chat-pane{transform:translateX(calc(-1 * var(--bl-chat-nav-width)))}',
      '@media(prefers-reduced-motion:reduce){.bl-chat-shell,.bl-chat-pane{transition:none}}',
    ]) {
      expect(generated).toContain(piece);
    }
  });

  it("does not touch a Deck's panel, which has its own frame", () => {
    for (const rule of all) {
      if (rule.selector.includes('.bl-deck-panel'))
        expect(rule.selector).not.toContain('.bl-chat-');
    }
  });
});

describe('one drawer for every app: AppShell is a configuration of AiChatShell, never a second reveal', () => {
  const body = (name: string) => {
    const start = shellSource.indexOf(`func ${name}(`);
    expect(start).toBeGreaterThan(0);
    const next = shellSource.indexOf('\n  ///', start);
    return shellSource.slice(start, next === -1 ? undefined : next);
  };
  /** The keys of the record a call of `AiChatShell` in `source` is given. */
  const keys = (source: string) => {
    const call = source.indexOf('AiChatShell(');
    const record = source.slice(source.indexOf('{', call), source.indexOf('},', call));
    return [...record.matchAll(/^\s*(\w+):/gm)].map((m) => m[1]!).sort();
  };

  it('draws the compact window with AiChatShell in both of its forms (one sidebar; drawer and rail) and no other', () => {
    expect(shellSource.match(/AiChatShell\(/g)).toHaveLength(2);
    expect(shellSource).not.toMatch(/app-shell-reveal/);
    expect(sheet).not.toMatch(/app-shell-reveal/);
    expect(generated).not.toMatch(/app-shell-reveal/);
    // A reveal layout becomes a drawer only when the page cannot keep a column.
    expect(shellSource).toMatch(
      /func revealed\(\) -> Bool \{ drawer == \.reveal && !viewport\.wide && !compactColumn\(\) \}/,
    );
    expect(shellSource).toMatch(/if revealed\(\) \{\s*compactShell\(screen\)/);
    // the app's binding is the shell's state; the page is the document (the chat shell's document mode, as Gemies' is): no bounded id, so the browser scrolls it
    expect(shellSource.match(/\.navOpen\(\$drawerOpen\)/g)).toHaveLength(2);
    expect(shellSource).not.toMatch(/\.navOpen\(\$drawerOpen\)\s*\.id\("app-shell-bounded"\)/);
  });

  it("gives the shell the app's numbers through the slots the node defines, and no other", () => {
    const defined = [
      ...chatShell
        .slice(chatShell.indexOf('interface ChatShellSlots'), chatShell.indexOf('const points'))
        .matchAll(/readonly (\w+)\??:/g),
    ].map((m) => m[1]!);
    const drawer = keys(body('dockedShell'));
    const withRail = keys(body('compactShell'));
    // the drawer is Gemies' in every app: what AppShell gives the node is the docked page's room (from 768), the sidebars and whether its page is a card
    // (its presentation: `plain` for a flat shell), never a number of the drawer's
    expect(drawer).toEqual(['drawerOnly', 'pageMaxWidth', 'paneGap', 'plain', 'sidebar']);
    expect(withRail).toEqual([
      'drawerOnly',
      'mobileSidebar',
      'pageMaxWidth',
      'paneGap',
      'plain',
      'rail',
      'railWidth',
      'sidebar',
    ]);
    expect(shellSource.match(/plain: presentation == \.flat,/g)).toHaveLength(2);
    for (const key of [...drawer, ...withRail]) expect(defined).toContain(key);
    // the slots this file builds the shell with are the ones AppShell passes
    expect(Object.keys(slots([])).sort()).toEqual([...new Set([...drawer, ...withRail])].sort());
  });
});
