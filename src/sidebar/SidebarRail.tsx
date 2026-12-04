import React from 'react';
import { View, StyleSheet } from 'react-native';

import { Badge } from '../badge';
import { useDirectionProps } from '../hooks/use-is-rtl';
import { useSidebarPalette } from './palette';

import { SidebarPrimaryAction } from './SidebarPrimaryAction';
import { SidebarScrollArea } from './SidebarScrollArea';
import { SidebarLogoView } from './SidebarLogoView';
import { SidebarRailItem } from './SidebarRailItem';
import type { SidebarNavItem, SidebarProps } from './types';
import { useMessages } from '../locale/messages';
import { SIDEBAR_MESSAGES } from './messages';
import { sidebarItemAction } from './use-sidebar-shortcuts';
import { WindowDragRegion } from '../window/WindowDragRegion';

/** The rail's fixed width. */
export const SIDEBAR_RAIL_WIDTH = 80;

/**
 * `Sidebar variant="rail"` — the compact navigation rail.
 *
 *   panel      80 wide, full height, background-full, no chrome
 *   items      centred vertically in a scroller (px 8, py 24, gap 8), one
 *              `SidebarRailItem` per row
 *   logo       the mark only, centred at the top (pt 24), when `logo` is given
 *   secondary  pinned to the foot (px 8, pb 24, gap 8)
 *
 * The rail carries navigation and the logo's mark only: account, team, plan, tree, quick search and
 * the theme toggle belong to the panel variant and are not rendered here.
 */
export function SidebarRail({
  logo,
  railLabels = 'visible',
  railSelection = 'pill',
  railWidth = SIDEBAR_RAIL_WIDTH,
  items = [],
  primaryAction,
  contentAlignment = 'start',
  bottomToolbar,
  secondaryItems = [],
  selected,
  onNavigate,
  windowControlsRoom = 0,
  accessibilityLabel: accessibilityLabelProp,
  style,
  testID,
}: SidebarProps) {
  const palette = useSidebarPalette();
  const customBackground = StyleSheet.flatten(style)?.backgroundColor;
  const scrollFill = typeof customBackground === 'string' ? customBackground : palette.flat;
  const { messages } = useMessages(SIDEBAR_MESSAGES);
  const accessibilityLabel = accessibilityLabelProp ?? messages.sidebar;
  // The badges sit on logical insets; react-native-web resolves those against a
  // `dir` prop, not `<html dir>` (see `useDirectionProps`).
  const dirProps = useDirectionProps();

  const renderItem = (item: SidebarNavItem) => {
    const isSelected = selected === item.key;
    const onPress = sidebarItemAction(item, onNavigate);
    return (
      <SidebarRailItem
        key={item.key}
        icon={item.icon}
        activeIcon={item.activeIcon}
        label={item.label}
        labelVisibility={railLabels}
        selectedAppearance={railSelection}
        href={item.href}
        selected={isSelected}
        onPress={onPress}
        onLongPress={item.onLongPress}
        testID={`sidebar-item-${item.key}`}
        badge={
          item.badge !== undefined ? (
            <Badge
              content={item.badge}
              style={{ backgroundColor: isSelected ? palette.badgePrimary : palette.badgeNeutral }}
              textStyle={{
                color: isSelected ? palette.badgePrimaryForeground : palette.textSecondary,
              }}
            />
          ) : undefined
        }
      />
    );
  };

  return (
    <View
      collapsable={false}
      {...dirProps}
      role="complementary"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={[
        {
          width: Number.isFinite(railWidth) ? Math.max(64, railWidth) : SIDEBAR_RAIL_WIDTH,
          height: '100%',
          flexShrink: 0,
          flexDirection: 'column',
          backgroundColor: palette.flat,
        },
        style,
      ]}
    >
      {windowControlsRoom > 0 ? (
        <WindowDragRegion
          testID={`${testID ?? 'sidebar'}-window-band`}
          style={{
            position: 'absolute',
            top: 0,
            height: windowControlsRoom,
            insetInlineStart: 0,
            insetInlineEnd: 0,
          }}
        />
      ) : null}
      <SidebarScrollArea
        fadeColor={scrollFill}
        testID={testID ? `${testID}-scroll` : 'sidebar-rail-scroll'}
        style={{ flex: 1, minHeight: 0, overflow: 'hidden' }}
        contentContainerStyle={{ flexGrow: 1 }}
        stickyHeader={
          <View style={{ paddingTop: windowControlsRoom }}>
            {logo ? (
              <View style={{ flexShrink: 0, alignItems: 'center', paddingTop: 24 }}>
                <SidebarLogoView logo={logo} showWordmark={false} testID="sidebar-logo" />
              </View>
            ) : null}
          </View>
        }
        stickyFooter={
          <View>
            {primaryAction ? (
              <View style={{ flexShrink: 0, paddingLeft: 8, paddingRight: 8, paddingBottom: 24 }}>
                <SidebarPrimaryAction
                  action={primaryAction}
                  rail
                  testID={testID ? `${testID}-primary-action` : undefined}
                />
              </View>
            ) : null}
            {secondaryItems.length > 0 ? (
              <View
                collapsable={false}
                role="navigation"
                style={{
                  flexShrink: 0,
                  paddingLeft: 8,
                  paddingRight: 8,
                  paddingBottom: 24,
                  gap: 8,
                }}
              >
                {secondaryItems.map(renderItem)}
              </View>
            ) : null}
            {bottomToolbar != null ? (
              <View
                testID={testID ? `${testID}-bottom-toolbar` : 'sidebar-bottom-toolbar'}
                style={{
                  flexShrink: 0,
                  width: '100%',
                  paddingLeft: 8,
                  paddingRight: 8,
                  paddingBottom: 24,
                }}
              >
                {typeof bottomToolbar === 'function'
                  ? bottomToolbar({ collapsed: true })
                  : bottomToolbar}
              </View>
            ) : null}
          </View>
        }
      >
        <View
          testID={`${testID ?? 'sidebar'}-main-region`}
          style={{
            flexGrow: 1,
            justifyContent: 'center',
            paddingHorizontal: 8,
            paddingVertical: 24,
          }}
        >
          <View collapsable={false} role="navigation" style={{ width: '100%', gap: 8 }}>
            {items.map(renderItem)}
          </View>
        </View>
      </SidebarScrollArea>
    </View>
  );
}
