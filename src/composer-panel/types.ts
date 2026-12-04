import type { KeyboardImageProps } from '../chat-composer/keyboard-content/types';
export type {
  ComposerKeyboardImage,
  KeyboardImageError,
} from '../chat-composer/keyboard-content/types';
import type { ComponentRef, ComponentType, ReactNode, RefObject } from 'react';
import type { StyleProp, TextInput, TextInputKeyPressEvent, ViewStyle } from 'react-native';

import type { ComposerEmojiButtonProps } from '../chat-composer/types';
import type { Props as IconProps } from '../icons/shared';

// ---------------------------------------------------------------------------
//  Permissions
// ---------------------------------------------------------------------------

/** One mode of the permission picker. */
export interface ComposerPanelPermissionOption {
  id: string;
  label: string;
  description: string;
  /** A Bloom icon component (e.g. `RiSpeedUpFill` from `@oxy.so/bloom/icons`). */
  icon: ComponentType<IconProps>;
  /** Draw the glyph mirrored on the vertical axis (branch and route marks). */
  flip?: boolean;
}

// ---------------------------------------------------------------------------
//  Add menu
// ---------------------------------------------------------------------------

export interface ComposerPanelAddMenuRow {
  id: string;
  label: string;
  /**
   * Muted inline description after the label. On a `disabled` row it is the
   * place to say why ("Needs a project"); it is part of the row's name.
   */
  description?: string;
  /** A Bloom icon, drawn in the secondary icon colour. */
  icon?: ComponentType<IconProps>;
  /** Icon box: 20 for "Add" rows (default), 24 for illustrated "Plugins" rows. */
  iconSize?: 20 | 24;
  /** Your own 24px artwork, drawn instead of `icon`. */
  image?: ReactNode;
  /**
   * Draw the row as a SWITCH, ticked or not, instead of an action.
   *
   * Omit it and the row is an action, as every row was before. A host whose
   * menu holds toggles — web search on, deep research off — could otherwise
   * only offer rows that changed something and then looked identical either
   * way.
   */
  checked?: boolean;
  /**
   * The row cannot be chosen: drawn dimmed, announced as disabled, out of the
   * tab order, and pressing it neither selects nor closes the menu.
   */
  disabled?: boolean;
}

export interface ComposerPanelAddMenuGroup {
  label: string;
  rows: ReadonlyArray<ComposerPanelAddMenuRow>;
  /**
   * Draw the group as ONE row that opens its rows in a submenu, instead of a heading over them.
   * For a list that can grow long (a person's skills, their connected apps) and would otherwise
   * push the menu's few common rows out of reach. The row is named by `label`.
   */
  submenu?: boolean;
  /** The icon of the submenu's row; only read when `submenu` is set. */
  icon?: ComponentType<IconProps>;
}

// ---------------------------------------------------------------------------
//  Voice input
// ---------------------------------------------------------------------------

/**
 * Where voice input is. `recording` shows the mic's active treatment and its
 * next press stops; `transcribing` shows it busy and disabled, because the
 * words are on their way and a second press has nothing to act on. The
 * composer only moves between `idle` and `recording` itself; entering
 * `transcribing` is the host's, once its recorder has finished.
 */
export type ComposerVoiceState = 'idle' | 'recording' | 'transcribing';

// ---------------------------------------------------------------------------
//  Attachments
// ---------------------------------------------------------------------------

export type ComposerPanelAttachmentKind =
  | 'image'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'code'
  | 'video';

export interface ComposerPanelAttachment {
  id: string;
  name: string;
  kind: ComposerPanelAttachmentKind;
  /** Thumbnail URI for image tiles. */
  src?: string;
  /** Your own 24px artwork for a non-image tile. Defaults to the kind's Remix file glyph. */
  icon?: ReactNode;
  /**
   * 0–100 draws the upload ring around the tile (closed at 100). Leave it out
   * once the file has landed — that also reveals the dismiss.
   */
  progress?: number;
  /**
   * The upload failed, and why ("Too large", "Network error"). The tile turns
   * to the error surface and shows this in place of the name; the ring and the
   * percentage go (any `progress` is ignored) and the dismiss comes back. With
   * `ComposerPanel`'s `onAttachmentRetry` it also gets a retry button.
   */
  error?: string;
}

