import { el, insert, type Child } from './core';
import type { BloomElement } from './nodes';
import { $env, adaptiveControlQuery, applyAdaptiveControls } from './environment';
import { bloomWord } from './bloom-words';
import { controlEdge, islandEdge, outerDiscEdge } from './composer-bar.generated';
import {
  ComposerRecordingRow,
  ComposerSuggestionRows,
  ComposerTiles,
  type ComposerSuggestion,
  type ComposerTile,
} from './composer-states';
import { PortableComposer, type PortableComposerProps } from './portable-composer.generated';
import { $derive, $signal, $v, effect, onCleanup, untrack, type Value } from './reactive';
import { focusFieldWhenPresented, markEditorAction } from './text-field';

/** What a pill `Composer`'s options draw beyond the bar: the files waiting, the suggestions over the card and the recording row. */
interface PillStates {
  readonly attachments: readonly ComposerTile[];
  readonly onRemoveAttachment: (id: string) => unknown;
  readonly suggestions: readonly ComposerSuggestion[];
  readonly onSelectSuggestion: (item: ComposerSuggestion, index: number) => unknown;
  readonly recording: boolean;
  readonly levels: readonly number[];
  readonly onCancelRecording: () => unknown;
  readonly onStopRecording: () => unknown;
  readonly onSendRecording: () => unknown;
}

type Options = Partial<
  Omit<
    PortableComposerProps,
    'draft' | 'inDock' | 'dockEdge' | 'dockActionEdge' | 'stopLabel' | 'outside' | 'recordingRow'
  > &
    PillStates
>;

/** What a `ChatComposer`'s options call the standalone composer's `onSubmit` and `onMicrophone`. */
const CHAT_ALIASES: Readonly<Record<string, string>> = {
  onSubmit: 'onSend',
  onMicrophone: 'onMicPress',
};

/** What a key in the composer's field is, as `composerEnterSends` reads it. */
export interface ComposerKey {
  readonly key: string;
  readonly shiftKey?: boolean;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly isComposing?: boolean;
  readonly keyCode?: number;
}

/**
 * Whether Enter in the composer's field sends: with a physical keyboard (a fine pointer: a desktop, a laptop, a tablet with its
 * keyboard and trackpad) Enter sends and Shift+Enter (or any other modifier) is a new line; an input method's composition never
 * sends while it composes (`isComposing`, the 229 key code of the keys it holds); on a touch device (a coarse pointer) the on-screen
 * keyboard's Return is a new line and the send button sends, as every phone's messaging app does.
 */
export function composerEnterSends(event: ComposerKey, finePointer: boolean): boolean {
  if (event.key !== 'Enter') return false;
  if (event.isComposing || event.keyCode === 229) return false;
  if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false;
  return finePointer;
}

/** Whether the page is used with a fine pointer (a mouse or a trackpad) rather than a finger: the composer's Enter sends there. */
function hasFinePointer(view: Window | null): boolean {
  const query = view?.matchMedia?.('(pointer: fine)');
  return query ? query.matches : true;
}

/** Bind a public Composer to the standalone view. Only the option that changes invalidates its
 * consumers. The editable textarea keeps its native selection when text and options are updated. */
