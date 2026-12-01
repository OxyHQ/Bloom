// Bloom's `AppShell` on the DOM (ADR 0004): a shell view's `AppLayout { content }`, its panels and
// the page drawn as a screen in the panel that holds it. The geometry is Bloom's own: the frame
// and its gutter from the navigation's breakpoint (`shell-layout-css.ts`), the reading envelope
// of the eligible panels (`panelEnvelope`), each panel's width, `hideBelow` and the page's
// `.expandedPanel` (`panel-layout-css.ts`), written as container queries on the shell's width,
// so the browser picks each range with no script on resize. The panel is Bloom's framed
// `ContentPanel`: its material, baked in the flow, the viewport mask that rounds what scrolls
// under its corners, and its edge.
//
// What the shell does not draw yet is said, not dropped: a sidebar (`.sidebar`), destinations, a
// primary action and the bottom bar come with the React-free session (signed-in shells), each a
// slot of this frame (`data-bloom-shell-nav`, `data-bloom-shell-bar`).

import { doc, el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { $signal, $v, effect, onCleanup, root, untrack, type Value } from './reactive';
import { documentScrollbar, mountScreen, type ScreenChrome } from './screen';
import * as tokens from './tokens.generated';

/** Bloom's breakpoints (`styles/breakpoints.ts`). */
const BREAKPOINTS: Readonly<Record<string, number>> = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  '2xl': 1536,
};
/** `APP_SHELL_DEFAULTS.gutter`. */
const GUTTER = 16;
/** A panel with no width of its own (`DEFAULT_PANEL_WIDTH`). */
const PANEL_WIDTH = 400;
/** A framed panel's corner (`ContentPanel`'s radius). */
const PANEL_RADIUS = 28;

interface PanelOptions {
  readonly id: string;
  readonly element: BloomElement;
  content: Node | undefined;
  role?: string;
  width?: number;
  minWidth?: number;
  maxWidth?: number;
  sticky: boolean;
  hideBelow?: number;
  appearance: 'solid' | 'plain';
  chrome: 'elevated' | 'border' | 'none';
  hidden: boolean;
  footer?: Node;
  label?: string;
  testID?: string;
}

interface ShellOptions {
  layout?: string;
  presentation: string;
  drawer?: string;
  gutter: number;
  /** The room between panels (Bloom's `panelLayout.gap`): the gutter unless named. */
  gap?: number;
  reserveBottomBarSpace: boolean;
  panels: PanelOptions[];
  back?: () => void;
  testID?: string;
}

/** A shell element: its options, read when the page is mounted into it. */
interface ShellElement extends BloomElement {
  $shell?: ShellOptions;
}

let scopes = 0;

const read = <T>(value: Value<T>): T => untrack(() => $v(value));

/** A space token (`sm`, `620`) or points, as a number of pixels. */
function points(value: unknown): number | undefined {
  if (value == null) return undefined;
  if (typeof value === 'number') return value;
  const token = tokens.space[value as string];
  if (token !== undefined) return typeof token === 'number' ? token : Number.parseFloat(token);
  const n = Number.parseFloat(String(value));
  return Number.isFinite(n) ? n : undefined;
}

/** A breakpoint (`lg`) or points (`990`), as a number of pixels (`breakpointPx`). */
function breakpoint(value: unknown): number | undefined {
  return typeof value === 'string' && value in BREAKPOINTS ? BREAKPOINTS[value] : points(value);
}

function unsupported(what: string): () => void {
  return () => {
    if (globalThis.console) console.warn(`Bloom DOM: the shell does not draw ${what} yet`);
  };
}

/**
 * A panel of the shell (`Panel(.main)`): without content it holds the page. Its options are its
 * own modifiers, read when the shell lays it out.
 */
