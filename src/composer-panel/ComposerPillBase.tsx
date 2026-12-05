import {
  compactInputHeight,
  inlineInputGap,
  inlineInputInset,
  inlineInputLineHeight as LINE_HEIGHT,
} from '../chat-composer/composer-bar.generated';
import { useKeyboardImage } from '../chat-composer/keyboard-content/use-keyboard-image';
import { ChatComposerBar, ChatComposerControl } from '../chat-composer/ChatComposerBar';
import { composerAction, composerLineLimit } from '../chat-composer/composer-bar.generated';
import { CHAT_FIELD_RADIUS, separatedChatFieldSlot } from '../chat-composer/bar-layout';
import { useComposerLoaderPaint, useReportComposerRadius } from '../composer-loader/context';
import { useComposerButton } from './context';
import { COMPOSER_BUTTON_LAYOUT } from './button-layout';
import { Surface } from '../surface';
import { InputPlate } from '../text-field/InputPlate';
import React, {
  type ComponentRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { SurfacePaint } from '../surface/SurfacePaint';
import { useResolvedSurface } from '../surface/use-resolved-surface';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import {
  Pressable,
  Platform,
  StyleSheet,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type TextInputKeyPressEvent,
  type ViewProps,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useControllableState } from '../hooks/use-controllable-state';
import { useIntrinsicFieldSizing, useTextareaAutosize } from '../hooks/use-textarea-autosize';
import { RiArrowDownSLine } from '../icons/remix/RiArrowDownSLine';
import { RiErrorWarningLine } from '../icons/remix/RiErrorWarningLine';
import { useCommonMessages } from '../locale/common-messages';
import { useMessages } from '../locale/messages';
import { RadioIndicator } from '../radio-indicator';
import type { WebCssStyle } from '../styles/web-view-style';
import { useTheme } from '../theme/use-theme';
import { Text, TYPE_SCALE } from '../typography';
import { AddMenu } from './AddMenu';
import { AttachmentStrip } from './AttachmentStrip';
import { Collapsible } from '../collapsible';
import { ComposerDock } from './ComposerDock';
import { MicButton, SendButton, StopButton } from './ComposerControls';
import { ComposerFocusRows } from './ComposerFocusRows';
import { ComposerTrailingActions } from './ComposerTrailingActions';
import { PermissionMenu } from './PermissionMenu';
import { useComposerPopover } from './context';
import { EffortSlider } from './EffortSlider';
import { useAttachmentLabels } from './use-attachment-labels';
import {
  ATTACHMENTS_REVEAL,
  composerAddMenu,
  isComposerEmpty,
  CONTROL_SIZE,
  DEFAULT_EFFORT,
  EFFORT_WIDTH,
  resolveComposerPalette,
  type ComposerPalette,
} from './shared';
import { COMPOSER_PANEL_MESSAGES } from './messages';
import type {
  ComposerPanelLabels,
  ComposerPillLabels,
  ComposerPillProps,
  ComposerVoiceState,
  ModelPickerModel,
} from './types';
import { useComposerWebCss } from './web-hooks';
import { IS_WEB } from '../styles/platform';
import { dataHook } from '../styles/data-hook';
import { useEnteredPresence } from '../surface/use-surface-presence';
import { useInteractionState } from '../hooks/use-interaction-state';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { BREAKPOINTS } from '../styles/breakpoints';

const EASE = Easing.bezier(0.25, 0.1, 0.25, 1);
const EASE_OUT = Easing.bezier(0, 0, 0.58, 1);
const FROST_MS = 480;
/** `max-width: 639px`, until the pill has measured itself. */
const COMPACT_WIDTH = BREAKPOINTS.sm;
/**
 * The pill's own width below which it goes compact (the short placeholder and an
 * icon-only model picker). Its own width, not the window's: a pill in a narrow
 * panel of a wide window wrapped "Ask me anything" onto two lines beside the picker.
 */
const COMPACT_PILL_WIDTH = 560;
/** The inner controls are centered within a one-line input. */
const PILL_INSET = (compactInputHeight - CONTROL_SIZE) / 2;
/** One line of `body-regular`, which is what the field was fixed at. */

/** Shared surface paint behind an explicitly frosted control; fades with its existing transition. */
function FrostedChip({ shown, radius, dark }: { shown: boolean; radius: number; dark: boolean }) {
  const reducedMotion = usePrefersReducedMotion();
  const opacity = useSharedValue(shown ? 1 : 0);
  const [mounted, setMounted] = useState(shown);
  useEffect(() => {
    if (shown) setMounted(true);
    opacity.value = reducedMotion
      ? shown
        ? 1
        : 0
      : withTiming(shown ? 1 : 0, { duration: FROST_MS, easing: EASE });
    if (!shown) {
      const timer = setTimeout(() => setMounted(false), reducedMotion ? 0 : FROST_MS);
      return () => clearTimeout(timer);
    }
  }, [shown, reducedMotion, opacity]);
  // The paint fades through its presence on the web, never an opacity above it
  // (a backdrop root would cut off the very blur the chip exists for).
  const fade = useAnimatedStyle(() => (IS_WEB ? {} : { opacity: opacity.value }), [opacity]);
  const [settledShown, setSettledShown] = useState(shown);
  if (!shown && settledShown) setSettledShown(false);
  const entered = useEnteredPresence(shown, mounted);
  const presence = shown && (settledShown || entered) ? 1 : 0;
  if (!mounted) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
      <SurfacePaint
        fill={`rgba(255, 255, 255, ${dark ? 0.06 : 0.12})`}
        radius={radius}
        presence={IS_WEB ? presence : undefined}
        presenceMs={reducedMotion ? 0 : FROST_MS}
      />
    </Animated.View>
  );
}

