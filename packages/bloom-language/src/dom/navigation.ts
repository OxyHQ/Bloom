// A shell's navigation on the DOM (ADR 0004): its destinations (`Destination`), the sidebar Bloom's
// `AppShell` draws from them (`sidebar/Sidebar.tsx`'s panel, folded to its icons where the row has
// no room or the reader folds it) and the shell's own look of it (`.navigationSidebar(Sidebar()…)`).
// The rows are links (`<a href>`): a press is the document's own navigation, as the DOM's
// `navigate(…)` is. The selected row is the destination whose path is the document's.

import { el, insert, type Child, type Node } from './core';
import { Button, type BloomElement, svg } from './nodes';
import { $v, onCleanup, untrack, type Value } from './reactive';
import { scrimSvg } from './screen';

const read = <T>(value: Value<T>): T => untrack(() => $v(value));

/** A destination of the shell (`Destination("index", "/")`), as its modifiers name it. */
export interface DestinationOptions {
  readonly name: string;
  readonly href: string;
  label?: string;
  icon?: string;
  activeIcon?: string;
  badge?: string | number;
  /** In the bottom bar (`.bar()`). */
  bar: boolean;
  /** A page of its own, not a row (`.page()`: the compose screen). */
  page: boolean;
}

/** `Destination(name, href)`: a row of the sidebar, a tab of the bar where `.bar()`. */
export function Destination(name: Value<string>, href: Value<string>): BloomElement {
  const element: BloomElement & { $destination?: DestinationOptions } = el('div', '');
  const d: DestinationOptions = { name: read(name), href: read(href), bar: false, page: false };
  element.$destination = d;
  element.$own = {
    label: (v: Value<string>) => {
      d.label = read(v);
    },
    icon: (v: Value<string>) => {
      d.icon = read(v);
    },
    activeIcon: (v: Value<string>) => {
      d.activeIcon = read(v);
    },
    badge: (v: Value<string | number>) => {
      d.badge = read(v);
    },
    bar: (v?: Value<boolean>) => {
      d.bar = v === undefined || read(v) !== false;
    },
    page: (v?: Value<boolean>) => {
      d.page = v === undefined || read(v) !== false;
    },
  };
  return element;
}

/** The destinations a `.destinations(…)` names, in order. */
export function destinationsOf(nodes: readonly Node[]): DestinationOptions[] {
  return (nodes.flat(Number.POSITIVE_INFINITY as 1) as unknown[]).flatMap((n) => {
    const d = (n as { $destination?: DestinationOptions } | null)?.$destination;
    return d ? [d] : [];
  });
}

/** What a footer is drawn from: a view, or one for whether the sidebar is folded. */
type Footer = Node | ((collapsed: boolean) => Child);

/** The sidebar's own look (`Sidebar()…`), as `.navigationSidebar` hands it to the shell. */
export interface SidebarOptions {
  surface: 'card' | 'plain' | 'docked';
  size: 'sm' | 'md' | 'lg';
  contentAlignment: 'start' | 'center';
  searchable: boolean;
  themeToggle: boolean;
  footer?: Footer;
  label?: string;
  testID?: string;
}

/** `Sidebar()`: the shell's sidebar, drawn by the shell from its destinations. */
export function Sidebar(): BloomElement {
  const element: BloomElement & { $sidebar?: SidebarOptions } = el('div', '');
  const s: SidebarOptions = {
    surface: 'card',
    size: 'md',
    contentAlignment: 'start',
    searchable: true,
    themeToggle: true,
  };
  element.$sidebar = s;
  element.$own = {
    surface: (v: Value<SidebarOptions['surface']>) => {
      s.surface = read(v);
    },
    size: (v: Value<SidebarOptions['size']>) => {
      s.size = read(v);
    },
    contentAlignment: (v: Value<SidebarOptions['contentAlignment']>) => {
      s.contentAlignment = read(v);
    },
    searchable: (v?: Value<boolean>) => {
      s.searchable = v === undefined || read(v) !== false;
    },
    themeToggle: (v?: Value<boolean>) => {
      s.themeToggle = v === undefined || read(v) !== false;
    },
    footer: (v: Footer) => {
      s.footer = v;
    },
    label: (v: Value<string>) => {
      s.label = read(v);
    },
    testID: (v: Value<string>) => {
      s.testID = read(v);
    },
  };
  return element;
}