export function Panel(id: string, content?: Node): BloomElement {
  const element: BloomElement = el('div', 'bl-shell-panel');
  const panel: PanelOptions = {
    id,
    element,
    content,
    sticky: false,
    appearance: 'solid',
    chrome: 'elevated',
    hidden: false,
  };
  (element as BloomElement & { $panel?: PanelOptions }).$panel = panel;
  element.$own = {
    panelRole: (v: Value<string>) => {
      panel.role = read(v);
    },
    width: (v: Value<unknown>) => {
      panel.width = points(read(v));
    },
    minWidth: (v: Value<unknown>) => {
      panel.minWidth = points(read(v));
    },
    maxWidth: (v: Value<unknown>) => {
      panel.maxWidth = points(read(v));
    },
    sticky: (v?: Value<unknown>) => {
      panel.sticky = v === undefined || read(v) !== false;
    },
    hideBelow: (v: Value<unknown>) => {
      panel.hideBelow = breakpoint(read(v));
    },
    panelAppearance: (v: Value<'solid' | 'plain'>) => {
      panel.appearance = read(v);
    },
    panelChrome: (v: Value<'elevated' | 'border' | 'none'>) => {
      panel.chrome = read(v);
    },
    hidden: (v?: Value<boolean>) => {
      panel.hidden = v === undefined || read(v) !== false;
    },
    // Kept mounted: every panel of a DOM shell is mounted once and hidden by its query.
    keepMounted: () => {},
    footer: (v: Node) => {
      panel.footer = v;
    },
    label: (v: Value<string | undefined>) => {
      panel.label = read(v);
    },
    testID: (v: Value<string>) => {
      panel.testID = read(v);
    },
    resizable: unsupported('a resizable panel'),
    presented: unsupported('a presented inspector'),
  };
  return element;
}

/**
 * The app's shell around its page (`AppLayout { content }` in a shell view): built as its
 * modifiers name it, then laid out when the page is mounted (`mountShell`).
 */
export function AppLayout(content: Node): BloomElement {
  const element: ShellElement = el('div', 'bl-shell');
  const shell: ShellOptions = {
    presentation: 'framed',
    gutter: GUTTER,
    reserveBottomBarSpace: false,
    panels: [],
  };
  element.$shell = shell;
  (element as ShellElement & { $page?: Node }).$page = content;
  element.$own = {
    shellLayout: (v: Value<string>) => {
      shell.layout = read(v);
    },
    shellPresentation: (v: Value<string>) => {
      shell.presentation = read(v);
    },
    drawer: (v: Value<string>) => {
      shell.drawer = read(v);
    },
    gutter: (v: Value<unknown>) => {
      shell.gutter = points(read(v)) ?? GUTTER;
    },
    panelGap: (v: Value<unknown>) => {
      shell.gap = points(read(v));
    },
    reserveBottomBarSpace: (v?: Value<boolean>) => {
      shell.reserveBottomBarSpace = v === undefined || read(v) !== false;
    },
    // No bar is drawn yet: `.bottomBar(false)` is what a signed-out shell says.
    bottomBar: (v: Value<boolean>) => {
      if (read(v) !== false) unsupported('the bottom bar')();
    },
    panels: (...panels: Node[]) => {
      shell.panels = panels.flat(Number.POSITIVE_INFINITY as 1).flatMap((p) => {
        const options = (p as (BloomElement & { $panel?: PanelOptions }) | null)?.$panel;
        return options ? [options] : [];
      });
    },
    onBack: (v: Value<(() => void) | undefined>) => {
      shell.back = read(v);
    },
    testID: (v: Value<string>) => {
      shell.testID = read(v);
    },
    primaryAction: unsupported('a primary action'),
    destinations: unsupported('destinations'),
    onReselect: unsupported('reselect'),
    shell: unsupported('the shell options of a TS layout'),
  };
  return element;
}

/** Bloom's `panelEnvelope`: the eligible panels' widths and the gaps between them. */
function envelope(panels: readonly PanelOptions[], gap: number): number {
  const widths = panels.map((p) => {
    const w = p.width ?? PANEL_WIDTH;
    return Math.min(p.maxWidth ?? Number.POSITIVE_INFINITY, Math.max(p.minWidth ?? 0, w));
  });
  return widths.reduce((a, b) => a + b, 0) + Math.max(0, panels.length - 1) * gap;
}

