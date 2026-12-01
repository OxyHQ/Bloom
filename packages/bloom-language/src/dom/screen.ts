// A page's view drawn as a screen on the DOM (ADR 0004; Bloom's `Screen`, `screen/ScreenBase.tsx`,
// as the language's screen host draws a route: `router/screen-host.tsx`, through views). The view's
// chrome is what its nodes declare (`.screenBackground()`, and the header's modifiers), from any
// node it draws, as SwiftUI's preferences rise: each declaration is an entry in the screen's chrome
// store, the outer one winning, and gone with the node that made it.
//
// The frame is the web's document screen: the document scrolls, the screen fills one viewport at
// least and paints the page, and Bloom's own scrollbar (`layout/ScrollAreaBar.web.tsx`) stands in
// for the browser's, drawn over the content.

import { doc, el, insert, type Node } from './core';
import { svg } from './nodes';
import {
  $r,
  $signal,
  $v,
  type Context,
  context,
  effect,
  type Getter,
  onCleanup,
  root,
  untrack,
  type Value,
} from './reactive';
import * as tokens from './tokens.generated';

/** What a screen's view may declare about the screen around it, by modifier name. */
export interface ScreenChrome {
  /** Declares `name` (`value` read where the screen uses it) until the calling node goes away. */
  set(name: string, value: Value<unknown>): void;
  /** The outermost declaration of `name`, read reactively. */
  get(name: string): unknown;
}

function chromeStore(): ScreenChrome {
  const entries = new Map<string, { readonly value: Value<unknown> }[]>();
  const versions = new Map<string, readonly [Getter<number>, (n: number) => void]>();
  const version = (name: string) => {
    let v = versions.get(name);
    if (v === undefined) {
      v = $signal(0);
      versions.set(name, v);
    }
    return v;
  };
  const bump = (name: string) => {
    const [read, write] = version(name);
    write(untrack(read) + 1);
  };
  return {
    set(name, value) {
      const entry = { value };
      let list = entries.get(name);
      if (list === undefined) {
        list = [];
        entries.set(name, list);
      }
      list.push(entry);
      bump(name);
      onCleanup(() => {
        const at = list.indexOf(entry);
        if (at === -1) return;
        list.splice(at, 1);
        bump(name);
      });
    },
    get(name) {
      version(name)[0]();
      const list = entries.get(name);
      const last = list?.[list.length - 1];
      return last === undefined ? undefined : $v(last.value);
    },
  };
}

/** The screen the current node is drawn in, if any. */
export function currentScreen(): ScreenChrome | undefined {
  return context()?.screen;
}

/** The thumb never shrinks below this (`layout/scroll-area-geometry.ts`'s `MIN_THUMB`). */
const MIN_THUMB = 24;

/** Where the thumb sits on a track of length `track` (`scroll-area-geometry.ts`'s `thumbOf`). */
function thumbOf(
  { viewport, content, offset }: { viewport: number; content: number; offset: number },
  track: number,
): { scrollable: boolean; size: number; position: number } {
  const range = content - viewport;
  if (range <= 0 || viewport <= 0 || track <= 0) return { scrollable: false, size: 0, position: 0 };
  const size = Math.min(track, Math.max(MIN_THUMB, (viewport / content) * track));
  const share = Math.min(1, Math.max(0, offset / range));
  return { scrollable: true, size, position: share * (track - size) };
}

/** How long Bloom's scrollbar stays after the last scroll (`ScrollAreaBar`'s `LINGER_MS`). */
const LINGER_MS = 900;
/** Its room from the viewport's edge, its grab strip and its thumb (`ScrollBar`'s `sm`). */
const EDGE = 2;
const GRAB = 6;
const THICKNESS = 4;

/**
 * Bloom's scrollbar over the document (`ScrollBar target="document"`): the browser's is hidden,
 * and a thumb drawn over the content's end edge follows the document's scroll, shown while it
 * scrolls (then for `LINGER_MS`), while the pointer is on it and while it is dragged.
 */
