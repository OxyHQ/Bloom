import { useSurfaceFill } from '../styles/surface-levels';
import { ScrollArea } from '../layout/ScrollArea';
import { memo, useEffect, useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar } from '../avatar';
import * as Skeleton from '../skeleton';
import { typeScale } from '../typography/scale';
import { StoryRoomTile } from './StoryRoomTile';
import { webDataSet } from '../styles/web-data';
import { StoryRing } from '../chat-indicators';
import { RiAddFill } from '../icons/remix/RiAddFill';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { CHAT_LIST_CSS, CHAT_LIST_STYLE_ID, resolveChatListPaint, sortStories } from './shared';
import type { StoriesRowProps, StoryEntry } from './types';
import { useMessages } from '../locale/messages';
import { CHAT_LIST_MESSAGES } from './messages';

/**
 * The strip of story rings above the conversations.
 *
 * "Your story" comes first with a `+` badge on its ring; the rest follow with
 * the UNSEEN ones before the seen (`seenLast`, on by default) — the point of the
 * row is what is new, and a seen ring that keeps its place pushes the new ones
 * off the right edge. The order is computed with a STABLE sort, so two unseen
 * stories keep the order the app gave them.
 *
 * Names sit under the rings, one line, in a caption column as wide as the
 * entry's whole SLOT (the ring's footprint plus the gap to its neighbour), so a
 * long name is clipped there and the row's rhythm survives it. Your own
 * caption is the LABEL ("Your story"), never your name, and may take two lines
 * rather than truncate a short phrase; the avatar is drawn from `own.name` and
 * `own.avatar`, so with no name it shows the placeholder, not the label's first
 * letter. The whole strip scrolls horizontally with no visible scrollbar on web.
 *
 * ACCESSIBILITY: `role="list"` named by `accessibilityLabel`; each ring is a
 * button named by `StoryRing`'s own `accessibilityLabel` ("Ana Ferrer's story"),
 * and the caption under it is hidden so the name is announced once.
 */

const NAME_GAP = 6;