/**
 * The shell's rules for its options: one container query per range of its width between the
 * breakpoints that change it (Bloom's `shellLayoutCss` and `panelLayoutCss`, for a shell with no
 * navigation column: framed from `md`, the envelope centred).
 */
function shellCss(scope: string, shell: ShellOptions, expanded: string | undefined): string {
  const root = `.bl-shell[data-bloom-layout="${scope}"]`;
  const gap = shell.gap ?? shell.gutter;
  const thresholds = new Set([0, BREAKPOINTS.sm!, BREAKPOINTS.md!]);
  for (const p of shell.panels) if (p.hideBelow !== undefined) thresholds.add(p.hideBelow);
  const ranges = [...thresholds].sort((a, b) => a - b);
  let css = '';
  for (let i = 0; i < ranges.length; i++) {
    const width = ranges[i]!;
    const upper = ranges[i + 1];
    const framed = shell.presentation !== 'continuous' && width >= BREAKPOINTS.md!;
    const outer = framed ? shell.gutter : 0;
    const eligible = shell.panels.filter(
      (p) => !p.hidden && (p.hideBelow === undefined || width >= p.hideBelow),
    );
    const fills =
      expanded !== undefined && eligible.some((p) => p.id === expanded) ? expanded : undefined;
    const room = envelope(eligible, gap);
    // A container query styles what is inside the shell, not the shell itself: the frame.
    let rules = `${root} > .bl-shell-frame{--bl-frame:${outer}px;--bl-panel-radius:${framed ? PANEL_RADIUS : 0}px;--bl-framed-display:${framed ? 'flex' : 'none'};--bl-gap:${gap}px;--bl-envelope:${framed ? `${room}px` : '100%'};--bl-frame-start:${framed ? `max(${outer}px, calc((100cqw - ${room}px) / 2))` : '0px'}}`;
    shell.panels.forEach((p, index) => {
      const item = `${root} .bl-shell-panel[data-bloom-panel-index="${index}"]`;
      const shown = eligible.includes(p) && (fills === undefined || fills === p.id);
      if (!shown) {
        rules += `${item}{display:none}`;
        return;
      }
      // The page's panel, or one that fills the row, takes the room the others leave; the rest
      // keep their width.
      const flexible = fills === p.id || (p.content === undefined && fills === undefined);
      const w = p.width ?? PANEL_WIDTH;
      rules += flexible
        ? `${item}{display:flex;flex:1 1 ${fills === p.id ? '100%' : `${w}px`};min-width:0}`
        : `${item}{display:flex;flex:0 0 ${w}px}`;
    });
    const query = `(min-width:${width}px)${upper === undefined ? '' : ` and (width < ${upper}px)`}`;
    css += `@container ${scope} ${query}{${rules}}\n`;
  }
  return css;
}

/**
 * `shell` drawn into `parent` around `page`: the shell view built with a slot as its content, its
 * `AppLayout` laid out, and the page mounted into the slot as a screen of its panel (its header,
 * its footer the panel's, Back the shell's). Returns what removes it.
 */