/** A chevron that turns to `degrees` over 200ms `ease`. */
function TurningChevron({ degrees, color }: { degrees: number; color: string }) {
  const reducedMotion = usePrefersReducedMotion();
  const rotation = useSharedValue(degrees);
  useEffect(() => {
    rotation.value = reducedMotion ? degrees : withTiming(degrees, { duration: 200, easing: EASE });
  }, [degrees, reducedMotion, rotation]);
  const style = useAnimatedStyle(
    () => ({ transform: [{ rotate: `${rotation.value}deg` }] }),
    [rotation],
  );
  return (
    <Animated.View style={[{ width: 18, height: 18, flexShrink: 0 }, style]}>
      <RiArrowDownSLine width={18} height={18} fill={color} />
    </Animated.View>
  );
}

/** The effort value after "Effort", blurring in (350ms ease-out) each time it changes. */
function EffortValue({ value, color }: { value: string; color: string }) {
  const reducedMotion = usePrefersReducedMotion();
  const progress = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reducedMotion) return;
    progress.value = 0;
    progress.value = withTiming(1, { duration: 350, easing: EASE_OUT });
  }, [value, reducedMotion, progress]);
  const style = useAnimatedStyle(
    () => ({
      opacity: progress.value,
      ...(IS_WEB
        ? { filter: progress.value >= 1 ? 'none' : `blur(${4 * (1 - progress.value)}px)` }
        : null),
    }),
    [progress],
  );
  return (
    <Animated.View style={style}>
      <Text variant="body-medium" style={{ color }}>
        {value}
      </Text>
    </Animated.View>
  );
}

function ModelRow({
  name,
  selected,
  onPress,
  palette,
}: {
  name: string;
  selected: boolean;
  onPress: () => void;
  palette: ComposerPalette;
}) {
  const { state: hovered, onIn: onHoverIn, onOut: onHoverOut } = useInteractionState();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      {...dataHook('bloomComposerRow')}
      accessibilityRole="radio"
      accessibilityLabel={name}
      aria-checked={selected}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={{
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        padding: 8,
        borderRadius: 10,
        backgroundColor: selected || hovered || focused ? palette.hover : 'transparent',
        cursor: 'pointer',
      }}
    >
      <Text variant="body-medium" numberOfLines={1} style={{ flexShrink: 1, color: palette.text }}>
        {name}
      </Text>
      <View pointerEvents="none">
        <RadioIndicator selected={selected} size={14} />
      </View>
    </Pressable>
  );
}

/**
 * The composer's model button and its "Models / Effort" panel: a 32-tall trigger (radius 12, py 6 / pr 4 / pl 8, primary-hover on
 * hover) with the model in body-medium text-secondary and an 18px chevron that
 * turns over while open, opening a 266px panel upward (radius 16, 1px border,
 * p 10, shadow-dropdown):
 *
 *   models   pt 4, label → rows 6: "Models" (pl 8, body-medium secondary), then a
 *            radio row per model — p 8, radius 10, body-medium primary + 14px
 *            radio, primary-hover while selected or hovered, 4 apart. Rows key,
 *            match and report by id; a string entry is its own id
 *   effort   only with stops to choose from — no `effortLevels`, no divider and
 *            no slider, rather than a slider that cannot commit
 *   divider  full bleed (−10 each side), 7 above, 12 below
 *   effort   "Effort <value>" (the value text-primary, blurring in on change),
 *            Faster / Smarter (body-2-medium secondary, px 8 / pt 8 / pb 3) and
 *            the six-stop slider in px 8 / pb 8
 *
 * Choosing a model closes the panel; nudging effort leaves it open.
 */
