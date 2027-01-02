import React, { memo, useLayoutEffect, useRef } from 'react';
import {
  Pressable,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
  type LayoutRectangle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { MessageStatus } from '../chat-indicators';
import type { MessageDeliveryStatus } from '../chat-indicators';
import { webDataSet } from '../styles/web-data';
import { AA_TEXT_CONTRAST, contrastRatio } from '../styles/color-contrast';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { RiEyeLine } from '../icons/remix/RiEyeLine';
import { RiRefreshLine } from '../icons/remix/RiRefreshLine';
import { RiShareForwardLine } from '../icons/remix/RiShareForwardLine';
import { IS_WEB } from '../styles/platform';
import { useTheme } from '../theme/use-theme';
import { useMessages } from '../locale/messages';
import { MESSAGE_BUBBLE_MESSAGES } from './messages';
import { Text } from '../typography';
import { REACTION_OVERLAP } from './reaction-mask';
import {
  BUBBLE_PADDING_X,
  BUBBLE_PADDING_Y,
  BUBBLE_RADIUS,
  TAIL_HEIGHT,
  BALLOON_RADIUS,
  TAIL_WIDTH,
  reactionLabel,
  splitMessageText,
  type BubbleSidePaint,
  type MessageBubblePaint,
  ITALIC_OVERHANG,
} from './shared';
import type {
  MessageDirection,
  MessageEntity,
  MessageReaction,
  MessageReplyPreview,
} from './types';

// ---------------------------------------------------------------------------
//  The tail
// ---------------------------------------------------------------------------

/**
 * The notch on the cut corner. It is a SHAPE, not a rotated square: a square
 * would show its own two edges where it meets the bubble, and on a translucent
 * or bordered incoming bubble that seam is visible. This path starts flush with
 * the bubble's straight edge, sweeps out and curls back, so the bubble and the
 * notch share one silhouette.
 *
 * Drawn OUTSIDE the bubble box (`position: absolute`, negative offset) so
 * turning the tail on never re-lays-out the transcript.
 */
function BubbleTailComponent({
  direction,
  color,
  border,
  balloon,
}: {
  balloon?: boolean;
  direction: MessageDirection;
  color: string;
  border: string | undefined;
}) {
  const outgoing = direction === 'outgoing';
  if (balloon) {
    // Behind the face. Its inner curve meets the round corner and the tip
    // stays within the point space reserved by the enclosing message.
    const size = BALLOON_RADIUS;
    return (
      <View
        aria-hidden
        pointerEvents="none"
        style={{
          position: 'absolute',
          bottom: 0,
          ...(outgoing ? { right: 0 } : { left: 0 }),
        }}
      >
        <Svg width={size} height={size} viewBox="0 0 22 20" preserveAspectRatio="none">
          <Path
            d={
              outgoing
                ? 'M0 0H16C16 11 16 15 21 19C22 20 21 20 20 20C12 20 7 17 3 13Z'
                : 'M22 0H6C6 11 6 15 1 19C0 20 1 20 2 20C10 20 15 17 19 13Z'
            }
            fill={color}
          />
        </Svg>
      </View>
    );
  }
  const w = TAIL_WIDTH;
  const h = TAIL_HEIGHT;
  // A w x h box whose INNER edge (x = 0 outgoing, x = w incoming) lies exactly
  // on the bubble's straight side, so the hairline along it coincides with the
  // bubble's own border instead of drawing a second line across it. The wing
  // runs down that edge, fills the 4px cut corner, sweeps out to a tip at the
  // bottom outer corner, and returns concave — which is what makes it read as
  // the bubble's spout rather than as a triangle parked beside it.
  const d = outgoing
    ? `M0 0 L0 ${h - 4} C0 ${h - 1} 2 ${h} ${w} ${h} C${w - 3} ${h - 3} ${w - 5} ${h - 6} ${w - 6} ${h - 10} Z`
    : `M${w} 0 L${w} ${h - 4} C${w} ${h - 1} ${w - 2} ${h} 0 ${h} C3 ${h - 3} 5 ${h - 6} 6 ${h - 10} Z`;
  return (
    <View
      aria-hidden
      pointerEvents="none"
      style={{
        position: 'absolute',
        bottom: 0,
        width: TAIL_WIDTH,
        height: TAIL_HEIGHT,
        ...(outgoing ? { right: -TAIL_WIDTH } : { left: -TAIL_WIDTH }),
      }}
    >
      <Svg width={TAIL_WIDTH} height={TAIL_HEIGHT} viewBox={`0 0 ${TAIL_WIDTH} ${TAIL_HEIGHT}`}>
        <Path d={d} fill={color} stroke={border} strokeWidth={border === undefined ? 0 : 1} />
      </Svg>
    </View>
  );
}

export const BubbleTail = memo(BubbleTailComponent);
BubbleTail.displayName = 'BubbleTail';

// ---------------------------------------------------------------------------
//  Message text
// ---------------------------------------------------------------------------

/**
 * The message body. Selectable on web (`userSelect: 'text'` — a transcript you
 * cannot copy out of is a transcript people screenshot; native copies from the
 * message menu), and split into
 * entities so a caller can make a mention pressable without re-implementing
 * text layout: the spans are returned INSIDE one `Text`, so the line breaking
 * stays the platform's.
 */
function MessageTextComponent({
  balloon,
  text,
  side,
  renderEntity,
  style,
}: {
  balloon?: boolean;
  text: string;
  side: BubbleSidePaint;
  renderEntity?: (entity: MessageEntity) => React.ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const parts = splitMessageText(text);
  return (
    <Text
      variant={balloon ? 'headline-regular' : 'body-regular'}
      fitLines
      // Web only. On native a selectable text view takes the long press for
      // its own selection, so holding a message on Android opened nothing:
      // the bubble's menu (Copy among its rows) never saw the press.
      selectable={IS_WEB}
      style={[{ color: side.text, userSelect: 'text' }, style]}
    >
      {parts.map((part) => {
        if (part.entity === undefined) return part.text;
        const key = `${part.entity.type}-${part.entity.start}`;
        const custom = renderEntity?.(part.entity);
        if (custom !== undefined && custom !== null) {
          return <React.Fragment key={key}>{custom}</React.Fragment>;
        }
        return (
          <Text key={key} variant="body-regular" style={{ color: side.accent }}>
            {part.text}
          </Text>
        );
      })}
    </Text>
  );
}

export const MessageText = memo(MessageTextComponent);
MessageText.displayName = 'MessageText';

// ---------------------------------------------------------------------------
//  Forwarded line
// ---------------------------------------------------------------------------

export function ForwardedLine({
  text,
  side,
}: {
  /** The whole line, "Forwarded from Ana", already in the reader's language. */
  text: string;
  side: BubbleSidePaint;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <RiShareForwardLine width={12} height={12} fill={side.meta} />
      <Text
        variant="caption-1-regular"
        style={{ color: side.meta, fontStyle: 'italic', paddingRight: ITALIC_OVERHANG }}
      >
        {text}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
//  Reply quote
// ---------------------------------------------------------------------------

/**
 * A quote is inset equally from the top and sides of its bubble. Its own
 * padding brings both text lines onto the same guide as the reply below.
 */
const quoteSurface: ViewStyle = {
  alignSelf: 'flex-start',
  maxWidth: '100%',
  minWidth: 0,
  borderRadius: BUBBLE_RADIUS - BUBBLE_PADDING_Y,
  paddingHorizontal: BUBBLE_PADDING_X - BUBBLE_PADDING_Y,
  paddingVertical: 5,
  gap: 1,
};

export function ReplyQuote({
  quote,
  side,
  onPress,
  label,
}: {
  quote: MessageReplyPreview;
  side: BubbleSidePaint;
  onPress?: () => void;
  label: string;
}) {
  const surface = [quoteSurface, { backgroundColor: side.quoteFill }];
  const senderColor = quote.color ?? side.accent;
  const nameColor =
    contrastRatio(senderColor, side.quoteFill) >= AA_TEXT_CONTRAST ? senderColor : side.text;
  const content = (
    <>
      <Text variant="body-2-medium" numberOfLines={1} style={{ color: nameColor }}>
        {quote.senderName}
      </Text>
      <Text variant="body-2-regular" numberOfLines={1} style={{ color: side.text }}>
        {quote.preview}
      </Text>
    </>
  );
  return (
    <View style={{ marginHorizontal: BUBBLE_PADDING_Y - BUBBLE_PADDING_X }}>
      {onPress === undefined ? (
        <View style={surface}>{content}</View>
      ) : (
        <Pressable
          role="button"
          accessibilityLabel={`${label}: ${quote.senderName}, ${quote.preview}`}
          onPress={onPress}
          style={surface}
          {...webDataSet({ bloomMessagePress: '' })}
        >
          {content}
        </Pressable>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
//  Meta row
// ---------------------------------------------------------------------------

/**
 * Time, "edited", channel views and the delivery ticks — the row that tucks
 * itself after the last word of the message.
 *
 * Plain bubbles announce delivery state with the message. With rich children
 * this row announces that state separately, leaving links and attachments reachable.
 */
export function MetaRow({
  accessibilityLabel,
  time,
  status,
  direction,
  editedLabel,
  channelViews,
  authorSignature,
  color,
  size = 12,
}: {
  accessibilityLabel?: string;
  time?: string;
  status?: MessageDeliveryStatus;
  direction: MessageDirection;
  editedLabel?: string;
  channelViews?: string;
  authorSignature?: string;
  color: string;
  size?: 12 | 14;
}) {
  const showStatus = direction === 'outgoing' && status !== undefined;
  return (
    <View
      role={accessibilityLabel ? 'group' : undefined}
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
    >
      {authorSignature === undefined ? null : (
        <Text variant="caption-2-regular" style={{ color, fontStyle: 'italic' }}>
          {authorSignature}
        </Text>
      )}
      {channelViews === undefined ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <RiEyeLine width={size} height={size} fill={color} />
          <Text variant="caption-2-regular" style={{ color }}>
            {channelViews}
          </Text>
        </View>
      )}
      {editedLabel === undefined || editedLabel === '' ? null : (
        <Text variant="caption-2-regular" style={{ color, fontStyle: 'italic' }}>
          {editedLabel}
        </Text>
      )}
      {time === undefined ? null : (
        <Text variant="caption-2-regular" style={{ color }}>
          {time}
        </Text>
      )}
      {showStatus ? <MessageStatus status={status} size={size} color={color} label="" /> : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
//  Reactions
// ---------------------------------------------------------------------------

/**
 * The pills under a bubble. They OVERLAP it by 8px, which is what makes them
 * read as attached to the message rather than as a row of their own, and they
 * wrap — a message with nine reactions is a real message.
 *
 * Each pill is a toggle: `aria-pressed` for web and `accessibilityState.selected`
 * for native, because React Native has no pressed state and react-native-web
 * ignores `accessibilityState`. Missing either half is silent on one platform.
 */
export function ReactionRow({
  reactions,
  paint,
  direction,
  onToggle,
  onAdd,
  addLabel,
  selectedWord,
  onChipLayout,
  overlap,
}: {
  reactions: readonly MessageReaction[];
  paint: MessageBubblePaint;
  direction: MessageDirection;
  onToggle?: (emoji: string) => void;
  onAdd?: () => void;
  addLabel: string;
  /** Appended to the reader's own reaction's name. */
  selectedWord?: string;
  overlap: boolean;
  onChipLayout?: (key: string, layout: LayoutRectangle) => void;
}) {
  const row = useRef<React.ComponentRef<typeof View> | null>(null);
  useLayoutEffect(() => {
    if (
      !IS_WEB ||
      !onChipLayout ||
      typeof Element === 'undefined' ||
      !(row.current instanceof Element)
    )
      return;
    const element = row.current;
    const children = Array.from(element.children);
    // RNW's onLayout observes size only. An unchanged pill can move when a sibling is removed,
    // the row wraps or the direction changes. Read all positions in the same layout pass.
    const measure = () => {
      const parent = element.getBoundingClientRect();
      for (const [index, child] of children.entries()) {
        const rect = child.getBoundingClientRect();
        onChipLayout(reactions[index]?.emoji ?? 'add', {
          x: rect.left - parent.left,
          y: rect.top - parent.top,
          width: rect.width,
          height: rect.height,
        });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    for (const child of children) observer.observe(child);
    return () => observer.disconnect();
  }, [reactions, onAdd, direction, onChipLayout]);
  return (
    <View
      ref={row}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 4,
        marginTop: overlap ? -REACTION_OVERLAP : 2,
        paddingHorizontal: 8,
        alignSelf: 'stretch',
        justifyContent: direction === 'outgoing' ? 'flex-end' : 'flex-start',
      }}
    >
      {reactions.map((reaction) => {
        const mine = reaction.mine === true;
        return (
          <Pressable
            key={reaction.emoji}
            onLayout={
              IS_WEB || !onChipLayout
                ? undefined
                : ({ nativeEvent }) => onChipLayout(reaction.emoji, nativeEvent.layout)
            }
            role="button"
            accessibilityLabel={
              reaction.label ?? reactionLabel(reaction.emoji, reaction.count, mine, selectedWord)
            }
            aria-pressed={mine}
            accessibilityState={{ selected: mine }}
            disabled={onToggle === undefined}
            onPress={onToggle === undefined ? undefined : () => onToggle(reaction.emoji)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              height: 24,
              paddingHorizontal: 8,
              borderRadius: 12,
              backgroundColor: mine ? paint.reactionMineFill : paint.reactionFill,
            }}
          >
            <Text
              variant="caption-1-regular"
              style={{ color: mine ? paint.reactionMineText : paint.reactionText }}
            >
              {reaction.emoji}
            </Text>
            {reaction.showCount === false ? null : (
              <Text
                variant="caption-1-medium"
                style={{ color: mine ? paint.reactionMineText : paint.reactionText }}
              >
                {String(reaction.count)}
              </Text>
            )}
          </Pressable>
        );
      })}
      {onAdd === undefined ? null : (
        <Pressable
          role="button"
          accessibilityLabel={addLabel}
          onLayout={
            IS_WEB || !onChipLayout
              ? undefined
              : ({ nativeEvent }) => onChipLayout('add', nativeEvent.layout)
          }
          onPress={onAdd}
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            height: 24,
            width: 28,
            borderRadius: 12,

            backgroundColor: paint.reactionFill,
          }}
        >
          <RiAddLine width={14} height={14} fill={paint.reactionText} />
        </Pressable>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
//  Retry
// ---------------------------------------------------------------------------

/** The affordance beside a failed message. Outside the bubble, on the row. */
export function RetryButton({
  onPress,
  label,
  color,
}: {
  onPress: () => void;
  label: string;
  color: string;
}) {
  return (
    <Pressable
      {...webDataSet({ bloomMessageRetry: '' })}
      role="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 24,
        height: 24,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <RiRefreshLine width={16} height={16} fill={color} />
    </Pressable>
  );
}

/** One hit target next to the face. The two smaller dots are just its outline. */
export function BalloonReaction({
  reaction,
  outgoing,
  onPress,
}: {
  reaction: MessageReaction;
  outgoing: boolean;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const { messages } = useMessages(MESSAGE_BUBBLE_MESSAGES);
  const fill = colors.primary;
  const label =
    reaction.label ??
    reactionLabel(
      reaction.emoji,
      reaction.count,
      reaction.mine === true,
      messages.reactionSelected,
    );
  const mark = (
    <View
      aria-hidden
      pointerEvents="none"
      style={{ width: 36, height: 36, alignItems: outgoing ? 'flex-end' : 'flex-start' }}
    >
      <View
        style={{
          position: 'absolute',
          width: 4,
          height: 4,
          bottom: 0,
          left: outgoing ? 1 : 31,
          borderRadius: 2,
          backgroundColor: fill,
        }}
      />
      <View
        style={{
          position: 'absolute',
          width: 8,
          height: 8,
          bottom: 6,
          left: outgoing ? 7 : 21,
          borderRadius: 4,
          backgroundColor: fill,
        }}
      />
      <View
        style={{
          width: 28,
          height: 28,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 14,
          backgroundColor: fill,
        }}
      >
        <Text
          variant="headline-regular"
          maxFontSizeMultiplier={1.18}
          style={{ color: colors.primaryForeground }}
        >
          {reaction.emoji}
        </Text>
      </View>
    </View>
  );
  return (
    <View
      {...webDataSet({ bloomBalloonReaction: '' })}
      style={{ position: 'absolute', top: 0, ...(outgoing ? { left: 0 } : { right: 0 }) }}
    >
      {onPress ? (
        <Pressable
          role="button"
          accessibilityLabel={label}
          onPress={onPress}
          style={{ width: 44, height: 44, alignItems: outgoing ? 'flex-start' : 'flex-end' }}
        >
          {mark}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={label}>
          {mark}
        </View>
      )}
    </View>
  );
}