// ---------------------------------------------------------------------------
//  Status tab
// ---------------------------------------------------------------------------

export interface ComposerPanelStatusTabProps {
  /** Branch name, beside the (mirrored) merge glyph. */
  branch?: string;
  /** Project folder, beside the folder glyph. */
  project?: string;
  /** Context window used, in percent. Omit to hide the meter. */
  context?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  Model picker
// ---------------------------------------------------------------------------

export interface ModelPickerModel {
  id: string;
  name: string;
}

export interface ModelPickerProvider {
  id: string;
  name: string;
  /**
   * The provider's monochrome mark. Receives the box size (20 or 18 in the rail,
   * 16 on a row) and the mark colour (black at 30%, inverted in dark).
   * Omit it and the rail shows the provider's initial instead.
   */
  logo?: (props: { size: number; color: string }) => ReactNode;
  /** The rail draws some marks at 18px, the rest at 20px. */
  logoSize?: 18 | 20;
  models: ReadonlyArray<ModelPickerModel>;
}

/** The picker's fixed strings. Bloom speaks them in the locale (`BloomProvider locale`); a key here wins. */
export interface ModelPickerLabels {
  /** `'Models'` in English. */
  models?: string;
  /** `'Quick Search'` in English. */
  quickSearch?: string;
  /** `'Search models'` in English. */
  searchPlaceholder?: string;
  /** `'Close search'` in English. */
  closeSearch?: string;
  /** `'No models match'` in English. */
  noMatches?: string;
  /** `'Providers'` in English. */
  providers?: string;
  /** `'Effort'` in English. */
  effort?: string;
  /** `'Auto'` in English — the effort chip with no stop chosen. */
  effortAuto?: string;
  /** `'Faster'` in English. */
  faster?: string;
  /** `'Smarter'` in English. */
  smarter?: string;
}

export interface ModelPickerProps {
  /** Every provider's lineup. The rail lists them in order. */
  providers: ReadonlyArray<ModelPickerProvider>;
  /** Controlled model id. */
  value?: string;
  /** Initial model id when uncontrolled. Defaults to the first provider's first model. */
  defaultValue?: string;
  onValueChange?: (modelId: string) => void;
  /**
   * Controlled effort stop, an index into `effortLevels`. `null` is "no stop
   * chosen" — the chip reads `labels.effortAuto`, the slider commits nothing and
   * the thumb is drawn hollow, so the absence of a choice never looks like one.
   */
  effort?: number | null;
  /** Initial stop when uncontrolled. Default `1` ("Medium"); `null` for no choice. */
  defaultEffort?: number | null;
  /** A stop the reader chose. The picker has no way back to `null`, so it never reports one. */
  onEffortChange?: (effort: number) => void;
  /** The effort stops, "Faster" → "Smarter". Defaults to six stops; `[]` drops the effort axis entirely. */
  effortLevels?: ReadonlyArray<string>;
  labels?: ModelPickerLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  Panel
// ---------------------------------------------------------------------------

/** The panel's fixed strings. Bloom speaks them in the locale (`BloomProvider locale`); a key here wins. */
export interface ComposerPanelLabels {
  /** `'Message'` in English — the prompt's accessible name. */
  message?: string;
  /** `'Add attachment'` in English. */
  add?: string;
  /** `'Add to chat'` in English. */
  addMenu?: string;
  /** `'Permissions'` in English. */
  permissions?: string;
  /** `'Permission mode'` in English. */
  permissionMode?: string;
  /** `'Learn more'` in English. */
  learnMore?: string;
  /** `'Voice input'` in English. */
  voice?: string;
  /** `'Send message'` in English. */
  send?: string;
  /** `'Stop generating'` in English — send's stop state while `busy`. */
  stop?: string;
  /** `'Transcribing'` in English — the mic's name and announcement while `voiceState` is `transcribing`. */
  transcribing?: string;
  /** `'Remove'` in English — prefixed to the file name on a tile's dismiss. */
  remove?: string;
  /** `'Retry'` in English — prefixed to the file name on a failed tile's retry. */
  retry?: string;
}

/** The permission picker's state, shared by `ComposerPanel` and `ComposerPill`. */
export interface ComposerPermissionProps {
  /** Controlled permission id. */
  permission?: string;
  /** Initial permission id when uncontrolled. Default the first mode. */
  defaultPermission?: string;
  onPermissionChange?: (permission: string) => void;
  /** Shows "Learn more" in the permission panel's header and handles its press. */
  onLearnMore?: () => void;
}

/** The two slots a composer docks above itself, shared by `ComposerPanel` and `ComposerPill`. */
export interface ComposerDockProps {
  /**
   * What the agent is waiting on — a `Questionnaire` — docked directly above the composer, in
   * its column and width. A question is asked of the person who is about to type, so it
   * belongs where they are looking, not as a message in the thread; answering it unmounts it.
   */
  question?: ReactNode;

