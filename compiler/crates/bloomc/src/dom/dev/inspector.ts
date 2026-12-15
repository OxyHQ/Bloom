// The inspector of a dev page (`bloom dev web`): every drawn node knows where it is written.
//
//   Alt+Shift+I   turns it on and off: hover a node for its view, its origin, its size, its
//                 padding and its margin; click opens the origin in the editor, Shift+click
//                 copies its path, and the panel holds the view tree and the state, the props and
//                 the environment of the selected view.
//   Alt+click     opens the origin of a node in the editor, whether it is on or not.
//
// It reads `data-bloom-src` and `data-bloom-view` (what `$devAt` stamped) and the view tree
// (`@oxy.so/bloom-language/dom/dev`); a production page has none of them.

import {
  type Inspected,
  inspectProperty,
  instanceOf,
  viewTree,
} from '@oxy.so/bloom-language/dom/dev';
import { copyOrigin, openInEditor } from './info.js';
import { keys } from './keys.js';

const ORIGIN = '[data-bloom-src]';

let active = false;
let hovered: Element | null = null;
let selected: Element | null = null;
let selectedView: Inspected | null = null;

const make = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  css: Partial<CSSStyleDeclaration> = {},
  text?: string,
): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  Object.assign(e.style, css);
  if (text !== undefined) e.textContent = text;
  return e;
};

const layer = make('div', {
  position: 'fixed',
  inset: '0',
  zIndex: '2147483644',
  pointerEvents: 'none',
});
layer.id = 'bloom-inspector';
layer.hidden = true;
const margin = make('div', { position: 'fixed', background: 'rgba(246, 178, 107, 0.55)' });
const padding = make('div', { position: 'fixed', background: 'rgba(147, 196, 125, 0.55)' });
const content = make('div', {
  position: 'fixed',
  background: 'rgba(111, 168, 220, 0.6)',
  outline: '1px solid rgba(40, 110, 200, 0.9)',
});
const tag = make('div', {
  position: 'fixed',
  background: '#1f2937',
  color: '#fff',
  font: '12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace',
  padding: '4px 8px',
  borderRadius: '6px',
  whiteSpace: 'nowrap',
  boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
});
layer.append(margin, padding, content, tag);

const panel = make('aside', {
  position: 'fixed',
  top: '0',
  right: '0',
  bottom: '0',
  width: 'min(380px, 100vw)',
  background: 'rgba(24, 24, 27, 0.97)',
  color: '#e4e4e7',
  font: '12px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace',
  overflow: 'auto',
  pointerEvents: 'auto',
  borderLeft: '1px solid #3f3f46',
});
panel.id = 'bloom-inspector-panel';
panel.hidden = true;
layer.append(panel);

const px = (value: string): number => Number.parseFloat(value) || 0;

const box = (e: HTMLElement, left: number, top: number, width: number, height: number) => {
  e.style.left = `${left}px`;
  e.style.top = `${top}px`;
  e.style.width = `${Math.max(0, width)}px`;
  e.style.height = `${Math.max(0, height)}px`;
};

const sourceOf = (e: Element | null): Element | null => (e ? e.closest(ORIGIN) : null);

function draw(target: Element | null): void {
  const found = sourceOf(target);
  margin.hidden = padding.hidden = content.hidden = tag.hidden = !found;
  if (!found) return;
  const rect = found.getBoundingClientRect();
  const s = getComputedStyle(found);
  const m = [s.marginTop, s.marginRight, s.marginBottom, s.marginLeft].map(px);
  const p = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(px);
  const b = [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].map(px);
  box(
    margin,
    rect.left - m[3]!,
    rect.top - m[0]!,
    rect.width + m[1]! + m[3]!,
    rect.height + m[0]! + m[2]!,
  );
  box(padding, rect.left, rect.top, rect.width, rect.height);
  box(
    content,
    rect.left + b[3]! + p[3]!,
    rect.top + b[0]! + p[0]!,
    rect.width - b[1]! - b[3]! - p[1]! - p[3]!,
    rect.height - b[0]! - b[2]! - p[0]! - p[2]!,
  );
  const origin = found.getAttribute('data-bloom-src') ?? '';
  const view = found.getAttribute('data-bloom-view') ?? '';
  tag.textContent = '';
  tag.append(
    make('b', { color: '#93c5fd' }, `<${view}>`),
    document.createTextNode(
      `  ${origin}  ·  ${Math.round(rect.width)} × ${Math.round(rect.height)}`,
    ),
  );
  const spacing = (label: string, v: number[]) =>
    v.some((n) => n) ? `  ·  ${label} ${v.map((n) => Math.round(n)).join(' ')}` : '';
  tag.append(document.createTextNode(spacing('padding', p) + spacing('margin', m)));
  const top = rect.top - m[0]! - 30;
  tag.style.top = `${top < 4 ? rect.bottom + m[2]! + 6 : top}px`;
  tag.style.left = `${Math.max(4, Math.min(rect.left, innerWidth - 360))}px`;
}

// ---- the panel -------------------------------------------------------------------------------------

function show(value: unknown, depth = 0): string {
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'string')
    return JSON.stringify(value.length > 120 ? `${value.slice(0, 120)}…` : value);
  if (typeof value === 'function') return 'ƒ';
  if (typeof value !== 'object') return String(value);
  if (value instanceof Element) return `<${value.tagName.toLowerCase()}>`;
  if (depth >= 2) return Array.isArray(value) ? `[${value.length}]` : '{…}';
  if (Array.isArray(value)) {
    const items = value.slice(0, 6).map((v) => show(v, depth + 1));
    return `[${items.join(', ')}${value.length > 6 ? `, … ${value.length}` : ''}]`;
  }
  const keys = Object.keys(value).slice(0, 8);
  return `{ ${keys.map((k) => `${k}: ${show(inspectProperty(value, k), depth + 1)}`).join(', ')} }`;
}

