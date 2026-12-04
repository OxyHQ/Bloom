import type { Surface as PlateSurface } from '../surface/Surface';
/**
 * The message input bar of a person-to-person chat: a radius-24 pill with a
 * left attach button, an autosizing field, an emoji button and a right control
 * that swaps between a mic (nothing to send) and an accent send disc (there is).
 *
 * Presentational. Every piece of state — the draft, the banners, the pending
 * attachments, which suggestion is highlighted — arrives as a prop, because the
 * app owns drafts per conversation and a composer that kept its own would lose
 * them on every navigation.
 */
import { useKeyboardImage } from './keyboard-content/use-keyboard-image';
import React, { type ComponentRef, useCallback, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type TextInputContentSizeChangeEvent,
  type TextInputKeyPressEvent,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { RiAttachmentLine } from '../icons/remix/RiAttachmentLine';
import { RiSendPlaneFill } from '../icons/remix/RiSendPlaneFill';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { RiCameraLine } from '../icons/remix/RiCameraLine';
import { RiEmotionLine } from '../icons/remix/RiEmotionLine';
import { RiForbidLine } from '../icons/remix/RiForbidLine';
import { RiMic2Line } from '../icons/remix/RiMic2Line';
import { RiSendPlaneLine } from '../icons/remix/RiSendPlaneLine';
import { useControllableState } from '../hooks/use-controllable-state';
import { useIntrinsicFieldSizing, useTextareaAutosize } from '../hooks/use-textarea-autosize';
import { ChatComposerBar, ChatComposerControl } from './ChatComposerBar';
import { composerAction, composerLineLimit } from './composer-bar.generated';
import { CHAT_DISC_SIZE, chatFieldSlot, separatedChatFieldSlot } from './bar-layout';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { TYPE_SCALE } from '../typography/scale';
import type { ComposerAttachmentStrip as ComposerAttachmentStripComponent } from './ComposerAttachmentStrip';
import type { ComposerIconButton as ComposerIconButtonComponent } from './ComposerIconButton';
import {
  chatComposerLabels,
  CONTROL_SIZE,
  DEFAULT_MAX_LINES,
  LINE_HEIGHT,
  SWAP_MS,
  resolveChatComposerPalette,
} from './shared';
import type { SuggestionList as SuggestionListComponent } from './SuggestionList';
import type { ChatComposerProps } from './types';
import { useChatComposerWebCss } from './web-hooks';
import { useMessages } from '../locale/messages';
import { CHAT_COMPOSER_MESSAGES } from './messages';
import { useCommonMessages } from '../locale/common-messages';
import { IS_WEB } from '../styles/platform';
import { dataHook } from '../styles/data-hook';
import { surfacePresenceStyle, useSurfacePresenceContent } from '../surface/use-surface-presence';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

const SWAP_CSS_EASING = 'cubic-bezier(0, 0, 0.2, 1)';

/** Platform dependencies are bound once; shared rendering adds no wrapper. */
export function createChatComposer({
  Surface,
  ComposerAttachmentStrip,
  ComposerIconButton,
  SuggestionList,
}: {
  Surface: typeof PlateSurface;
  ComposerAttachmentStrip: typeof ComposerAttachmentStripComponent;
  ComposerIconButton: typeof ComposerIconButtonComponent;
  SuggestionList: typeof SuggestionListComponent;
}) {
  const EASE_OUT = Easing.bezier(0, 0, 0.2, 1);

  /**
   * One half of the mic ↔ send crossfade.
   *
   * Two things the fade must not break, neither of which the animation expresses:
   *
   * `pointerEvents` is a PROP, not a style entry — react-native-web drops it from
   * a style object silently, and a hidden layer that still takes the press is a
   * send button that fires when the field is empty.
   *
   * The hidden half leaves the ACCESSIBILITY TREE too. Both halves stay mounted so
   * they can cross-fade, so without this every composer announces "Send" and
   * "Record a voice message" side by side and only one of them does anything.
   * `aria-hidden` is what react-native-web reads and
   * `importantForAccessibility` is what React Native reads; a surface that sets
   * one of the two is hidden on one platform only.
   */
  function SwapLayer({ shown, children }: { shown: boolean; children: React.ReactNode }) {
    const reducedMotion = usePrefersReducedMotion();
    const progress = useSharedValue(shown ? 1 : 0);
    React.useEffect(() => {
      progress.value = reducedMotion
        ? shown
          ? 1
          : 0
        : withTiming(shown ? 1 : 0, { duration: SWAP_MS, easing: EASE_OUT });
    }, [shown, reducedMotion, progress]);
    // The layer holds material buttons, so on the web it never fades itself
    // (that would make it a backdrop root and turn them flat mid-swap): the
    // buttons follow its presence. Native fades the layer.
    const animated = useAnimatedStyle(
      () => (IS_WEB ? {} : { opacity: progress.value }),
      [progress],
    );
    const [node, setNode] = useState<ComponentRef<typeof View> | null>(null);
    const presenceMs = reducedMotion ? 0 : SWAP_MS;
    useSurfacePresenceContent(node, {
      presence: shown ? 1 : 0,
      duration: presenceMs,
      easing: SWAP_CSS_EASING,
    });
    return (
      <Animated.View
        ref={setNode}
        pointerEvents={shown ? 'auto' : 'none'}
        aria-hidden={!shown}
        accessibilityElementsHidden={!shown}
        importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
        style={[
          { position: 'absolute', top: 0, left: 0 },
          animated,
          IS_WEB ? surfacePresenceStyle(shown ? 1 : 0, presenceMs) : null,
        ]}
      >
        {children}
      </Animated.View>
    );
  }

  /** A DOM keyboard event as react-native-web hands it to `onKeyPress`. */
  type WebKeyEvent = TextInputKeyPressEvent['nativeEvent'] & {
    shiftKey?: boolean;
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    isComposing?: boolean;
  };

  function ChatComposer({
    value,
    defaultValue = '',
    onValueChange,
    placeholder: placeholderProp,
    onSend,
    sendOn = 'enter',
    maxLines = DEFAULT_MAX_LINES,
    autoGrow = true,
    minLines = 1,
    disabled = false,
    notice,
    noticeIcon,
    banner,
    replyPreview,
    separatedControls = false,
    attachments,
    onRemoveAttachment,
    leading,
    onAttachPress,
    emojiSlot,
    onEmojiPress,
    onCameraPress,
    onMicPress,
    onMicPressIn,
    onMicPressOut,
    canSend,
    recorder,
    suggestions,
    suggestionKind = 'mention',
    activeIndex = -1,
    onActiveIndexChange,
    onSelectSuggestion,
    onEscape,
    onEditLast,
    showKeyboardHint = false,
    inputRef,
    onKeyboardImage,
    onKeyboardImageError,
    keyboardImageScope,
    onFocus,
    onBlur,
    labels: labelOverrides,
    style,
    barStyle,
    inputStyle,
    sendIcon,
    testID,
    accessibilityLabel,
  }: ChatComposerProps) {
    const theme = useTheme();
    const { messages } = useMessages(CHAT_COMPOSER_MESSAGES);
    const common = useCommonMessages();
    const palette = resolveChatComposerPalette(theme);
    useChatComposerWebCss();
    const labels = useMemo(
      () => ({ ...chatComposerLabels(messages, common.send), ...labelOverrides }),
      [common.send, labelOverrides, messages],
    );
    const placeholder = placeholderProp ?? messages.message;

    const [text, setText] = useControllableState<string>({
      value,
      defaultValue,
      onChange: onValueChange,
    });

    const setKeyboardEditor = useKeyboardImage(
      onKeyboardImage,
      onKeyboardImageError,
      keyboardImageScope,
    );
    const localRef = useRef<ComponentRef<typeof TextInput> | null>(null);
    const setFieldRef = useCallback(
      (node: ComponentRef<typeof TextInput> | null) => {
        localRef.current = node;
        setKeyboardEditor(node);
        if (inputRef) inputRef.current = node;
      },
      [inputRef, setKeyboardEditor],
    );

    const requestedLineHeight = StyleSheet.flatten(inputStyle)?.lineHeight;
    const lineHeight =
      typeof requestedLineHeight === 'number' &&
      Number.isFinite(requestedLineHeight) &&
      requestedLineHeight > 0
        ? requestedLineHeight
        : LINE_HEIGHT;
    const minHeight = composerLineLimit(autoGrow, minLines) * lineHeight;
    const maxHeight = composerLineLimit(autoGrow, Math.max(minLines, maxLines)) * lineHeight;
    const [contentHeight, setContentHeight] = useState(minHeight);
    const height = Math.min(maxHeight, Math.max(minHeight, contentHeight));

    const intrinsic = useIntrinsicFieldSizing(IS_WEB);
    useTextareaAutosize(localRef, text, {
      enabled: IS_WEB && autoGrow && !intrinsic,
      height,
      minHeight,
      onMeasure: setContentHeight,
    });

    const onContentSizeChange = useCallback((event: TextInputContentSizeChangeEvent) => {
      if (IS_WEB) return;
      setContentHeight(event.nativeEvent.contentSize.height);
    }, []);

    const trimmed = text.trim();
    const hasAttachments = !!attachments && attachments.length > 0;
    const sendEnabled = canSend ?? (trimmed.length > 0 || hasAttachments);
    const hasMic = !!(onMicPress || onMicPressIn || onMicPressOut);
    const showSend = composerAction(sendEnabled, hasMic, false, false, false) === 'send';

    const submit = useCallback(() => {
      if (disabled || !sendEnabled) return;
      onSend?.(text);
      if (value === undefined) setText('');
    }, [disabled, sendEnabled, onSend, text, value, setText]);

    const openSuggestions = !!suggestions && suggestions.length > 0;

    const onKeyPress = useCallback(
      (event: TextInputKeyPressEvent) => {
        if (!IS_WEB) return;
        const native = event.nativeEvent as WebKeyEvent;
        // An IME candidate window is using the same keys; committing a
        // composition must never send the half-written word behind it.
        if (native.isComposing) return;
        const mod = native.metaKey === true || native.ctrlKey === true;

        if (openSuggestions && (native.key === 'ArrowDown' || native.key === 'ArrowUp')) {
          event.preventDefault();
          const count = suggestions?.length ?? 0;
          const step = native.key === 'ArrowDown' ? 1 : -1;
          const from = activeIndex < 0 ? (step > 0 ? -1 : 0) : activeIndex;
          onActiveIndexChange?.((from + step + count) % count);
          return;
        }
        if (native.key === 'Escape') {
          event.preventDefault();
          onEscape?.();
          return;
        }
        if (native.key === 'ArrowUp' && text.length === 0) {
          event.preventDefault();
          onEditLast?.();
          return;
        }
        if (native.key !== 'Enter') return;

        if (openSuggestions && activeIndex >= 0) {
          const picked = suggestions?.[activeIndex];
          if (picked && !picked.disabled) {
            event.preventDefault();
            onSelectSuggestion?.(picked, activeIndex);
            return;
          }
        }
        if (sendOn === 'enter' ? native.shiftKey !== true && !mod : mod) {
          event.preventDefault();
          submit();
        }
      },
      [
        activeIndex,
        onActiveIndexChange,
        onEditLast,
        onEscape,
        onSelectSuggestion,
        openSuggestions,
        sendOn,
        submit,
        suggestions,
        text.length,
      ],
    );

    const NoticeIcon = noticeIcon ?? RiForbidLine;

    const separate = separatedControls && notice === undefined;
    const discStyle = separate
      ? { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border }
      : undefined;
    const attachControl =
      leading ??
      (onAttachPress ? (
        <ComposerIconButton
          icon={separate ? RiAttachmentLine : RiAddLine}
          size={separate ? CHAT_DISC_SIZE : CONTROL_SIZE}
          style={discStyle}
          accessibilityLabel={labels.attach}
          onPress={onAttachPress}
          disabled={disabled}
          iconSize={22}
          testID={testID ? `${testID}-attach` : undefined}
        />
      ) : null);
    const sendControl = (
      <ComposerIconButton
        icon={sendIcon ?? (separate ? RiSendPlaneFill : RiSendPlaneLine)}
        tone="accent"
        accessibilityLabel={labels.send}
        onPress={submit}
        disabled={disabled || !sendEnabled}
        iconSize={18}
        testID={testID ? `${testID}-send` : undefined}
      />
    );
    const micControl = (
      <ComposerIconButton
        icon={RiMic2Line}
        size={separate ? CHAT_DISC_SIZE : CONTROL_SIZE}
        iconSize={20}
        style={discStyle}
        accessibilityLabel={labels.mic}
        onPress={onMicPress}
        onPressIn={onMicPressIn}
        onPressOut={onMicPressOut}
        disabled={disabled}
        testID={testID ? `${testID}-mic` : undefined}
      />
    );

    return (
      <View
        accessibilityLabel={accessibilityLabel}
        style={[{ width: '100%', flexDirection: 'column', gap: 6 }, style]}
        testID={testID}
      >
        {openSuggestions ? (
          <SuggestionList
            kind={suggestionKind}
            suggestions={suggestions ?? []}
            activeIndex={activeIndex}
            onActiveIndexChange={onActiveIndexChange}
            onSelectSuggestion={onSelectSuggestion}
            testID={testID ? `${testID}-suggestions` : undefined}
          />
        ) : null}

        {banner}

        {hasAttachments ? (
          <ComposerAttachmentStrip
            attachments={attachments ?? []}
            onRemove={onRemoveAttachment}
            testID={testID ? `${testID}-attachments` : undefined}
          />
        ) : null}

        {recorder ?? (
          <ChatComposerBar
            plateSurface={Surface}
            separatedControls={separate}
            leadingControl={attachControl}
            innerAction={showSend ? sendControl : null}
            trailingControl={!showSend && hasMic ? micControl : undefined}
            replyPreview={replyPreview}
            disabled={disabled}
            style={barStyle}
            testID={testID ? `${testID}-bar` : undefined}
          >
            {notice !== undefined ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  flexGrow: 1,
                  minHeight: CONTROL_SIZE,
                  paddingLeft: 12,
                  paddingRight: 12,
                }}
                testID={testID ? `${testID}-notice` : undefined}
              >
                {typeof notice === 'string' ? (
                  <>
                    <NoticeIcon width={16} height={16} fill={palette.iconSecondary} />
                    <Text
                      variant="body-2-regular"
                      numberOfLines={2}
                      style={{ color: palette.textSecondary, textAlign: 'center' }}
                    >
                      {notice}
                    </Text>
                  </>
                ) : (
                  notice
                )}
              </View>
            ) : (
              <>
                {separate ? null : attachControl}

                <View style={separate ? separatedChatFieldSlot : chatFieldSlot}>
                  <TextInput
                    ref={setFieldRef}
                    {...dataHook('bloomChatComposerInput')}
                    accessibilityLabel={labels.input}
                    multiline
                    editable={!disabled}
                    value={text}
                    onChangeText={setText}
                    onKeyPress={onKeyPress}
                    onContentSizeChange={IS_WEB || !autoGrow ? undefined : onContentSizeChange}
                    onFocus={onFocus}
                    onBlur={onBlur}
                    placeholder={placeholder}
                    placeholderTextColor={palette.textPlaceholder}
                    selectionColor={palette.accent}
                    cursorColor={palette.accent}
                    scrollEnabled={intrinsic || height >= maxHeight}
                    style={[
                      {
                        width: '100%',
                        ...(intrinsic
                          ? { fieldSizing: 'content', minHeight, overflowY: 'auto' }
                          : { height }),
                        maxHeight,
                        padding: 0,
                        margin: 0,
                        ...TYPE_SCALE['body-regular'],
                        fontFamily: IS_WEB ? 'var(--bloom-font-sans)' : 'Inter',
                        color: disabled ? palette.textSecondary : palette.text,
                        backgroundColor: 'transparent',
                      },
                      inputStyle,
                    ]}
                    testID={testID ? `${testID}-input` : undefined}
                  />
                </View>

                {onCameraPress ? (
                  <ChatComposerControl separated={separate}>
                    <ComposerIconButton
                      icon={RiCameraLine}
                      accessibilityLabel={labels.camera}
                      onPress={onCameraPress}
                      disabled={disabled}
                      testID={testID ? `${testID}-camera` : undefined}
                    />
                  </ChatComposerControl>
                ) : null}

                <ChatComposerControl separated={separate}>
                  {emojiSlot ??
                    (onEmojiPress ? (
                      <ComposerIconButton
                        icon={RiEmotionLine}
                        accessibilityLabel={labels.emoji}
                        onPress={onEmojiPress}
                        disabled={disabled}
                        testID={testID ? `${testID}-emoji` : undefined}
                      />
                    ) : null)}
                </ChatComposerControl>

                {separate ? null : (
                  <View style={{ width: CONTROL_SIZE, height: CONTROL_SIZE, marginLeft: 2 }}>
                    <SwapLayer shown={showSend}>{sendControl}</SwapLayer>
                    {hasMic ? <SwapLayer shown={!showSend}>{micControl}</SwapLayer> : null}
                  </View>
                )}
              </>
            )}
          </ChatComposerBar>
        )}

        {showKeyboardHint && IS_WEB && notice === undefined ? (
          <Text
            variant="caption-2-regular"
            style={{ color: palette.textPlaceholder, paddingLeft: 14 }}
          >
            {sendOn === 'enter' ? labels.enterHint : labels.modEnterHint}
          </Text>
        ) : null}
      </View>
    );
  }

  return Object.assign(ChatComposer, { Bar: ChatComposerBar });
}