export function documentScrollbar(insetTop: () => number): HTMLElement {
  const track = el('div', 'bl-scrollbar');
  track.setAttribute('aria-hidden', 'true');
  const thumb = el('div', 'bl-scrollbar-thumb');
  track.appendChild(thumb);
  const html = doc().documentElement;
  html.setAttribute('data-bloom-scroll-area', '');
  let lingering = false;
  let onBar = false;
  let grabbed = false;
  let scrollable = false;
  let size = 0;
  let position = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const paint = () => {
    const shown = scrollable && (grabbed || lingering || onBar);
    thumb.style.opacity = shown ? (grabbed ? '0.9' : onBar ? '0.75' : '0.5') : '0';
    thumb.style.width = `${THICKNESS + (grabbed || onBar ? 2 : 0)}px`;
    track.style.pointerEvents = scrollable ? 'auto' : 'none';
  };
  const measure = () => {
    track.style.top = `${EDGE + insetTop()}px`;
    const next = thumbOf(
      { viewport: html.clientHeight, content: html.scrollHeight, offset: html.scrollTop },
      track.clientHeight,
    );
    scrollable = next.scrollable;
    size = next.size;
    position = next.position;
    thumb.style.height = `${size}px`;
    thumb.style.transform = `translateY(${position}px)`;
    paint();
  };
  const onScroll = () => {
    measure();
    lingering = true;
    paint();
    clearTimeout(timer);
    timer = setTimeout(() => {
      lingering = false;
      paint();
    }, LINGER_MS);
  };
  let anchor = 0;
  const at = (event: PointerEvent) => event.clientY - track.getBoundingClientRect().top;
  const scrollTo = (y: number) => {
    const free = track.clientHeight - size;
    const range = html.scrollHeight - html.clientHeight;
    if (free > 0 && range > 0) html.scrollTop = (Math.min(free, Math.max(0, y)) / free) * range;
  };
  track.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    track.setPointerCapture(event.pointerId);
    const onThumb = event.target === thumb;
    anchor = onThumb ? at(event) - position : size / 2;
    if (!onThumb) scrollTo(at(event) - anchor);
    grabbed = true;
    paint();
  });
  track.addEventListener('pointermove', (event) => {
    if (track.hasPointerCapture(event.pointerId)) scrollTo(at(event) - anchor);
  });
  const up = (event: PointerEvent) => {
    if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
    grabbed = false;
    paint();
  };
  track.addEventListener('pointerup', up);
  track.addEventListener('pointercancel', up);
  track.addEventListener('pointerenter', () => {
    onBar = true;
    paint();
  });
  track.addEventListener('pointerleave', () => {
    onBar = false;
    paint();
  });
  const view = doc().defaultView;
  view?.addEventListener('scroll', onScroll, { passive: true });
  view?.addEventListener('resize', measure);
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
  resize?.observe(html);
  resize?.observe(track);
  if (doc().body) resize?.observe(doc().body);
  queueMicrotask(measure);
  onCleanup(() => {
    view?.removeEventListener('scroll', onScroll);
    view?.removeEventListener('resize', measure);
    resize?.disconnect();
    clearTimeout(timer);
    html.removeAttribute('data-bloom-scroll-area');
  });
  return track;
}

/** Bloom's back arrow (`icons/remix/RiArrowLeftLine`). */
const BACK_PATH =
  'M7.82843 10.9999H20V12.9999H7.82843L13.1924 18.3638L11.7782 19.778L4 11.9999L11.7782 4.22168L13.1924 5.63589L7.82843 10.9999Z';
/** The floating header's scroll-linked distance (`PageHeader`'s `DEFAULT_THRESHOLD`). */
const THRESHOLD = 20;

const SVG_NS = 'http://www.w3.org/2000/svg';

function attrs(e: Element, values: Readonly<Record<string, string>>): void {
  for (const [name, value] of Object.entries(values)) e.setAttribute(name, value);
}
let scrims = 0;

/**
 * The scroll edge's ramp (`page-header/EdgeScrim.tsx`, `SCRIM_STOPS`): the page's colour from the
 * top, eased out (smoothstep) in 16 segments, as the same SVG gradient React draws, so the two
 * rasterize the same.
 */
