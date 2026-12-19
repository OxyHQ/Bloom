// The states of the pill composer beyond its field, as the Compose runtime draws them (`ui/ComposerStates.kt`; the measures are read from the
// owner's captures of ChatGPT's composer): the files waiting to be sent as a row of tiles inside the card, the suggestions over it, and the
// recording row that takes the field's and the action's place. A `Composer`'s `attachments`, `suggestions` and `recording` options draw them
// (`PortableComposer`'s `above`, `outside` and `recordingRow` slots).

import { el } from './core';
import { GlyphArrowUpward, GlyphMetaFbCross, GlyphMetaDocumentpano } from './glyphs';
import { Button, Icon, type BloomElement } from './nodes';
import { m$iconOnly, m$label, m$onPress, m$shape, m$size, m$style } from './modifiers';

/** A file waiting to be sent: its name, its kind and, for an image, its picture (a `blob:` URL from the web's own file input, or any image address). */
export interface ComposerTile {
  readonly id: string;
  readonly name: string;
  readonly kind?: string;
  readonly src?: string | null;
}

/** One suggestion over the card. */
export interface ComposerSuggestion {
  readonly id: string;
  readonly label: string;
  readonly emoji?: string | null;
  readonly disabled?: boolean;
}

/**
 * The tile row inside the card, over the field: an image tile is the picture, 126 high and 156 wide, its corner 16, with a round remove button in
 * its top corner (25 across, white on a dark veil); a file is its glyph and name on a chip, 56 high. The row scrolls sideways. A press on a tile's
 * remove calls `onRemove` with its id.
 */
export function ComposerTiles(
  tiles: readonly ComposerTile[],
  onRemove?: ((id: string) => unknown) | null,
  removeLabel = 'Remove',
): BloomElement {
  const row: BloomElement = el('div', 'bl-composer-tiles');
  for (const tile of tiles) {
    const holder = el('div', 'bl-composer-tile');
    holder.setAttribute('aria-label', tile.name);
    if (tile.src) {
      const img = el('img', 'bl-composer-tile-image');
      img.alt = '';
      img.draggable = false;
      img.src = tile.src;
      holder.appendChild(img);
    } else {
      holder.classList.add('bl-composer-tile-file');
      holder.appendChild(m$size(Icon(GlyphMetaDocumentpano), 'sm'));
      const name = el('span', 'bl-composer-tile-name');
      name.textContent = tile.name;
      holder.appendChild(name);
    }
    if (onRemove) {
      // Bloom's Button (ADR 0015): a compact glass circle over the tile.
      const remove = m$iconOnly(
        m$shape(
          m$size(m$style(Button(m$size(Icon(GlyphMetaFbCross), 'xs')), 'glass'), 'compact'),
          'circle',
        ),
      );
      remove.classList.add('bl-composer-tile-remove');
      remove.setAttribute('aria-label', `${removeLabel} ${tile.name}`);
      remove.addEventListener('click', () => void onRemove(tile.id));
      holder.appendChild(remove);
    }
    row.appendChild(holder);
  }
  return row;
}

/**
 * The suggestions over the card: no panel, a row of 50 each, its emoji in a column of 20 after 27 and its text in the muted ink, one line. A press
 * calls `onSelect` with the suggestion and its place.
 */
export function ComposerSuggestionRows<T extends ComposerSuggestion>(
  suggestions: readonly T[],
  onSelect?: ((item: T, index: number) => unknown) | null,
): BloomElement {
  const column: BloomElement = el('div', 'bl-composer-suggestions');
  suggestions.forEach((item, index) => {
    const row = el('button', 'bl-composer-suggestion');
    row.type = 'button';
    row.disabled = !!item.disabled || !onSelect;
    const emoji = el('span', 'bl-composer-suggestion-emoji');
    emoji.setAttribute('aria-hidden', 'true');
    emoji.textContent = item.emoji ?? '';
    const label = el('span', 'bl-composer-suggestion-label');
    label.textContent = item.label;
    row.append(emoji, label);
    row.addEventListener('click', () => void onSelect?.(item, index));
    column.appendChild(row);
  });
  return column;
}

