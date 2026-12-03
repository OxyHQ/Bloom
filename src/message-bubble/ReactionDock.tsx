import { useCallback, useState, type ReactNode } from 'react';
import { View, type LayoutRectangle, type StyleProp, type ViewStyle } from 'react-native';
import { useMessages } from '../locale/messages';
import { useTheme } from '../theme/use-theme';
import { ReactionMask, supportsReactionMask } from './ReactionMask';
import { MESSAGE_BUBBLE_MESSAGES } from './messages';
import { ReactionRow } from './parts';
import { reactionMaskPath } from './reaction-mask';
import { resolveMessageBubblePaint } from './shared';
import type { MessageDirection, MessageReaction } from './types';

function sameBounds(a: LayoutRectangle | undefined, b: LayoutRectangle) {
  return a?.width === b.width && a.height === b.height && a.x === b.x && a.y === b.y;
}

/** Attach reaction controls to a bubble. Their transparent clearance reveals the actual transcript below. */
export function ReactionDock({
  children,
  reactions,
  direction,
  onToggle,
  onAdd,
  addLabel,
  tailSpace = 0,
  overlap = true,
  style,
}: {
  children: ReactNode;
  reactions: readonly MessageReaction[];
  direction: MessageDirection;
  onToggle?: (emoji: string) => void;
  onAdd?: () => void;
  addLabel?: string;
  tailSpace?: number;
  /** Keep reactions below content that has no surface to overlap, such as standalone emoji. */
  overlap?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const { messages } = useMessages(MESSAGE_BUBBLE_MESSAGES);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [chips, setChips] = useState<Record<string, LayoutRectangle>>({});
  const onChipLayout = useCallback((key: string, bounds: LayoutRectangle) => {
    setChips((previous) =>
      sameBounds(previous[key], bounds) ? previous : { ...previous, [key]: bounds },
    );
  }, []);
  const visible = reactions.map((r) => chips[r.emoji]).filter((bounds) => bounds !== undefined);
  if (onAdd && chips.add) visible.push(chips.add);
  const path = overlap ? reactionMaskPath(size.width, size.height, visible, tailSpace) : undefined;
  return (
    <View style={[{ maxWidth: '100%', flexShrink: 1 }, style]}>
      <ReactionMask
        path={path}
        style={{
          alignItems: direction === 'outgoing' ? 'flex-end' : 'flex-start',
          marginHorizontal: -tailSpace,
          paddingHorizontal: tailSpace,
        }}
        onLayout={({ nativeEvent: { layout } }) => {
          setSize((old) =>
            old.width === layout.width && old.height === layout.height
              ? old
              : { width: layout.width, height: layout.height },
          );
        }}
      >
        {children}
      </ReactionMask>
      <ReactionRow
        overlap={overlap && supportsReactionMask}
        reactions={reactions}
        paint={resolveMessageBubblePaint(theme)}
        direction={direction}
        onToggle={onToggle}
        onAdd={onAdd}
        addLabel={addLabel ?? messages.addReaction}
        selectedWord={messages.reactionSelected}
        onChipLayout={onChipLayout}
      />
    </View>
  );
}
