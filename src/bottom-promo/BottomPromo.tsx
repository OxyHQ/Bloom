import { memo, useContext } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useMeasuredSizeClass } from '../hooks/use-width-class';
import { EdgeScrim } from '../page-header/EdgeScrim';
import { Button } from '../button';
import { Text } from '../typography';
import { useSurfaceFill } from '../styles/surface-levels';
import { useTheme } from '../theme/use-theme';
import type { BottomPromoProps } from './types';

// The fade and spacing shrink together. A one-point window resize must
// never take a whole row's worth of space away from the screen above.
const COMPACT_HEIGHT = 320;
const REGULAR_HEIGHT = 440;
const SIDE_PADDING = 16;

/**
 * Whether an optional invitation fits at the foot of this window. The shell can
 * keep its regular navigation in a shorter window, without first mounting the
 * invitation and moving the page. Only a change of tier re-renders the shell.
 */
export function useBottomPromoFits(): boolean {
  const insets = useContext(SafeAreaInsetsContext);
  const minimum = COMPACT_HEIGHT + (insets?.top ?? 0) + (insets?.bottom ?? 0);
  const { height } = useMeasuredSizeClass([], [minimum]);
  return height >= minimum;
}

/**
 * A bottom-of-screen call to action: a fade into the surface, then a solid
 * block with a centred headline, a supporting line and a full-width action.
 * It is content only; the bottom slot of the screen or pane places it and
 * reserves its height. The fade and the block share the surrounding surface
 * fill, so the promo reads as part of the page rather than a card on it.
 */
function BottomPromoComponent({
  title,
  description,
  supportingContent,
  actionMaxWidth,
  actionLabel,
  onAction,
  style,
  testID,
}: BottomPromoProps) {
  const theme = useTheme();
  const fill = useSurfaceFill() ?? theme.colors.background;
  const insets = useContext(SafeAreaInsetsContext);
  const { height } = useWindowDimensions();
  const usableHeight = height - (insets?.bottom ?? 0) - (insets?.top ?? 0);
  const room = Math.min(
    1,
    Math.max(0, (usableHeight - COMPACT_HEIGHT) / (REGULAR_HEIGHT - COMPACT_HEIGHT)),
  );
  const fade = 12 + 84 * room;

  return (
    <View testID={testID} pointerEvents="box-none" style={style}>
      <View pointerEvents="none" style={{ height: fade }}>
        <EdgeScrim edge="bottom" color={fill} />
      </View>
      <View
        style={{
          backgroundColor: fill,
          gap: 8 + 8 * room,
          paddingHorizontal: SIDE_PADDING,
          paddingBottom: Math.max(8 + 12 * room, insets?.bottom ?? 0),
        }}
      >
        <View style={{ gap: 4 }}>
          <Text variant="title-2-bold" style={{ textAlign: 'center', color: theme.colors.text }}>
            {title}
          </Text>
          {description != null ? (
            <Text
              variant="body-regular"
              style={{ textAlign: 'center', color: theme.colors.textSecondary }}
            >
              {description}
            </Text>
          ) : null}
          {supportingContent}
        </View>
        <Button
          testID={testID ? `${testID}-action` : undefined}
          appearance="solid"
          tone="neutral"
          inverted
          fullWidth
          size="lg"
          style={actionMaxWidth ? { maxWidth: actionMaxWidth, alignSelf: 'center' } : undefined}
          onPress={onAction}
        >
          {actionLabel}
        </Button>
      </View>
    </View>
  );
}

export const BottomPromo = memo(BottomPromoComponent);
BottomPromo.displayName = 'BottomPromo';
