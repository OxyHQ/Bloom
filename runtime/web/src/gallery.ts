// `Gallery` on the DOM (ADR 0004): the kit's `ZoomableMediaGallery` (`src/zoomable-media-gallery/ZoomableMediaGalleryBase.tsx`,
// with its `constants.ts` and `messages.ts`), presented over the page by `.fullScreenCover($open, Gallery(items))`.
//
// One page per picture in a pager that swipes sideways, the picture fitted to 0.9 of the window (never past its own width) at
// its corner; a tap on the page or the picture closes it, a drag of the picture closes it past 0.15 of the window's height
// (the backdrop fading over 0.3 and the picture shrinking towards half over 0.5), and two fingers zoom it between 1 and 3,
// one finger panning it while zoomed. On the web the arrows page it, Escape closes it and the arrow keys page it. Under it the
// "2 / 5" pill and the dots (or a strip of the pictures), above them the active picture's alt text, and Share in the top
// corner where the browser shares. It opens and closes at the centre, fading (the kit's path without a measured thumbnail).
//
// `Gallery(items)` itself draws nothing: it is what the cover presents (a template, as `BottomSheet` is what `.sheet` does).

import { bind, el, type Node } from './core';
import { RiArrowLeftLine, RiArrowRightLine, RiUpload2Line } from './glyphs.generated';
import { Icon, type BloomElement } from './nodes';
import {
  closeLayer,
  focusOnOpen,
  type Layer,
  mountSurface,
  openLayer,
  restoreFocus,
} from './overlay';
import { $v, context, onCleanup, untrack, type Value } from './reactive';
import * as tokens from './tokens.generated';

/** A picture of the gallery (the kit's `GalleryImage`; the standard library's `GalleryMedia`). */
export interface GalleryMedia {
  /** The picture shown full screen. */
  readonly uri: string;
  /** A smaller copy already on screen (the feed's), shown until `uri` has loaded. */
  readonly previewUri?: string | null;
  /** The author's description: the caption over the indicator, and the picture's name for assistive technology. */
  readonly alt?: string | null;
  /** Width over height, when known before the picture loads (4 / 3 until then otherwise). */
  readonly aspectRatio?: number | null;
  /** What Share hands the browser: a link to what holds the picture (a post's); `uri` when it names none. */
  readonly shareUrl?: string | null;
}

/** Every name the viewer announces (`ZOOMABLE_MEDIA_GALLERY_MESSAGES`); `.labels` overrides any. */
export interface GalleryLabels {
  readonly close: string;
  readonly previous: string;
  readonly next: string;
  readonly goTo: (index: number, total: number) => string;
  readonly share: string;
}

const LABELS: GalleryLabels = {
  close: 'Close media viewer',
  previous: 'Previous item',
  next: 'Next item',
  goTo: (i, n) => `Go to item ${i} of ${n}`,
  share: 'Share media',
};

// `constants.ts`.
const MAX_DRAG_FRACTION = 0.3;
const SCALE_DRAG_FRACTION = 0.5;
const MIN_DRAG_SCALE = 0.5;
const DISMISS_FRACTION = 0.15;
const AXIS_DECISION_OFFSET = 12;
const OPEN_DURATION = 300;
const CLOSE_DURATION = 280;
const SNAP_BACK_DURATION = 250;
const MAX_ZOOM_SCALE = 3;
const ZOOM_SNAP_THRESHOLD = 1.1;
const ZOOM_PAN_DAMPING = 0.8;
const ZOOM_PAN_MAX_BASE = 100;
/** `DEFAULT_ASPECT_RATIO` (`image-aspect-ratio-cache`). */
const DEFAULT_ASPECT_RATIO = 4 / 3;
/** `DEFAULT_CORNER_RADIUS`: Bloom's `radius-12`. */
const DEFAULT_CORNER = 12;

interface GalleryBody {
  items: Value<readonly GalleryMedia[]>;
  page?: readonly [Value<number>, (page: number) => unknown];
  style?: Value<string>;
  indicator?: Value<string>;
  corner?: Value<string | number>;
  labels?: Value<Partial<GalleryLabels> | null | undefined>;
}
const bodies = new WeakMap<BloomElement, GalleryBody>();