function ModelMenu({
  models,
  modelId,
  onModelChange,
  effort,
  onEffortChange,
  levels,
  labels,
  palette,
  triggerPalette,
  onTriggerLayout,
  testID,
}: {
  models: ReadonlyArray<ModelPickerModel>;
  modelId: string;
  onModelChange: (modelId: string) => void;
  effort: number | null;
  onEffortChange: (effort: number) => void;
  levels: ReadonlyArray<string>;
  labels: Required<ComposerPillLabels>;
  palette: ComposerPalette;
  triggerPalette: ComposerPalette;
  onTriggerLayout?: (width: number) => void;
  testID?: string;
}) {
  const Button = useComposerButton();
  const Popover = useComposerPopover();
  const triggerRef = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState(false);
  // An id with no entry (a model the lineup no longer carries) shows as itself
  // rather than as an empty trigger.
  const modelName = models.find((entry) => entry.id === modelId)?.name ?? modelId;
  const hasEffort = levels.length > 0;
  const triggerStyle: WebCssStyle = {
    // At least 32, never exactly: a fixed height clips the name at the largest
    // system font.
    minHeight: 32,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    borderRadius: 12,
    paddingTop: 6,
    paddingBottom: 6,
    paddingRight: 4,
    paddingLeft: 8,
    cursor: 'pointer',
    '--bloom-composer-ring': palette.focusRing,
  };
  return (
    <>
      <Button
        appearance="plain"
        tone="neutral"
        ref={triggerRef}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={modelName}
        aria-expanded={open}
        aria-haspopup="dialog"
        onPress={() => setOpen(!open)}
        onLayout={(event) => onTriggerLayout?.(event.nativeEvent.layout.width)}
        style={[COMPOSER_BUTTON_LAYOUT, triggerStyle]}
      >
        <Text
          variant="body-medium"
          numberOfLines={1}
          style={{ paddingLeft: 2, paddingRight: 2, color: palette.textSecondary }}
        >
          {modelName}
        </Text>
        <TurningChevron degrees={open ? 180 : 0} color={palette.iconSecondary} />
      </Button>

      <Popover
        open={open}
        onOpenChange={setOpen}
        anchorRef={triggerRef}
        label={labels.modelSettings}
        side="top"
        sideOffset={8}
        testID={testID ? `${testID}-panel` : undefined}
        style={{
          width: EFFORT_WIDTH,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: palette.border,
          backgroundColor: palette.surface,
          padding: 10,
          boxShadow: palette.shadowDropdown,
          gap: 0,
        }}
      >
        <View style={{ width: '100%', flexDirection: 'column', gap: 6, paddingTop: 4 }}>
          <Text variant="body-medium" style={{ paddingLeft: 8, color: palette.textSecondary }}>
            {labels.models}
          </Text>
          <View
            collapsable={false}
            role="radiogroup"
            accessibilityLabel={labels.modelGroup}
            style={{ width: '100%', flexDirection: 'column', gap: 4 }}
          >
            {models.map((entry) => (
              <ModelRow
                key={entry.id}
                name={entry.name}
                selected={entry.id === modelId}
                palette={palette}
                onPress={() => {
                  onModelChange(entry.id);
                  setOpen(false);
                }}
              />
            ))}
          </View>
        </View>
        {hasEffort ? (
          <>
            <View
              style={{
                height: 1,
                marginLeft: -10,
                marginRight: -10,
                marginTop: 7,
                marginBottom: 12,
                backgroundColor: palette.border,
              }}
            />
            <View style={{ width: '100%', flexDirection: 'column' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 8 }}>
                <Text variant="body-medium" style={{ color: palette.textSecondary }}>
                  {`${labels.effort} `}
                </Text>
                <EffortValue
                  value={
                    effort === null ? labels.effortAuto : (levels[effort] ?? labels.effortAuto)
                  }
                  color={palette.text}
                />
              </View>
              <View style={{ width: '100%', flexDirection: 'column', gap: 4 }}>
                <View
                  style={{
                    width: '100%',
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingLeft: 8,
                    paddingRight: 8,
                    paddingTop: 8,
                    paddingBottom: 3,
                  }}
                >
                  <Text variant="body-2-medium" style={{ color: palette.textSecondary }}>
                    {labels.faster}
                  </Text>
                  <Text variant="body-2-medium" style={{ color: palette.textSecondary }}>
                    {labels.smarter}
                  </Text>
                </View>
                <View style={{ width: '100%', paddingLeft: 8, paddingRight: 8, paddingBottom: 8 }}>
                  <EffortSlider
                    value={effort}
                    onChange={onEffortChange}
                    levels={levels}
                    label={labels.effort}
                    unsetLabel={labels.effortAuto}
                    palette={palette}
                  />
                </View>
              </View>
            </View>
          </>
        ) : null}
      </Popover>
    </>
  );
}

/**
 * The AI chat's pill composer (the reference's `Composer` and the frosted composer):
 *
 *   pill      52 tall, full radius, p 8, gap 10; background-primary + shadow-xs
 *             (`surface`)
 *   add       36 disc on the chat's semantic add surface (one step
 *             darker hovered) whose plus turns 45° while the 361px menu is open
 *   field     20 tall, flex 1, body-regular text-primary, accent-500 caret,
 *             placeholder text-tertiary ("Ask me anything", "Ask me" under 640);
 *             unfocused on web, its last 32px fade into the pill
 *   model     the model menu trigger (see `ModelMenu`)
 *   controls  pl 6, gap 8: the bordered mic (dancing accent bars while
 *             listening) and the `bg-button-primary` send disc — which becomes
 *             the stop disc while `busy`, outside `disabled`'s reach
 *
 * `frosted` drops the add, model and mic paint (480ms) onto frosted chips, so an
 * active `ComposerLoader` behind the pill shows through them.
 */