/** One mark of the wave: no voice (a level under 0.02) is a dot of 3.5, a voice a bar 2 wide, 4 high and up to 30 with the level. */
export interface WaveMark {
  readonly x: number;
  readonly dot: boolean;
  /** A bar's height; a dot's diameter. */
  readonly size: number;
}

/** The marks of `levels` in a wave `width` wide: one every 6, from the right, the newest last (`ComposerRecordingRow`'s canvas). */
export function waveMarks(levels: readonly number[], width: number): WaveMark[] {
  const pitch = 6;
  const count = Math.max(1, Math.floor(width / pitch));
  const recent = levels.slice(-count);
  const first = count - recent.length;
  const marks: WaveMark[] = [];
  for (let slot = 0; slot < count; slot++) {
    const level = slot < first ? 0 : Math.min(1, Math.max(0, recent[slot - first]!));
    const x = slot * pitch + pitch / 2;
    marks.push(
      level < 0.02 ? { x, dot: true, size: 3.5 } : { x, dot: false, size: 4 + level * 26 },
    );
  }
  return marks;
}

function disc(
  label: string,
  content: BloomElement | null,
  press?: (() => unknown) | null,
): BloomElement {
  const button = m$onPress(
    m$label(m$shape(m$style(Button(content ?? ''), 'glass'), 'circle'), label),
    () => void press?.(),
  );
  button.classList.add('bl-composer-recording-disc');
  return button;
}

/**
 * The recording row, in the card in place of the field and the action: a round cancel (34), the wave, a stop (a square on a disc of 34) and the
 * send (34). The wave is the recent `levels`, 0 to 1, the newest last. A `transcript` (the words heard so far, a dictation's stream) sits after
 * the wave on one line, muted, its newest words in view: the line is end-aligned in a clipped box, so the oldest go out at the start (CSS).
 */
export function ComposerRecordingRow(
  levels: readonly number[],
  handlers: {
    onCancel?: (() => unknown) | null;
    onStop?: (() => unknown) | null;
    onSend?: (() => unknown) | null;
  },
  labels = { cancel: 'Cancel recording', stop: 'Stop recording', send: 'Send recording' },
  transcript = '',
): BloomElement {
  const row: BloomElement = el('div', 'bl-composer-recording');
  const wave = el('canvas', 'bl-composer-wave') as HTMLCanvasElement;
  wave.setAttribute('aria-hidden', 'true');
  const draw = () => {
    const width = wave.clientWidth;
    const height = wave.clientHeight || 34;
    const ratio = globalThis.devicePixelRatio || 1;
    wave.width = Math.max(1, Math.round(width * ratio));
    wave.height = Math.round(height * ratio);
    const context = wave.getContext?.('2d');
    if (!context) return;
    context.scale(ratio, ratio);
    const ink = getComputedStyle(wave).color;
    for (const mark of waveMarks(levels, width)) {
      context.fillStyle = ink;
      if (mark.dot) {
        context.globalAlpha = 0.45;
        context.beginPath();
        context.arc(mark.x, height / 2, 1.75, 0, Math.PI * 2);
        context.fill();
      } else {
        context.globalAlpha = 0.78;
        context.beginPath();
        context.roundRect(mark.x - 1, (height - mark.size) / 2, 2, mark.size, 1);
        context.fill();
      }
    }
  };
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(draw).observe(wave);
  const heard: Node[] = [];
  if (transcript.trim() !== '') {
    const box = el('div', 'bl-composer-transcript');
    const line = el('span', 'bl-composer-transcript-line');
    line.textContent = transcript;
    box.append(line);
    heard.push(box);
  }
  row.append(
    disc(labels.cancel, Icon(GlyphMetaFbCross), handlers.onCancel),
    wave,
    ...heard,
    disc(
      labels.stop,
      (() => {
        const square = el('span', 'bl-composer-stop-mark');
        return square;
      })(),
      handlers.onStop,
    ),
    disc(labels.send, Icon(GlyphArrowUpward), handlers.onSend),
  );
  return row;
}
