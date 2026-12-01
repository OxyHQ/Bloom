/**
 * @jest-environment jsdom
 */
// A shell's navigation on the DOM (`navigation.ts`): the sidebar drawn from the shell's destinations
// and its `.navigationSidebar(Sidebar()…)`, open and folded, its rows links, its primary action,
// its footer of whether it is folded, and the shell's rules that pick a form at each width.
import {
  AppLayout,
  Button,
  Destination,
  m$bar,
  m$contentAlignment,
  m$destinations,
  m$footer,
  m$gutter,
  m$icon,
  m$label,
  m$navigationSidebar,
  m$page,
  m$panelGap,
  m$panels,
  m$primaryAction,
  m$searchable,
  m$shellLayout,
  m$size,
  m$surface,
  m$themeToggle,
  m$width,
  mountShell,
  type Node,
  Panel,
  Sidebar,
  Text,
  VStack,
} from '..';

const HOME = 'M1 1H2V2H1Z';
const SEARCH = 'M3 3H4V4H3Z';
const COMPOSE = 'M5 5H6V6H5Z';

function host(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

function rules(): string {
  const sheets = [...(document.adoptedStyleSheets ?? []), ...document.styleSheets];
  return sheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText)).join('\n');
}

const footers: boolean[] = [];
const Shell = ({ content }: { content: Node }) =>
  m$panels(
    m$navigationSidebar(
      m$primaryAction(
        m$destinations(
          m$panelGap(m$gutter(m$shellLayout(AppLayout(content), 'feed'), 'sm'), 'none'),
          m$bar(m$icon(m$label(Destination('index', '/'), 'Home'), HOME)),
          m$icon(m$label(Destination('explore', '/explore'), 'Explore'), SEARCH),
          m$page(Destination('write', '/write')),
        ),
        COMPOSE,
        'Compose',
        'write',
      ),
      m$footer(
        m$themeToggle(
          m$searchable(
            m$contentAlignment(m$size(m$surface(Sidebar(), 'plain'), 'md'), 'center'),
            false,
          ),
          false,
        ),
        (collapsed: boolean) => {
          footers.push(collapsed);
          return VStack(Button(Text(collapsed ? 'In' : 'Sign in')));
        },
      ),
    ),
    m$width(Panel('main'), 620),
  );