/** `Gallery(items)`: what `.fullScreenCover` presents. Outside a cover its template paints nothing. */
export function Gallery(items: Value<readonly GalleryMedia[]>): BloomElement {
  const node: BloomElement = el('template');
  const body: GalleryBody = { items };
  bodies.set(node, body);
  node.$own = {
    page: (binding: readonly [Value<number>, (page: number) => unknown]) => {
      body.page = binding;
    },
    style: (value: Value<string>) => {
      body.style = value;
    },
    pageIndicator: (value: Value<string>) => {
      body.indicator = value;
    },
    mediaCorner: (value: Value<string | number>) => {
      body.corner = value;
    },
    labels: (value: Value<Partial<GalleryLabels>>) => {
      body.labels = value;
    },
    // A picture's still is what the DOM shows on a video page too: there is no player of its own to control.
    nativeControls: () => {},
  };
  return node;
}

/** A corner token as CSS: `full` rounds the picture to a circle (an avatar), a rung its number. */
function cornerCss(value: string | number | undefined): string {
  if (value === undefined) return `${DEFAULT_CORNER}px`;
  if (typeof value === 'number') return `${value}px`;
  if (value === 'full' || value === 'infinite') return '9999px';
  const rung = tokens.corner[value];
  if (typeof rung === 'number') return `${rung}px`;
  return /^\d+(\.\d+)?$/.test(value) ? `${value}px` : value;
}

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t ** 3;