/** The sidebar options a `.navigationSidebar(…)` value holds. */
export function sidebarOf(node: Node): SidebarOptions | undefined {
  for (const n of [node].flat(Number.POSITIVE_INFINITY as 1) as unknown[]) {
    const s = (n as { $sidebar?: SidebarOptions } | null)?.$sidebar;
    if (s) return s;
  }
  return undefined;
}

/** The shell's primary action (`.primaryAction(glyph, label, destination)`). */
export interface PrimaryAction {
  readonly icon: string;
  readonly label: string;
  readonly destination: string;
}

/** Bloom's sidebar glyph (`RiSideBarLine`), mirrored while the sidebar is open. */
const SIDEBAR_GLYPH =
  'M3 3H21C21.5523 3 22 3.44772 22 4V20C22 20.5523 21.5523 21 21 21H3C2.44772 21 2 20.5523 2 20V4C2 3.44772 2.44772 3 3 3ZM9 5V19H20V5H9Z';

/** The document's path, the one the selected row links to. */
function currentPath(): string {
  return globalThis.location?.pathname ?? '/';
}

function sameRoute(href: string, path: string): boolean {
  const strip = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p);
  return strip(href) === strip(path);
}

/** The destination the document is on: the one with its path, else the first. */
export function selectedDestination(
  destinations: readonly DestinationOptions[],
): string | undefined {
  const path = currentPath();
  return (destinations.find((d) => sameRoute(d.href, path)) ?? destinations[0])?.name;
}

const glyph = (path: string, size: number): SVGSVGElement => svg(size, 24, path);

/** A row of the sidebar (`SidebarItem`): its glyph and label, a link to the destination. */
function row(d: DestinationOptions, selected: boolean): HTMLAnchorElement {
  const a = el('a', 'bl-sb-row');
  a.href = d.href;
  a.setAttribute('data-testid', `sidebar-item-${d.name}`);
  a.setAttribute('aria-label', d.label ?? d.name);
  if (selected) {
    a.setAttribute('aria-current', 'page');
    a.classList.add('bl-sb-row-selected');
  }
  const lead = el('span', 'bl-sb-row-lead');
  const icon = el('span', 'bl-sb-row-icon');
  // The sidebar draws a row's own glyph, selected or not (its active glyph is the bar's).
  if (d.icon) icon.appendChild(glyph(d.icon, 22));
  const label = el('span', 'bl-sb-row-label');
  label.textContent = d.label ?? d.name;
  lead.append(icon, label);
  a.appendChild(lead);
  return a;
}

export interface SidebarDraw {
  readonly options: SidebarOptions;
  readonly destinations: readonly DestinationOptions[];
  readonly primary?: PrimaryAction;
  /** Folds or unfolds it (the header's button): the shell remembers the reader's choice. */
  readonly onToggle: () => void;
  /** Closes the drawer it is drawn in (below md): its header's button, and any row's press. */
  readonly onClose?: () => void;
}

/** Bloom's close glyph (`RiCloseLine`), the drawer's header button. */
const CLOSE_GLYPH =
  'M11.9997 10.5865L16.9495 5.63672L18.3637 7.05093L13.4139 12.0007L18.3637 16.9504L16.9495 18.3646L11.9997 13.4149L7.04996 18.3646L5.63574 16.9504L10.5855 12.0007L5.63574 7.05093L7.04996 5.63672L11.9997 10.5865Z';

/**
 * The sidebar in the drawer below md (Bloom's mobile `SidebarPanel`): open, its header's button
 * closing the drawer rather than folding it.
 */
export function drawDrawerSidebar(draw: SidebarDraw): HTMLElement {
  return panel(draw, false, true);
}

/**
 * Bloom's sidebar panel (`SidebarPanel`): the header's fold button, the rows and the primary
 * action (centred where `contentAlignment` is `.center`), and the footer pinned at its foot. Both
 * forms are drawn, open and folded (`[data-bloom-sidebar-form]`); the shell's queries show one.
 */
export function drawSidebar(draw: SidebarDraw): HTMLElement {
  // What it does not draw yet is said, not dropped (Bloom's defaults draw a search and a theme
  // toggle; Mention's sidebar turns both off).
  const { surface, searchable, themeToggle } = draw.options;
  const missing = [
    surface !== 'plain' && `a ${surface} surface`,
    searchable && 'its search',
    themeToggle && 'its theme toggle',
  ].filter(Boolean);
  if (missing.length > 0 && globalThis.console)
    console.warn(`Bloom DOM: the sidebar does not draw ${missing.join(', ')} yet`);
  const forms = el('div', 'bl-sb-forms');
  for (const collapsed of [false, true]) forms.appendChild(panel(draw, collapsed));
  return forms;
}

