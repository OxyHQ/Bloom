import React, { type ComponentRef, memo } from 'react';
import { View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { AriaPressable } from '../styles/aria-hosts';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { useBrowserTitle } from '../hooks/use-browser-title';
import { useInteractionState } from '../hooks/use-interaction-state';
import { useDescribedByHint } from '../hooks/use-described-by-hint';
import type { WebCssStyle } from '../styles/web-view-style';
import { Text } from '../typography';
import { useSidebarGeometry } from './geometry';
import { useSidebarMetrics } from './metrics';
import { useSidebarPalette } from './palette';
import { borderRadius } from '../styles/tokens';
import { Collapsible, useInSidebar, useSidebarCollapseProgress, useSidebarWebCss } from './parts';
import type { SidebarItemProps } from './types';
import { IS_WEB } from '../styles/platform';
import { displayShortcut } from './shortcuts';

/**
 * A sidebar nav item.
 *
 *   row        the size's inset, full pill, label/badge space-between;
 *              full width expanded, the size's square collapsed
 *   content    the size's glyph + 8 gap + its label step (no wrap) —
 *              `md` is 20 and `body-medium` (`metrics.ts`)
 *   rest       icon-secondary / text-secondary; hover background-secondary-hover
 *   selected   solid accent-500 fill with the primary foreground; no
 *              gradient, ring or top highlight
 *
 * The label and badge sit in collapse slots, so the icon stays pinned while the
 * rail morphs. Collapsed, the badge (or `collapsedBadge`) fades in off the
 * square's top-end corner instead, so the count survives the collapse. With
 * `href` the row is a link (a real anchor on web).
 */
const AnimatedPressable = Animated.createAnimatedComponent(AriaPressable);

interface DestinationProps extends SidebarItemProps {
  onLayout?: (event: LayoutChangeEvent) => void;
  groupedSelection?: boolean;
}

const SidebarItemComponent: React.FC<DestinationProps> = ({
  onLayout,
  groupedSelection,
  icon: Icon,
  leading,
  label,
  description,
  selectedAppearance = 'accent',
  ref,
  disabled,
  nativeID,
  accessibilityLabel,
  'aria-expanded': ariaExpanded,
  'aria-haspopup': ariaHaspopup,
  'aria-describedby': ariaDescribedby,
  size,
  href,
  badge,
  collapsedBadge,
  shortcut,
  selected = false,
  collapsed = false,
  onPress,
  onLongPress,
  style,
  testID,
}) => {
  const palette = useSidebarPalette();
  const tooltipRef = useBrowserTitle<ComponentRef<typeof View>>(collapsed ? label : undefined, ref);
  const metrics = useSidebarMetrics(size);
  useSidebarWebCss();
  const { state: hovered, onIn, onOut } = useInteractionState();
  // React Native drops `aria-describedby`: on native the texts it names are the hint.
  const describedHint = useDescribedByHint({
    describedBy: ariaDescribedby,
    name: accessibilityLabel ?? label,
  });
  const inSidebar = useInSidebar();
  const progress = useSidebarCollapseProgress(collapsed);
  const lane = useSidebarGeometry()?.collapsedLane ?? metrics.row.square;
  const horizontalInset = useAnimatedStyle(
    () => {
      const margin = ((lane - metrics.row.square) / 2) * progress.value;
      return { marginLeft: margin, marginRight: margin };
    },
    IS_WEB ? [progress, lane, metrics.row.square] : undefined,
  );
  const itemGap = description != null ? 10 : metrics.row.gap;
  const contentStyle = useAnimatedStyle(
    () => ({ gap: itemGap * (1 - progress.value) }),
    IS_WEB ? [progress, itemGap] : undefined,
  );
  const collapsedBadgeStyle = useAnimatedStyle(
    () => ({ opacity: progress.value }),
    IS_WEB ? [progress] : undefined,
  );
  const neutral = selectedAppearance === 'neutral';
  const foreground = selected
    ? neutral
      ? palette.text
      : palette.selectedForeground
    : palette.textSecondary;

  const rowStyle: WebCssStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    // Not clipped: the collapsed badge hangs off the square's top-end corner.
    // The content clips itself instead, so the label can't spill mid-morph.
    overflow: 'visible',
    // Collapsed it is a square. Expanded it uses its own content floor: the
    // small sidebar's label fits without inheriting the larger collapsed square.
    // This stays a minimum so larger system fonts can grow without clipping.
    height: collapsed ? metrics.row.square : undefined,
    minHeight: collapsed ? metrics.row.square : Math.max(metrics.row.square, metrics.row.minHeight),
    paddingLeft: metrics.row.padding,
    paddingRight: metrics.row.padding,
    paddingTop: metrics.row.paddingVertical,
    paddingBottom: metrics.row.paddingVertical,
    borderRadius: borderRadius.full,
    // In a sidebar the row stretches with the panel, which morphs between the
    // size's two widths, so the row's width animates with it; standalone,
    // collapsed is the size's own square.
    alignSelf: collapsed && !inSidebar ? 'flex-start' : 'stretch',
    width: collapsed && !inSidebar ? metrics.row.square : undefined,
    backgroundColor:
      selected && groupedSelection
        ? 'transparent'
        : selected
          ? neutral
            ? palette.tertiary
            : palette.selected
          : hovered
            ? palette.rowHover
            : 'transparent',
    '--bloom-sidebar-ring': palette.ring,
  };

  const webProps: Record<string, unknown> = IS_WEB
    ? {
        dataSet: { bloomSidebar: 'ring' },
        ...(href ? { href } : null),
        ...(selected ? { 'aria-current': 'page' } : null),
      }
    : {};

  return (
    <AnimatedPressable
      onLayout={onLayout}
      {...webProps}
      ref={tooltipRef}
      disabled={disabled}
      nativeID={nativeID}
      aria-expanded={ariaExpanded}
      aria-haspopup={ariaHaspopup}
      aria-describedby={ariaDescribedby}
      accessibilityHint={describedHint}
      role={href ? 'link' : 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      onHoverIn={onIn}
      onHoverOut={onOut}
      onLongPress={onLongPress}
      onPress={(event: GestureResponderEvent) => {
        if (!onPress) return;
        // The host navigates (a router, or an action like opening Settings).
        if (IS_WEB && href) event.preventDefault();
        onPress(event);
      }}
      style={[rowStyle, horizontalInset, style]}
      testID={testID}
    >
      <Animated.View
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            minWidth: 0,
            flexShrink: 1,
            overflow: 'hidden',
            ...(description != null ? { flex: 1 } : {}),
          },
          contentStyle,
        ]}
      >
        <View style={{ flexShrink: 0 }}>
          {leading ??
            (Icon ? (
              <Icon width={metrics.row.icon} height={metrics.row.icon} fill={foreground} />
            ) : null)}
        </View>
        <Collapsible
          collapsed={collapsed}
          stretch={description != null}
          rowLabel={description == null}
        >
          <View
            style={{
              minWidth: 0,
              ...(description != null ? { flex: 1 } : {}),
              gap: description != null ? 2 : 0,
            }}
          >
            <Text variant={metrics.row.label} numberOfLines={1} style={{ color: foreground }}>
              {label}
            </Text>
            {description != null ? (
              <Text
                variant="body-regular"
                numberOfLines={1}
                style={{ color: palette.textTertiary }}
              >
                {description}
              </Text>
            ) : null}
          </View>
        </Collapsible>
      </Animated.View>
      {IS_WEB && shortcut ? (
        <Collapsible collapsed={collapsed}>
          <Text
            variant="caption-2-regular"
            numberOfLines={1}
            style={{ color: palette.textTertiary, opacity: hovered ? 1 : 0 }}
          >
            {displayShortcut(shortcut)}
          </Text>
        </Collapsible>
      ) : null}
      {badge != null ? <Collapsible collapsed={collapsed}>{badge}</Collapsible> : null}
      {badge != null || collapsedBadge != null ? (
        // Hangs off the square's top-end corner, over the icon's edge. The
        // expanded slot already carries the count to assistive tech.
        <Animated.View
          pointerEvents="none"
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[{ position: 'absolute', top: -4, insetInlineEnd: -6 }, collapsedBadgeStyle]}
          testID={testID ? `${testID}-collapsed-badge` : undefined}
        >
          {collapsedBadge ?? badge}
        </Animated.View>
      ) : null}
    </AnimatedPressable>
  );
};

// Only the destinations host owns grouped paint. Standalone rows always draw their own.
export const SidebarDestination = memo(SidebarItemComponent);
export const SidebarItem: React.NamedExoticComponent<SidebarItemProps> = SidebarDestination;
SidebarItem.displayName = 'SidebarItem';