/** Runs `step` from 0 to 1 over `duration` (none under reduced motion), then `done`; the returned function stops it. */
function tween(
  duration: number,
  ease: (t: number) => number,
  step: (p: number) => void,
  done?: () => void,
): () => void {
  if (duration <= 0 || reducedMotion()) {
    step(1);
    done?.();
    return () => {};
  }
  let frame = 0;
  const start = performance.now();
  const tick = (now: number) => {
    const t = Math.min(1, (now - start) / duration);
    step(ease(t));
    if (t < 1) frame = requestAnimationFrame(tick);
    else done?.();
  };
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

function chromeButton(
  path: string,
  size: string,
  label: string,
  className: string,
): HTMLButtonElement {
  const button = el('button', `bl-gallery-button ${className}`) as HTMLButtonElement;
  button.type = 'button';
  button.setAttribute('aria-label', label);
  const icon = Icon(path);
  icon.$own?.size?.(size as never);
  button.appendChild(icon);
  return button;
}

/** What Share hands the browser for `item`: its `shareUrl`, `uri` when it names none. */
function shareUri(item: GalleryMedia | undefined): string | undefined {
  return item ? item.shareUrl || item.uri : undefined;
}

/** The open viewer: everything it drew and how to take it down. */
interface Viewer {
  dismiss(): void;
  destroy(): void;
}

/**
 * Presents `body`'s pictures from its page (the first by default), each turn written to the page binding. `closed` runs
 * once the viewer has gone (after its close, or at once on `destroy`).
 */
function present(body: GalleryBody, palette: string | undefined, closed: () => void): Viewer {
  const items = [...($v(body.items) ?? [])];
  const labels: GalleryLabels = { ...LABELS, ...($v(body.labels) ?? {}) };
  const opaque = $v(body.style) === 'page';
  const thumbnails = $v(body.indicator) === 'thumbnails';
  const corner = cornerCss($v(body.corner));
  let active = Math.min(
    Math.max(Math.round($v(body.page?.[0]) ?? 0), 0),
    Math.max(items.length - 1, 0),
  );
  const opener = document.activeElement;

  const root = el('div', 'bl-gallery');
  root.classList.toggle('bl-gallery-opaque', opaque);
  if (palette) root.dataset.bloomDomPalette = palette;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.tabIndex = -1;
  root.style.setProperty('--bl-gallery-corner', corner);

  const backdrop = el('button', 'bl-gallery-backdrop') as HTMLButtonElement;
  backdrop.type = 'button';
  backdrop.setAttribute('aria-label', labels.close);

  // The flight's box: the drag and the open and close move and scale the pager, its neighbours clipped to the one page.
  const stage = el('div', 'bl-gallery-stage');
  const pager = el('div', 'bl-gallery-pager');
  stage.appendChild(pager);
  const boxes: HTMLElement[] = [];
  items.forEach((item) => {
    const page = el('div', 'bl-gallery-page');
    const box = el('div', 'bl-gallery-media');
    const ratio =
      item.aspectRatio && item.aspectRatio > 0 ? item.aspectRatio : DEFAULT_ASPECT_RATIO;
    box.style.setProperty('--bl-gallery-ratio', String(ratio));
    if (item.previewUri && item.previewUri !== item.uri)
      box.style.backgroundImage = `url("${item.previewUri}")`;
    const img = el('img', 'bl-gallery-picture') as HTMLImageElement;
    img.alt = item.alt?.trim() ?? '';
    img.draggable = false;
    img.decoding = 'async';
    img.addEventListener('load', () => {
      // Fitted to the picture once it is known, and never past its own width (`fitForRatio`).
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        box.style.setProperty('--bl-gallery-ratio', String(img.naturalWidth / img.naturalHeight));
        box.style.setProperty('--bl-gallery-intrinsic', `${img.naturalWidth}px`);
      }
      box.style.backgroundImage = '';
    });
    img.src = item.uri;
    box.appendChild(img);
    page.appendChild(box);
    pager.appendChild(page);
    boxes.push(box);
  });

  // The indicator: the counter pill, then the dots or the strip, 48 above the bottom of the safe area, 10 apart.
  const indicator = el('div', 'bl-gallery-indicator');
  const counter = el('span', 'bl-gallery-counter');
  indicator.appendChild(counter);
  const marks: HTMLElement[] = [];
  if (items.length > 1) {
    const row = el('div', thumbnails ? 'bl-gallery-strip' : 'bl-gallery-dots');
    items.forEach((item, i) => {
      if (thumbnails) {
        const tile = el('button', 'bl-gallery-tile') as HTMLButtonElement;
        tile.type = 'button';
        tile.setAttribute('aria-label', labels.goTo(i + 1, items.length));
        tile.addEventListener('click', () => pageTo(i));
        const still = el('img') as HTMLImageElement;
        still.alt = '';
        still.draggable = false;
        still.src = item.previewUri ?? item.uri;
        tile.appendChild(still);
        row.appendChild(tile);
        marks.push(tile);
      } else {
        const dot = el('span', 'bl-gallery-dot');
        row.appendChild(dot);
        marks.push(dot);
      }
    });
    indicator.appendChild(row);
  } else {
    indicator.hidden = true;
  }

  const caption = el('div', 'bl-gallery-caption');
  caption.classList.toggle('bl-gallery-caption-raised', items.length > 1);
  const captionText = el('span', 'bl-gallery-caption-text');
  caption.appendChild(captionText);

  const arrows = el('div', 'bl-gallery-arrows');
  const previous = chromeButton(RiArrowLeftLine, 'lg', labels.previous, 'bl-gallery-arrow');
  const next = chromeButton(RiArrowRightLine, 'lg', labels.next, 'bl-gallery-arrow');
  previous.addEventListener('click', () => pageTo(active - 1));
  next.addEventListener('click', () => pageTo(active + 1));
  arrows.append(previous, next);
  arrows.hidden = items.length < 2;

  // Share, where the browser has a share sheet (`navigator.share`).
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const shareCorner = el('div', 'bl-gallery-share');
  const share = chromeButton(RiUpload2Line, 'md', labels.share, 'bl-gallery-share-button');
  share.addEventListener('click', () => {
    const url = shareUri(items[active]);
    if (!url || !canShare) return;
    navigator.share({ url }).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'AbortError') return;
      console.error('Media share failed:', error);
    });
  });
  shareCorner.appendChild(share);
  shareCorner.hidden = !canShare;

  root.append(backdrop, stage, caption, indicator, arrows, shareCorner);

  // ---- The flight and the drag ------------------------------------------------------------------------------------
  let flight = 0;
  let mediaOpacity = 0;
  let originScale = 1;
  let dragX = 0;
  let dragY = 0;
  let dragScale = 1;
  let settled = false;
  let dismissing = false;
  let stop: () => void = () => {};
  const height = () => window.innerHeight || 1;
  const render = () => {
    const tx = dragX * flight;
    const ty = dragY * flight;
    const scale = originScale + (dragScale - originScale) * flight;
    stage.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    stage.style.opacity = String(mediaOpacity);
    const dim = Math.max(0, 1 - Math.hypot(dragX, dragY) / (height() * MAX_DRAG_FRACTION));
    root.style.setProperty('--bl-gallery-progress', String(flight * dim));
  };

  // ---- Zoom -------------------------------------------------------------------------------------------------------
  let zoom = 1;
  let zoomX = 0;
  let zoomY = 0;
  const drawZoom = () => {
    const box = boxes[active];
    if (box)
      box.style.transform =
        zoom === 1 && zoomX === 0 && zoomY === 0
          ? ''
          : `scale(${zoom}) translate(${zoomX}px, ${zoomY}px)`;
    root.classList.toggle('bl-gallery-zoomed', zoom > 1);
  };
  const resetZoom = () => {
    zoom = 1;
    zoomX = 0;
    zoomY = 0;
    drawZoom();
  };

  // ---- Pages ------------------------------------------------------------------------------------------------------
  const showPage = () => {
    counter.textContent = `${active + 1} / ${items.length}`;
    marks.forEach((mark, i) => mark.classList.toggle('bl-gallery-mark-on', i === active));
    previous.style.visibility = active > 0 ? '' : 'hidden';
    next.style.visibility = active < items.length - 1 ? '' : 'hidden';
    const alt = items[active]?.alt?.trim();
    captionText.textContent = alt ?? '';
    caption.hidden = !alt;
  };
  const turnTo = (index: number) => {
    if (index === active) return;
    resetZoom();
    active = index;
    showPage();
    void body.page?.[1](index);
  };
  const pageTo = (index: number) => {
    if (!settled) return;
    const clamped = Math.min(Math.max(index, 0), items.length - 1);
    resetZoom();
    pager.scrollTo({
      left: clamped * pager.clientWidth,
      behavior: reducedMotion() ? 'auto' : 'smooth',
    });
  };
  pager.addEventListener('scroll', () => {
    if (!settled || dismissing || pager.clientWidth === 0) return;
    turnTo(
      Math.min(Math.max(Math.round(pager.scrollLeft / pager.clientWidth), 0), items.length - 1),
    );
  });
  const onResize = () => {
    pager.scrollLeft = active * pager.clientWidth;
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') {
      event.stopPropagation();
      pageTo(active - 1);
    } else if (event.key === 'ArrowRight') {
      event.stopPropagation();
      pageTo(active + 1);
    }
  };

  // ---- Gestures ---------------------------------------------------------------------------------------------------
  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: 'none' | 'pending' | 'drag' | 'scroll' | 'pinch' | 'pan' = 'none';
  let startX = 0;
  let startY = 0;
  let pinchBase = 1;
  let pinchDistance = 1;
  let panX = 0;
  let panY = 0;
  let moved = false;
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) || 1 : 1;
  };
  pager.addEventListener('pointerdown', (event) => {
    if (!settled || dismissing) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      moved = false;
      startX = event.clientX;
      startY = event.clientY;
      panX = zoomX;
      panY = zoomY;
      gesture = zoom > 1 ? 'pan' : 'pending';
    } else if (pointers.size === 2 && boxes[active]?.contains(event.target as globalThis.Node)) {
      gesture = 'pinch';
      pinchBase = zoom;
      pinchDistance = spread();
    }
  });
  pager.addEventListener('pointermove', (event) => {
    const at = pointers.get(event.pointerId);
    if (!at) return;
    at.x = event.clientX;
    at.y = event.clientY;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (Math.hypot(dx, dy) > 6) moved = true;
    if (gesture === 'pinch') {
      zoom = Math.max(1, Math.min(MAX_ZOOM_SCALE, pinchBase * (spread() / pinchDistance)));
      drawZoom();
    } else if (gesture === 'pan') {
      const limit = ZOOM_PAN_MAX_BASE * zoom;
      zoomX = Math.max(-limit, Math.min(limit, panX + dx * ZOOM_PAN_DAMPING));
      zoomY = Math.max(-limit, Math.min(limit, panY + dy * ZOOM_PAN_DAMPING));
      drawZoom();
    } else if (gesture === 'pending') {
      // The drag that closes is vertical: a sideways one is the pager's own scroll.
      if (Math.abs(dx) > AXIS_DECISION_OFFSET) gesture = 'scroll';
      else if (Math.abs(dy) > AXIS_DECISION_OFFSET) {
        gesture = 'drag';
        pager.setPointerCapture(event.pointerId);
      }
    }
    if (gesture === 'drag') {
      dragX = dx;
      dragY = dy;
      dragScale = Math.max(
        MIN_DRAG_SCALE,
        1 - Math.hypot(dx, dy) / (height() * SCALE_DRAG_FRACTION),
      );
      render();
    }
  });
  const release = (event: PointerEvent) => {
    if (!pointers.delete(event.pointerId)) return;
    if (gesture === 'pinch' && pointers.size < 2) {
      if (zoom < ZOOM_SNAP_THRESHOLD) resetZoom();
      gesture = pointers.size === 1 && zoom > 1 ? 'pan' : 'none';
      const rest = [...pointers.values()][0];
      if (rest) {
        startX = rest.x;
        startY = rest.y;
        panX = zoomX;
        panY = zoomY;
      }
      return;
    }
    if (pointers.size > 0) return;
    if (gesture === 'drag') {
      if (Math.hypot(dragX, dragY) > height() * DISMISS_FRACTION) dismiss();
      else {
        const [fromX, fromY, fromScale] = [dragX, dragY, dragScale];
        stop();
        stop = tween(SNAP_BACK_DURATION, easeOut, (p) => {
          dragX = fromX * (1 - p);
          dragY = fromY * (1 - p);
          dragScale = fromScale + (1 - fromScale) * p;
          render();
        });
      }
    }
    gesture = 'none';
  };
  pager.addEventListener('pointerup', release);
  pager.addEventListener('pointercancel', release);
  // A tap on the page or the picture closes it, unless it is zoomed or the press moved.
  pager.addEventListener('click', () => {
    if (moved || zoom > 1 || !settled) return;
    dismiss();
  });
  backdrop.addEventListener('click', () => dismiss());

  // ---- Open and close ---------------------------------------------------------------------------------------------
  const layer: Layer = { root, panel: root, dismiss: () => dismiss(), children: new Set() };
  let gone = false;
  const teardown = () => {
    if (gone) return;
    gone = true;
    stop();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKey);
    closeLayer(layer);
    root.remove();
    restoreFocus(opener, root);
    closed();
  };
  function dismiss() {
    if (dismissing || gone) return;
    dismissing = true;
    settled = false;
    root.classList.remove('bl-gallery-settled');
    resetZoom();
    const [fromFlight, fromOpacity] = [flight, mediaOpacity];
    originScale = MIN_DRAG_SCALE;
    stop();
    stop = tween(
      CLOSE_DURATION,
      easeIn,
      (p) => {
        flight = fromFlight * (1 - p);
        mediaOpacity = fromOpacity * (1 - p);
        render();
      },
      teardown,
    );
  }

  mountSurface(root);
  openLayer(layer);
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKey);
  pager.scrollLeft = active * pager.clientWidth;
  showPage();
  render();
  focusOnOpen(root);
  stop = tween(
    OPEN_DURATION,
    easeOut,
    (p) => {
      flight = p;
      mediaOpacity = p;
      render();
    },
    () => {
      if (dismissing) return;
      settled = true;
      root.classList.add('bl-gallery-settled');
    },
  );
  void body.page?.[1](active);

  return { dismiss, destroy: teardown };
}

/**
 * `.fullScreenCover($open, Gallery(items))`: while the binding is true, the `Gallery` is presented over the page. A press
 * that closes it animates it out, then writes the binding false; the binding turning false closes it the same way. The
 * gallery's template is built with the view (it draws nothing) and reads its pictures as it opens (the kit's
 * `open(items, index)`), untracked: a change of them while it is open does not run the binding's effect again.
 */
export function m$fullScreenCover(
  node: Node,
  open: readonly [Value<boolean>, (open: boolean) => unknown],
  content: Node,
): Node {
  const palette = context()?.palette;
  const body = content instanceof HTMLElement ? bodies.get(content as BloomElement) : undefined;
  let viewer: Viewer | null = null;
  const closed = () => {
    viewer = null;
    if ($v(open[0])) void open[1](false);
  };
  bind(open[0], (on) => {
    if (on && !viewer && body) viewer = untrack(() => present(body, $v(palette), closed));
    else if (!on && viewer) viewer.dismiss();
  });
  onCleanup(() => viewer?.destroy());
  return node;
}