function panel(
  { options, destinations, primary, onToggle, onClose }: SidebarDraw,
  collapsed: boolean,
  drawer = false,
) {
  // Out of the flow (sticky), as Bloom's: a material on it filters its backdrop live (`bl-live`).
  const aside = el('aside', `bl-sidebar bl-sidebar-${options.surface} bl-live`);
  aside.setAttribute(
    'data-bloom-sidebar-form',
    drawer ? 'drawer' : collapsed ? 'collapsed' : 'expanded',
  );
  aside.setAttribute('aria-label', options.label ?? 'Sidebar');
  if (collapsed) aside.classList.add('bl-sb-collapsed');
  if (options.contentAlignment === 'center') aside.classList.add('bl-sb-centred');
  if (options.testID !== undefined) aside.setAttribute('data-testid', options.testID);

  const header = el('div', 'bl-sb-header');
  const toggle = el('button', 'bl-sb-collapse');
  toggle.type = 'button';
  if (drawer) {
    toggle.setAttribute('data-testid', 'sidebar-close');
    toggle.setAttribute('aria-label', 'Close sidebar');
    toggle.appendChild(glyph(CLOSE_GLYPH, 20));
    if (onClose) toggle.addEventListener('click', onClose);
  } else {
    toggle.setAttribute('data-testid', 'sidebar-collapse');
    toggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
    toggle.appendChild(el('span', 'bl-sb-collapse-glyph')).appendChild(glyph(SIDEBAR_GLYPH, 20));
    toggle.addEventListener('click', onToggle);
  }
  header.appendChild(toggle);

  const main = el('div', 'bl-sb-main');
  const region = el('div', 'bl-sb-region');
  const nav = el('nav', 'bl-sb-rows');
  const selected = selectedDestination(destinations);
  for (const d of destinations) if (!d.page) nav.appendChild(row(d, d.name === selected));
  region.appendChild(nav);
  main.appendChild(region);
  if (primary) {
    const target = destinations.find((d) => d.name === primary.destination);
    const wrap = el('div', 'bl-sb-action');
    const inner = el('div', 'bl-sb-action-inner');
    const icon = el('span', 'bl-sb-action-icon');
    icon.appendChild(glyph(primary.icon, 26));
    // The label's lane is its measured width in whole pixels, as Bloom's (which animates it to
    // the width it lays out at): the button centres the glyph and that lane.
    const label = el('span', 'bl-sb-action-label');
    const text = el('span', 'bl-sb-action-text');
    text.textContent = primary.label;
    label.appendChild(text);
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        const width = text.getBoundingClientRect().width;
        if (width > 0) label.style.width = `${Math.round(width)}px`;
      });
      observer.observe(text);
      onCleanup(() => observer.disconnect());
    }
    const button = Button(icon, label);
    button.classList.add('bl-sb-primary');
    button.setAttribute('data-testid', 'sidebar-primary-action');
    button.setAttribute('aria-label', primary.label);
    if (target) button.addEventListener('click', () => globalThis.location?.assign(target.href));
    inner.appendChild(button);
    wrap.appendChild(inner);
    main.appendChild(wrap);
  }

  aside.append(header, main);
  if (options.footer !== undefined) {
    const foot = el('div', 'bl-sb-footer');
    const content = el('div', 'bl-sb-footer-content');
    content.setAttribute('data-testid', 'sidebar-footer');
    const footer = options.footer;
    insert(content, typeof footer === 'function' ? footer(collapsed) : footer);
    foot.appendChild(content);
    aside.appendChild(foot);
  }
  return aside;
}

/** Bloom's menu glyph (`RiMenuLine`), the drawer's trigger. */
const MENU_GLYPH = 'M3 4H21V6H3V4ZM3 11H21V13H3V11ZM3 18H21V20H3V18Z';

/**
 * The shell's top bar below the navigation's breakpoint (`AppShellHeader`): the drawer's trigger
 * in its own capsule of the floating material, as a page header's Back is, and the scroll edge,
 * the page's colour fading in over the first 20px scrolled. It sticks to the top; the panels start
 * below it.
 */