export function scrimSvg(): SVGSVGElement {
  const id = `bl-ph-scrim-${++scrims}`;
  const svgEl = doc().createElementNS(SVG_NS, 'svg');
  svgEl.setAttribute('width', '100%');
  svgEl.setAttribute('height', '100%');
  svgEl.setAttribute('aria-hidden', 'true');
  const defs = doc().createElementNS(SVG_NS, 'defs');
  const gradient = doc().createElementNS(SVG_NS, 'linearGradient');
  gradient.id = id;
  attrs(gradient, { x1: '0', y1: '0', x2: '0', y2: '1' });
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const stop = doc().createElementNS(SVG_NS, 'stop');
    stop.setAttribute('offset', String(t));
    stop.setAttribute('stop-opacity', String(Math.round((1 - t * t * (3 - 2 * t)) * 1e4) / 1e4));
    gradient.appendChild(stop);
  }
  defs.appendChild(gradient);
  const rect = doc().createElementNS(SVG_NS, 'rect');
  attrs(rect, { x: '0', y: '0', width: '100%', height: '100%', fill: `url(#${id})` });
  svgEl.append(defs, rect);
  return svgEl;
}

/** What a screen's header is, from what its view declares. */
interface HeaderParts {
  readonly element: HTMLElement;
  /** Its height: what the content starts below. */
  readonly height: Getter<number>;
}

/**
 * The screen's header (Bloom's `PageHeader`, `presentation="floating"`, as the screen host composes
 * it from the view's `.title`, `.onBack`, `.backLabel`; `.header(false)` draws none): no bar, the
 * back button in its own capsule of the floating material, the title beside it, and the scroll edge,
 * the page's colour fading out across the header and past it, faded in over the first 20px the
 * document scrolls. It sticks to the top as the document scrolls under it.
 */
function screenHeader(chrome: ScreenChrome, back: (() => void) | undefined): HeaderParts {
  const slot = el('div', 'bl-screen-header');
  const header = el('div', 'bl-ph');
  header.setAttribute('data-bloom-page-header', '');
  header.setAttribute('data-bloom-page-header-presentation', 'floating');
  const scrim = el('div', 'bl-ph-scrim');
  scrim.appendChild(scrimSvg());
  const bar = el('div', 'bl-ph-bar');
  const start = el('div', 'bl-ph-start');
  const backButton = el('button', 'bl-ph-back bl-material bl-live');
  (backButton as HTMLButtonElement).type = 'button';
  const glyph = el('span', 'bl-icon');
  glyph.setAttribute('aria-hidden', 'true');
  glyph.appendChild(svg(20, 24, BACK_PATH));
  backButton.appendChild(glyph);
  const titleBlock = el('div', 'bl-ph-title-block');
  const title = el('h1', 'bl-ph-title');
  title.setAttribute('role', 'heading');
  title.setAttribute('aria-level', '1');
  title.dir = 'auto';
  titleBlock.appendChild(title);
  start.append(backButton, titleBlock);
  bar.appendChild(start);
  header.append(scrim, bar);
  slot.appendChild(header);

  const shown = $signal(true);
  const [barShown, setBarShown] = $signal(false);
  effect(() => {
    const declared = chrome.get('header');
    const on = declared !== false && declared !== null;
    if (
      declared !== undefined &&
      declared !== false &&
      declared !== 'floating' &&
      globalThis.console
    )
      console.warn(`Bloom DOM: .header(${String(declared)}) is drawn as the floating header`);
    shown[1](on);
    slot.hidden = !on;
  });
  let onBack: (() => unknown) | null = null;
  backButton.addEventListener('click', () => onBack?.());
  effect(() => {
    // The root's own Back (`null`: none), else the navigator's.
    const own = chrome.get('onBack') as (() => unknown) | null | undefined;
    onBack = own === undefined ? (back ?? null) : own;
    backButton.hidden = onBack === null;
    const label = chrome.get('backLabel') as string | undefined;
    backButton.setAttribute('aria-label', label ?? 'Back');
    const text = chrome.get('title') as string | null | undefined;
    title.textContent = text ?? '';
    titleBlock.hidden = !text;
    // A header with nothing in its row draws no bar: its scroll edge alone.
    setBarShown(onBack !== null || !!text);
  });
  effect(() => {
    bar.hidden = !barShown();
  });
  const height = $r(() => (shown[0]() ? (barShown() ? BAR : 0) : 0));
  effect(() => {
    const h = height();
    slot.style.setProperty('--bl-ph-height', `${h}px`);
  });
  // The scroll edge follows the document's scroll.
  const view = doc().defaultView;
  const onScroll = () => {
    const y = view?.scrollY ?? 0;
    header.style.setProperty('--bl-ph-scroll', String(Math.min(1, Math.max(0, y / THRESHOLD))));
  };
  onScroll();
  view?.addEventListener('scroll', onScroll, { passive: true });
  onCleanup(() => view?.removeEventListener('scroll', onScroll));
  return { element: slot, height };
}

