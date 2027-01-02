import type React from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { type GestureResponderEvent, type KeyDownEvent, Pressable, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { CHAT_INDICATORS_MESSAGES } from '../chat-indicators/messages';
import { useMessages } from '../locale/messages';
import { LineFitProvider } from '../typography/LineFitProvider';
import { webDataSet } from '../styles/web-data';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import type { WebCssStyle } from '../styles/web-view-style';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import {
  BalloonReaction,
  BubbleTail,
  ForwardedLine,
  MessageText,
  MetaRow,
  ReactionRow,
  ReplyQuote,
  RetryButton,
} from './parts';
import {
  BALLOON_GUTTER,
  BALLOON_POINT,
  BALLOON_RADIUS,
  BUBBLE_PADDING_X,
  BUBBLE_PADDING_Y,
  BUBBLE_RADIUS,
  DEFAULT_MAX_WIDTH,
  DOUBLE_PRESS_MS,
  MESSAGE_BUBBLE_CSS,
  MESSAGE_BUBBLE_STYLE_ID,
  bubbleAccessibleName,
  bubbleRadii,
  hasTail,
  resolveLabels,
  resolveMessageBubblePaint,
  senderNameColor,
  sidePaint,
  ITALIC_OVERHANG,
  TAIL_WIDTH,
} from './shared';
import { MESSAGE_BUBBLE_MESSAGES } from './messages';
import { useWindowWidthClass } from '../hooks/use-width-class';
import { arrivalCSS, nativeArrival } from './arrival';
import { ReactionDock } from './ReactionDock';
import { SwipeToReply } from './SwipeToReply';
import { standaloneEmojiText } from './standalone-emoji';
import type { MessageBubbleProps } from './types';
import { IS_WEB } from '../styles/platform';
import { MessageMediaHoldContext } from '../message-media/context';
import { mixColors } from '../styles/color-contrast';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/**
 * One message in a transcript.
 *
 *   outgoing   the theme accent fill; the on-colour is picked by CONTRAST, not
 *              assumed — `primaryForeground`, white or near-black, whichever
 *              clears AA over the accent this preset resolved to
 *   incoming   a neutral surface (the card in light mode, neutral-800 in dark)
 *              with a hairline in light mode, where a card on a near-white page
 *              has no edge of its own
 *
 * Radius 18 everywhere, except the ONE corner a run cuts: `position` is
 * `'single' | 'first' | 'middle' | 'last'` and only the last bubble of a run
 * gets the 4px corner, on its own side. That is what makes a run read as one
 * block with a single spout. `tail` draws the notch on that corner; it is off
 * by default and drawn OUTSIDE the bubble box, so turning it on re-lays out
 * nothing.
 *
 * THE META ROW TUCKS. Time, "edited", views and the delivery ticks sit at the
 * bottom-right INSIDE the bubble, on the same line as the last words when they
 * fit and on a line of their own when they do not — a wrapping flex row with an
 * `auto` left margin, which is the one spelling of that behaviour both Yoga and
 * the browser agree on. Over media with no text it becomes a translucent pill
 * (`metaOverlay`).
 *
 * States: `pending` dims, `failed` washes the fill towards the error colour and
 * offers `onRetry`, `selected` bands the whole ROW (not the bubble — selection
 * is a property of the message, and the band has to reach the avatar gutter),
 * `highlighted` flashes that same band once after a jump, `deleted` replaces
 * everything with one italic line and no meta.
 *
 * Accessibility: the bubble is ONE node with a composed name — sender, text,
 * time, and then what a sighted reader gets from colour and a tick glyph
 * ("Read", "Not sent", "Selected"). The ticks inside it are hidden
 * (`label=""`), because announcing the delivery state twice per message is the
 * cost of announcing it in words at all. With `selected` defined the bubble is
 * a TOGGLE and carries both spellings — `aria-pressed` for web,
 * `accessibilityState.selected` for native.
 *
 * Rich media is `media`, a slot: this family owns the shell, the text and the
 * metadata and never the image decoder.
 *
 * THE SLOT HAS TWO FITS, and the bubble cannot tell them apart by looking.
 * `mediaFit="bleed"` (the default) cancels the bubble's padding so a photo runs
 * to the radius. `mediaFit="bare"` draws no bubble at all around media alone —
 * a sticker. `mediaFit="inset"` keeps the padding, for a block that carries no
 * padding of its own — `PollMessage`, `LocationMessage`, `ContactMessage` are
 * all typography, and bled they clip a question against the top edge, cut an
 * address off at the bottom and put an avatar on the left one. The fit also
 * decides the meta: the overlaid pill is the default over a BLED media-only
 * bubble only, because over an inset block it lands on a line of text.
 */

/** How long the jump flash stays up before it fades. */
const FLASH_HOLD_MS = 700;
const FLASH_FADE_MS = 500;
const BUBBLE_WEB_STYLES = MESSAGE_BUBBLE_CSS + arrivalCSS;
const BALLOON_DESKTOP = [865];

/** Only the adaptive face needs a size subscription. */
function BalloonFace({ style, ...props }: React.ComponentProps<typeof View>) {
  const compact = useWindowWidthClass(BALLOON_DESKTOP) === 0;
  return (
    <View
      {...props}
      style={[compact && { minWidth: 48, minHeight: 48, justifyContent: 'center' }, style]}
    />
  );
}

function MessageBubbleComponent({
  direction,
  position = 'single',
  shape = 'grouped',
  entering = false,
  text,
  children,
  media,
  mediaFit = 'bleed',
  metaOverlay,
  tail = shape === 'balloon',
  senderName,
  senderColorSeed,
  senderColor,
  renderEntity,
  replyTo,
  onPressReply,
  forwardedFrom,
  editedLabel,
  time,
  status,
  channelViews,
  authorSignature,
  reactions,
  onToggleReaction,
  onAddReaction,
  pending = false,
  failed = false,
  onRetry,
  selected,
  rowInsets = true,
  highlighted = false,
  deleted = false,
  onPress,
  onLongPress,
  onContextMenu,
  onDoublePress,
  onSwipeReply,
  maxWidth = DEFAULT_MAX_WIDTH,
  lineFitWidth = 0,
  labels,
  accessibilityLabel,
  style,
  bubbleStyle,
  textStyle,
  testID,
}: MessageBubbleProps) {
  const theme = useTheme();
  const { messages } = useMessages(MESSAGE_BUBBLE_MESSAGES);
  const { messages: indicatorMessages } = useMessages(CHAT_INDICATORS_MESSAGES);
  const balloon = shape === 'balloon';
  const paint = useMemo(() => resolveMessageBubblePaint(theme, balloon), [theme, balloon]);
  const emojiText =
    children == null && media == null && !deleted ? standaloneEmojiText(text) : undefined;
  // A standalone glyph and its quote/metadata sit on the transcript's surface.
  const side = emojiText !== undefined ? paint.incoming : sidePaint(paint, direction);
  const text_ = resolveLabels(labels, messages);
  const outgoing = direction === 'outgoing';

  if (IS_WEB) adoptStyleSheet(MESSAGE_BUBBLE_STYLE_ID, BUBBLE_WEB_STYLES);

  // The jump flash: one band, up fast and down slow, and nothing at all under
  // reduced motion — where the band still appears, it just does not animate.
  const flash = useSharedValue(0);
  const reducedMotion = usePrefersReducedMotion();
  // Capture admission once. Delivery, regrouping and reaction changes must
  // never replace the row, redraw its media or restart the animation.
  const [arriving] = useState(entering && !reducedMotion);
  const Row = arriving && !IS_WEB ? Animated.View : View;
  useEffect(() => {
    if (!highlighted) {
      flash.value = 0;
      return;
    }
    if (reducedMotion) {
      flash.value = 1;
      return;
    }
    flash.value = withSequence(
      withTiming(1, { duration: 140 }),
      withTiming(1, { duration: FLASH_HOLD_MS }),
      withTiming(0, { duration: FLASH_FADE_MS }),
    );
  }, [highlighted, reducedMotion, flash]);
  const flashStyle = useAnimatedStyle(
    () => ({ opacity: flash.value }),
    IS_WEB ? [flash] : undefined,
  );

  // A hold can put a menu over the finger. The browser then hit-tests its
  // compatibility click against the backdrop, outside RNW's original responder.
  // Cancel that click at its touch source, including holds handed up by media.
  const consumedHold = useRef(false);
  const hold =
    IS_WEB && onLongPress
      ? () => {
          consumedHold.current = true;
          onLongPress();
        }
      : onLongPress;

  const lastPress = useRef(0);
  const handlePress = (): void => {
    if (onDoublePress !== undefined) {
      const now = Date.now();
      const isDouble = now - lastPress.current < DOUBLE_PRESS_MS;
      lastPress.current = isDouble ? 0 : now;
      if (isDouble) {
        onDoublePress();
        return;
      }
    }
    onPress?.();
  };

  const interactive =
    onPress !== undefined ||
    onLongPress !== undefined ||
    onDoublePress !== undefined ||
    onContextMenu !== undefined ||
    selected !== undefined;

  /**
   * Whether the bubble CONTAINS controls of its own.
   *
   * A pressable bubble is a button, and on the web a button may not contain
   * another one: a picture, a file row, a voice note's play control, a reaction
   * chip, a retry action and a reply quote are all buttons, so a bubble holding
   * any of them and announcing itself as one renders invalid DOM — React logs
   * "<button> cannot contain a nested <button>" once per bubble and the inner
   * control's own semantics are lost. Such a bubble keeps its press handlers
   * and its accessible name, and gives up the ROLE: it is a container that
   * happens to be pressable, which is what it actually is.
   */
  const holdsControls =
    media !== undefined ||
    onPressReply !== undefined ||
    (balloon
      ? children != null || renderEntity != null
      : !!reactions?.length || onRetry !== undefined || onAddReaction !== undefined);

  const metadata = {
    time,
    extras: [
      editedLabel,
      channelViews,
      failed ? text_.failed : undefined,
      pending && !failed ? text_.pending : undefined,
      outgoing && status !== undefined && !failed ? indicatorMessages.status[status] : undefined,
      selected === true ? text_.selected : undefined,
    ],
  };
  const name =
    accessibilityLabel ??
    bubbleAccessibleName({ senderName, text: deleted ? text_.deleted : text, ...metadata });

  const radii = bubbleRadii(direction, position, shape);
  const fill = failed ? mixColors(side.fill, paint.failed, theme.isDark ? 0.3 : 0.22) : side.fill;
  const mediaOnly = media != null && !text && children == null && replyTo === undefined && !deleted;
  // `bare` only holds for media alone: with text beside it the text needs a
  // surface, so the block is fitted as `bleed` instead.
  const bare = emojiText !== undefined || (mediaFit === 'bare' && mediaOnly);
  const bleed = mediaFit === 'bleed' || (mediaFit === 'bare' && !mediaOnly);
  const showTail =
    tail && (shape === 'grouped' || (balloon && media == null)) && hasTail(position) && !bare;
  const padX = balloon ? 14 : BUBBLE_PADDING_X;
  const padY = balloon ? 8 : BUBBLE_PADDING_Y;
  const senderOutside = balloon && !deleted && !!senderName;
  const pointSpace = balloon && !bare && media == null ? BALLOON_POINT : 0;
  const overlayMeta = metaOverlay ?? (mediaOnly && (bleed || bare));
  const hasMeta =
    !deleted &&
    (time !== undefined ||
      (outgoing && status !== undefined) ||
      (editedLabel !== undefined && editedLabel !== '') ||
      channelViews !== undefined ||
      authorSignature !== undefined);

  // Rich children may have focusable attachments and links of their own. A named,
  // accessible parent would absorb them on native. Keep spoken delivery details on
  // the metadata row when it exists. A supplied label is an explicit group summary.
  const exposeChildren =
    !interactive &&
    !deleted &&
    (children != null || (replyTo !== undefined && onPressReply !== undefined)) &&
    accessibilityLabel === undefined &&
    (hasMeta || (!pending && !failed));
  const metadataName =
    exposeChildren && hasMeta
      ? bubbleAccessibleName({ ...metadata, extras: [...metadata.extras, authorSignature] })
      : undefined;

  const resolvedSenderColor =
    senderColor ??
    (balloon || senderName === undefined
      ? undefined
      : senderNameColor(senderColorSeed ?? senderName, theme));

  const meta = hasMeta ? (
    <MetaRow
      accessibilityLabel={metadataName || undefined}
      time={time}
      status={status}
      direction={direction}
      editedLabel={editedLabel}
      channelViews={channelViews}
      authorSignature={authorSignature}
      color={overlayMeta ? side.overlayText : side.meta}
    />
  ) : null;

  // The two custom properties the adopted sheet reads. They sit on the ROW so
  // both the focus ring (on the pressable) and the selection colour (inside the
  // bubble) inherit them from one place.
  const rowWebStyle: WebCssStyle = IS_WEB
    ? { '--bloom-message-ring': paint.focusRing, '--bloom-message-selection': side.quoteFill }
    : {};

  const Face = balloon && !bare && !mediaOnly ? BalloonFace : View;
  const body = (
    <Face
      {...webDataSet({ bloomMessageBubble: direction })}
      style={[
        {
          borderRadius: 0,
          ...radii,
          backgroundColor: bare ? 'transparent' : fill,
          borderWidth: bare || side.border === undefined ? 0 : 1,
          borderColor: side.border,
          paddingTop: bare ? 0 : padY,
          paddingBottom: bare ? 0 : padY,
          paddingLeft: bare ? 0 : padX,
          paddingRight: bare ? 0 : padX,
          gap: balloon ? 4 : 2,
          opacity: pending && !failed ? 0.65 : 1,
          // A bare block keeps its own shape: clipping it to the bubble's radii
          // would round a sticker's corners off.
          overflow: bare ? 'visible' : 'hidden',
        },
        bubbleStyle,
      ]}
    >
      {forwardedFrom === undefined || deleted ? null : (
        <ForwardedLine text={text_.forwardedFrom(forwardedFrom)} side={side} />
      )}
      {senderName === undefined || deleted || senderOutside ? null : (
        <Text variant="body-2-medium" numberOfLines={1} style={{ color: resolvedSenderColor }}>
          {senderName}
        </Text>
      )}
      {replyTo === undefined || deleted ? null : (
        <ReplyQuote quote={replyTo} side={side} onPress={onPressReply} label={text_.replyTo} />
      )}
      {media == null || deleted ? null : (
        <View
          style={{
            marginTop:
              bleed &&
              forwardedFrom === undefined &&
              (senderName === undefined || senderOutside) &&
              replyTo === undefined
                ? -padY
                : 0,
            marginLeft: bleed ? -padX : 0,
            marginRight: bleed ? -padX : 0,
            marginBottom: bleed ? (mediaOnly ? -padY : 2) : 0,
            overflow: 'hidden',
          }}
        >
          {/* The media's own pressables are deeper than the bubble and take the
              touch; they hand the bubble's long press on (message-media `context.ts`). */}
          <MessageMediaHoldContext.Provider value={hold}>{media}</MessageMediaHoldContext.Provider>
          {overlayMeta && meta !== null ? (
            <View
              style={{
                position: 'absolute',
                right: 8,
                bottom: 8,
                borderRadius: 12,
                paddingTop: 2,
                paddingBottom: 2,
                paddingLeft: 8,
                paddingRight: 8,
                backgroundColor: side.overlayFill,
              }}
            >
              {meta}
            </View>
          ) : null}
        </View>
      )}
      {deleted ? (
        // The side's meta ink, which is checked against THIS bubble's fill:
        // the theme's `muted` was dark on the outgoing accent and the line was
        // unreadable. `ITALIC_OVERHANG` keeps Android from clipping the slant.
        <Text
          variant="body-regular"
          style={{ color: side.meta, fontStyle: 'italic', paddingRight: ITALIC_OVERHANG }}
        >
          {text_.deleted}
        </Text>
      ) : mediaOnly && (overlayMeta || meta === null) ? null : (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            rowGap: 2,
          }}
        >
          {children === undefined ? null : <View style={{ flexShrink: 1 }}>{children}</View>}
          {emojiText !== undefined ? (
            <Text
              {...webDataSet({ bloomEmojiMessage: '' })}
              selectable={IS_WEB}
              style={{ fontSize: 36, lineHeight: 46, color: theme.colors.text }}
            >
              {emojiText}
            </Text>
          ) : children == null && text ? (
            <View style={{ flexShrink: 1 }}>
              <MessageText
                balloon={balloon}
                text={text}
                side={side}
                renderEntity={renderEntity}
                style={textStyle}
              />
            </View>
          ) : null}
          {overlayMeta || meta === null ? null : (
            <View style={{ marginLeft: 'auto', paddingLeft: 8 }}>{meta}</View>
          )}
        </View>
      )}
    </Face>
  );

  const face = (
    <>
      {showTail ? (
        <BubbleTail balloon={balloon} direction={direction} color={fill} border={side.border} />
      ) : null}
      {body}
    </>
  );
  const frame = {
    alignSelf: outgoing ? 'flex-end' : 'flex-start',
    maxWidth: '100%',
    paddingLeft: outgoing ? 0 : pointSpace,
    paddingRight: outgoing ? pointSpace : 0,
  } as const;
  const contextAction = onContextMenu ?? onLongPress;
  const bubble = interactive ? (
    <Pressable
      role={holdsControls ? undefined : 'button'}
      accessible={holdsControls ? undefined : true}
      accessibilityLabel={name}
      aria-pressed={selected === undefined ? undefined : selected}
      accessibilityState={selected === undefined ? undefined : { selected }}
      onPress={handlePress}
      onLongPress={hold}
      {...(IS_WEB && onDoublePress
        ? {
            // Native word selection on the second mouse down cancels RNW's
            // press. Leave the first down untouched so drag-to-copy still works.
            onMouseDown: (event: React.MouseEvent) => {
              if (
                event.button === 0 &&
                event.detail === 2 &&
                Date.now() - lastPress.current < DOUBLE_PRESS_MS
              ) {
                event.preventDefault();
              }
            },
          }
        : null)}
      {...(IS_WEB && contextAction !== undefined
        ? {
            onTouchStart: () => {
              consumedHold.current = false;
            },
            onTouchCancel: () => {
              consumedHold.current = false;
            },
            onTouchEnd: (event: GestureResponderEvent) => {
              if (consumedHold.current) event.preventDefault();
              consumedHold.current = false;
            },
            onContextMenu: (event: { preventDefault?: () => void }) => {
              event.preventDefault?.();
              contextAction();
            },
            onKeyDown: (event: KeyDownEvent) => {
              const { key, shiftKey, repeat, isComposing } = event.nativeEvent;
              if (event.target !== event.currentTarget || repeat || isComposing) return;
              const menu = key === 'ContextMenu' || (shiftKey && key === 'F10');
              const activate = !onPress && (key === 'Enter' || key === ' ');
              if (menu || activate) {
                event.preventDefault();
                event.stopPropagation();
                contextAction();
              }
            },
          }
        : null)}
      {...webDataSet({ bloomMessagePress: '' })}
      style={{
        ...frame,
        borderRadius: balloon ? BALLOON_RADIUS : BUBBLE_RADIUS,
      }}
    >
      {face}
    </Pressable>
  ) : (
    <View
      accessible={!exposeChildren}
      accessibilityLabel={exposeChildren ? undefined : name || undefined}
      style={frame}
    >
      {face}
    </View>
  );

  const single = balloon && !deleted && reactions?.length === 1 ? reactions[0] : undefined;
  const floating =
    single && (single.count === 1 || single.showCount === false) ? single : undefined;
  const column = balloon ? (
    <View
      style={{
        maxWidth: '100%',
        alignItems: outgoing ? 'flex-end' : 'flex-start',
        paddingTop: floating && !senderOutside ? 16 : 0,
        // Keep the reaction's hit box inside the measured row on Android.
        paddingLeft: outgoing ? BALLOON_GUTTER : 0,
        paddingRight: outgoing ? 0 : BALLOON_GUTTER,
      }}
    >
      {senderOutside ? (
        <Text
          aria-hidden
          variant="caption-1-regular"
          numberOfLines={1}
          style={{
            color: senderColor ?? theme.colors.textSecondary,
            paddingLeft: 16,
            marginBottom: 4,
            maxWidth: '100%',
          }}
        >
          {senderName}
        </Text>
      ) : null}
      {bubble}
      {floating ? (
        <BalloonReaction
          reaction={floating}
          outgoing={outgoing}
          onPress={onAddReaction ?? (onToggleReaction && (() => onToggleReaction(floating.emoji)))}
        />
      ) : reactions?.length && !deleted ? (
        <ReactionRow
          reactions={reactions}
          paint={paint}
          direction={direction}
          overlap={false}
          onToggle={onToggleReaction}
          onAdd={onAddReaction}
          addLabel={text_.addReaction}
          selectedWord={messages.reactionSelected}
        />
      ) : null}
    </View>
  ) : reactions?.length && !deleted ? (
    <ReactionDock
      reactions={reactions}
      direction={direction}
      overlap={emojiText === undefined}
      onToggle={onToggleReaction}
      onAdd={onAddReaction}
      addLabel={text_.addReaction}
      tailSpace={showTail ? TAIL_WIDTH : 0}
    >
      {bubble}
    </ReactionDock>
  ) : (
    bubble
  );

  return (
    <View
      style={[
        {
          paddingVertical: rowInsets ? 1 : 0,
          paddingHorizontal: rowInsets ? 2 : 0,
          backgroundColor: selected === true ? paint.selectedBand : 'transparent',
        },
        rowWebStyle,
        style,
      ]}
      testID={testID}
    >
      <Animated.View
        aria-hidden
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: paint.highlightBand,
          },
          flashStyle,
        ]}
      />
      <Row
        {...(arriving
          ? IS_WEB
            ? webDataSet({ bloomMessageArrival: direction })
            : { entering: nativeArrival[direction] }
          : null)}
        style={{
          transformOrigin: arriving ? (outgoing ? 'right bottom' : 'left bottom') : undefined,
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 6,
          justifyContent: outgoing ? 'flex-end' : 'flex-start',
        }}
      >
        {failed && onRetry !== undefined && outgoing ? (
          <RetryButton onPress={onRetry} label={text_.retry} color={paint.failed} />
        ) : null}
        <SwipeToReply
          direction={direction}
          onSwipeReply={onSwipeReply}
          style={{ maxWidth, alignItems: outgoing ? 'flex-end' : 'flex-start' }}
        >
          <LineFitProvider width={lineFitWidth}>{column}</LineFitProvider>
        </SwipeToReply>
        {failed && onRetry !== undefined && !outgoing ? (
          <RetryButton onPress={onRetry} label={text_.retry} color={paint.failed} />
        ) : null}
      </Row>
    </View>
  );
}

export const MessageBubble = memo(MessageBubbleComponent);
MessageBubble.displayName = 'MessageBubble';
