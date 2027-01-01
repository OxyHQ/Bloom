// A message stays in the flow of its thread. Only the open selection owns a
// modal surface, sized from the actual bubble and the visible viewport.
import {
  Backdrop,
  BACKDROP_IN_MS,
  BACKDROP_IN_CURVE,
  BACKDROP_OUT_MS,
  BACKDROP_OUT_CURVE,
} from './backdrop';
import { ToolbarGroup } from './bottom-toolbar';
import { bind, el, insert, type Child } from './core';
import { adaptiveControlQuery } from './environment';
import { glass } from './glass';
import { color, m$label, m$onLongPress, m$onPress, m$shape, m$style, m$tint } from './modifiers';
import { Button, Divider, Icon, Text, type BloomElement } from './nodes';
import {
  closeLayer,
  focusOnOpen,
  mountSurface,
  openLayer,
  restoreFocus,
  unmountSurface,
  type Layer,
} from './overlay';
import { $v, context, onCleanup, root, untrack, type Value } from './reactive';

export interface MessageMenuItem {
  readonly label: string;
  readonly icon?: string;
  readonly onPress: () => unknown;
  readonly hidden?: boolean;
  readonly destructive?: boolean;
  readonly startsGroup?: boolean;
}

export interface MessageContextMenuOptions {
  readonly label?: string;
  readonly reactionLabel?: string;
  /** A native window can redraw the author. The DOM lifts the existing speaker. */
  readonly speaker?: (() => Child) | null;
  readonly reactions?: readonly string[];
  readonly selected?: string;
  /** During multi-selection the same anchor becomes a toggle. Keep the
   * focused view in place, including when the last selection is cleared. */
  readonly selection?: boolean | null;
  /** A lazily built picker replaces the actions without hiding the preview. */
  readonly picker?: {
    readonly label: string;
    readonly icon: string;
    readonly content: () => Child;
  };
  readonly reactionTint?: string;
  readonly onReact?: (mark: string) => unknown;
  readonly mine?: boolean;
  /** A short press can open the photo. A hold, right click or Shift+F10 still opens its actions. */
  readonly onOpen?: () => unknown;
}

const GUTTER = 12;
const MAX_RAIL = 358;
const TAIL = 8;
const ACTION_WIDTH = 236;
const COLUMN_GAP = 12;
const MIN_RAIL = 284;
const SHORT_HEIGHT = 430;

/** The preview may be wider than the controls. Bound each hit area, use the
 * same inset on all four sides and let oversized sets scroll within the tray. */
export function reactionMetrics(
  available: number,
  count: number,
  compact: boolean,
  adaptive = false,
) {
  const slots = Math.max(1, count);
  const minimum = adaptive ? 44 : 32;
  const gap = Math.min(6, Math.max(4, (available - slots * minimum) / (slots + 1)));
  const edge = Math.max(
    minimum,
    Math.min(compact ? 38 : 46, (available - (slots + 1) * gap) / slots),
  );
  return {
    gap,
    edge,
    width: Math.min(available, edge * slots + gap * (slots + 1)),
    height: edge + 2 * gap,
  };
}

type Selection = { close: (immediate?: boolean) => void };
type Binding = readonly [Value<boolean>, (open: boolean) => unknown];

/** Share the message's leading or trailing edge, then keep the entire selection in view. */
export function selectionOrigin(
  desired: number,
  extent: number,
  available: number,
  inset = GUTTER,
): number {
  return Math.max(inset, Math.min(desired, available - extent - inset));
}

/** One outline for the quick reactions, their picker and the two dots.
 * Draw the same path one rim width inside for the glass's light. Both
 * paths are local to the toolbar, mirrored in CSS for an outgoing message. */
