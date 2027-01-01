import { createContext, memo, useContext, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { Button } from '../button';
import { type HeaderAction, HeaderActions, PageHeader } from '../page-header';
import { ScrollArea } from '../layout/ScrollArea';
import { Avatar } from '../avatar/Avatar';
import { RiCloseLine } from '../icons/remix/RiCloseLine';
import { RiHeartLine } from '../icons/remix/RiHeartLine';
import { RiHeartFill } from '../icons/remix/RiHeartFill';
import { RiEmotionHappyLine } from '../icons/remix/RiEmotionHappyLine';
import { RiEyeLine } from '../icons/remix/RiEyeLine';
import { RiPlayFill } from '../icons/remix/RiPlayFill';
import { RiPauseFill } from '../icons/remix/RiPauseFill';
import { formatInteger } from '../locale/format-number';
import { RiMore2Line } from '../icons/remix/RiMore2Line';
import { RiSendPlaneLine } from '../icons/remix/RiSendPlaneLine';
import { RiVolumeMuteLine } from '../icons/remix/RiVolumeMuteLine';
import { RiVolumeUpLine } from '../icons/remix/RiVolumeUpLine';
import { TextFieldInput } from '../text-field';
import { useMessages } from '../locale/messages';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { StorySwipeTarget } from './story-gestures';
import { StoryProgressBars } from './StoryProgressBars';
import { STORY_DURATION_MS, resolveChatPeoplePaint } from './shared';
import type { StoryViewerProps } from './types';
import { CHAT_PEOPLE_MESSAGES } from './messages';

/**
 * `StoryViewer`: one story, full bleed.
 *
 *   top      `StoryProgressBars`, then the header — avatar, name, time, mute,
 *            more, close
 *   middle   the media, with a BACK zone over the left third and a FORWARD zone
 *            over the rest
 *   bottom   a reply field and the quick reactions
 *
 * THE TAP ZONES ARE NOT SYMMETRIC. Forward is what a reader means nine times
 * out of ten and it must not require aim, so it gets two thirds; back is a
 * correction and gets one. Both are real `button`s with names ("Previous
 * story", "Next story"), because a tap zone that is only a gesture is a story
 * set a keyboard user cannot get through.
 *
 * `onPauseChange` opts into the shared pause action and a hold on either tap
 * zone. The parent still owns playback, so a video and the strip can stop
 * together. Without the callback the host can keep its own gesture.
 *
 * `index` is CONTROLLED. The viewer never advances itself; `onNext` fires from
 * the tap zone and from the progress strip running out, and the app decides
 * whether that means the next story, the next person, or closing.
 */

/**
 * A scrim pinned to one edge of the story, transparent at the far end.
 *
 * The chrome sits over a photo Bloom does not own, and a name in white over a
 * beach at noon is a name nobody can read. The alpha is carried in
 * `stopOpacity`, never inside `stopColor`: react-native-svg DISCARDS the alpha
 * in a stop colour while CSS keeps it, so an `rgba()` stop renders correctly on
 * web and fully OPAQUE on native — a letterbox over the media it exists to
 * protect.
 */
let storyScrimId = 0;

function StoryScrim({
  color,
  edge,
  height,
  opacity,
}: {
  color: string;
  edge: 'top' | 'bottom';
  height: number;
  opacity: number;
}) {
  const id = useMemo(() => `bloom-story-scrim-${storyScrimId++}`, []);
  const from = edge === 'top' ? opacity : 0;
  const to = edge === 'top' ? 0 : opacity;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        height,
        ...(edge === 'top' ? { top: 0 } : { bottom: 0 }),
      }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={from} />
            <Stop offset="1" stopColor={color} stopOpacity={to} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const StoryInsets = createContext<Readonly<{ top: number; bottom: number }>>({ top: 0, bottom: 0 });

/** Clear interactive content over the media without cropping its full-bleed artwork. */
export function useStoryViewerInsets() {
  return useContext(StoryInsets);
}

function StoryViewerComponent({
  stories,
  index,
  onNext,
  onPrevious,
  onClose,
  overlay,
  accessory,
  paused = false,
  onPauseChange,
  onOverflowOpenChange,
  onLike,
  liked = false,
  onViewers,
  viewerCount,
  reactionPickerOpen = false,
  onReactionPickerChange,
  duration = STORY_DURATION_MS,
  progress,
  name,
  avatar,
  avatarVariant,
  time,
  muted = false,
  onMutedChange,
  onMore,
  replyValue,
  onReplyChange,
  onReplySend,
  onReplyFocusChange,
  replyMaxLength,
  replySending = false,
  composer,
  reactions,
  onReact,
  height,
  labels,
  style,
  testID,
}: StoryViewerProps) {
  const theme = useTheme();
  const { messages, locale } = useMessages(CHAT_PEOPLE_MESSAGES);
  const paint = useMemo(() => resolveChatPeoplePaint(theme), [theme]);
  const l = { ...messages.story, ...labels };
  const current = stories[index];
  const storyDuration = current?.duration ?? duration;

  const [holding, setHolding] = useState(false);
  const [top, setTop] = useState(0);
  const [bottom, setBottom] = useState(0);
  const insets = useMemo(() => ({ top, bottom }), [top, bottom]);
  // Pressable consumes the tap on a completed long press. A manual pause must
  // survive a second hold, so only release a pause started by this gesture.
  const hold = onPauseChange
    ? {
        delayLongPress: 200,
        onLongPress: () => {
          if (paused) return;
          setHolding(true);
          onPauseChange(true);
        },
        onPressOut: () => {
          if (!holding) return;
          setHolding(false);
          onPauseChange(false);
        },
      }
    : undefined;

  const actions: HeaderAction[] = [];
  const actionId = (id: string) => (testID ? `${testID}-${id}` : undefined);
  if (onPauseChange)
    actions.push({
      id: 'pause',
      label: paused
        ? (labels?.resume ?? messages.story.resume)
        : (labels?.pause ?? messages.story.pause),
      testID: actionId('pause'),
      icon: paused ? RiPlayFill : RiPauseFill,
      onPress: () => onPauseChange(!paused),
      labelVisibility: 'hidden',
      priority: 2,
    });
  if (onMutedChange)
    actions.push({
      id: 'mute',
      label: muted ? l.unmute : l.mute,
      testID: actionId('mute'),
      icon: muted ? RiVolumeMuteLine : RiVolumeUpLine,
      onPress: () => onMutedChange(!muted),
      selected: muted,
      labelVisibility: 'hidden',
      priority: 1,
    });
  if (onMore)
    actions.push({
      id: 'more',
      label: l.more,
      icon: RiMore2Line,
      testID: actionId('more'),
      onPress: onMore,
      labelVisibility: 'hidden',
    });
  if (onClose)
    actions.push({
      id: 'close',
      label: l.close,
      icon: RiCloseLine,
      testID: actionId('close'),
      onPress: onClose,
      labelVisibility: 'hidden',
      essential: true,
    });
  // A single command in an overflow button would take the same space.
  if (actions.length === 1 && actions[0]) actions[0].essential = true;
  const canReply = !!onReplyChange && composer === undefined;
  const drafting = canReply && Boolean(replyValue?.length);
  const picker = !!onReactionPickerChange && Boolean(reactions?.length);
  const showSend = canReply && (drafting || (!onLike && !picker));
  const hideControls = holding ? { opacity: 0 } : undefined;

  return (
    <View
      style={[
        {
          flex: 1,
          minHeight: 0,
          height,
          backgroundColor: paint.stage,
          borderRadius: 20,
          overflow: 'hidden',
        },
        style,
      ]}
      testID={testID}
    >
      <StoryInsets.Provider value={insets}>
        {current?.media === undefined ? null : (
          <View style={StyleSheet.absoluteFill} testID={testID ? `${testID}-media` : undefined}>
            {current.media}
          </View>
        )}

        {!holding && <StoryScrim color={paint.stage} edge="bottom" height={176} opacity={0.7} />}

        {/* Tap zones sit UNDER the chrome, so a press on the close button is not
          also a press on "next". */}
        <StorySwipeTarget>
          <View collapsable={false} style={StyleSheet.absoluteFill} pointerEvents="box-none">
            <View style={{ flex: 1, flexDirection: 'row' }} pointerEvents="box-none">
              <Pressable
                {...hold}
                role="button"
                accessibilityLabel={l.previous}
                onPress={onPrevious}
                disabled={onPrevious === undefined}
                style={{ flex: 1 }}
                testID={testID ? `${testID}-previous` : undefined}
              />
              <Pressable
                {...hold}
                role="button"
                accessibilityLabel={l.next}
                onPress={onNext}
                disabled={onNext === undefined}
                style={{ flex: 2 }}
                testID={testID ? `${testID}-next` : undefined}
              />
            </View>
          </View>
        </StorySwipeTarget>

        {overlay != null && (
          <View
            pointerEvents="box-none"
            style={StyleSheet.absoluteFill}
            testID={actionId('overlay')}
          >
            {overlay}
          </View>
        )}
      </StoryInsets.Provider>
      <PageHeader
        style={hideControls}
        onBack={null}
        sticky={false}
        safeArea={false}
        tone="onImage"
        scrim="always"
        overline={
          <StoryProgressBars
            count={stories.length}
            index={index}
            progress={progress}
            duration={storyDuration}
            paused={paused || holding}
            onComplete={onNext}
            accessibilityLabel={l.progress(index, stories.length)}
            testID={testID ? `${testID}-progress` : undefined}
          />
        }
        title={
          <Text
            variant="body-semibold"
            numberOfLines={1}
            style={{ color: paint.onStage }}
            testID={testID ? `${testID}-name` : undefined}
          >
            {name}
          </Text>
        }
        subtitle={time}
        titleVisual={<Avatar source={avatar} variant={avatarVariant} name={name} size={32} />}
        actions={
          actions.length ? (
            <HeaderActions
              actions={actions}
              onOverflowOpenChange={onOverflowOpenChange}
              testID={actionId('actions')}
            />
          ) : undefined
        }
        testID={testID ? `${testID}-header` : undefined}
      />

      <View
        style={{ flex: 1, minHeight: 0 }}
        pointerEvents="none"
        testID={actionId('free-area')}
        onLayout={(event) => setTop(Math.max(0, event.nativeEvent.layout.y))}
      />

      <ScrollArea
        style={[{ flexGrow: 0, flexShrink: 1, minHeight: 0 }, hideControls]}
        contentContainerStyle={{ gap: 10, paddingRight: 12, paddingBottom: 14, paddingLeft: 12 }}
        keyboardShouldPersistTaps="handled"
        onLayout={(event) => setBottom(Math.max(0, event.nativeEvent.layout.height))}
        testID={testID ? `${testID}-composer-scroll` : undefined}
      >
        {accessory}
        {!reactions?.length || (picker && !reactionPickerOpen) ? null : (
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}
            testID={testID ? `${testID}-reactions` : undefined}
          >
            {reactions.map((emoji) => (
              <Button
                tone="neutral"
                appearance="outline"
                key={emoji}
                iconOnly
                accessibilityLabel={l.react(emoji)}
                onPress={
                  onReact === undefined
                    ? undefined
                    : () => {
                        onReactionPickerChange?.(false);
                        onReact(emoji);
                      }
                }
                disabled={onReact === undefined}
                testID={testID ? `${testID}-react-${emoji}` : undefined}
              >
                {emoji}
              </Button>
            ))}
          </View>
        )}

        {onViewers && (
          <View style={{ alignItems: 'flex-start' }}>
            <Button
              tone="neutral"
              appearance="outline"
              leadingIcon={RiEyeLine}
              onPress={onViewers}
              testID={actionId('viewers')}
            >
              {labels?.viewers ??
                (viewerCount === undefined
                  ? messages.story.viewers
                  : `${messages.story.viewers} · ${formatInteger(viewerCount, locale)}`)}
            </Button>
          </View>
        )}
        {composer !== undefined ? (
          composer
        ) : canReply || onLike || picker ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 8,
            }}
          >
            {canReply && (
              <View style={{ flex: 1, minWidth: 0 }}>
                <TextFieldInput
                  label={l.replyPlaceholder}
                  placeholder={l.replyPlaceholder}
                  value={replyValue ?? ''}
                  onChangeText={onReplyChange}
                  maxLength={replyMaxLength}
                  editable={!replySending}
                  onFocus={() => {
                    if (reactionPickerOpen) onReactionPickerChange?.(false);
                    onReplyFocusChange?.(true);
                  }}
                  onBlur={() => onReplyFocusChange?.(false)}
                  returnKeyType="send"
                  onSubmitEditing={onReplySend && !replySending ? () => onReplySend() : undefined}
                  testID={actionId('reply')}
                />
              </View>
            )}
            {!drafting && onLike && (
              <Button
                tone={liked ? 'danger' : 'neutral'}
                appearance="outline"
                iconOnly
                leadingIcon={liked ? RiHeartFill : RiHeartLine}
                accessibilityLabel={liked ? l.unlike : l.like}
                pressed={liked}
                onPress={onLike}
                testID={actionId('like')}
              />
            )}
            {!drafting && picker && (
              <Button
                tone="neutral"
                appearance="outline"
                iconOnly
                leadingIcon={RiEmotionHappyLine}
                accessibilityLabel={l.reactionPicker}
                pressed={reactionPickerOpen}
                onPress={() => onReactionPickerChange(!reactionPickerOpen)}
                testID={actionId('picker')}
              />
            )}
            {showSend && (
              <Button
                tone="neutral"
                appearance="outline"
                iconOnly
                leadingIcon={RiSendPlaneLine}
                accessibilityLabel={l.send}
                onPress={onReplySend}
                loading={replySending}
                disabled={!onReplySend || replySending}
                testID={actionId('send')}
              />
            )}
          </View>
        ) : null}
      </ScrollArea>
    </View>
  );
}

export const StoryViewer = memo(StoryViewerComponent);
StoryViewer.displayName = 'StoryViewer';