  /** The tab on the composer's top edge — typically `<ComposerPanelStatusTab />`. */
  status?: ReactNode;
}

export interface ComposerPanelProps
  extends KeyboardImageProps,
    ComposerPermissionProps,
    ComposerDockProps {
  /** Show the microphone control. Default true; hide when the host has no voice integration. */
  showVoice?: boolean;
  /** Controlled draft. */
  value?: string;
  /** Initial draft when uncontrolled. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Fires on the send button and on Enter (web; Shift+Enter breaks the line). */
  onSubmit?: (value: string) => void;
  /**
   * Stop the turn in flight. With `busy`, send becomes a stop control that
   * ignores `disabled` — cancelling has to stay possible while typing is not.
   * Without a handler `busy` draws no stop, so the control is never inert.
   */
  onStop?: () => void;
  /** A turn is running: send becomes stop (given `onStop`) and Enter no longer submits. */
  busy?: boolean;
  /** Greys out send while a turn is in flight. Never reaches the stop control. */
  disabled?: boolean;
  /** `'Hi, what do you need today?'` in English. */
  placeholder?: string;

  /** The permission modes. Defaults to four (`COMPOSER_PANEL_PERMISSIONS`, in the locale's language); `[]` hides the picker. */
  permissions?: ReadonlyArray<ComposerPanelPermissionOption>;

  /** The add menu's groups. Defaults to "Add" and "Plugins" rows (in the locale's language); `[]` hides the button. */
  addMenu?: ReadonlyArray<ComposerPanelAddMenuGroup>;
  /** A row of the add menu was chosen. The menu closes itself. */
  onAddMenuSelect?: (rowId: string) => void;

  /** The model catalogue. Omit to hide the model picker. */
  providers?: ReadonlyArray<ModelPickerProvider>;
  /** Controlled model id; see `ModelPicker`. */
  model?: string;
  defaultModel?: string;
  onModelChange?: (modelId: string) => void;
  /** Controlled effort stop; `null` is "no stop chosen". See `ModelPicker`. */
  effort?: number | null;
  defaultEffort?: number | null;
  onEffortChange?: (effort: number) => void;
  /** `[]` drops the effort axis from the picker. */
  effortLevels?: ReadonlyArray<string>;
  modelPickerLabels?: ModelPickerLabels;

  /** Controlled voice-input state: the mic swaps to equalizer bars while `recording`, and is busy and disabled while `transcribing`. */
  voiceState?: ComposerVoiceState;
  /** Initial voice-input state when uncontrolled. Default `idle`. */
  defaultVoiceState?: ComposerVoiceState;
  /** The mic was pressed: `recording` from `idle`, `idle` from `recording`. */
  onVoiceStateChange?: (voiceState: ComposerVoiceState) => void;

  /** Tiles above the prompt. Each one's `progress` drives its upload ring. */
  attachments?: ReadonlyArray<ComposerPanelAttachment>;
  onRemoveAttachment?: (id: string) => void;
  /** Draws a retry button on every tile with an `error`; called with its id. */
  onAttachmentRetry?: (id: string) => void;

  /**
   * Drawn where send would be, while there is nothing to send — no draft and
   * no attachment — and no turn is in flight.
   *
   * An assistant with a voice mode puts its call button here, the slot the
   * thumb is already over; the pill takes the same prop. Omit it and send sits
   * there disabled, as before. A stop always wins over it, and a lone
   * attachment gives the slot back to send: a picture with no caption is a turn.
   */
  emptyAction?: ReactNode;

  /**
   * The field's key events, BEFORE the panel's own Enter rule, so a host can
   * take a key from it — the pill's contract. Calling `preventDefault()` stops
   * the panel acting on that key: a suggestion list over the composer drives
   * the arrows, Enter and Escape this way.
   */
  onKeyPress?: (event: TextInputKeyPressEvent) => void;

  /** The prompt field itself, for focus or a scripted demo. */
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  labels?: ComposerPanelLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface ComposerAttachmentsProps
  extends Omit<ComposerPanelProps, 'attachments' | 'onRemoveAttachment'> {
  /** Files to show. `progress: 0` queues one for the simulated upload. */
  attachments: ReadonlyArray<ComposerPanelAttachment>;
  /** How long one simulated upload takes, in ms. Default 1100. */
  uploadDuration?: number;
  /** Pause before a queued file starts drawing its ring, in ms. Default 240. */
  uploadGap?: number;
  /** The list after a dismiss. */
  onAttachmentsChange?: (attachments: ComposerPanelAttachment[]) => void;
  onUploadComplete?: (attachment: ComposerPanelAttachment) => void;
  /** Fires once every queued file has landed. */
  onAllUploaded?: () => void;
}

// ---------------------------------------------------------------------------
//  Internal: the anchored panel each platform fork provides
// ---------------------------------------------------------------------------

export interface ComposerPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The trigger the panel anchors to. */
  anchorRef: RefObject<unknown>;
  label: string;
  side: 'top' | 'bottom';
  sideOffset: number;
  /**
   * Catch the outside press instead of letting it through. Only the model picker
   * sets it: its effort panel is a SECOND portaled surface, and a non-modal
   * picker would read a press inside that panel as an outside press.
   */
  modal?: boolean;
  /** Use external when the contents already own their scroll viewports. */
  scroll?: 'auto' | 'external';
  /** Panel box: width, radius, padding, shadow… Colours are the caller's. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
  children?: ReactNode;
}

// ---------------------------------------------------------------------------
//  Pill composer
// ---------------------------------------------------------------------------

/** The pill composer's fixed strings. Bloom speaks them in the locale (`BloomProvider locale`); a key here wins. */
export interface ComposerPillLabels {
  /** `'Message'` in English — the field's accessible name. */
  message?: string;
  /** `'Permissions'` in English — the permission panel's name. */
  permissions?: string;
  /** `'Permission mode'` in English — the permission radio group's name. */
  permissionMode?: string;
  /** `'Learn more'` in English. */
  learnMore?: string;
  /** `'Add attachment'` in English. */
  add?: string;
  /** `'Add to chat'` in English. */
  addMenu?: string;
  /** `'Model settings'` in English — the model panel's name. */
  modelSettings?: string;
  /** `'Models'` in English. */
  models?: string;
  /** `'Model'` in English — the radio group's name. */
  modelGroup?: string;
  /** `'Effort'` in English. */
  effort?: string;
  /** `'Auto'` in English — the effort value with no stop chosen. */
  effortAuto?: string;
  /** `'Faster'` in English. */
  faster?: string;
  /** `'Smarter'` in English. */
  smarter?: string;
  /** `'Voice input'` in English. */
  voice?: string;
  /** `'Send message'` in English. */
  send?: string;
  /** `'Stop generating'` in English — send's stop state while `busy`. */
  stop?: string;
  /** `'Transcribing'` in English — the mic's name and announcement while `voiceState` is `transcribing`. */
  transcribing?: string;
  /** `'Remove'` in English — prefixed to the file name on a tile's dismiss. */
  remove?: string;
  /** `'Retry'` in English — prefixed to the file name on a failed tile's retry. */
  retry?: string;
}

export interface ComposerProps
  extends KeyboardImageProps,
    ComposerPermissionProps,
    ComposerDockProps {
  /** In pill layout, give the focused editor its own line and group the actions below it. */
  expandOnFocus?: boolean;
  /** A host-supplied mode control in the same slot as the permission picker. */
  modeControl?: ReactNode;
  /** Use the messaging bar of ChatComposer with the same field, menus and actions. Defaults to 'chat' for Composer and 'pill' for ComposerPill. */
  layout?: 'pill' | 'chat';
  /** With chat layout, the draft’s quote inside the messaging surface. */
  replyPreview?: ReactNode;
  /** A picker inside the chat capsule. Picking inserts at the current selection. */
  renderEmojiPicker?: (insertEmoji: ComposerEmojiButtonProps['onSelectEmoji']) => ReactNode;
  /** Wrap just the chat field in a material, for example a ComposerLoader. */
  renderChatSurface?: (content: ReactNode, radius: number) => ReactNode;
  /** Show the microphone control. Default true; hide when the host has no voice integration. */
  showVoice?: boolean;
  /** Controlled field value. */
  value?: string;
  /** Initial value when uncontrolled. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Fires on the send button and on Enter. */
  onSubmit?: (value: string) => void;
  /**
   * Stop the turn in flight. With `busy`, send becomes a stop control that
   * ignores `disabled` — cancelling has to stay possible while typing is not.
   * Without a handler `busy` draws no stop, so the control is never inert.
   */
  onStop?: () => void;
  /** A turn is running: send becomes stop (given `onStop`) and Enter no longer submits. */
  busy?: boolean;
  /** Greys out send (40%) while a turn is in flight. Never reaches the stop control. */
  disabled?: boolean;
  /** `'Ask me anything'` in English. */
  placeholder?: string;
  /** The shorter placeholder below 640 wide, where the full one clips. `'Ask me'` in English. */
  compactPlaceholder?: string;

  /** The add menu's groups. Default the Composer Panel's "Add" and "Plugins" rows; `[]` hides the button. */
  addMenu?: ReadonlyArray<ComposerPanelAddMenuGroup>;
  onAddMenuSelect?: (rowId: string) => void;

  /**
   * The permission modes — Alia's power levels. Unlike the panel there is NO default set: omit
   * it (or pass `[]`) and the pill stays the compact capsule. Given, a trigger sits after the
   * add button and opens the panel's described, iconed radio list; below 640 wide it shrinks
   * to its icon (still named for the current mode).
   */
  permissions?: ReadonlyArray<ComposerPanelPermissionOption>;

  /**
   * The model menu's lineup. Omit to hide the model button.
   *
   * `{ id, name }` entries are the identity contract `ModelPicker` uses: the
   * menu keys, matches and reports the **id**, and draws the `name`. A bare
   * string is shorthand for `{ id: name, name }` — kept so the display-name form
   * still works, and the only form in which a routing id is a display string.
   */
  models?: ReadonlyArray<string | ModelPickerModel>;
  /** Controlled model **id** (a string entry's id is its name). */
  model?: string;
  /** Initial model id when uncontrolled. Default the first entry's. */
  defaultModel?: string;
  onModelChange?: (modelId: string) => void;
  /**
   * Controlled effort stop, an index into `effortLevels`. `null` is "no stop
   * chosen" — the value reads `labels.effortAuto` and the thumb is drawn hollow.
   */
  effort?: number | null;
  /** Default `1` ("Medium"); `null` for no choice. */
  defaultEffort?: number | null;
  /** A stop the reader chose. The menu has no way back to `null`, so it never reports one. */
  onEffortChange?: (effort: number) => void;
  /** Default the six stops of `MODEL_PICKER_EFFORT_LEVELS`, in the locale's language; `[]` drops the effort half of the menu. */
  effortLevels?: ReadonlyArray<string>;

  /** Controlled voice-input state: the mic swaps to equalizer bars while `recording`, and is busy and disabled while `transcribing`. */
  voiceState?: ComposerVoiceState;
  /** Initial voice-input state when uncontrolled. Default `idle`. */
  defaultVoiceState?: ComposerVoiceState;
  /** The mic was pressed: `recording` from `idle`, `idle` from `recording`. */
  onVoiceStateChange?: (voiceState: ComposerVoiceState) => void;

  /** Tiles above the field, inside the pill, which grows to hold them. Each one's `progress` drives its upload ring. */
  attachments?: ReadonlyArray<ComposerPanelAttachment>;
  onRemoveAttachment?: (id: string) => void;
  /** Draws a retry button on every tile with an `error`; called with its id. */
  onAttachmentRetry?: (id: string) => void;

  /**
   * The pill is in error: its ring turns to the error tone and the field is
   * marked invalid (`aria-invalid` on web). A string is also drawn under the
   * field as the reason and announced assertively; `true` marks the pill
   * without a message. Controlled: the pill never clears it, so a host that
   * wants it gone on the next keystroke clears it in `onValueChange`.
   */
  error?: string | boolean;

  /**
   * Paint the pill's own surface and `shadow-xs`. Defaults to `true` outside a
   * `ComposerLoader`, and `false` inside it because the loader owns the surface.
   * An explicit value overrides that inherited default.
   */
  surface?: boolean;
  /**
   * Put the add, model and mic controls on frosted chips — the
   * agent-working treatment, paired with an active `ComposerLoader`. Each control
   * drops its own paint (480ms) so the light passing behind shows through.
   * Defaults to the nearest loader's active state, otherwise `false`; an explicit
   * value overrides the inherited default.
   */
  frosted?: boolean;

  /**
   * How many lines the pill grows to before the field scrolls instead. Default
   * `8`.
   *
   * The pill is one line at rest and measures its own content as the draft
   * wraps — a composer for an assistant has to hold a paragraph. `1` keeps the
   * fixed single-line box this had before it could grow.
   */
  maxLines?: number;
  /** Grow with the draft up to maxLines. False keeps one visible line and scrolls longer text. Defaults to true. */
  autoGrow?: boolean;

  /**
   * Drawn where send would be, while there is nothing to send — no draft and
   * no attachment — and no turn is in flight.
   *
   * An assistant with a voice mode puts its call button here — the slot the
   * thumb is already over. Omit it and send simply sits there disabled, as
   * before. A lone attachment gives the slot back to send: a picture with no
   * caption is a turn. A stop always wins over it: a turn in flight is the one thing a
   * person has to be able to reach.
   */
  emptyAction?: ReactNode;

  /**
   * The field's key events, BEFORE the composer's own Enter rule, so a host
   * can take a key from it.
   *
   * Calling `preventDefault()` stops the composer acting on that key. That is
   * what a suggestion list over the composer needs: the arrows, Enter and
   * Escape have to drive the list rather than the field, and without this a
   * host could only offer a list its keyboard could not reach.
   */
  onKeyPress?: (event: TextInputKeyPressEvent) => void;

  /** The field itself, for focus or a scripted demo. */
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>;
  labels?: ComposerPillLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  Status bar
// ---------------------------------------------------------------------------

export interface ComposerStatusBarFolder {
  /** Muted path prefix, e.g. `users/desktop/`. */
  prefix: string;
  name: string;
}

export interface ComposerStatusBarLabels {
  /** `'Local Folders'` in English. */
  folders?: string;
  /** `(percent) => \`Context ${percent}%\`` in English. */
  context?: (percent: number) => string;
}

export interface ComposerStatusBarProps {
  /** Branch name beside the mirrored merge glyph. Omit to hide. */
  branch?: string;
  onBranchPress?: () => void;
  /** The folder menu's rows. Omit to hide the project item. */
  folders?: ReadonlyArray<ComposerStatusBarFolder>;
  /** Controlled folder (by `name`). */
  folder?: string;
  /** Initial folder when uncontrolled. Default the first. */
  defaultFolder?: string;
  onFolderChange?: (name: string) => void;
  /** Agent mode on the right (∞ + a dropdown caret). Omit to hide. */
  mode?: string;
  onModePress?: () => void;
  /** Context window used, in percent. Omit to hide the meter. */
  context?: number;
  labels?: ComposerStatusBarLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** The original pill entry uses the same properties as Composer. */
export type ComposerPillProps = ComposerProps;