describe("a shell's sidebar", () => {
  test('its rows are the destinations, links, the one at the document’s path selected; a page is no row', () => {
    footers.length = 0;
    const root = host();
    const remove = mountShell(Shell, () => VStack(Text('feed')), root);
    const nav = root.querySelector('[data-bloom-shell-nav]') as HTMLElement;
    const open = nav.querySelector('[data-bloom-sidebar-form="expanded"]') as HTMLElement;
    const rows = [...open.querySelectorAll<HTMLAnchorElement>('.bl-sb-row')];
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/', '/explore']);
    expect(rows.map((r) => r.textContent)).toEqual(['Home', 'Explore']);
    // jsdom's document is at `/`: Home is the page the reader is on.
    expect(rows[0]!.getAttribute('aria-current')).toBe('page');
    expect(rows[1]!.hasAttribute('aria-current')).toBe(false);
    expect(rows[0]!.querySelector('path')?.getAttribute('d')).toBe(HOME);
    // A plain sidebar, its content centred; it is live (out of the flow), as Bloom's.
    expect(open.classList.contains('bl-sidebar-plain')).toBe(true);
    expect(open.classList.contains('bl-sb-centred')).toBe(true);
    expect(open.classList.contains('bl-live')).toBe(true);
    remove();
  });

  test('both forms are drawn, open and folded, each with the footer drawn for it', () => {
    footers.length = 0;
    const root = host();
    const remove = mountShell(Shell, () => VStack(Text('feed')), root);
    const forms = [...root.querySelectorAll('[data-bloom-shell-nav] [data-bloom-sidebar-form]')];
    expect(forms.map((f) => f.getAttribute('data-bloom-sidebar-form'))).toEqual([
      'expanded',
      'collapsed',
    ]);
    // The drawer's (open, below md) is drawn first, then the row's two.
    expect(footers).toEqual([false, false, true]);
    const drawer = root.querySelector('.bl-shell-drawer [data-bloom-sidebar-form="drawer"]');
    expect(drawer?.querySelector('[data-testid=sidebar-close]')?.getAttribute('aria-label')).toBe(
      'Close sidebar',
    );
    expect(forms[0]!.querySelector('.bl-sb-footer')?.textContent).toBe('Sign in');
    expect(forms[1]!.querySelector('.bl-sb-footer')?.textContent).toBe('In');
    expect(
      forms[1]!.querySelector('[data-testid=sidebar-collapse]')?.getAttribute('aria-label'),
    ).toBe('Expand sidebar');
    remove();
  });

  test('the primary action is the compose destination’s, its glyph and label', () => {
    const root = host();
    const remove = mountShell(Shell, () => VStack(Text('feed')), root);
    const action = root.querySelector('[data-testid=sidebar-primary-action]') as HTMLButtonElement;
    expect(action.getAttribute('aria-label')).toBe('Compose');
    expect(action.textContent).toBe('Compose');
    expect(action.querySelector('path')?.getAttribute('d')).toBe(COMPOSE);
    remove();
  });

  test('the fold button folds it at every width, and unfolds it', () => {
    const root = host();
    const remove = mountShell(Shell, () => VStack(Text('feed')), root);
    const shell = root.querySelector('.bl-shell') as HTMLElement;
    const fold = root.querySelector(
      '[data-bloom-sidebar-form="expanded"] [data-testid=sidebar-collapse]',
    ) as HTMLButtonElement;
    expect(fold.getAttribute('aria-label')).toBe('Collapse sidebar');
    fold.click();
    expect(shell.hasAttribute('data-bloom-nav-collapsed')).toBe(true);
    (
      root.querySelector(
        '[data-bloom-sidebar-form="collapsed"] [data-testid=sidebar-collapse]',
      ) as HTMLButtonElement
    ).click();
    expect(shell.hasAttribute('data-bloom-nav-collapsed')).toBe(false);
    remove();
  });

  test('the rules: in the row from md, open where it has room beside the envelope, folded where it has not', () => {
    const root = host();
    const remove = mountShell(Shell, () => VStack(Text('feed')), root);
    const css = rules();
    // Below md there is no column; from md there is one, 260 open, 64 folded.
    expect(css).toMatch(/--bl-nav-display:\s*none/);
    expect(css).toMatch(/--bl-nav-display:\s*flex/);
    expect(css).toMatch(/--bl-nav-width:\s*260px/);
    expect(css).toMatch(/--bl-nav-width:\s*64px/);
    // Room for it open: 260 + the 620 envelope + the gutter on both sides.
    expect(css).toMatch(/width < 896px/);
    // A plain sidebar is flush: the frame's gutter goes round the panels.
    expect(css).toMatch(/--bl-frame-block:\s*0px/);
    expect(css).toMatch(/--bl-body-block:\s*8px/);
    // The reader's fold holds at every width.
    expect(css).toContain('[data-bloom-nav-collapsed]');
    remove();
  });

  test('below md: the top bar opens the drawer; the bottom bar holds the .bar() tabs and the FAB', () => {
    const root = host();
    const remove = mountShell(Shell, () => VStack(Text('feed')), root);
    const shell = root.querySelector('.bl-shell') as HTMLElement;
    const menu = root.querySelector(
      '.bl-shell-topbar [aria-label="Open navigation"]',
    ) as HTMLElement;
    menu.click();
    expect(shell.hasAttribute('data-bloom-drawer-open')).toBe(true);
    // A press on the page beside it closes it, and so does Escape.
    (root.querySelector('.bl-shell-scrim') as HTMLElement).click();
    expect(shell.hasAttribute('data-bloom-drawer-open')).toBe(false);
    menu.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(shell.hasAttribute('data-bloom-drawer-open')).toBe(false);
    const bar = root.querySelector('[data-bloom-shell-bar]') as HTMLElement;
    const tabs = [...bar.querySelectorAll<HTMLAnchorElement>('[role=tab]')];
    // Only Home is `.bar()`: Explore is a sidebar row alone, Write a page.
    expect(tabs.map((t) => t.getAttribute('href'))).toEqual(['/']);
    expect(tabs[0]?.getAttribute('aria-selected')).toBe('true');
    expect(bar.querySelector('.bl-tb-highlight')).not.toBeNull();
    expect(bar.querySelector('.bl-tb-fab')?.getAttribute('aria-label')).toBe('Compose');
    // The bar's room: the panel's footer sits above it, and the panel keeps it free at its end.
    const css = rules();
    expect(css).toMatch(/--bloom-panel-sticky-bottom:\s*78px/);
    remove();
  });
});