function reactionOutline(width: number, height: number, inset: number, moreEdge: number): string {
  const end = height / 2;
  const r = end - inset;
  const size = moreEdge / 2;
  const x = width - size - TAIL;
  const y = height + size;
  const a = size - inset;
  const dot = (cx: number, cy: number, radius: number) => {
    const d = radius - inset;
    return `M${cx - d} ${cy}a${d} ${d} 0 1 1 ${2 * d} 0a${d} ${d} 0 1 1 ${-2 * d} 0Z`;
  };
  // Meet each arc on its tangent (the 3:4:5 triangle) to keep the rim
  // concentric as the toolbar changes width or the viewport is zoomed.
  return [
    `M${end} ${inset}H${width - end}`,
    `A${r} ${r} 0 0 1 ${width - end + 0.6 * r} ${end + 0.8 * r}`,
    `C${x + 10 - inset} ${height - 1 - inset} ${x + 12 - inset} ${height + 3} ${x + 0.8 * a} ${y - 0.6 * a}`,
    `A${a} ${a} 0 1 1 ${x - 0.8 * a} ${y - 0.6 * a}`,
    `Q${x - 10 + inset} ${height - inset} ${x - size - 1} ${height - inset}`,
    `H${end}A${r} ${r} 0 1 1 ${end} ${inset}Z`,
    dot(width - TAIL - 3, height + moreEdge - 1, 5),
    dot(width - 3, height + moreEdge + TAIL - 2, 2.5),
  ].join('');
}

/** Follow an already recognized hold while its original pointer is down.
 * The browser still targets the source message, so resolve the reaction at
 * the current screen point. A normal scroll never installs these listeners. */
function followHold(strip: HTMLElement): () => void {
  const doc = strip.ownerDocument;
  const controller = new AbortController();
  const listen = { capture: true, signal: controller.signal };
  let aimed: HTMLButtonElement | undefined;
  const stop = () => {
    controller.abort();
    aimed?.removeAttribute('data-aimed');
    aimed = undefined;
  };
  const hit = (point: { clientX: number; clientY: number }) => {
    const el = doc.elementFromPoint(point.clientX, point.clientY);
    const button = el?.closest<HTMLButtonElement>('button[aria-pressed]');
    return button && strip.contains(button) ? button : undefined;
  };
  doc.addEventListener(
    'pointermove',
    (e) => {
      if (!e.isPrimary || !(e.buttons & 1)) return;
      const next = hit(e);
      if (next === aimed) return;
      aimed?.removeAttribute('data-aimed');
      aimed = next;
      aimed?.setAttribute('data-aimed', '');
    },
    listen,
  );
  doc.addEventListener(
    'pointerup',
    (e) => {
      if (!e.isPrimary) return;
      const target = aimed && hit(e);
      stop();
      target?.click();
    },
    listen,
  );
  // A pinch, a second press, a cancelled touch or switching windows hands
  // control straight back to the ordinary modal and its scrolling regions.
  doc.addEventListener('pointerdown', stop, listen);
  doc.addEventListener('pointercancel', stop, listen);
  doc.defaultView?.addEventListener('blur', stop, { signal: controller.signal });
  doc.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1) stop();
      else if (e.cancelable) e.preventDefault();
    },
    { ...listen, passive: false },
  );
  return stop;
}

// Keep interactive and virtualized views mounted. A preview is presentation
// only and cannot duplicate document ids, control semantics or tab stops.
function previewOf(source: HTMLElement): HTMLElement {
  const copy = source.cloneNode(true) as HTMLElement;
  copy.inert = true;
  for (const node of [copy, ...copy.querySelectorAll('[id]')]) node.removeAttribute('id');
  for (const name of ['aria-expanded', 'aria-haspopup', 'aria-label', 'role', 'tabindex'])
    copy.removeAttribute(name);
  return copy;
}

/** Only shrink a standalone image. A caption, quote or other sibling makes
 * the message a scrollable document regardless of its wrapper views. */
function standaloneImage(message: HTMLElement): HTMLElement | undefined {
  let node = message;
  while (node.childElementCount === 1 && node.firstElementChild instanceof HTMLElement) {
    node = node.firstElementChild;
    if (node.classList.contains('bl-image')) return node;
  }
  return undefined;
}