function StoriesRowComponent({
  stories,
  rooms,
  roomColors,
  roomLabel,
  onRoomPress,
  loading = false,
  own,
  onStoryPress,
  onOwnPress,
  onOwnAddPress,
  size: sizing = 60,
  seenLast = true,
  gap = 12,
  paddingHorizontal = 16,
  accessibilityLabel: accessibilityLabelProp,
  labels,
  style,
  testID,
}: StoriesRowProps) {
  const theme = useTheme();
  const { messages } = useMessages(CHAT_LIST_MESSAGES);
  const accessibilityLabel = accessibilityLabelProp ?? messages.stories;
  useEffect(() => {
    adoptStyleSheet(CHAT_LIST_STYLE_ID, CHAT_LIST_CSS);
  }, []);
  const surface = useSurfaceFill();
  const paint = useMemo(() => resolveChatListPaint(theme, surface), [theme, surface]);
  const ordered = useMemo(
    () => (seenLast ? sortStories(stories) : [...stories]),
    [seenLast, stories],
  );

  // The caption and the avatar are TWO strings. One string for both drew the
  // label's first letter ("Y" of "Your status") as the avatar's initial when the
  // app passed no name, and the person's name as the caption when it did.
  const ownCaption = labels?.own ?? messages.ownStory;
  const addLabel = labels?.add ?? messages.addStory;
  const canAdd = own?.canAdd !== false;
  const size = typeof sizing === 'number' ? sizing : sizing === 'xl' ? 64 : 56;
  const inset = typeof sizing === 'number' ? 4 : 5;
  // Draw a thinner read ring into the same space. No tile moves when marked seen.
  const ringLayout = (state: StoryEntry['state']) => {
    const thickness = state === 'seen' ? 1 : inset / 2;
    return { size, thickness, gap: inset - thickness };
  };
  const footprint = size + 2 * inset;
  // A caption may use the entry's whole SLOT, the footprint plus the gap to the
  // next entry: capped at the footprint alone (68px at the default size) it cut
  // "Your status" to "Your sta…". The column is centred under the ring and
  // overflows the footprint by half a gap on each side, so the rings keep their
  // spacing exactly.
  const captionWidth = footprint + gap;
  const hasStory = own?.state != null && own.state !== 'none';
  const addAction = canAdd && hasStory ? onOwnAddPress : undefined;
  const badge =
    own && canAdd ? (
      <View
        pointerEvents="none"
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: paint.accent,
          borderWidth: 2,
          borderColor: paint.background,
        }}
      >
        <RiAddFill width={14} height={14} fill={paint.onAccent} />
      </View>
    ) : null;

  const caption = (text: string, lines: number, seen: boolean, captionTestID?: string) => (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: captionWidth, alignItems: 'center' }}
      testID={captionTestID}
    >
      <Text
        variant="caption-1-regular"
        numberOfLines={lines}
        style={{
          color: seen ? paint.textMuted : paint.text,
          maxWidth: captionWidth,
          textAlign: 'center',
        }}
      >
        {text}
      </Text>
    </View>
  );

  return (
    <ScrollArea
      {...webDataSet({ bloomChatScrollX: '' })}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        flexDirection: 'row',
        gap,
        paddingLeft: paddingHorizontal,
        paddingRight: paddingHorizontal,
        paddingTop: 12,
        paddingBottom: 12,
      }}
      style={style}
      testID={testID}
    >
      {loading ? (
        <Skeleton.Region
          testID={testID ? `${testID}-placeholder` : undefined}
          label={accessibilityLabelProp}
          style={{ flexDirection: 'row', gap }}
        >
          {Array.from({ length: 6 }, (_, i) => (
            <View key={i} style={{ alignItems: 'center', gap: NAME_GAP }}>
              <Skeleton.Circle size={footprint} />
              <View
                style={{
                  height: typeScale('caption-1-regular').lineHeight,
                  justifyContent: 'center',
                }}
              >
                <Skeleton.Pill size={10} style={{ width: 48 }} />
              </View>
            </View>
          ))}
        </Skeleton.Region>
      ) : (
        <View
          collapsable={false}
          role="list"
          accessibilityLabel={accessibilityLabel}
          style={{ flexDirection: 'row', gap }}
        >
          {own !== undefined ? (
            <View style={{ alignItems: 'center', gap: NAME_GAP, width: footprint }}>
              <View>
                <StoryRing
                  storyId={own.id}
                  state={own.state ?? 'none'}
                  {...ringLayout(own.state)}
                  onPress={!hasStory && canAdd ? (onOwnAddPress ?? onOwnPress) : onOwnPress}
                  accessibilityLabel={canAdd && !addAction ? addLabel : ownCaption}
                  badge={addAction ? null : badge}
                  testID={testID ? `${testID}-own` : undefined}
                >
                  <Avatar source={own.avatar ?? null} name={own.name} size={size} />
                </StoryRing>
                {addAction ? (
                  // Sibling targets keep the add action out of the avatar's button.
                  // Leave its centre available to view the current story in both directions.
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={addLabel}
                    onPress={addAction}
                    testID={testID ? `${testID}-own-add` : undefined}
                    style={{
                      position: 'absolute',
                      insetInlineEnd: 0,
                      bottom: 0,
                      width: '48%',
                      aspectRatio: 1,
                      alignItems: 'flex-end',
                      justifyContent: 'flex-end',
                    }}
                  >
                    {badge}
                  </Pressable>
                ) : null}
              </View>
              {caption(
                ownCaption,
                2,
                own.state === 'seen',
                testID ? `${testID}-own-caption` : undefined,
              )}
            </View>
          ) : null}
          {rooms?.map((room) => (
            <StoryRoomTile
              key={`room:${room.id}`}
              room={room}
              colors={roomColors}
              paint={paint}
              label={roomLabel?.(room)}
              height={footprint}
              width={2 * (footprint + 8)}
              gap={NAME_GAP}
              onPress={onRoomPress}
              testID={testID ? `${testID}-room-${room.id}` : undefined}
            />
          ))}
          {ordered.map((story) => (
            <View key={story.id} style={{ alignItems: 'center', gap: NAME_GAP, width: footprint }}>
              <StoryRing
                storyId={story.id}
                state={story.state ?? 'unseen'}
                {...ringLayout(story.state)}
                onPress={onStoryPress ? () => onStoryPress(story.id) : undefined}
                accessibilityLabel={messages.storyOf(story.name)}
                testID={testID ? `${testID}-story-${story.id}` : undefined}
              >
                <Avatar source={story.avatar ?? null} name={story.name} size={size} />
              </StoryRing>
              {caption(story.name, 1, story.state === 'seen')}
            </View>
          ))}
        </View>
      )}
    </ScrollArea>
  );
}

export const StoriesRow = memo(StoriesRowComponent);
StoriesRow.displayName = 'StoriesRow';
