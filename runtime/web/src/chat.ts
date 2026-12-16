// The chat's own nodes on the DOM (ADR 0004): `MessageBubble` (a message from one side of the transcript) and
// `TypingBubble` (someone is typing), as the Kotlin runtime draws them (`ui/Chat.kt`): a bubble of at most four
// fifths of the width in the page's colours, the sender's lower corner cut on the last of a run, a web address
// in a text a link, three dots rising in turn.

import { appAddress } from './app-address';
import { bind, type Child, doc, el, insert, variant } from './core';
import type { BloomElement } from './nodes';
import { bloomWord, nameWithWord } from './bloom-words';
import { $v, type Value } from './reactive';

/** The web addresses of a text, which `MessageBubble` makes links. */
const WEB = /https?:\/\/[^\s<>"')\]]+[^\s<>"')\].,;:!?]/g;

/** `text` as runs, each web address an anchor (opened in a new tab). */
function linked(parent: HTMLElement, text: string): void {
  let at = 0;
  for (const match of text.matchAll(WEB)) {
    if (match.index > at) parent.appendChild(doc().createTextNode(text.slice(at, match.index)));
    const a = el('a', 'bl-bubble-link');
    a.href = match[0];
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = match[0];
    parent.appendChild(a);
    at = match.index + match[0].length;
  }
  if (at < text.length) parent.appendChild(doc().createTextNode(text.slice(at)));
}

/**
 * `MessageBubble("incoming", "hello")`, `MessageBubble("outgoing", Image(…))`: a message from one side, in a
 * bubble that takes four fifths of the width at most. A string is its text (a web address in it a link); a view
 * is its content. `.groupPosition(.single | .first | .middle | .last)` places it in its sender's run.
 */
export function MessageBubble(
  direction: Value<string>,
  content?: Value<unknown> | Child,
  ...rest: Child[]
): BloomElement {
  const e: BloomElement = el('div', 'bl-msg');
  const bubble = el('div', 'bl-bubble');
  e.appendChild(bubble);
  variant(e, 'bl-msg-', 'incoming')(direction);
  const setPosition = variant(e, 'bl-msg-', 'single');
  const place = (value: unknown) => {
    if (typeof value === 'string') {
      const text = el('span', 'bl-bubble-text');
      linked(text, value);
      bubble.replaceChildren(text);
    } else {
      bubble.replaceChildren();
      insert(bubble, value as Child);
    }
  };
  // A text, a view, or a getter of either (a row's text read where it changes).
  if (content !== undefined) bind(content as Value<unknown>, place);
  if (rest.length > 0) insert(bubble, rest);
  e.$own = {
    ...e.$own,
    groupPosition: setPosition,
    // How the bubble's media sits in it: `bleed` runs to the edge under the bubble's clip, `inset` keeps the padding with the corners
    // concentric with the bubble's, `bare` is the media alone, with no bubble (a sticker).
    mediaFit: (fit: Value<string>) =>
      bind(fit, (value) => {
        e.dataset.mediaFit = value;
      }),
    // The tail, the meta overlay and the sender's tint belong to the messenger's bubble.
    tail: () => {},
    metaOverlay: () => {},
    senderTint: () => {},
  };
  return e;
}

/** `TypingBubble().label("Typing")`: someone is typing, three dots rising one after the other. */
export function TypingBubble(label?: Value<string | null | undefined>): BloomElement {
  const e: BloomElement = el('div', 'bl-typing');
  e.setAttribute('role', 'status');
  nameWithWord(e, 'typing');
  // The bubble is its own box inside the node, so that the node's `.padding` is room around it (as in SwiftUI), not the bubble's inside.
  const pill = el('span', 'bl-typing-pill');
  for (let dot = 0; dot < 3; dot++) {
    const d = el('span', 'bl-typing-dot');
    d.style.animationDelay = `${dot * 150}ms`;
    pill.appendChild(d);
  }
  e.appendChild(pill);
  bind(label as Value<string | null | undefined>, (l) => {
    if (l) e.setAttribute('aria-label', l);
  });
  return e;
}

// ---- ImageMessage ---------------------------------------------------------------------------------------

/** `MESSAGE_MEDIA_WIDTH`, `ALBUM_GAP`, `MAX_ALBUM_TILES`, `FRAME_RATIO` and the single photo's bounds of `message-media/shared.ts`. */
const MEDIA = {
  width: 260,
  gap: 2,
  maxTiles: 10,
  singleAspect: 1.4,
  singleMaxHeight: 320,
  frameRatio: { 1: 0.5, 2: 0.75, 3: 0.94 } as Record<number, number>,
};

/** A photo scaled into `maxWidth` by `maxHeight` keeping `aspectRatio` (width over height), both whole (`fitMedia`). */
export function fitMedia(
  aspectRatio: number,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const ratio = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1;
  let width = maxWidth;
  let height = Math.round(width / ratio);
  if (height > maxHeight) {
    height = maxHeight;
    width = Math.round(height * ratio);
  }
  return { width: Math.max(1, width), height: Math.max(1, height) };
}

/** `count` tiles in rows: one row to 2, two to 6, three beyond, the extra tiles in the last rows (`albumRows`). */
export function albumRows(count: number): number[] {
  if (count <= 1) return count === 1 ? [1] : [];
  const rows = count <= 2 ? 1 : count <= 6 ? 2 : 3;
  const base = Math.floor(count / rows);
  const remainder = count - base * rows;
  return Array.from({ length: rows }, (_, i) => base + (i >= rows - remainder ? 1 : 0));
}

/** `total` split into `parts` whole numbers that add up to it. */
function split(total: number, parts: number): number[] {
  const base = Math.floor(total / parts);
  const remainder = total - base * parts;
  return Array.from({ length: parts }, (_, i) => base + (i < remainder ? 1 : 0));
}

export interface AlbumCell {
  readonly index: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** Which of the frame's four corners this cell holds (only those are round). */
  readonly corners: readonly [
    topLeft: boolean,
    topRight: boolean,
    bottomRight: boolean,
    bottomLeft: boolean,
  ];
}

/** The album's cells as rectangles that add up to the frame exactly; only the group's four outer corners are round (`albumLayout`). */
export function albumLayout(
  count: number,
  width: number,
): { cells: AlbumCell[]; width: number; height: number; overflow: number } {
  const visible = Math.min(Math.max(0, count), MEDIA.maxTiles);
  const overflow = Math.max(0, count - visible);
  const rows = albumRows(visible);
  if (rows.length === 0) return { cells: [], width, height: 0, overflow };
  const height = Math.round(width * (MEDIA.frameRatio[rows.length] ?? 1));
  const rowHeights = split(height - MEDIA.gap * (rows.length - 1), rows.length);
  const cells: AlbumCell[] = [];
  let index = 0;
  let top = 0;
  rows.forEach((columns, row) => {
    const widths = split(width - MEDIA.gap * (columns - 1), columns);
    let left = 0;
    for (let column = 0; column < columns; column++) {
      cells.push({
        index: index++,
        left,
        top,
        width: widths[column]!,
        height: rowHeights[row]!,
        corners: [
          row === 0 && column === 0,
          row === 0 && column === columns - 1,
          row === rows.length - 1 && column === columns - 1,
          row === rows.length - 1 && column === 0,
        ],
      });
      left += widths[column]! + MEDIA.gap;
    }
    top += rowHeights[row]! + MEDIA.gap;
  });
  return { cells, width, height, overflow };
}

/** An image source as `Image` reads it: an address or path as it is, a bare name the picture the app packs under it. */
function mediaSource(src: string): string {
  if (/[/:.]/.test(src)) return appAddress(src);
  const packed = (globalThis as { __bloomApp?: { resources?: Record<string, string> } }).__bloomApp
    ?.resources;
  const file = packed?.[src];
  return file === undefined ? src : appAddress(file);
}

/**
 * `ImageMessage(url)`, `ImageMessage(url, 0.75)`, `ImageMessage([urls])`: the photos of a message (`message-media/ImageMessage.tsx`,
 * `MediaAlbum.tsx`). One source is a photo fitted into 260 by 320 at its aspect ratio (1.4 when it is not known); two or more are the
 * packed grid of an album, ten cells and a "+N" on the last when there are more. The corners are the bubble's: `--bl-media-radius`, none
 * where the bubble clips (`.mediaFit(.bleed)`), concentric with it inset, 16 on its own.
 */
export function ImageMessage(
  sources: Value<string | readonly string[]>,
  aspectRatio?: Value<number | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-media');
  const draw = () => {
    const given = $v(sources);
    const list = typeof given === 'string' ? [given] : [...(given ?? [])];
    e.replaceChildren();
    if (list.length === 0) return;
    if (list.length === 1) {
      const fit = fitMedia(
        $v(aspectRatio) ?? MEDIA.singleAspect,
        MEDIA.width,
        MEDIA.singleMaxHeight,
      );
      e.className = 'bl-media bl-media-single';
      e.style.width = `${fit.width}px`;
      e.style.aspectRatio = `${fit.width} / ${fit.height}`;
      e.setAttribute('role', 'img');
      e.setAttribute('aria-label', bloomWord('photo'));
      const img = doc().createElement('img');
      img.className = 'bl-media-photo';
      img.draggable = false;
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.src = mediaSource(list[0]!);
      e.appendChild(img);
      return;
    }
    const layout = albumLayout(list.length, MEDIA.width);
    e.className = 'bl-media bl-media-album';
    e.style.width = `${layout.width}px`;
    e.style.aspectRatio = `${layout.width} / ${layout.height}`;
    e.setAttribute('role', 'group');
    e.setAttribute('aria-label', bloomWord('albumOfPhotos', { count: list.length }));
    for (const cell of layout.cells) {
      const tile = el('div', 'bl-media-cell');
      tile.style.left = `${(cell.left / layout.width) * 100}%`;
      tile.style.top = `${(cell.top / layout.height) * 100}%`;
      tile.style.width = `${(cell.width / layout.width) * 100}%`;
      tile.style.height = `${(cell.height / layout.height) * 100}%`;
      const [tl, tr, br, bl] = cell.corners;
      tile.style.borderRadius = [tl, tr, br, bl]
        .map((round) => (round ? 'var(--bl-media-radius, 16px)' : '0'))
        .join(' ');
      tile.setAttribute('role', 'img');
      tile.setAttribute(
        'aria-label',
        bloomWord('photoOfCount', { index: cell.index + 1, count: list.length }),
      );
      const img = doc().createElement('img');
      img.className = 'bl-media-photo';
      img.draggable = false;
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.src = mediaSource(list[cell.index]!);
      tile.appendChild(img);
      if (cell.index === layout.cells.length - 1 && layout.overflow > 0) {
        const more = el('span', 'bl-media-more');
        more.textContent = `+${layout.overflow}`;
        tile.appendChild(more);
      }
      e.appendChild(tile);
    }
  };
  bind(sources, draw);
  if (aspectRatio !== undefined) bind(aspectRatio, draw);
  return e;
}