function presentMessage(
  anchor: HTMLElement,
  items: readonly MessageMenuItem[],
  options: MessageContextMenuOptions,
  dismiss: () => void,
  held: boolean,
): Selection {
  const view = anchor.ownerDocument.defaultView ?? window;
  const modal = el('div', 'bl-message-selection');
  const backdrop = Backdrop(undefined, 'bl-message-scrim');
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.tabIndex = -1;
  const panel = el('div', 'bl-message-stack');
  panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', options.label || anchor.innerText || 'Message');
  const description = anchor.getAttribute('aria-label');
  if (description && description !== panel.getAttribute('aria-label'))
    panel.setAttribute('aria-description', description);
  if (options.mine) panel.dataset.mine = '';
  const layer: Layer = { root: modal, panel, children: new Set(), dismiss };
  modal.append(backdrop, panel);
  backdrop.addEventListener('click', dismiss);
  const reduced = view.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const opener = anchor.contains(document.activeElement) ? document.activeElement : anchor;
  const choose = (run: () => unknown) => {
    dismiss();
    run();
  };
  const react = options.onReact;
  const reactions = options.reactions;
  const choicesRow = el('div', 'bl-message-choices');
  const strip = ToolbarGroup(choicesRow);
  strip.classList.add('bl-message-reactions');
  if (react && reactions?.length) {
    strip.setAttribute('role', 'group');
    const tint = color(options.reactionTint);
    if (tint) strip.style.setProperty('--bl-reaction-active', tint);
    if (options.reactionLabel) strip.setAttribute('aria-label', options.reactionLabel);
    // A less common reaction is still visible and can be toggled off on the next visit.
    const choices =
      options.selected && !reactions.includes(options.selected)
        ? [options.selected, ...reactions.slice(0, -1)]
        : reactions;
    for (const mark of choices) {
      const b = m$shape(m$style(Button(Text(mark)), 'plain'), 'circle');
      m$label(b, [options.reactionLabel, mark].filter(Boolean).join(' '));
      b.setAttribute('aria-pressed', String(options.selected === mark));
      m$onPress(b, () => choose(() => react(mark)));
      choicesRow.append(b);
    }
    panel.append(strip);
    // A message may use its hold for range selection. When opened by tap or
    // keyboard the same slide is available starting on an emoji in the strip.
    let end = held ? followHold(strip) : undefined;
    strip.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      if (!(event.target instanceof Element) || !event.target.closest('button[aria-pressed]'))
        return;
      end?.();
      end = followHold(strip);
    });
    onCleanup(() => end?.());
  }
  const preview = el('div', 'bl-message-preview');
  const copy = previewOf(anchor);
  const photo = standaloneImage(copy);
  preview.toggleAttribute('data-photo', !!photo);
  preview.append(copy);
  const bubbleRow = el('div', 'bl-message-line');
  bubbleRow.append(preview);

  // A group portrait belongs to MessageLine, outside the pressable bubble.
  // Take it along when the message has to move, keeping the original gap.
  const speaker = !options.mine
    ? anchor
        .closest('[data-bl-id="message-line"]')
        ?.querySelector<HTMLElement>('[data-bl-id="message-speaker"]')
    : null;
  const companion = speaker ? el('div', 'bl-message-speaker') : null;
  if (speaker && companion) {
    companion.append(previewOf(speaker));
    bubbleRow.append(companion);
  }
  bubbleRow.addEventListener('click', dismiss);
  panel.append(bubbleRow);
  const actionRow = el('div', 'bl-message-line');
  const menu = el('div', 'bl-message-options bl-surface');
  glass(menu, true, 'overlay');
  for (const item of items) {
    if (item.hidden) continue;
    if (item.startsGroup && menu.childElementCount) menu.append(Divider());
    const b = m$style(Button(item.icon ? Icon(item.icon) : null, Text(item.label)), 'plain');
    m$tint(b, item.destructive ? 'danger' : 'neutral');
    if (!item.destructive) b.classList.add('bl-message-action');
    m$onPress(b, () => choose(item.onPress));
    menu.append(b);
  }
  const picker = options.picker;
  let more: HTMLElement | undefined;
  let palette: HTMLElement | undefined;
  let paletteOpen = false;
  if (menu.childElementCount || (picker && choicesRow.childElementCount)) {
    if (menu.childElementCount) actionRow.append(menu);
    panel.append(actionRow);
  }
  if (picker && choicesRow.childElementCount) {
    const toggle = m$shape(m$style(Button(Icon(picker.icon)), 'plain'), 'circle');
    m$tint(toggle, 'neutral');
    m$label(toggle, picker.label);
    toggle.classList.add('bl-message-more');
    toggle.setAttribute('aria-expanded', 'false');
    strip.style.setProperty('--bl-dot-space', `${TAIL}px`);
    more = toggle;
    const given = context();
    let release: (() => void) | undefined;
    onCleanup(() => release?.());
    m$onPress(toggle, () => {
      if (!palette) {
        const board = el('div', 'bl-message-palette bl-surface');
        glass(board, true, 'overlay');
        board.setAttribute('role', 'group');
        board.setAttribute('aria-label', picker.label);
        release = root(
          (dispose) => {
            insert(board, picker.content());
            return dispose;
          },
          true,
          given,
        );
        palette = board;
        actionRow.append(board);
      }
      paletteOpen = !paletteOpen;
      toggle.setAttribute('aria-expanded', String(paletteOpen));
      menu.hidden = paletteOpen;
      palette.hidden = !paletteOpen;
      actionRow.toggleAttribute('data-picker', paletteOpen);
      const destination = paletteOpen ? palette : menu;
      place();
      if (!reduced && typeof destination.animate === 'function') {
        destination.animate(
          [
            { opacity: 0, transform: 'scale(.95)' },
            { opacity: 1, transform: 'none' },
          ],
          motion,
        );
      }
      focusOnOpen(panel, toggle);
    });
  }
  // Arrow navigation complements the layer's Tab cycle and Escape handling.
  panel.addEventListener('keydown', (event) => {
    const horizontal = event.key === 'ArrowRight' || event.key === 'ArrowLeft';
    if (!horizontal && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    if (paletteOpen && palette?.contains(event.target as Node)) return;
    if (paletteOpen && !horizontal) {
      event.preventDefault();
      palette
        ?.querySelector<HTMLElement>('button:not([tabindex="-1"]),[role="tab"],[role="button"]')
        ?.focus();
      return;
    }
    const buttons: HTMLElement[] = Array.from(
      (horizontal ? strip : menu).querySelectorAll('button'),
    );
    if (!buttons.length) return;
    event.preventDefault();
    const index = buttons.findIndex((b) => b === document.activeElement);
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    buttons[index < 0 ? 0 : (index + delta + buttons.length) % buttons.length]?.focus();
  });

  // A resize or list scroll updates the origin along with the plate. The
  // lift and return use that same frame, even when the list is virtual.
  let from: DOMRect;
  const flight = () => {
    const to = (photo ?? copy).getBoundingClientRect();
    const x = photo && options.mine ? from.right - to.right : from.left - to.left;
    const scale = photo && to.width ? from.width / to.width : 1;
    return { transform: `translate(${x}px,${from.top - to.top}px) scale(${scale})` };
  };
  let trayWidth = 0;
  let trayHeight = 0;
  let lastPickerEdge = 0;
  const targetSize = view.matchMedia?.(adaptiveControlQuery);
  const place = () => {
    const rect = anchor.getBoundingClientRect();
    from = rect;
    const vv = view.visualViewport;
    const w = vv?.width ?? view.innerWidth;
    const h = vv?.height ?? view.innerHeight;
    const left = vv?.offsetLeft ?? 0;
    const top = vv?.offsetTop ?? 0;
    // A short landscape window can fit the picker or actions beside a
    // message. Use the full bubble width where possible and let very wide
    // text wrap in the remaining column instead of clipping the commands.
    const adaptive =
      !!targetSize?.matches &&
      !!choicesRow.firstElementChild?.hasAttribute('data-adaptive-controls');
    const moreEdge = adaptive ? 44 : 40;
    const moreRoom = moreEdge + TAIL + 4;
    const available = Math.max(0, w - GUTTER * 2);
    const speakerSpace = speaker
      ? Math.max(0, rect.left - speaker.getBoundingClientRect().left)
      : 0;
    const leading = rect.width + speakerSpace <= available ? speakerSpace : 0;
    const lineWidth = rect.width + leading;
    const side =
      h < SHORT_HEIGHT &&
      actionRow.isConnected &&
      strip.isConnected &&
      available >= MIN_RAIL + ACTION_WIDTH + COLUMN_GAP
        ? ACTION_WIDTH + COLUMN_GAP
        : 0;
    const rail = Math.min(
      available - side,
      Math.max(MAX_RAIL, lineWidth + (more && !side ? moreRoom : 0)),
    );
    const width = rail + side;
    panel.toggleAttribute('data-split', !!side);
    panel.style.setProperty('--bl-select-rail', `${rail}px`);
    panel.style.setProperty('--bl-select-column-gap', `${COLUMN_GAP}px`);
    const x =
      left +
      selectionOrigin((options.mine ? rect.right - width : rect.left - leading) - left, width, w);
    // A wide reaction tray may hit the viewport before the message does.
    // Give each row its own available inset, keeping the message's original edge.
    const inset = Math.max(0, options.mine ? x + width - rect.right : rect.left - x);
    if (speaker && companion) {
      const visible = leading > 0 && inset + 0.5 >= leading;
      bubbleRow.toggleAttribute('data-speaker', visible);
      speaker.toggleAttribute('data-selecting', visible);
      companion.hidden = !visible;
      companion.style.width = `${leading}px`;
    }
    if (more) {
      // Leave room beside the selected bubble whenever its unmodified size permits.
      // The same button joins the quick reactions for a full-width image or long text.
      const quick = reactionMetrics(rail, reactions?.length ?? 0, h <= SHORT_HEIGHT, adaptive);
      strip.style.setProperty('--bl-picker-edge', `${moreEdge}px`);
      const after = quick.width - rect.width - inset >= moreRoom;
      const before = !leading && !after && inset >= moreRoom;
      const extended = (before || after) && h > SHORT_HEIGHT && quick.width >= moreRoom * 2;
      const target = extended ? strip : choicesRow;
      strip.toggleAttribute('data-extend-start', extended && !!options.mine !== before);
      if (more.parentElement !== target) {
        const wasFocused = more === document.activeElement;
        target.append(more);
        if (wasFocused) focusOnOpen(panel, more);
      }
    }
    modal.style.setProperty('--bl-select-left', `${x}px`);
    panel.style.width = `${width}px`;
    panel.style.setProperty('--bl-select-inset', `${inset}px`);
    panel.style.setProperty('--bl-select-height', `${Math.max(0, h - 2 * GUTTER)}px`);
    panel.style.setProperty('--bl-select-bubble', `${Math.min(rail - leading, rect.width)}px`);
    if (photo && rect.height > 0) {
      preview.style.setProperty('--bl-photo-height', `${rect.height}px`);
      preview.style.setProperty('--bl-photo-ratio', String(rect.width / rect.height));
    }
    const tray = reactionMetrics(rail, choicesRow.childElementCount, h <= SHORT_HEIGHT, adaptive);
    if (strip.isConnected) {
      panel.style.setProperty('--bl-reactions-height', tray.height + 'px');
      strip.style.width = tray.width + 'px';
      strip.style.setProperty('--bl-reaction-edge', tray.edge + 'px');
      strip.style.setProperty('--bl-reaction-gap', tray.gap + 'px');
    }
    const box = panel.getBoundingClientRect();
    if (more?.parentElement === strip) {
      // Moving the viewport does not change the path. Only regenerate the
      // glass when the actual plate changes size (rotation, font zoom).
      const plate = view.getComputedStyle(strip);
      const height = parseFloat(plate.height);
      if (
        height &&
        (trayWidth !== tray.width || trayHeight !== height || lastPickerEdge !== moreEdge)
      ) {
        trayWidth = tray.width;
        trayHeight = height;
        lastPickerEdge = moreEdge;
        const rim = parseFloat(plate.getPropertyValue('--glass-rim-width')) || 1;
        const outer = reactionOutline(tray.width, height, 0, moreEdge);
        const inner = reactionOutline(tray.width, height, rim, moreEdge);
        strip.style.setProperty('--bl-tray', `path("${outer}")`);
        strip.style.setProperty('--bl-tray-rim', `path(evenodd, "${outer}${inner}")`);
      }
    }
    // A single line of text can be shorter than a touch target. Both end
    // on the same baseline, so measure from the row's end, before transforms.
    const previewHeight = preview.offsetHeight;
    const reference = bubbleRow.getBoundingClientRect().bottom - box.top - previewHeight;
    preview.toggleAttribute('data-overflow', preview.scrollHeight > previewHeight + 1);
    const y = top + selectionOrigin(rect.top - top - reference, box.height, h);
    backdrop.toggleAttribute('data-displaced', Math.abs(rect.top - y - reference) > 1);
    modal.style.setProperty('--bl-select-top', `${y}px`);
  };

  mountSurface(modal, anchor);
  openLayer(layer);
  anchor.setAttribute('data-selecting', '');
  place();
  const initial =
    strip.querySelector<HTMLElement>('[aria-pressed="true"]') ??
    strip.querySelector('button') ??
    menu.querySelector('button');
  focusOnOpen(panel, initial);
  // The keyboard, the virtual list and the visible viewport may all change
  // together. Measure only once in the next frame and only while open.
  let pending: number | undefined;
  const schedule = () => {
    if (pending !== undefined) return;
    pending = view.requestAnimationFrame(() => {
      pending = undefined;
      place();
    });
  };
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  // The list can change width or restore its end offset without changing
  // the size of a short message. Follow that layout for the open menu only.
  const scroller = anchor.closest('.bl-vlist, .bl-scroll');
  if (scroller) {
    resize?.observe(scroller);
    scroller.addEventListener('scroll', schedule, { passive: true });
  }
  resize?.observe(anchor);
  if (speaker) resize?.observe(speaker);
  resize?.observe(panel);
  const viewport = view.visualViewport ?? view;
  targetSize?.addEventListener?.('change', schedule);
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule, { passive: true });
  const floating = [strip, actionRow].filter((e) => e.isConnected);
  const motion = { duration: 200, easing: 'cubic-bezier(.22,.8,.24,1)' };
  if (!reduced && typeof preview.animate === 'function') {
    const lift = [flight(), { transform: 'none' }];
    preview.animate(lift, motion);
    companion?.animate(lift, motion);
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: BACKDROP_IN_MS,
      easing: `cubic-bezier(${BACKDROP_IN_CURVE})`,
    });
    for (const part of floating)
      part.animate(
        [
          { transform: 'scale(.82)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        motion,
      );
  }
  let leaving = false;
  return {
    close(immediate = false) {
      if (leaving) return;
      leaving = true;
      resize?.disconnect();
      scroller?.removeEventListener('scroll', schedule);
      targetSize?.removeEventListener?.('change', schedule);
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      if (pending !== undefined) view.cancelAnimationFrame(pending);
      closeLayer(layer);
      anchor.removeAttribute('data-selecting');
      speaker?.removeAttribute('data-selecting');
      if (!immediate) restoreFocus(opener, panel);
      modal.inert = true;
      if (immediate || reduced || typeof preview.animate !== 'function') {
        unmountSurface(modal);
        return;
      }
      const exit = {
        duration: BACKDROP_OUT_MS,
        easing: `cubic-bezier(${BACKDROP_OUT_CURVE})`,
        fill: 'forwards' as const,
      };
      for (const part of [...floating, backdrop])
        part.animate([{ opacity: 1 }, { opacity: 0 }], exit);
      const drop = [
        { transform: 'none', opacity: 1 },
        { ...flight(), opacity: 0 },
      ];
      companion?.animate(drop, exit);
      const end = preview.animate(drop, exit);
      const remove = () => unmountSurface(modal);
      end.onfinish = remove;
      end.oncancel = remove;
    },
  };
}