export function mountShell<P>(
  shell: (props: { content: Node }) => Node,
  page: (props: P) => Node,
  parent: Element,
  props?: P,
): () => void {
  return root((dispose) => {
    const slot = el('div', 'bl-shell-page');
    const built = untrack(() => shell({ content: slot }));
    const host = findShell(built);
    if (host === undefined) throw new Error('Bloom DOM: the shell view draws no AppLayout');
    const options = host.$shell!;
    const scope = `bl-shell-${scopes++}`;
    host.setAttribute('data-bloom-layout', scope);
    host.style.containerName = scope;
    if (options.testID !== undefined) host.setAttribute('data-testid', options.testID);
    const sheet = shellSheet();
    const frame = el('div', 'bl-shell-frame');
    frame.setAttribute('data-bloom-shell-frame', scope);
    const envelopeEl = el('div', 'bl-shell-envelope');
    const row = el('div', 'bl-shell-row');
    envelopeEl.appendChild(row);
    frame.appendChild(envelopeEl);
    host.appendChild(frame);
    // The page's panel: the first with no content of its own, or the first.
    const holder = options.panels.find((p) => p.content === undefined) ?? options.panels[0];
    if (holder === undefined) row.appendChild(slot);
    options.panels.forEach((p, index) => {
      const item = p.element;
      item.setAttribute('data-bloom-panel-index', String(index));
      if (p.testID !== undefined) item.setAttribute('data-testid', p.testID);
      if (p.label !== undefined) item.setAttribute('aria-label', p.label);
      if (p.sticky) item.classList.add('bl-shell-panel-sticky');
      const surface = el('div', 'bl-panel');
      // A solid panel is Bloom's material, baked in the flow (its body flat over the page).
      if (p.appearance !== 'plain') {
        surface.classList.add('bl-panel-solid', 'bl-material');
        surface.setAttribute('data-bloom-material', 'baked');
      }
      const mask = el('div', 'bl-panel-mask');
      mask.setAttribute('aria-hidden', 'true');
      surface.appendChild(mask);
      if (p.chrome !== 'none') {
        const border = el('div', 'bl-panel-border');
        border.setAttribute('aria-hidden', 'true');
        if (p.appearance === 'plain' || p.chrome === 'border')
          border.classList.add('bl-panel-hairline');
        surface.appendChild(border);
      }
      const content = el('div', 'bl-panel-content');
      if (p === holder) content.appendChild(slot);
      else insert(content, p.content);
      surface.appendChild(content);
      item.appendChild(surface);
      row.appendChild(item);
    });
    insert(parent, built);
    // The shell owns the document's scrollbar (the page in its panel draws none), its track
    // clear of the frame's gutter.
    host.appendChild(documentScrollbar(() => SCROLLBAR_INSET));
    onCleanup(() => sheet.remove());
    // The page, as a screen of its panel; what it says of the shell (`.expandedPanel`) re-lays
    // it out.
    const [chrome, setChrome] = $signal<ScreenChrome | undefined>(undefined);
    const unmountPage = mountScreen(page, slot, props, {
      back: options.back,
      panel: { footer: holder?.footer, chrome: setChrome },
    });
    effect(() => {
      const expanded = chrome()?.get('expandedPanel') as string | undefined;
      sheet.write(shellCss(scope, options, expanded));
    });
    return () => {
      unmountPage();
      dispose();
      for (const n of [built].flat())
        if (n instanceof globalThis.Node) n.parentNode?.removeChild(n);
    };
  }, true);
}

/** Where the shell's scrollbar track starts below the viewport's top (with its 2px edge: 10). */
const SCROLLBAR_INSET = 8;

/**
 * The shell's own rules, through the CSSOM (a constructed sheet, which a `style-src 'self'` CSP
 * allows), or a `<style>` where the browser has none.
 */
function shellSheet(): { write(css: string): void; remove(): void } {
  const d = doc();
  if (
    typeof CSSStyleSheet !== 'undefined' &&
    'adoptedStyleSheets' in d &&
    'replaceSync' in CSSStyleSheet.prototype
  ) {
    const sheet = new CSSStyleSheet();
    d.adoptedStyleSheets = [...d.adoptedStyleSheets, sheet];
    return {
      write: (css) => sheet.replaceSync(css),
      remove: () => {
        d.adoptedStyleSheets = d.adoptedStyleSheets.filter((s) => s !== sheet);
      },
    };
  }
  const style = el('style', '');
  d.head.appendChild(style);
  return {
    write: (css) => {
      style.textContent = css;
    },
    remove: () => style.remove(),
  };
}

/** The `AppLayout` a shell view's body built (its root, through wrappers). */
function findShell(built: Node): ShellElement | undefined {
  const seen: unknown[] = [built];
  while (seen.length > 0) {
    const n = seen.shift();
    if (Array.isArray(n)) seen.push(...n);
    else if (n instanceof HTMLElement) {
      if ((n as ShellElement).$shell) return n as ShellElement;
      const inner = n.querySelector('.bl-shell');
      if (inner) return inner as ShellElement;
    }
  }
  return undefined;
}