export function Composer(
  draft: PortableComposerProps['draft'],
  options?: Value<Options>,
): BloomElement {
  const root: BloomElement = el('div', 'bl-composer');
  const inDock = $env({ name: 'inPanelToolbar', defaultValue: false });
  applyAdaptiveControls(root);
  const adaptive = $env({ name: 'adaptiveControls', defaultValue: false });
  const target = root.ownerDocument.defaultView?.matchMedia?.(adaptiveControlQuery);
  const [compact, setCompact] = $signal(target?.matches ?? false);
  const resize = (event: MediaQueryListEvent) => setCompact(event.matches);
  target?.addEventListener?.('change', resize);
  onCleanup(() => target?.removeEventListener?.('change', resize));
  root.addEventListener('mousedown', (event) => {
    if (
      event.target instanceof Element &&
      event.target.closest('button') &&
      root.querySelector('textarea:focus')
    )
      event.preventDefault();
  });
  // Typed loosely on purpose: a mapped type over every option's `Child` is a union too complex for the compiler to represent.
  type Overrides = Partial<Record<keyof Options, Value<unknown>>>;
  const [overrides, setOverrides] = $signal<Overrides>({});
  function read<K extends keyof Options>(key: K): Options[K] {
    const fromModifier = overrides()[key] as unknown as Value<Options[K]> | undefined;
    if (fromModifier !== undefined) return $v<Options[K]>(fromModifier);
    const given = $v(options) as Record<string, unknown> | undefined;
    // A `ChatComposer`'s handlers are named `onSend` and `onMicPress` (`portable_composer::canonical`).
    return (given?.[key] ??
      (CHAT_ALIASES[key] === undefined ? undefined : given?.[CHAT_ALIASES[key]!])) as Options[K];
  }
  const [light, setLight] = $signal<
    { corner: Value<string | number | undefined>; paused: Value<boolean> } | undefined
  >(undefined);
  const override = <K extends keyof Options>(key: K, value: Value<Options[K]>) => {
    setOverrides({ ...untrack(overrides), [key]: value });
  };
  // The layout asks which slots are populated and then renders their views.
  // Read each factory once. A modifier on the field must not recreate its menu.
  const leading = $derive(() => $v(options)?.leading);
  const modeControl = $derive(() => $v(options)?.modeControl);
  const trailing = $derive(() => $v(options)?.trailing);
  const emptyAction = $derive(() => $v(options)?.emptyAction);
  const submit = (text: string) => {
    const send = read('onSubmit');
    if (!send) return;
    const field = root.querySelector('textarea');
    if (field?.value === text) markEditorAction(field, 'submit');
    return send(text);
  };
  // Enter in the field (`composerEnterSends`): sends what the send button would, when it would (something to send, not busy, not
  // disabled); a new line otherwise only where the platform's Return is one (a touch keyboard, Shift+Enter).
  root.addEventListener(
    'keydown',
    (event) => {
      const field = event.target;
      if (
        !(field instanceof HTMLTextAreaElement) ||
        !root.contains(field) ||
        event.defaultPrevented
      )
        return;
      if (!composerEnterSends(event, hasFinePointer(root.ownerDocument.defaultView))) return;
      event.preventDefault();
      const tiles = read('attachments');
      const text = field.value;
      if (read('busy') || read('disabled')) return;
      if (text.trim().length === 0 && !read('hasAttachments') && !tiles?.length) return;
      submit(text);
      // In the capture phase: the field stops its keys from reaching what is around it.
    },
    true,
  );
  root.$own = {
    layout: (v: Value<string>) => override('layout', v),
    expandOnFocus: (v: Value<boolean>) => override('expandOnFocus', v),
    maxLines: (v: Value<number>) => override('maxLines', v),
    autoGrow: (v: Value<boolean>) => override('autoGrow', v),
    disabled: (v: Value<boolean> = true) => override('disabled', v),
    // `.autoFocus()`: the field takes the focus when the composer appears, in a sheet once it has finished opening (`whenPresented`).
    autoFocus: (v: Value<boolean> = true) => override('autoFocus', v),
    placeholder: (v: Value<string>) => override('placeholder', v),
    onSubmit: (send: (text: string) => void) => override('onSubmit', send),
    // `.aliaLight(corner, paused)`: the composer lights its own card (`PortableComposer`'s `lit`), with the card's corner and
    // size as drawn, never this column round it (the suggestions over the card stay unlit). `none` is no light.
    aliaLight: (corner: Value<string | number | undefined>, paused: Value<boolean> = false) => {
      setLight({ corner, paused });
    },
  };
  insert(
    root,
    PortableComposer({
      draft,
      dockEdge: islandEdge,
      get dockActionEdge() {
        return adaptive() && compact() ? outerDiscEdge : controlEdge;
      },
      get inDock() {
        return inDock();
      },
      get layout() {
        return read('layout') ?? 'chat';
      },
      get expandOnFocus() {
        return read('expandOnFocus') ?? false;
      },
      get maxLines() {
        return read('maxLines') ?? 8;
      },
      get autoGrow() {
        return read('autoGrow') ?? true;
      },
      get placeholder() {
        return read('placeholder') ?? 'Message';
      },
      get sendLabel() {
        return read('sendLabel') ?? (inDock() ? bloomWord('send') : 'Send message');
      },
      stopLabel: 'Stop generating',
      get microphoneLabel() {
        return read('microphoneLabel') ?? 'Voice message';
      },
      get onMicrophone() {
        return read('onMicrophone');
      },
      get accessoryLabel() {
        return read('accessoryLabel') ?? '';
      },
      get onAccessory() {
        return read('onAccessory');
      },
      get disabled() {
        return read('disabled') ?? false;
      },
      get busy() {
        return read('busy') ?? false;
      },
      get onEditorFocus() {
        return read('onEditorFocus');
      },
      get onSubmit() {
        return read('onSubmit') ? submit : undefined;
      },
      get onStop() {
        return read('onStop');
      },
      get leading() {
        return leading();
      },
      get modeControl() {
        return modeControl();
      },
      get compactModeControl() {
        return read('compactModeControl');
      },
      get trailing() {
        return trailing();
      },
      get emptyAction() {
        return emptyAction();
      },
      // The pill's states, drawn from the options that name them (`attachments`, `suggestions`, `recording`).
      get above() {
        const tiles = read('attachments');
        return tiles && tiles.length > 0
          ? ComposerTiles(tiles, read('onRemoveAttachment'))
          : read('above');
      },
      get outside() {
        const rows = read('suggestions');
        if (!rows?.length) return undefined;
        const select = read('onSelectSuggestion');
        if (!select) return ComposerSuggestionRows(rows);
        return ComposerSuggestionRows(rows, (item, index) => {
          const field = root.querySelector('textarea');
          if (field?.value === '') markEditorAction(field, 'suggestion');
          return select(item, index);
        });
      },
      // With files waiting the action is send, even while the draft is empty.
      get hasAttachments() {
        const tiles = read('attachments');
        return !!tiles?.length || !!read('hasAttachments');
      },
      get lit() {
        const given = light();
        return given !== undefined && $v(given.corner) != null;
      },
      get litPaused() {
        const given = light();
        return given !== undefined && Boolean($v(given.paused));
      },
      get recordingRow() {
        if (!read('recording')) return undefined;
        return ComposerRecordingRow(read('levels') ?? [], {
          onCancel: read('onCancelRecording'),
          onStop: read('onStopRecording'),
          onSend: read('onSendRecording'),
        });
      },
    }),
  );
  // An autofocus request (for example, replying to a message) must not
  // replace a live editor, its caret or its composition when it changes.
  let requested = false;
  effect(() => {
    const next = read('autoFocus') ?? false;
    if (requested === next) return;
    requested = next;
    const input = root.querySelector('textarea');
    if (!input) return;
    input.autofocus = next;
    if (next) focusFieldWhenPresented(input, () => requested);
  });
  return root;
}

