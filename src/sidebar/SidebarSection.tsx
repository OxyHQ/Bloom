import { forwardRef, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { LIST_ROW_COMPACT_INSET } from '../list/list-style';
import type { RefComponent, ViewRef } from '../styles/native-refs';
import { IS_WEB } from '../styles/platform';
import { borderRadius } from '../styles/tokens';
import type { WebCssStyle } from '../styles/web-view-style';
import { Text } from '../typography';
import { useSidebarMetrics } from './metrics';
import { useSidebarPalette } from './palette';

/** The header and its rows share their content and action edges. */
export const TREE_INSET = LIST_ROW_COMPACT_INSET;
export const TREE_ACTIONS_INSET = 4;

export interface SidebarSectionProps {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  testID?: string;
  /** Test target for the heading row, including any actions. */
  headingTestID?: string;
}

interface SidebarSectionLayoutProps extends SidebarSectionProps {
  actionsVisibility?: 'always' | 'hover';
  dropTarget?: boolean;
  disclosure?: { open: boolean; onToggle: () => void; icon: ReactNode };
}

const heading = { role: 'heading' as const, 'aria-level': 2 };

/** A custom sidebar section with the same title, action lane and spacing as the sidebar's tree. */
export function SidebarSection(props: SidebarSectionProps) {
  return <SidebarSectionLayout {...props} />;
}

/** The tree attaches its drop target to the same heading row that custom sections use. */
export const SidebarSectionLayout: RefComponent<SidebarSectionLayoutProps> = forwardRef<
  ViewRef,
  SidebarSectionLayoutProps
>(function SidebarSectionLayout(
  {
    title,
    children,
    actions,
    testID,
    headingTestID,
    actionsVisibility = 'always',
    dropTarget,
    disclosure,
  },
  ref,
) {
  const { tree } = useSidebarMetrics();
  const palette = useSidebarPalette();
  const label = (
    <Text
      {...(disclosure ? undefined : heading)}
      variant={tree.label}
      numberOfLines={1}
      style={{ color: palette.textSecondary, flexShrink: 1 }}
    >
      {title}
    </Text>
  );
  return (
    <View testID={testID} style={{ width: '100%', gap: 10 }}>
      <View
        ref={ref}
        {...(IS_WEB ? { dataSet: { bloomSidebarRow: actionsVisibility } } : {})}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingInlineStart: TREE_INSET,
          paddingInlineEnd: actions != null ? TREE_ACTIONS_INSET : TREE_INSET,
          borderRadius: borderRadius.full,
          ...(dropTarget ? { boxShadow: `inset 0 0 0 2px ${palette.ring}` } : null),
        }}
        testID={headingTestID}
      >
        {disclosure ? (
          <View {...(IS_WEB ? heading : undefined)} style={{ minWidth: 0, flexShrink: 1 }}>
            <Pressable
              {...(IS_WEB ? { dataSet: { bloomSidebar: 'ring' } } : {})}
              role="button"
              accessibilityLabel={title}
              aria-expanded={disclosure.open}
              accessibilityState={{ expanded: disclosure.open }}
              onPress={disclosure.onToggle}
              style={
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 2,
                  minWidth: 0,
                  flexShrink: 1,
                  borderRadius: 6,
                  '--bloom-sidebar-ring': palette.ring,
                } as WebCssStyle
              }
            >
              {label}
              {disclosure.icon}
            </Pressable>
          </View>
        ) : (
          label
        )}
        {actions != null ? (
          <View
            {...(IS_WEB ? { dataSet: { bloomSidebarRowActions: 'true' } } : {})}
            style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 0 }}
          >
            {actions}
          </View>
        ) : null}
      </View>
      {children}
    </View>
  );
});
