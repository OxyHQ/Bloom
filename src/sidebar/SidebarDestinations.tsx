import { memo, useCallback, useLayoutEffect, useRef, useState } from 'react';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Badge } from '../badge';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { IS_WEB } from '../styles/platform';
import type { WebCssStyle } from '../styles/web-view-style';
import { borderRadius } from '../styles/tokens';
import { useSidebarPalette } from './palette';
import { useSidebarCollapseProgress } from './parts';
import { SidebarDestination } from './SidebarItem';
import type { SidebarNavItem, SidebarProps } from './types';
import { sidebarItemAction } from './use-sidebar-shortcuts';

type Frame = { y: number; height: number };

interface DestinationsProps extends Pick<SidebarProps, 'selected' | 'onNavigate'> {
  items: readonly SidebarNavItem[];
  collapsed: boolean;
  expandedInset: number;
  collapsedInset: number;
  testID: string;
}

const NATIVE_PAINT: WebCssStyle = {};
const TRAVEL = { duration: 240, easing: Easing.bezier(0.2, 0.8, 0.2, 1) };

/**
 * One highlight per navigation group. Focus, hit targets and links never move.
 * Use actual row frames so the travel also works with large text and filtering.
 */
export const SidebarDestinations = memo(function SidebarDestinations({
  items,
  selected,
  onNavigate,
  collapsed,
  expandedInset,
  collapsedInset,
  testID,
}: DestinationsProps) {
  const palette = useSidebarPalette();
  const reduced = usePrefersReducedMotion();
  const progress = useSidebarCollapseProgress(collapsed);
  const frames = useRef(new Map<string, Frame>());
  const current = useRef<string | undefined>(undefined);
  const highlight = useSharedValue<Frame>({ y: 0, height: 0 });
  // Before the first measurement, including SSR, keep the row's normal fill.
  const [paint, setPaint] = useState<WebCssStyle | null>(null);
  const place = useCallback(
    (frame: Frame, travel: boolean) => {
      if (IS_WEB) {
        // The compositor keeps travelling even if the incoming screen is busy.
        setPaint({
          height: frame.height,
          transform: [{ translateY: frame.y }],
          transitionProperty: travel ? 'transform' : 'none',
          transitionDuration: `${TRAVEL.duration}ms`,
          transitionTimingFunction: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        });
      } else {
        highlight.value = travel ? withTiming(frame, TRAVEL) : frame;
        setPaint(NATIVE_PAINT);
      }
    },
    [highlight],
  );

  const measure = useCallback(
    (key: string, { y, height }: Frame) => {
      if (height <= 0) return;
      const last = frames.current.get(key);
      if (last?.y === y && last.height === height) return;
      const frame = { y, height };
      frames.current.set(key, frame);
      if (key === current.current) place(frame, false);
    },
    [place],
  );

  useLayoutEffect(() => {
    const keys = new Set(items.map((item) => item.key));
    for (const key of frames.current.keys()) {
      if (!keys.has(key)) frames.current.delete(key);
    }
    const next = selected != null && keys.has(selected) ? selected : undefined;
    const previous = current.current;
    if (next === previous) return;
    current.current = next;
    const target = next != null ? frames.current.get(next) : undefined;
    if (target) {
      // Retarget from the current presentation when presses arrive in succession.
      const travel = !reduced && previous != null && frames.current.has(previous);
      place(target, travel);
    } else {
      setPaint(null);
    }
  }, [place, items, selected, reduced]);

  const placement = useAnimatedStyle(
    () => {
      const inset = expandedInset + (collapsedInset - expandedInset) * progress.value;
      if (IS_WEB) return { left: inset, right: inset };
      return {
        left: inset,
        right: inset,
        height: highlight.value.height,
        transform: [{ translateY: highlight.value.y }],
      };
    },
    IS_WEB ? [expandedInset, collapsedInset, progress, highlight] : undefined,
  );

  return (
    <>
      {paint ? (
        <Animated.View
          aria-hidden
          pointerEvents="none"
          testID={testID}
          style={[
            {
              position: 'absolute',
              top: 0,
              borderRadius: borderRadius.full,
              backgroundColor: palette.selected,
            },
            paint,
            placement,
          ]}
        />
      ) : null}
      {items.map((item) => {
        const isSelected = item.key === selected;
        const badgeStyle = {
          backgroundColor: isSelected ? palette.badgePrimary : palette.badgeNeutral,
        };
        const badgeTextStyle = {
          color: isSelected ? palette.badgePrimaryForeground : palette.textSecondary,
        };
        return (
          <SidebarDestination
            key={item.key}
            icon={isSelected && item.activeIcon ? item.activeIcon : item.icon}
            groupedSelection={paint != null}
            onLayout={({ nativeEvent: { layout } }) => measure(item.key, layout)}
            label={item.label}
            style={collapsed ? undefined : item.style}
            href={item.href}
            selected={isSelected}
            collapsed={collapsed}
            onPress={sidebarItemAction(item, onNavigate)}
            onLongPress={item.onLongPress}
            shortcut={item.shortcut}
            testID={`sidebar-item-${item.key}`}
            badge={
              item.badge !== undefined ? (
                <Badge content={item.badge} style={badgeStyle} textStyle={badgeTextStyle} />
              ) : undefined
            }
            collapsedBadge={
              // The collapsed square has no room for "152": cap it at "99+".
              item.badge !== undefined ? (
                <Badge
                  content={item.badge}
                  max={99}
                  size="sm"
                  style={badgeStyle}
                  textStyle={badgeTextStyle}
                />
              ) : undefined
            }
          />
        );
      })}
    </>
  );
});