export function drawTopBar(onOpen: () => void): HTMLElement {
  const bar = el('div', 'bl-shell-topbar');
  const header = el('div', 'bl-ph');
  const scrim = el('div', 'bl-ph-scrim');
  scrim.appendChild(scrimSvg());
  const row = el('div', 'bl-ph-bar');
  const start = el('div', 'bl-ph-start');
  const button = el('button', 'bl-ph-back bl-material bl-live');
  button.type = 'button';
  button.setAttribute('aria-label', 'Open navigation');
  // Its glyph is the menu's, and the close glyph while the drawer is open (`AppShellHeader`'s
  // `menuOpen`); its name stays.
  for (const [path, cls] of [
    [MENU_GLYPH, 'bl-shell-menu-glyph'],
    [CLOSE_GLYPH, 'bl-shell-menu-close'],
  ] as const) {
    const icon = el('span', `bl-icon ${cls}`);
    icon.setAttribute('aria-hidden', 'true');
    icon.appendChild(glyph(path, 20));
    button.appendChild(icon);
  }
  button.addEventListener('click', onOpen);
  start.appendChild(button);
  row.appendChild(start);
  header.append(scrim, row);
  bar.appendChild(header);
  const view = globalThis.window;
  const onScroll = () => {
    const y = view?.scrollY ?? 0;
    header.style.setProperty('--bl-ph-scroll', String(Math.min(1, Math.max(0, y / 20))));
  };
  onScroll();
  view?.addEventListener('scroll', onScroll, { passive: true });
  onCleanup(() => view?.removeEventListener('scroll', onScroll));
  return bar;
}

/**
 * The bottom bar below the navigation's breakpoint (`BottomBar` with Bloom's tab bar): the
 * destinations marked `.bar()` as tabs in a capsule of the floating material, the selected one on
 * a pill of it darkened, its glyph the active one in the accent; the primary action beside it, a
 * FAB the bar's height. Pinned to the viewport's bottom, 16 above it.
 */
export function drawBottomBar(
  destinations: readonly DestinationOptions[],
  primary: PrimaryAction | undefined,
): HTMLElement {
  const bar = el('div', 'bl-shell-bar');
  bar.setAttribute('data-bloom-shell-bar', '');
  const row = el('div', 'bl-tb-row');
  const tabs = destinations.filter((d) => d.bar && !d.page);
  const selected = selectedDestination(destinations);
  if (tabs.length > 0) {
    const capsule = el('div', 'bl-tb');
    capsule.appendChild(el('div', 'bl-tb-surface bl-material bl-live'));
    const at = tabs.findIndex((d) => d.name === selected);
    if (at >= 0) {
      const pill = el('div', 'bl-tb-highlight bl-material bl-live');
      pill.style.setProperty('--bl-tb-at', String(at));
      capsule.appendChild(pill);
    }
    const list = el('div', 'bl-tb-list');
    list.setAttribute('role', 'tablist');
    for (const d of tabs) {
      const on = d.name === selected;
      const tab = el('a', on ? 'bl-tb-tab bl-tb-tab-selected' : 'bl-tb-tab');
      tab.href = d.href;
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(on));
      tab.setAttribute('aria-label', d.label ?? d.name);
      // Bloom's tab draws its glyph in the foreground and, over it, the active one in the accent
      // (faded in when selected): a selected tab shows both, stacked.
      const icon = el('span', 'bl-tb-icon');
      const layers = [d.icon, on ? (d.activeIcon ?? d.icon) : undefined];
      layers.forEach((path, index) => {
        if (!path) return;
        const s = glyph(path, 24);
        s.setAttribute('height', '21');
        s.classList.add(index === 0 ? 'bl-tb-glyph' : 'bl-tb-glyph-active');
        icon.appendChild(s);
      });
      const label = el('span', 'bl-tb-label');
      label.textContent = d.label ?? d.name;
      tab.append(icon, label);
      list.appendChild(tab);
    }
    capsule.appendChild(list);
    row.appendChild(capsule);
  }
  if (primary) {
    const target = destinations.find((d) => d.name === primary.destination);
    const icon = el('span', 'bl-sb-action-icon');
    icon.appendChild(glyph(primary.icon, 26));
    const fab = Button(icon);
    fab.classList.add('bl-tb-fab', 'bl-live');
    fab.setAttribute('aria-label', primary.label);
    if (target) fab.addEventListener('click', () => globalThis.location?.assign(target.href));
    row.appendChild(fab);
  }
  bar.appendChild(row);
  return bar;
}