/** The floating header's row: 36px controls between 12px of inset (`PageHeader`'s tall bar). */
const BAR = 60;

/** A screen drawn in a shell's panel (`shell.ts`). */
export interface PanelScreen {
  /** The panel's footer (its `bottomBar`), which the screen draws along its bottom. */
  readonly footer?: Node;
  /** Hands the screen's chrome to the shell, which reads what the page says of it. */
  readonly chrome?: (chrome: ScreenChrome) => void;
}

/**
 * `view` drawn as a screen into `parent`: the frame (the page's fill, one viewport tall at least,
 * the document scrolling it, Bloom's scrollbar) around the view's nodes, whose chrome declarations
 * reach it. In a shell's panel (`panel`), the panel paints it and the shell owns the scrollbar;
 * the panel's footer sticks along its bottom, the content clearing it. Returns what removes it and
 * disposes every computation it made.
 */
export function mountScreen<P>(
  view: (props: P) => Node,
  parent: Element,
  props?: P,
  options?: { readonly back?: () => void; readonly panel?: PanelScreen },
): () => void {
  return root(
    (dispose) => {
      const chrome = chromeStore();
      const given: Context = { ...context(), screen: chrome };
      const frame = el('div', 'bl-screen');
      const content = el('div', 'bl-screen-content');
      const viewport = el('div', 'bl-screen-viewport');
      const panel = options?.panel;
      if (panel) {
        frame.classList.add('bl-screen-in-panel');
        panel.chrome?.(chrome);
      }
      viewport.setAttribute('data-bloom-screen-viewport', 'document');
      content.appendChild(viewport);
      frame.appendChild(content);
      root(
        () => {
          insert(
            viewport,
            untrack(() => view((props ?? {}) as P)),
          );
        },
        false,
        given,
      );
      // The header, and its height, which the content starts below and the scrollbar's track clears.
      const header = screenHeader(chrome, options?.back);
      frame.insertBefore(header.element, content);
      const top = header.height;
      effect(() => {
        // The screen's fill, which its header's scroll edge fades from too.
        const fill = chrome.get('screenBackground') as string | undefined;
        if (fill == null) frame.style.removeProperty('--bl-screen-fill');
        else frame.style.setProperty('--bl-screen-fill', tokens.colors[fill] ?? fill);
      });
      effect(() => {
        const h = top();
        content.style.paddingTop = `${h}px`;
        frame.style.setProperty('--bloom-screen-viewport-height', `calc(100dvh - ${h}px)`);
        frame.style.setProperty('--bloom-screen-viewport-top', `${h}px`);
      });
      // The panel's footer, which the content clears by its height and 16 more (`Screen`'s
      // `bottomBar`).
      const footer = panel?.footer;
      let footerHeight = 0;
      const pad = () => {
        content.style.paddingBottom = footerHeight > 0 ? `${footerHeight + 16}px` : '';
        frame.style.setProperty('--bl-footer-height', `${footerHeight}px`);
      };
      if (footer != null) {
        // Sticky over the content that scrolls under it, so a material in it filters its backdrop
        // live, as Bloom's web does for a host out of the flow (`baked-material.ts`).
        const slot = el('div', 'bl-screen-footer bl-live');
        insert(slot, footer);
        frame.appendChild(slot);
        const observe =
          typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(() => {
                footerHeight = slot.offsetHeight;
                pad();
              });
        observe?.observe(slot);
        onCleanup(() => observe?.disconnect());
        queueMicrotask(() => {
          footerHeight = slot.offsetHeight;
          pad();
        });
      }
      if (!panel) frame.appendChild(documentScrollbar(() => untrack(top)));
      parent.appendChild(frame);
      return () => {
        dispose();
        frame.remove();
      };
    },
    true,
    context(),
  );
}
