// An image on the DOM (ADR 0004): Bloom's `BloomImage` (`image/BloomImage.tsx`) without React, as
// it draws on the web (react-native-web's `Image`, its fallback there):
//
// - **A box** that takes the chain's frame, corner and background, clipped, a stacking context;
//   with `.aspectRatio` and no width or height of its own, in a column, it takes the column's
//   width (the React path's rule, SwiftUI's).
// - **The picture**, the box's background layer under what the box paints: `.contentFit` `cover`
//   (Bloom's default), `contain`, `fill` (stretched), or `none` and `scale-down` (react-native-web's
//   `center`: its own size, scaled down to fit, centred).
// - **A hidden `<img>`** of the same source, for the browser's own image menu, named by `alt` (the
//   box is named too). A missing source draws nothing.
//
// `.tint`, `.crossFade`, `.onLoad` and `.onError` are B0960.

import { bind, el } from './core';
import type { BloomElement } from './nodes';
import type { Value } from './reactive';

/** react-native-web's resize mode for each of Bloom's fits (`RESIZE_MODE`). */
const MODE: Readonly<Record<string, string>> = {
  cover: 'cover',
  contain: 'contain',
  fill: 'stretch',
  none: 'center',
  'scale-down': 'center',
};

/** `Image(source, alt)`: Bloom's image. */
export function Image(
  source: Value<string | null | undefined>,
  alt?: Value<string | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-img');
  e.dataset.fit = 'cover';
  const layer = el('div', 'bl-img-layer');
  const img = el('img', 'bl-img-a11y');
  img.draggable = false;
  img.alt = '';
  e.appendChild(layer);

  // `center`: the picture at its own size, scaled down to fit the box, rounded up (react-native-web's
  // `getBackgroundSize`), once both the picture's size and the box's are known.
  let observer: ResizeObserver | null = null;
  const fitCentre = () => {
    const { naturalWidth: w, naturalHeight: h } = img;
    const box = e.getBoundingClientRect();
    if (e.dataset.fit !== 'center' || !w || !h || !box.width || !box.height) {
      layer.style.removeProperty('background-size');
      return;
    }
    const scale = Math.min(1, box.width / w, box.height / h);
    layer.style.backgroundSize = `${Math.ceil(scale * w)}px ${Math.ceil(scale * h)}px`;
  };
  img.addEventListener('load', fitCentre);
  const watch = () => {
    if (observer || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(fitCentre);
    observer.observe(e);
  };

  bind(source, (uri) => {
    if (uri) {
      layer.style.backgroundImage = `url(${JSON.stringify(uri)})`;
      img.src = uri;
      if (!img.isConnected) e.appendChild(img);
    } else {
      layer.style.removeProperty('background-image');
      img.removeAttribute('src');
      img.remove();
    }
  });
  if (alt !== undefined)
    bind(alt, (name) => {
      img.alt = name ?? '';
      if (name) e.setAttribute('aria-label', name);
      else e.removeAttribute('aria-label');
    });

  e.$own = {
    contentFit: (v: Value<string | null | undefined>) =>
      bind(v, (fit) => {
        e.dataset.fit = MODE[fit ?? 'cover'] ?? 'cover';
        if (e.dataset.fit === 'center') watch();
        fitCentre();
      }),
    aspectRatio: (v: Value<number | null | undefined>) =>
      bind(v, (ratio) => {
        if (ratio == null) e.style.removeProperty('aspect-ratio');
        else e.style.aspectRatio = `${ratio} / 1`;
        // Without a width or a height of its own (its frame's) or a placement, it takes the
        // width a column gives it (`bl-img-stretch`; a row's does not): read once the chain
        // around it has run.
        queueMicrotask(() => {
          const placed = e.style.width || e.style.height || e.style.alignSelf;
          e.classList.toggle('bl-img-stretch', ratio != null && !placed);
        });
      }),
  };
  return e;
}
