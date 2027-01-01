import { type FC, memo } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { Button } from '../button';
import { isPlainLinkActivation } from '../hooks/link-activation';
import { IS_WEB } from '../styles/platform';
import { Text } from '../typography';
import { useSidebarGeometry } from './geometry';
import { useSidebarPalette } from './palette';
import { Collapsible, useSidebarCollapseProgress } from './parts';
import type { SidebarLogoViewProps } from './types';

/** The mark's box: the collapsed column's width, and the header row's height. */
export const SIDEBAR_LOGO_SIZE = 36;

/**
 * The brand at the top of the sidebar: a mark and a wordmark.
 *
 *   mark      centred in a 36 × 36 box — the collapsed column — so it stays
 *             put while the rail morphs; sized by the caller (a 24–28px glyph
 *             reads right)
 *   wordmark  8 after it (inline-end), in a collapse slot; a string renders as
 *             headline-semibold text-primary, anything else as given (an SVG
 *             wordmark, an image)
 *   link      with `href` a real anchor on web, with `onPress` a button; the
 *             focus ring is the sidebar's. Without either it is decoration
 *             and stays out of the tab order
 */
const SidebarLogoViewComponent: FC<SidebarLogoViewProps> = ({
  logo,
  collapsed = false,
  showWordmark = true,
  testID,
}) => {
  const palette = useSidebarPalette();
  const geometry = useSidebarGeometry();
  const progress = useSidebarCollapseProgress(collapsed);
  const expandedLane = geometry?.expandedLane ?? SIDEBAR_LOGO_SIZE;
  const collapsedLane = geometry?.collapsedLane ?? SIDEBAR_LOGO_SIZE;
  const markStyle = useAnimatedStyle(
    () => ({ width: expandedLane + (collapsedLane - expandedLane) * progress.value }),
    IS_WEB ? [progress, expandedLane, collapsedLane] : undefined,
  );
  const { icon, wordmark, href, onPress, accessibilityLabel } = logo;
  const label = accessibilityLabel ?? (typeof wordmark === 'string' ? wordmark : undefined);

  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0, flexShrink: 1 }}>
      {icon != null ? (
        <Animated.View
          style={[
            {
              height: SIDEBAR_LOGO_SIZE,
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            },
            markStyle,
          ]}
          testID={testID ? `${testID}-icon` : undefined}
        >
          {icon}
        </Animated.View>
      ) : null}
      {wordmark != null && showWordmark ? (
        <Collapsible collapsed={collapsed}>
          <View
            style={{
              minHeight: SIDEBAR_LOGO_SIZE,
              paddingInlineStart: icon != null ? 8 : 0,
              justifyContent: 'center',
            }}
            testID={testID ? `${testID}-wordmark` : undefined}
          >
            {typeof wordmark === 'string' ? (
              <Text variant="headline-semibold" numberOfLines={1} style={{ color: palette.text }}>
                {wordmark}
              </Text>
            ) : (
              wordmark
            )}
          </View>
        </Collapsible>
      ) : null}
    </View>
  );

  return (
    <Button
      interactive={Boolean(href || onPress)}
      appearance="plain"
      material="flat"
      linkTone="text"
      underline="none"
      size={SIDEBAR_LOGO_SIZE}
      href={href || undefined}
      accessibilityLabel={label}
      ring={palette.ring}
      onPress={
        onPress
          ? (event) => {
              if (IS_WEB && href) {
                if (!isPlainLinkActivation(event)) return;
                event.preventDefault();
              }
              onPress();
            }
          : undefined
      }
      style={{ minWidth: 0, flexShrink: 1, justifyContent: 'flex-start' }}
      testID={testID}
    >
      {content}
    </Button>
  );
};

export const SidebarLogoView = memo(SidebarLogoViewComponent);
SidebarLogoView.displayName = 'SidebarLogoView';