/** `ChatComposer($draft, { onSend, onMicPress, placeholder, maxLines })`: the chat bar, which is the composer in its `chat` layout. */
export const ChatComposer = Composer;

/** When a composer that was open was taken down (performance.now), for the one that replaces it. */
let openComposerLeftAt = -Infinity;
const HANDOFF_MS = 500;

/** A single editor, accessory and submit slot. CSS owns the interruptible layout animation.
 * Only the intrinsic action geometry is observed, which also covers font scaling and Stop. */
export function ComposerFocusLayout(
  editor: Child,
  accessory: Child,
  action: Child,
  collapsed?: Child,
): BloomElement {
  // Padding belongs outside the positioning box, including beside the anchored action.
  const surface = el('div', 'bl-focus-composer-surface');
  const root = el('div', 'bl-focus-composer');
  surface.append(root);
  const field = el('div', 'bl-focus-composer-field');
  const reveal = el('div', 'bl-focus-composer-reveal');
  const clip = el('div', 'bl-focus-composer-clip');
  const toolbar = el('div', 'bl-focus-composer-toolbar');
  const submit = el('div', 'bl-focus-composer-submit');
  insert(field, editor);
  insert(toolbar, accessory);
  insert(submit, action);
  // The pill's start (the add button) stays at the foot of the pill, folded or focused, as in the React pill: the field
  // makes room for it while folded and takes the whole line above the toolbar row once focus enters, where the mode
  // control (the accessory) fades in after it.
  // The composer is open while the focus is in it, and also while a menu it opened holds the focus (the mode control's list is in the
  // overlay layer, so the focus leaves the composer without the person having left it). A popup of its own is a control with
  // `aria-expanded="true"` inside it. Held is decided after the focus has landed; it ends with a click outside, the end of the
  // menu with the focus gone, or Escape, and not with the focus going to the menu.
  let held = false;
  const setHeld = (next: boolean) => {
    if (held === next) return;
    held = next;
    root.toggleAttribute('data-held', held);
    reveal.inert = !held;
    if (collapsed !== undefined) {
      field.style.paddingInlineStart = held
        ? '0px'
        : 'calc(var(--bl-composer-start-width, 0px) + 10px)';
    }
  };
  const owns = () =>
    root.contains(root.ownerDocument.activeElement) ||
    root.querySelector('[aria-expanded="true"]') !== null;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let popup = false;
  const popupOpen = () => root.querySelector('[aria-expanded="true"]') !== null;
  const settle = () => {
    clearTimeout(pending);
    pending = setTimeout(() => {
      const was = popup;
      popup = popupOpen();
      const doc = root.ownerDocument;
      // A menu of the composer closed and its control went with it (choosing the mode rebuilds the control), so the focus fell to the
      // page: it goes back to the field, where the person was typing, and the composer never lets go. A press on the page leaves the
      // focus where the press put it.
      if (was && !popup && held && (!doc.activeElement || doc.activeElement === doc.body)) {
        root
          .querySelector<HTMLElement>('textarea, input, [contenteditable="true"]')
          ?.focus({ preventScroll: true });
        if (root.contains(doc.activeElement)) return;
      }
      setHeld(owns());
    }, 0);
  };
  if (collapsed !== undefined) {
    const start = el('div', 'bl-focus-composer-start');
    start.style.cssText =
      'position:absolute;inset-inline-start:0;inset-block-end:0;display:flex;align-items:center';
    toolbar.style.paddingInlineStart = 'calc(var(--bl-composer-start-width, 0px) + 6px)';
    field.style.transition =
      'padding-inline-start 200ms ease-out, padding-inline-end 200ms ease-out';
    insert(start, collapsed);
    root.append(start);
    field.style.paddingInlineStart = 'calc(var(--bl-composer-start-width, 0px) + 10px)';
    if (typeof ResizeObserver !== 'undefined') {
      const size = new ResizeObserver(([entry]) => {
        if (entry)
          later(() =>
            root.style.setProperty('--bl-composer-start-width', `${entry.contentRect.width}px`),
          );
      });
      size.observe(start);
      onCleanup(() => size.disconnect());
    }
  }
  // The fading row stops accepting keyboard or accessibility focus as soon as the composer is let go.
  reveal.inert = true;
  root.addEventListener('focusin', () => {
    clearTimeout(pending);
    setHeld(true);
  });
  root.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof globalThis.Node && root.contains(event.relatedTarget))
      return;
    settle();
  });
  // Escape (with no menu of the composer open: that one takes it) lets the composer go.
  root.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (root.querySelector('[aria-expanded="true"]')) return;
      const active = root.ownerDocument.activeElement;
      if (active instanceof HTMLElement && root.contains(active)) {
        active.blur();
        settle();
      }
    },
    true,
  );
  // A menu of the composer closing hands the focus back to its trigger; with the focus nowhere (a click on the page), it lets go.
  if (typeof MutationObserver !== 'undefined') {
    const popups = new MutationObserver(settle);
    popups.observe(root, {
      attributes: true,
      attributeFilter: ['aria-expanded'],
      childList: true,
      subtree: true,
    });
    onCleanup(() => popups.disconnect());
  }
  // A composer rebuilt in place while it was open (choosing the mode rebuilds it) hands its being open and its focus to the one that
  // replaces it: the new one starts open, with the field focused, instead of folding under the person's hand.
  onCleanup(() => {
    clearTimeout(pending);
    if (held) openComposerLeftAt = performance.now();
  });
  const inherits = () => performance.now() - openComposerLeftAt < HANDOFF_MS;
  if (inherits()) setHeld(true);
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      if (!root.isConnected || !inherits()) return;
      openComposerLeftAt = -Infinity;
      setHeld(true);
      const doc = root.ownerDocument;
      if (!doc.activeElement || doc.activeElement === doc.body)
        root
          .querySelector<HTMLElement>('textarea, input, [contenteditable="true"]')
          ?.focus({ preventScroll: true });
    });
  }
  clip.append(toolbar);
  reveal.append(clip);
  root.append(field, reveal, submit);
  if (typeof ResizeObserver !== 'undefined') {
    const size = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      later(() => {
        root.style.setProperty('--bl-composer-action-width', `${width}px`);
        root.style.setProperty('--bl-composer-action-height', `${height}px`);
      });
    });
    size.observe(submit);
    onCleanup(() => size.disconnect());
  }
  return surface;
}

/**
 * What a composer's observer writes from what it measured (the field's room beside the action and the add button), written in the next
 * frame, never inside the observer's callback: the field's size is what Alia's light and the screen's bottom toolbar watch, and a change
 * made inside a `ResizeObserver` callback to what another one watches is the browser's loop. The CSS says the sizes from the first frame
 * (`nodes.css`), so a write here only confirms them.
 */
function later(write: () => void): void {
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(write);
  else write();
}
