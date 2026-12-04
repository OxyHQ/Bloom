import React from 'react';
import { View, type ViewStyle } from 'react-native';

import { MenuRowCopy } from '../floating/menu-row-copy';
import { useControllableState } from '../hooks/use-controllable-state';
import { useMessages } from '../locale/messages';
import { Text } from '../typography';
import { COMPOSER_BUTTON_LAYOUT } from './button-layout';
import { useComposerButton, useComposerDropdown } from './context';
import { COMPOSER_PANEL_MESSAGES } from './messages';
import { PERMISSION_PANEL_WIDTH, type ComposerPalette } from './shared';
import type { ComposerPanelLabels, ComposerPanelPermissionOption } from './types';

const FLIP: ViewStyle = { transform: [{ scaleY: -1 }] };
/** The permission chip's widest: past this a mode's name truncates. */
const PERMISSION_TRIGGER_MAX_WIDTH = 160;

interface PermissionMenuProps {
  palette: ComposerPalette;
  permissions: ReadonlyArray<ComposerPanelPermissionOption>;
  value?: string;
  defaultValue?: string;
  onChange?: (permission: string) => void;
  onLearnMore?: () => void;
  labels: Required<Pick<ComposerPanelLabels, 'permissions' | 'permissionMode' | 'learnMore'>>;
  /** Draw the trigger as the mode's icon alone (the pill below 640 wide); it keeps its name. */
  iconOnly?: boolean;
  testID?: string;
}

/** A compact mode switch backed by Bloom's standard radio menu. */
export function PermissionMenu({
  palette,
  permissions,
  value,
  defaultValue,
  onChange,
  onLearnMore,
  labels,
  iconOnly = false,
  testID,
}: PermissionMenuProps) {
  const Button = useComposerButton();
  const { messages } = useMessages(COMPOSER_PANEL_MESSAGES);
  const D = useComposerDropdown();
  const [selected, setSelected] = useControllableState<string>({
    value,
    defaultValue: defaultValue ?? permissions[0]?.id ?? '',
    onChange,
  });
  const current = permissions.find((option) => option.id === selected) ?? permissions[0];
  if (!current) return null;
  const CurrentIcon = current.icon;
  const triggerLabel = messages.permissionTrigger(current.label);
  return (
    <D.DropdownMenu>
      <D.DropdownMenuTrigger asChild label={triggerLabel}>
        <Button
          appearance="plain"
          tone="neutral"
          testID={testID}
          accessibilityRole="button"
          accessibilityLabel={triggerLabel}
          style={[
            COMPOSER_BUTTON_LAYOUT,
            {
              // At least 30, never exactly: at the largest system font the label
              // is taller than 30 and a fixed height clipped it top and bottom.
              // A long mode name truncates at a width that still reads as a chip.
              minHeight: 30,
              minWidth: 0,
              maxWidth: PERMISSION_TRIGGER_MAX_WIDTH,
              flexShrink: 0,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              borderRadius: 9999,
              paddingTop: 5,
              paddingBottom: 5,
              paddingLeft: 8,
              paddingRight: iconOnly ? 8 : 10,
              cursor: 'pointer',
            },
          ]}
        >
          <View style={current.flip ? [FLIP, { flexShrink: 0 }] : { flexShrink: 0 }}>
            <CurrentIcon width={16} height={16} fill={palette.iconSecondary} />
          </View>
          {iconOnly ? null : (
            <Text
              variant="body-medium"
              numberOfLines={1}
              ellipsizeMode="tail"
              style={{ flexShrink: 1, minWidth: 0, color: palette.textSecondary }}
            >
              {current.label}
            </Text>
          )}
        </Button>
      </D.DropdownMenuTrigger>
      <D.DropdownMenuContent
        label={labels.permissions}
        side="top"
        sideOffset={8}
        align="start"
        alignRows
        style={{ width: PERMISSION_PANEL_WIDTH }}
        testID={testID ? `${testID}-panel` : undefined}
      >
        <D.DropdownMenuLabel>{labels.permissionMode}</D.DropdownMenuLabel>
        <D.DropdownMenuRadioGroup value={current.id} onValueChange={setSelected}>
          {permissions.map((option) => {
            const Icon = option.icon;
            return (
              <D.DropdownMenuRadioItem
                key={option.id}
                value={option.id}
                accessibilityLabel={option.label}
                indicatorPosition="trailing"
                leading={
                  <View style={option.flip ? FLIP : undefined}>
                    <Icon width={20} height={20} fill={palette.iconSecondary} />
                  </View>
                }
              >
                <MenuRowCopy title={option.label} subtitle={option.description} />
              </D.DropdownMenuRadioItem>
            );
          })}
        </D.DropdownMenuRadioGroup>
        {onLearnMore ? (
          <>
            <D.DropdownMenuSeparator />
            <D.DropdownMenuItem
              keepOpen
              onPress={onLearnMore}
              accessibilityLabel={labels.learnMore}
            >
              {labels.learnMore}
            </D.DropdownMenuItem>
          </>
        ) : null}
      </D.DropdownMenuContent>
    </D.DropdownMenu>
  );
}
