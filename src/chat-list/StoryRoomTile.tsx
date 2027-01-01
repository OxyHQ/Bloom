import { memo } from 'react';
import { View } from 'react-native';
import { AvatarGroup } from '../avatar-group';
import { RiBroadcastLine } from '../icons/remix/RiBroadcastLine';
import { formatCompactNumber, formatInteger } from '../locale/format-number';
import { useMessages } from '../locale/messages';
import { PressableScale } from '../pressable-scale';
import { Text } from '../typography';
import { CHAT_LIST_MESSAGES } from './messages';
import type { ChatListPaint } from './shared';
import type { StoryRoom, StoriesRowProps } from './types';

interface RoomTileProps {
  room: StoryRoom;
  label?: string;
  colors?: StoriesRowProps['roomColors'];
  paint: ChatListPaint;
  width: number;
  height: number;
  gap: number;
  onPress?: StoriesRowProps['onRoomPress'];
  testID?: string;
}

/** One action for a live conversation. The faces are illustrative, not links. */
export const StoryRoomTile = memo(function StoryRoomTile({
  room,
  label,
  colors,
  paint,
  width,
  height,
  gap,
  onPress,
  testID,
}: RoomTileProps) {
  const { messages, locale } = useMessages(CHAT_LIST_MESSAGES);
  const fill = colors?.fill ?? paint.accent;
  const ink = colors?.ink ?? paint.onAccent;
  const people = room.people.slice(0, 2);
  const count = Math.max(room.count, room.people.length);
  const others = count - people.length;
  const title =
    room.title.trim() || people.find((person) => person.name)?.name || messages.liveRoom;
  const description = title === messages.liveRoom ? title : `${title}, ${messages.liveRoom}`;

  return (
    <PressableScale
      style={{ width, alignItems: 'center', gap }}
      accessibilityRole="button"
      accessibilityLabel={label ?? `${description}, ${formatInteger(count, locale)}`}
      onPress={onPress ? () => onPress(room.id) : undefined}
      disabled={!onPress}
      testID={testID}
    >
      <View
        pointerEvents="none"
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width,
          height,
          borderRadius: height / 2,
          backgroundColor: fill,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 4,
          gap: 8,
        }}
      >
        {people.length ? (
          <AvatarGroup items={people} size={height - 8} max={2} ringColor={ink} />
        ) : (
          <RiBroadcastLine width={26} height={26} fill={ink} />
        )}
        {others > 0 && (
          <Text variant="headline-bold" numberOfLines={1} style={{ color: ink, flexShrink: 1 }}>
            +{formatCompactNumber(others, locale)}
          </Text>
        )}
        <View
          style={{
            position: 'absolute',
            insetInlineEnd: 0,
            bottom: 0,
            width: 24,
            height: 24,
            borderRadius: 12,
            borderColor: paint.background,
            borderWidth: 2,
            backgroundColor: fill,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <RiBroadcastLine width={14} height={14} fill={ink} />
        </View>
      </View>
      <Text
        variant="caption-1-regular"
        numberOfLines={1}
        style={{ color: paint.text, maxWidth: width, textAlign: 'center' }}
      >
        {title}
      </Text>
    </PressableScale>
  );
});