export function MessageContextMenu(
  message: Child,
  items: Value<readonly MessageMenuItem[]>,
  options: Value<MessageContextMenuOptions> = {},
): BloomElement {
  const anchor: BloomElement = el('div', 'bl-message-context');
  // A press, keyboard command or a queued presentation can run outside
  // the conversation's render scope. Inherit the anchor's controls.
  const given = context();
  let picking = false;
  insert(anchor, message);
  let held = false;
  let binding: Binding | undefined;
  let current: (() => void) | undefined;
  let shown: Selection | undefined;
  const hide = (immediate = false) => {
    held = false;
    shown?.close(immediate);
    shown = undefined;
    current?.();
    current = undefined;
    if (!picking) anchor.setAttribute('aria-expanded', 'false');
  };
  const update = (open: boolean) => {
    if (!open) {
      hide();
      return;
    }
    if (shown || picking || !anchor.isConnected) return;
    untrack(() => {
      const rows = $v(items);
      const opts = $v(options);
      if (!rows.some((item) => !item.hidden) && !(opts.onReact && opts.reactions?.length)) return;
      anchor.setAttribute('aria-expanded', 'true');
      shown = root(
        (dispose) => {
          current = dispose;
          return presentMessage(anchor, rows, opts, () => show(false), held);
        },
        true,
        given,
      );
    });
  };
  const show = (open: boolean) => {
    // Release the layer synchronously. A reply can focus an existing editor
    // or present another surface before the binding's next reactive flush.
    if (!open) hide();
    if (binding) binding[1](open);
    else if (open) update(true);
  };
  bind(options, (opts) => {
    const wasPicking = picking;
    picking = typeof opts.selection === 'boolean';
    if (picking) {
      if (shown) show(false);
      anchor.removeAttribute('aria-expanded');
      anchor.removeAttribute('aria-haspopup');
      anchor.setAttribute('aria-pressed', String(opts.selection));
    } else {
      anchor.removeAttribute('aria-pressed');
      anchor.setAttribute('aria-haspopup', 'dialog');
      anchor.setAttribute('aria-expanded', String(!!shown));
      // A selection bar can end selection and request this message's menu
      // in one update. Either binding can flush first.
      const request = binding;
      if (wasPicking && request && untrack(() => $v(request[0]))) update(true);
    }
  });
  anchor.$own = {
    presented: (value: Binding) => {
      binding = value;
      bind(value[0], (open) => {
        if (open && !anchor.isConnected)
          queueMicrotask(() => {
            if ($v(value[0])) update(true);
          });
        else update(open);
      });
    },
  };
  m$onPress(anchor, () => {
    const tap = $v(options).onOpen;
    if (tap) tap();
    else if (!picking) show(true);
  });
  m$onLongPress(anchor, () => {
    if (picking) return;
    held = true;
    show(true);
  });
  anchor.addEventListener('keydown', (e) => {
    if (!picking && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
      e.preventDefault();
      show(true);
    }
  });
  onCleanup(() => hide(true));
  return anchor;
}