export function ComposerPillBase({
  plateSurface = Surface,
  layout = 'pill',
  expandOnFocus = false,
  replyPreview,
  modeControl,
  renderEmojiPicker,
  renderChatSurface,
  value,
  defaultValue = '',
  onValueChange,
  onSubmit,
  onStop,
  busy = false,
  disabled = false,
  placeholder: placeholderProp,
  compactPlaceholder: compactPlaceholderProp,
  addMenu: addMenuProp,
  onAddMenuSelect,
  permissions,
  permission,
  defaultPermission,
  onPermissionChange,
  onLearnMore,
  question,
  status,
  models,
  model,
  defaultModel,
  onModelChange,
  effort,
  defaultEffort = DEFAULT_EFFORT,
  onEffortChange,
  effortLevels: effortLevelsProp,
  voiceState,
  defaultVoiceState = 'idle',
  onVoiceStateChange,
  showVoice,
  attachments,
  onRemoveAttachment,
  onAttachmentRetry,
  error,
  surface: surfaceProp,
  frosted: frostedProp,
  inputRef,
  onKeyboardImage,
  onKeyboardImageError,
  keyboardImageScope,
  labels: labelOverrides,
  style,
  maxLines = 8,
  autoGrow = true,
  emptyAction,
  onKeyPress: onKeyPressProp,
  testID,
}: ComposerPillProps & { plateSurface?: typeof Surface }) {
  const loaderActive = useComposerLoaderPaint();
  const surface = surfaceProp ?? loaderActive === undefined;
  const frosted = frostedProp ?? loaderActive ?? false;
  useComposerWebCss();
  const theme = useTheme();
  const palette = useMemo(() => resolveComposerPalette(theme), [theme]);
  const { messages } = useMessages(COMPOSER_PANEL_MESSAGES);
  const common = useCommonMessages();
  const labels = useMemo<Required<ComposerPillLabels>>(
    () => ({
      message: messages.message,
      permissions: messages.permissions,
      permissionMode: messages.permissionMode,
      learnMore: messages.learnMore,
      add: messages.add,
      addMenu: messages.addMenu,
      modelSettings: messages.modelSettings,
      models: messages.models,
      modelGroup: messages.modelGroup,
      effort: messages.effort,
      effortAuto: messages.effortAuto,
      faster: messages.faster,
      smarter: messages.smarter,
      voice: messages.voice,
      send: messages.send,
      stop: messages.stop,
      transcribing: messages.transcribing,
      remove: common.remove,
      retry: common.retry,
      ...labelOverrides,
    }),
    [messages, common, labelOverrides],
  );
  const { removeFileLabel, retryFileLabel } = useAttachmentLabels(labelOverrides);
  // `AddMenu` and `PermissionMenu` read the panel's label set.
  const addMenuLabels = useMemo<Required<ComposerPanelLabels>>(
    () => ({
      message: labels.message,
      add: labels.add,
      addMenu: labels.addMenu,
      permissions: labels.permissions,
      permissionMode: labels.permissionMode,
      learnMore: labels.learnMore,
      voice: labels.voice,
      send: labels.send,
      stop: labels.stop,
      transcribing: labels.transcribing,
      remove: labels.remove,
      retry: labels.retry,
    }),
    [labels],
  );
  const chat = layout === 'chat';
  const placeholder = placeholderProp ?? (chat ? messages.message : messages.pillPlaceholder);
  const compactPlaceholder =
    compactPlaceholderProp ?? (chat ? placeholder : messages.pillCompactPlaceholder);
  const addMenu = useMemo(() => addMenuProp ?? composerAddMenu(messages), [addMenuProp, messages]);
  const effortLevels: ReadonlyArray<string> = effortLevelsProp ?? messages.effortLevels;
  const { width: windowWidth, fontScale } = useWindowDimensions();
  const [compact, setCompact] = useState<boolean | null>(null);
  const isCompact = compact ?? windowWidth < COMPACT_WIDTH;
  const measuredWidth = useRef<number | null>(null);
  const selectionRef = useRef({ start: 0, end: 0 });

  const [text, setText] = useControllableState<string>({
    value,
    defaultValue,
    onChange: onValueChange,
  });
  const [voice, setVoice] = useControllableState<ComposerVoiceState>({
    value: voiceState,
    defaultValue: defaultVoiceState,
    onChange: onVoiceStateChange,
  });
  const lineup = useMemo(() => normalizeModels(models ?? []), [models]);
  const [modelId, setModel] = useControllableState<string>({
    value: model,
    defaultValue: defaultModel ?? lineup[0]?.id ?? '',
    onChange: onModelChange,
  });
  const [effortValue, setEffort] = useControllableState<number | null>({
    value: effort,
    defaultValue: defaultEffort,
    // The menu can only ever land on a stop; `null` is the caller's to hold.
    onChange: (next) => {
      if (next !== null) onEffortChange?.(next);
    },
  });
  const [focused, setFocused] = useState(false);
  /**
   * The field's measured content height, from `onContentSizeChange`.
   *
   * Measured rather than counted: a draft wraps, so the number of LINES is not
   * the number of newlines, and only the field knows how its own text laid out.
   */
  const [contentHeight, setContentHeight] = useState(LINE_HEIGHT);
  const [modelWidth, setModelWidth] = useState(0);

  const setKeyboardEditor = useKeyboardImage(
    onKeyboardImage,
    onKeyboardImageError,
    keyboardImageScope,
  );
  const fieldRef = useRef<ComponentRef<typeof TextInput> | null>(null);
  const setFieldRef = useCallback(
    (node: ComponentRef<typeof TextInput> | null) => {
      fieldRef.current = node;
      setKeyboardEditor(node);
      if (inputRef)
        (inputRef as React.MutableRefObject<ComponentRef<typeof TextInput> | null>).current = node;
    },
    [inputRef, setKeyboardEditor],
  );

  const [emojiEdit, setEmojiEdit] = useState<{
    before: string;
    text: string;
    caret: number;
    focus: boolean;
  } | null>(null);
  const hasFocused = useRef(false);
  const insertEmoji = useCallback(
    (emoji: string, { focus = true }: { focus?: boolean } = {}) => {
      if (!emoji) return;
      const input = fieldRef.current;
      const webField = IS_WEB ? (input as unknown as HTMLTextAreaElement | null) : null;
      // Repeated picks can arrive before the next animation frame restores the DOM selection.
      const pendingCaret = emojiEdit?.text === text ? emojiEdit.caret : undefined;
      const from =
        pendingCaret ??
        (hasFocused.current
          ? (webField?.selectionStart ?? selectionRef.current.start)
          : text.length);
      const to =
        pendingCaret ??
        (hasFocused.current ? (webField?.selectionEnd ?? selectionRef.current.end) : text.length);
      const start = Math.min(text.length, Math.max(0, Math.min(from, to)));
      const end = Math.min(text.length, Math.max(start, from, to));
      const next = text.slice(0, start) + emoji + text.slice(end);
      const caret = start + emoji.length;
      setEmojiEdit({ before: text, text: next, caret, focus });
      setText(next);
    },
    [text, setText, emojiEdit],
  );
  useLayoutEffect(() => {
    if (!emojiEdit) return;
    if (emojiEdit.text !== text) {
      if (emojiEdit.before !== text) setEmojiEdit(null);
      return;
    }
    const frame = requestAnimationFrame(() => {
      const input = fieldRef.current;
      setEmojiEdit(null);
      if (!input) return;
      const { caret } = emojiEdit;
      selectionRef.current = { start: caret, end: caret };
      if (emojiEdit.focus) input.focus();
      if (IS_WEB) (input as unknown as HTMLTextAreaElement).setSelectionRange(caret, caret);
      else input.setSelection(caret, caret);
    });
    return () => cancelAnimationFrame(frame);
  }, [text, emojiEdit]);

  // Android's controlled TextInput can collapse a live caret to the end when
  // the stop control or loader changes the pill during a focused edit. Capture
  // its last selection before the native update, then restore it after layout.
  const previousFocus = useRef(focused);
  const previousBusy = useRef(busy);
  const previousLoaderActive = useRef(loaderActive);
  useLayoutEffect(() => {
    const focusChanged = previousFocus.current !== focused;
    const stateChanged =
      previousBusy.current !== busy || previousLoaderActive.current !== loaderActive;
    previousFocus.current = focused;
    previousBusy.current = busy;
    previousLoaderActive.current = loaderActive;
    if (Platform.OS !== 'android' || !focused || focusChanged || !stateChanged) return;
    const { start, end } = selectionRef.current;
    let secondFrame = 0;
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        if (fieldRef.current?.isFocused()) fieldRef.current.setSelection(start, end);
      });
    });
    return () => {
      cancelAnimationFrame(firstFrame);
      if (secondFrame) cancelAnimationFrame(secondFrame);
    };
  }, [busy, focused, loaderActive]);

  const controlPalette: ComposerPalette = useMemo(
    () =>
      frosted
        ? {
            ...palette,
            surface: 'transparent',
            hover: 'transparent',
            border: 'transparent',
            shadowXs: '0 0 0 0 transparent',
          }
        : palette,
    [palette, frosted],
  );

  const chatHasContent = chat && !isComposerEmpty(text, attachments);
  const sendDisabled = disabled || (chat && !chatHasContent);
  const submit = useCallback(() => {
    if (sendDisabled || busy) return;
    onSubmit?.(text);
    if (value === undefined) setText('');
  }, [sendDisabled, busy, onSubmit, text, value, setText]);

  const onKeyPress = useCallback(
    (event: TextInputKeyPressEvent) => {
      /*
       * The host sees the key first, and may take it.
       *
       * A composer with a suggestion list over it needs the arrows, Enter and
       * Escape to drive the list, not the field — and there was no way to ask
       * for them, so a host could only offer a list its keyboard could not
       * reach. It runs BEFORE the Enter rule below and a `defaultPrevented`
       * event stops here, which is the only ordering that lets the list win
       * Enter while the field keeps it the rest of the time.
       */
      onKeyPressProp?.(event);
      if (event.defaultPrevented) return;

      const native: TextInputKeyPressEvent['nativeEvent'] & {
        shiftKey?: boolean;
        isComposing?: boolean;
      } = event.nativeEvent;
      /*
       * Shift+Enter is a NEWLINE, not a send.
       *
       * This handler used to read only the key, so a person holding shift to
       * break a line sent the half-written message instead — on a field that
       * could not have held the line anyway. `ComposerPanelBase` has always
       * had the clause (`… || native.shiftKey || …`); the pill did not, and
       * the two composers disagreeing about the most-used key in a composer
       * was a difference nobody chose.
       */
      if (
        !IS_WEB ||
        native.key !== 'Enter' ||
        native.shiftKey ||
        native.isComposing ||
        sendDisabled ||
        busy
      ) {
        return;
      }
      event.preventDefault();
      submit();
    },
    [submit, sendDisabled, busy, onKeyPressProp],
  );

  // Native text layout reports the shaped glyphs in dp, including fractional physical
  // pixels and the user's font scale. Rounding up to whole lines invents a second line.
  const lineHeight = IS_WEB ? LINE_HEIGHT : LINE_HEIGHT * fontScale;
  const maxFieldHeight = composerLineLimit(autoGrow, maxLines) * lineHeight;
  const fieldHeight = Math.min(maxFieldHeight, Math.max(lineHeight, contentHeight));
  // The controls and the field occupy the same row. Only the taller of them sets its height.
  const pillHeight = Math.max(compactInputHeight, fieldHeight + 2 * PILL_INSET);
  const multiLine = pillHeight > compactInputHeight;
  const hasAttachments = !!attachments && attachments.length > 0;
  const errorMessage = typeof error === 'string' && error !== '' ? error : undefined;
  const invalid = error !== undefined && error !== false && error !== '';
  /*
   * The capsule is one line of controls and nothing else. A strip above the
   * field or a reason under it makes the pill a stack, and a fully-round
   * stack puts its first and last rows inside the curve like a grown draft. The same goes
   * for a status tab: its flat foot needs a card edge to sit on, not the crown of a circle.
   */
  const focusLayout = expandOnFocus && !chat;
  // In browsers, moving focus to a toolbar button is still editing this draft.
  // Listen on the pill so tabbing out of the last control also ends the session.
  useEffect(() => {
    if (!IS_WEB || !focusLayout || !focused) return;
    const editor = fieldRef.current as unknown as HTMLElement | null;
    const pill = editor?.closest('[data-bloom-composer-pill]');
    if (!pill) return;
    const leave = (event: Event) => {
      const next = (event as FocusEvent).relatedTarget;
      if (!(next instanceof Node) || !pill.contains(next)) setFocused(false);
    };
    pill.addEventListener('focusout', leave);
    return () => pill.removeEventListener('focusout', leave);
  }, [focusLayout, focused]);
  const expanded = focusLayout && focused;
  const finishKeyboardEditing = useCallback(() => fieldRef.current?.blur(), []);
  const stacked =
    expanded || multiLine || hasAttachments || errorMessage !== undefined || status != null;
  const radius = chat ? CHAT_FIELD_RADIUS : stacked ? 26 : 9999;
  // A loader around the pill paints its container and traces its rim: it follows this radius.
  useReportComposerRadius(radius);

  // The browser sizes the field. Only the unified pill needs to know when real line wraps
  // change its outline and control alignment.
  const intrinsic = useIntrinsicFieldSizing(IS_WEB);
  const naturalHeight = intrinsic || Platform.OS === 'android';
  const fieldDidResize = useCallback((event: LayoutChangeEvent) => {
    setContentHeight(event.nativeEvent.layout.height);
  }, []);
  useTextareaAutosize(fieldRef, text, {
    enabled: IS_WEB && autoGrow && !intrinsic,
    height: fieldHeight,
    minHeight: lineHeight,
    onMeasure: setContentHeight,
    placeholder: isCompact ? compactPlaceholder : placeholder,
  });

  const customSurface = StyleSheet.flatten(style);
  // An error ring is outside the box, so the pill neither shifts nor resizes.
  const errorRing = invalid ? `0 0 0 1px ${palette.error}` : undefined;
  const pillStyle: WebCssStyle = {
    width: '100%',
    flexDirection: 'column',
    borderRadius: radius,
    boxShadow: errorRing,
    '--bloom-composer-ring': palette.focusRing,
  };
  // Fabric measures Android EditText during layout. An exact height on the row or
  // field keeps the preceding draft's height when the last character is cleared.
  const rowStyle: WebCssStyle = {
    ...(naturalHeight ? { minHeight: compactInputHeight } : { height: pillHeight }),
    flexDirection: 'row',
    // The controls sit with the LAST line once the field has grown, which is
    // where the caret is; centred, they would drift to the middle of the draft.
    alignItems: multiLine ? 'flex-end' : 'center',
    gap: inlineInputGap,
    paddingHorizontal: inlineInputInset,
    paddingVertical: PILL_INSET,
  };

  const fieldStyle: WebCssStyle = chat
    ? separatedChatFieldSlot
    : {
        ...(naturalHeight ? null : { height: fieldHeight }),
        minWidth: 0,
        ...(focusLayout ? null : { flex: 1 }),
        // The fade that hints at overflowing text is a ONE-LINE affordance: on a
        // grown field it would dim the end of every line.
        ...(IS_WEB && !focused && !multiLine
          ? {
              maskImage: 'linear-gradient(to right, #000 calc(100% - 32px), transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to right, #000 calc(100% - 32px), transparent 100%)',
            }
          : null),
      };

  const action = chat
    ? composerAction(
        chatHasContent,
        showVoice !== false,
        voice !== 'idle',
        busy && onStop !== undefined,
        emptyAction != null,
      )
    : undefined;
  const micOutside = action === 'microphone' || action === 'emptyWithMicrophone';
  const addControl =
    addMenu.length > 0 ? (
      <View style={{ position: 'relative', flexShrink: 0 }}>
        <FrostedChip shown={frosted} radius={CONTROL_SIZE / 2} dark={theme.isDark} />
        <AddMenu
          attachmentDisc={chat}
          palette={palette}
          groups={addMenu}
          onSelect={onAddMenuSelect}
          labels={addMenuLabels}
          testID={testID ? `${testID}-add` : undefined}
        />
      </View>
    ) : null;
  const modePicker =
    modeControl ??
    (permissions && permissions.length > 0 ? (
      <View style={{ flexShrink: 0 }}>
        <PermissionMenu
          palette={palette}
          permissions={permissions}
          value={permission}
          defaultValue={defaultPermission}
          onChange={onPermissionChange}
          onLearnMore={onLearnMore}
          labels={addMenuLabels}
          iconOnly={isCompact}
          testID={testID ? `${testID}-permission` : undefined}
        />
      </View>
    ) : null);
  const modelPicker =
    lineup.length > 0 ? (
      <View style={{ position: 'relative', flexShrink: 0 }}>
        <FrostedChip shown={frosted && modelWidth > 0} radius={12} dark={theme.isDark} />
        <ModelMenu
          models={lineup}
          modelId={modelId}
          onModelChange={setModel}
          effort={effortValue}
          onEffortChange={setEffort}
          levels={effortLevels}
          labels={labels}
          palette={palette}
          triggerPalette={controlPalette}
          onTriggerLayout={setModelWidth}
          testID={testID ? `${testID}-model` : undefined}
        />
      </View>
    ) : null;
  const chatMic = micOutside ? (
    <MicButton
      standalone
      state={voice}
      onToggle={() => setVoice(voice === 'recording' ? 'idle' : 'recording')}
      label={labels.voice}
      transcribingLabel={labels.transcribing}
      palette={controlPalette}
    />
  ) : null;
  const chatAction =
    action === 'stop' ? (
      <StopButton onPress={onStop} label={labels.stop} />
    ) : action === 'empty' || action === 'emptyWithMicrophone' ? (
      emptyAction
    ) : action === 'send' ? (
      <SendButton chat disabled={sendDisabled || busy} onPress={submit} label={labels.send} />
    ) : null;
  const Row = chat ? ChatComposerBar : View;

  const editor = (
    <View style={fieldStyle}>
      <TextInput
        ref={setFieldRef}
        {...dataHook('bloomComposerInput')}
        testID={testID ? `${testID}-input` : undefined}
        accessibilityLabel={labels.message}
        aria-invalid={invalid || undefined}
        value={text}
        onChangeText={setText}
        onSelectionChange={(event) => {
          const next = event.nativeEvent.selection;
          if (Platform.OS !== 'android') {
            selectionRef.current = next;
            return;
          }
          const previous = selectionRef.current;
          const lower = Math.min(next.start, next.end);
          const upper = Math.max(next.start, next.end);
          if (lower === upper) {
            selectionRef.current = next;
          } else if (previous.start === previous.end && previous.start === upper) {
            // RN normalizes Android's start/end event. Recover the anchor
            // side from the last collapsed caret when extending left.
            selectionRef.current = { start: upper, end: lower };
          } else if (previous.start === previous.end && previous.start === lower) {
            selectionRef.current = { start: lower, end: upper };
          } else if (previous.start > previous.end && lower <= previous.end) {
            selectionRef.current = { start: upper, end: lower };
          } else if (previous.start < previous.end && upper >= previous.end) {
            selectionRef.current = { start: lower, end: upper };
          } else {
            selectionRef.current = { start: lower, end: upper };
          }
        }}
        onKeyPress={onKeyPress}
        onSubmitEditing={submit}
        onFocus={() => {
          hasFocused.current = true;
          setFocused(true);
        }}
        onBlur={IS_WEB && focusLayout ? undefined : () => setFocused(false)}
        placeholder={isCompact ? compactPlaceholder : placeholder}
        placeholderTextColor={palette.textTertiary}
        selectionColor={palette.accent500}
        cursorColor={palette.accent500}
        returnKeyType="send"
        multiline
        onLayout={intrinsic && !chat && autoGrow ? fieldDidResize : undefined}
        onContentSizeChange={
          IS_WEB || !autoGrow || (chat && Platform.OS === 'android')
            ? undefined
            : (event) => setContentHeight(event.nativeEvent.contentSize.height)
        }
        style={{
          width: '100%',
          ...(naturalHeight
            ? { minHeight: lineHeight, maxHeight: maxFieldHeight }
            : { height: fieldHeight }),
          ...(intrinsic ? { fieldSizing: 'content' } : null),
          ...(IS_WEB
            ? {
                resize: 'none',
                overflowY: intrinsic || fieldHeight >= maxFieldHeight ? 'auto' : 'hidden',
              }
            : null),
          padding: 0,
          margin: 0,
          ...TYPE_SCALE['body-regular'],
          ...(Platform.OS === 'android' ? { includeFontPadding: false } : null),
          fontFamily: IS_WEB ? 'var(--bloom-font-sans)' : 'Inter',
          color: palette.text,
          backgroundColor: 'transparent',
          ...(IS_WEB ? { caretColor: palette.accent500 } : null),
        }}
      />
    </View>
  );
  const trailingActions = (
    <ComposerTrailingActions
      showVoice={showVoice}
      palette={controlPalette}
      voice={voice}
      onVoiceChange={setVoice}
      text={text}
      attachments={attachments}
      busy={busy}
      disabled={sendDisabled}
      onStop={onStop}
      onSubmit={submit}
      emptyAction={emptyAction}
      labels={labels}
      micBackdrop={<FrostedChip shown={frosted} radius={CONTROL_SIZE / 2} dark={theme.isDark} />}
    />
  );
  const pill = (
    <PillRoot
      {...dataHook('bloomComposerPill')}
      testID={testID}
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        const previousWidth = measuredWidth.current;
        measuredWidth.current = width;
        if (
          Platform.OS === 'android' &&
          previousWidth !== null &&
          Math.abs(width - previousWidth) > 1
        ) {
          const selection = selectionRef.current;
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              fieldRef.current?.setSelection(selection.start, selection.end);
            }),
          );
        }
        const nextCompact = width < COMPACT_PILL_WIDTH;
        setCompact((current) => {
          const currentValue = current ?? windowWidth < COMPACT_WIDTH;
          return currentValue === nextCompact ? current : nextCompact;
        });
      }}
      style={[pillStyle, style]}
      surface={!chat && surface}
      plateSurface={plateSurface}
      radius={typeof customSurface?.borderRadius === 'number' ? customSurface.borderRadius : radius}
    >
      <Collapsible open={hasAttachments} transition={ATTACHMENTS_REVEAL} keepMounted={false}>
        <View style={{ paddingTop: 8, paddingLeft: 8, paddingRight: 8 }}>
          <AttachmentStrip
            attachments={attachments ?? []}
            palette={palette}
            onRemove={onRemoveAttachment}
            onRetry={onAttachmentRetry}
            removeLabel={removeFileLabel}
            retryLabel={retryFileLabel}
          />
        </View>
      </Collapsible>
      {focusLayout ? (
        <ComposerFocusRows
          expanded={expanded}
          onKeyboardClosed={finishKeyboardEditing}
          editor={editor}
          leading={addControl}
          modes={
            modePicker || modelPicker ? (
              <>
                {modePicker}
                {modelPicker}
              </>
            ) : null
          }
          trailing={trailingActions}
          testID={testID}
        />
      ) : (
        <Row
          {...(chat
            ? {
                surface,
                replyPreview,
                separatedControls: true,
                leadingControl: addControl,
                innerAction: chatAction,
                trailingControl: chatMic,
                renderSurface: renderChatSurface,
                plateSurface,
                testID: testID ? `${testID}-bar` : undefined,
              }
            : { style: rowStyle })}
        >
          {!chat && addControl}

          {modePicker}

          {editor}

          {modelPicker}

          {chat ? (
            <ChatComposerControl>{renderEmojiPicker?.(insertEmoji)}</ChatComposerControl>
          ) : (
            <View style={styles.inlineActions}>{trailingActions}</View>
          )}
        </Row>
      )}
      {errorMessage !== undefined ? (
        <View
          role="alert"
          aria-live="assertive"
          testID={testID ? `${testID}-error` : undefined}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingLeft: 16,
            paddingRight: 16,
            paddingBottom: 10,
          }}
        >
          <RiErrorWarningLine width={16} height={16} fill={palette.error} />
          <Text variant="body-2-regular" style={{ flexShrink: 1, color: palette.error }}>
            {errorMessage}
          </Text>
        </View>
      ) : null}
    </PillRoot>
  );
  // The dock wraps only when something is docked: a bare pill is the same single node as before.
  return question || status ? (
    <ComposerDock question={question} status={status}>
      {pill}
    </ComposerDock>
  ) : (
    pill
  );
}