function section(title: string, rows: [string, unknown][]): HTMLElement {
  const wrap = make('div', { padding: '8px 12px', borderTop: '1px solid #3f3f46' });
  wrap.append(make('div', { color: '#a1a1aa', marginBottom: '4px' }, title));
  if (rows.length === 0) wrap.append(make('div', { color: '#71717a' }, 'none'));
  for (const [name, value] of rows) {
    const row = make('div', { display: 'flex', gap: '8px', padding: '1px 0' });
    row.append(
      make('span', { color: '#fbbf24', flex: '0 0 auto' }, name),
      make('span', { color: '#d4d4d8', wordBreak: 'break-word' }, show(value)),
    );
    wrap.append(row);
  }
  return wrap;
}

function rows(view: Inspected, depth: number, out: HTMLElement[]): void {
  const row = make('div', {
    padding: '2px 12px',
    paddingLeft: `${12 + depth * 14}px`,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    background: selectedView?.path === view.path ? '#27272a' : 'transparent',
  });
  row.dataset.path = view.path;
  row.append(
    make('span', { color: '#93c5fd' }, view.name),
    make('span', { color: '#71717a' }, `  ${view.origin.replace(/^.*\//, '')}`),
  );
  row.addEventListener('mouseenter', () => draw(view.element));
  row.addEventListener('click', () => {
    selected = view.element;
    selectedView = view;
    render();
    draw(view.element);
  });
  out.push(row);
  for (const child of view.children) rows(child, depth + 1, out);
}

function render(): void {
  panel.hidden = !active;
  if (!active) return;
  panel.replaceChildren();
  const head = make('div', {
    padding: '8px 12px',
    display: 'flex',
    justifyContent: 'space-between',
    position: 'sticky',
    top: '0',
    background: '#18181b',
  });
  head.append(
    make('b', {}, 'Bloom inspector'),
    make('span', { color: '#71717a' }, `${keys('Alt+Shift+I')} closes · click opens the source`),
  );
  panel.append(head);
  if (selectedView) {
    const origin = selectedView.origin;
    const title = make('div', { padding: '8px 12px', borderTop: '1px solid #3f3f46' });
    title.append(make('b', { color: '#93c5fd' }, selectedView.name));
    const open = make('a', { color: '#fbbf24', cursor: 'pointer', display: 'block' }, origin);
    open.addEventListener('click', () => void openInEditor(origin));
    const copy = make('a', { color: '#a1a1aa', cursor: 'pointer' }, 'copy path');
    copy.addEventListener('click', () => void copyOrigin(origin));
    title.append(open, copy);
    panel.append(
      title,
      section('State', selectedView.state),
      section('Props', selectedView.props),
      section('Environment', selectedView.environment),
    );
  }
  const tree = make('div', { borderTop: '1px solid #3f3f46', padding: '8px 0' });
  tree.append(make('div', { color: '#a1a1aa', padding: '0 12px 4px' }, 'Views'));
  const list: HTMLElement[] = [];
  for (const view of viewTree()) rows(view, 0, list);
  tree.append(...list);
  panel.append(tree);
}

function select(target: Element | null): void {
  selected = sourceOf(target);
  selectedView = instanceOf(selected);
  render();
}

// ---- turning it on ---------------------------------------------------------------------------------

const inPanel = (e: EventTarget | null): boolean => e instanceof Node && panel.contains(e);

function toggle(): void {
  active = !active;
  layer.hidden = !active && !hovered;
  hovered = null;
  if (active) {
    draw(null);
    render();
  } else {
    selected = null;
    selectedView = null;
    panel.hidden = true;
  }
  document.documentElement.dataset.bloomInspector = active ? 'on' : 'off';
}

function attach(): void {
  document.body.append(layer);
  layer.hidden = true;
  addEventListener(
    'keydown',
    (event) => {
      if (event.altKey && event.shiftKey && event.code === 'KeyI') {
        event.preventDefault();
        toggle();
      } else if (event.key === 'Escape' && active) {
        toggle();
      }
    },
    true,
  );
  addEventListener(
    'mousemove',
    (event) => {
      if (!active && !event.altKey) {
        if (hovered) {
          hovered = null;
          layer.hidden = true;
        }
        return;
      }
      if (inPanel(event.target)) return;
      hovered = event.target as Element;
      layer.hidden = false;
      draw(hovered);
    },
    true,
  );
  // While it is on, the page does not get the pointer: a click picks a node.
  for (const type of ['pointerdown', 'mousedown', 'mouseup', 'touchstart'] as const) {
    addEventListener(
      type,
      (event) => {
        if ((active || ('altKey' in event && event.altKey)) && !inPanel(event.target)) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true,
    );
  }
  addEventListener(
    'click',
    (event) => {
      if ((!active && !event.altKey) || inPanel(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      const found = sourceOf(event.target as Element);
      if (!found) return;
      const origin = found.getAttribute('data-bloom-src') ?? '';
      if (active) select(found);
      if (event.shiftKey) void copyOrigin(origin);
      else void openInEditor(origin);
    },
    true,
  );
  addEventListener('scroll', () => active && draw(selected ?? hovered), true);
  addEventListener('resize', () => active && draw(selected ?? hovered));
  // The tree follows the page while the panel is open.
  setInterval(() => {
    if (active && !panel.matches(':hover')) render();
  }, 1000);
  document.documentElement.dataset.bloomInspector = 'off';
}

if (document.body) attach();
else addEventListener('DOMContentLoaded', attach);
