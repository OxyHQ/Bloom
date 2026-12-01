// A shell's navigation on the DOM (ADR 0004): its destinations (`Destination`), the sidebar Bloom's
// `AppShell` draws from them (`sidebar/Sidebar.tsx`'s panel, folded to its icons where the row has
// no room or the reader folds it) and the shell's own look of it (`.navigationSidebar(Sidebar()…)`).
// The rows are links (`<a href>`): a press is the document's own navigation, as the DOM's
// `navigate(…)` is. The selected row is the destination whose path is the document's.

import { el, insert, type Child, type Node } from './core';
import { Button, type BloomElement, svg } from './nodes';
import { $v, onCleanup, untrack, type Value } from './reactive';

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

function panel({ options, destinations, primary, onToggle }: SidebarDraw, collapsed: boolean) {
  // Out of the flow (sticky), as Bloom's: a material on it filters its backdrop live (`bl-live`).
  const aside = el('aside', `bl-sidebar bl-sidebar-${options.surface} bl-live`);
  aside.setAttribute('data-bloom-sidebar-form', collapsed ? 'collapsed' : 'expanded');
  aside.setAttribute('aria-label', options.label ?? 'Sidebar');
  if (collapsed) aside.classList.add('bl-sb-collapsed');
  if (options.contentAlignment === 'center') aside.classList.add('bl-sb-centred');
  if (options.testID !== undefined) aside.setAttribute('data-testid', options.testID);

  const header = el('div', 'bl-sb-header');
  const toggle = el('button', 'bl-sb-collapse');
  toggle.type = 'button';
  toggle.setAttribute('data-testid', 'sidebar-collapse');
  toggle.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  toggle.appendChild(el('span', 'bl-sb-collapse-glyph')).appendChild(glyph(SIDEBAR_GLYPH, 20));
  toggle.addEventListener('click', onToggle);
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
