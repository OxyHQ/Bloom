import { el, insert, type Child } from './core';
import type { BloomElement } from './nodes';
import {
  ComposerRecordingRow,
  ComposerSuggestionRows,
  ComposerTiles,
  type ComposerSuggestion,
  type ComposerTile,
} from './composer-states';
import { PortableComposer, type PortableComposerProps } from './portable-composer.generated';
import { $signal, $v, onCleanup, type Value } from './reactive';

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
    | 'draft'
    | 'sendLabel'
    | 'stopLabel'
    | 'microphoneLabel'
    | 'above'
    | 'outside'
    | 'recordingRow'
    | 'hasAttachments'
  > &
    PillStates
>;

/** What a `ChatComposer`'s options call the standalone composer's `onSubmit` and `onMicrophone`. */
const CHAT_ALIASES: Readonly<Record<string, string>> = {
  onSubmit: 'onSend',
  onMicrophone: 'onMicPress',
};

/** Bind a public Composer to the standalone view. Only the option that changes invalidates its
 * consumers. The editable textarea keeps its native selection when text and options are updated. */
export function Composer(
  draft: PortableComposerProps['draft'],
  options?: Value<Options>,
): BloomElement {
  const root: BloomElement = el('div', 'bl-composer');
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
  const override = <K extends keyof Options>(key: K, value: Value<Options[K]>) => {
    setOverrides({ ...overrides(), [key]: value });
  };
  root.$own = {
    layout: (v: Value<string>) => override('layout', v),
    expandOnFocus: (v: Value<boolean>) => override('expandOnFocus', v),
    maxLines: (v: Value<number>) => override('maxLines', v),
    autoGrow: (v: Value<boolean>) => override('autoGrow', v),
    disabled: (v: Value<boolean> = true) => override('disabled', v),
    placeholder: (v: Value<string>) => override('placeholder', v),
    onSubmit: (send: (text: string) => void) => override('onSubmit', send),
  };
  insert(
    root,
    PortableComposer({
      draft,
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
      sendLabel: 'Send message',
      stopLabel: 'Stop generating',
      microphoneLabel: 'Voice message',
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
      get onSubmit() {
        return read('onSubmit');
      },
      get onStop() {
        return read('onStop');
      },
      get leading() {
        return read('leading');
      },
      get modeControl() {
        return read('modeControl');
      },
      get compactModeControl() {
        return read('compactModeControl');
      },
      get trailing() {
        return read('trailing');
      },
      get emptyAction() {
        return read('emptyAction');
      },
      // The pill's states, drawn from the options that name them (`attachments`, `suggestions`, `recording`).
      get above() {
        const tiles = read('attachments');
        return tiles && tiles.length > 0
          ? ComposerTiles(tiles, read('onRemoveAttachment'))
          : undefined;
      },
      get outside() {
        const rows = read('suggestions');
        return rows && rows.length > 0
          ? ComposerSuggestionRows(rows, read('onSelectSuggestion'))
          : undefined;
      },
      // With files waiting the action is send, even while the draft is empty.
      get hasAttachments() {
        const tiles = read('attachments');
        return !!tiles && tiles.length > 0;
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
  return root;
}

/** `ChatComposer($draft, { onSend, onMicPress, placeholder, maxLines })`: the chat bar, which is the composer in its `chat` layout. */
export const ChatComposer = Composer;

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
  if (collapsed !== undefined) {
    const start = el('div', 'bl-focus-composer-start');
    start.style.cssText =
      'position:absolute;inset-inline-start:0;inset-block-end:0;display:flex;align-items:center';
    toolbar.style.paddingInlineStart = 'calc(var(--bl-composer-start-width, 0px) + 6px)';
    field.style.transition =
      'padding-inline-start 200ms ease-out, padding-inline-end 200ms ease-out';
    insert(start, collapsed);
    root.append(start);
    const open = (focused: boolean) => {
      field.style.paddingInlineStart = focused
        ? '0px'
        : 'calc(var(--bl-composer-start-width, 0px) + 10px)';
    };
    open(false);
    root.addEventListener('focusin', () => open(true));
    root.addEventListener('focusout', (event) => {
      if (!(event.relatedTarget instanceof globalThis.Node) || !root.contains(event.relatedTarget))
        open(false);
    });
    if (typeof ResizeObserver !== 'undefined') {
      const size = new ResizeObserver(([entry]) => {
        if (entry)
          root.style.setProperty('--bl-composer-start-width', entry.contentRect.width + 'px');
      });
      size.observe(start);
      onCleanup(() => size.disconnect());
    }
  }
  // The fading row stops accepting keyboard or accessibility focus as soon as focus leaves.
  reveal.inert = true;
  root.addEventListener('focusin', () => {
    reveal.inert = false;
  });
  root.addEventListener('focusout', (event) => {
    if (!(event.relatedTarget instanceof globalThis.Node) || !root.contains(event.relatedTarget))
      reveal.inert = true;
  });
  clip.append(toolbar);
  reveal.append(clip);
  root.append(field, reveal, submit);
  if (typeof ResizeObserver !== 'undefined') {
    const size = new ResizeObserver(([entry]) => {
      if (!entry) return;
      root.style.setProperty('--bl-composer-action-width', entry.contentRect.width + 'px');
      root.style.setProperty('--bl-composer-action-height', entry.contentRect.height + 'px');
    });
    size.observe(submit);
    onCleanup(() => size.disconnect());
  }
  return surface;
}