const styles = StyleSheet.create({
  inlineActions: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 6,
  },
});

/** Changing paint ownership leaves the editor mounted. */
function PillRoot({
  surface,
  plateSurface,
  radius,
  children,
  style,
  ...rest
}: ViewProps & { surface: boolean; plateSurface: typeof Surface; radius: number }) {
  const fill = StyleSheet.flatten(style)?.backgroundColor;
  // The plate paints under the row, so the row publishes the backing it sits on, as a Surface does.
  const material = useResolvedSurface({ fill: typeof fill === 'string' ? fill : undefined });
  return (
    <View
      {...rest}
      style={[
        { backgroundColor: 'transparent' },
        style,
        surface && { backgroundColor: 'transparent' },
      ]}
    >
      {surface && (
        <InputPlate
          surface={plateSurface}
          radius={radius}
          fill={typeof fill === 'string' ? fill : undefined}
        />
      )}
      {surface ? (
        <SurfaceLevelProvider level={material.level} fill={material.publishedFill}>
          {children}
        </SurfaceLevelProvider>
      ) : (
        children
      )}
    </View>
  );
}

/**
 * A bare string entry is its own id: the shorthand stays exact, and an `{ id,
 * name }` entry keys, matches and reports by id like `ModelPicker` does.
 */
function normalizeModels(
  models: ReadonlyArray<string | ModelPickerModel>,
): ReadonlyArray<ModelPickerModel> {
  return models.map((entry) => (typeof entry === 'string' ? { id: entry, name: entry } : entry));
}
