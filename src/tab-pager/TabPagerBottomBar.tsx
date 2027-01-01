import { useCallback, useContext, useMemo } from 'react';
import { BottomBar } from '../bottom-bar';
import type { BottomBarProps } from '../bottom-bar/types';
import { useHapticFeedback } from '../hooks/use-haptics';
import { TabPagerActiveContext, TabPagerChromeContext, useTabPagerContext } from './context';
import type { TabPagerBottomBarProps } from './types';

/**
 * What binds a `BottomBar` to the pager: the destinations with `bar` as its
 * items, the highlight following the pager frame by frame, the bar fading away
 * over a page without an item, a press doing what pressing that destination
 * does anywhere (`selectDestination`), a long press its `onLongPress`, and a
 * press-in its `prepare`.
 */
export function useTabPagerBottomBar(): Required<
  Pick<BottomBarProps, 'items' | 'value' | 'onValueChange' | 'activeProgress' | 'hideProgress'>
> &
  Pick<BottomBarProps, 'onValueLongPress' | 'onValuePressIn'> {
  const { model, progress, chromeProgress, selectDestination, prepareDestination } =
    useTabPagerContext();
  const { activeIndex, activePage } = useContext(TabPagerActiveContext);
  const { destinations, barItems } = useContext(TabPagerChromeContext);
  const haptics = useHapticFeedback();
  // An unmatched value is the bar's "no selection": a pushed route, or a page
  // that draws no item.
  const value = activePage !== null && model.barIndexOf(activeIndex) >= 0 ? activePage : '';
  const onValueChange = useCallback(
    (name: string) => {
      haptics.tap();
      selectDestination(name);
    },
    [haptics, selectDestination],
  );
  const onValueLongPress = useCallback(
    (name: string) =>
      destinations.find((destination) => destination.name === name)?.onLongPress?.(),
    [destinations],
  );
  return {
    items: barItems,
    value,
    onValueChange,
    // Only when something answers it: the bar adds a gesture for it.
    onValueLongPress: destinations.some((destination) => destination.onLongPress)
      ? onValueLongPress
      : undefined,
    // The same rule: a press-in reaches the bar only when a destination
    // prepares, so a bar with none keeps its gestures exactly as they were.
    onValuePressIn: destinations.some((destination) => destination.prepare)
      ? prepareDestination
      : undefined,
    activeProgress: progress,
    hideProgress: chromeProgress,
  };
}

/**
 * `BottomBar` bound to the tab pager. An `AppShell` under a `TabPagerProvider`
 * draws one on its own; render this only to replace the shell's. Everything
 * else is `BottomBar`'s own props — `action` for a compose button,
 * `minimizeProgress`.
 */
export function TabPagerBottomBar({ routeBehavior = 'current', ...props }: TabPagerBottomBarProps) {
  const { onValueLongPress, onValuePressIn, ...bound } = useTabPagerBottomBar();
  // The provider already preserves progress on pushed routes. Read that
  // existing selection only when route identity changes, never per frame.
  const contextualValue = useMemo(
    () =>
      bound.value ||
      bound.items[Math.round(bound.activeProgress.value)]?.name ||
      bound.items[0]?.name ||
      '',
    [bound.value, bound.items, bound.activeProgress],
  );
  const contextual = routeBehavior === 'contextual' && !bound.value;
  return (
    <BottomBar
      onValueLongPress={onValueLongPress}
      onValuePressIn={onValuePressIn}
      {...props}
      {...bound}
      value={contextual ? contextualValue : bound.value}
      activeProgress={contextual ? undefined : bound.activeProgress}
      hideProgress={contextual ? undefined : bound.hideProgress}
    />
  );
}
