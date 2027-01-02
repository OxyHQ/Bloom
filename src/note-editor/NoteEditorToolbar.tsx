import { useBloomAppearance, useBloomControlDensity } from '../appearance/context';
import { useMemo } from 'react';
import { View } from 'react-native';

import { Button } from '../button';
import {
  buttonTouchVisualInset,
  floatingControlSize,
  resolveButtonGeometry,
} from '../button/shared';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../dropdown-menu';
import { useFloatingControl } from '../floating/lens/lens-material';
import { useContainerWidth } from '../hooks/use-container-width';
import { RiMore2Line } from '../icons/remix/RiMore2Line';
import { useMessages } from '../locale/messages';
import { useTouchInput } from '../styles/pointer';
import { capacityForItemWidth, splitToolbarActions } from './shared';
import { NOTE_EDITOR_MESSAGES } from './messages';
import type { NoteEditorToolbarProps } from './types';

/**
 * The formatting row around someone else's writing surface.
 *
 * One `Button.Group` of icon-only items, and — the moment they stop fitting —
 * a `…` item fused onto its end that opens the rest as a `DropdownMenu`. The
 * overflow is not a second control beside the group: it is the group's last
 * item, so the row stays one object at every width.
 *
 * **It measures ITSELF, not the window.** `useContainerWidth` on the row, so a
 * toolbar in a 420px side panel on a 1440px desktop collapses exactly as it
 * would on a phone. A window-width breakpoint would leave that panel with a row
 * that overflows and no error.
 *
 * **The first frame is un-measured**, and it draws everything inline. That is
 * one frame wide at 360px, so the row CLIPS rather than pushing the page — the
 * alternative (start collapsed, expand) flashes a menu button on every desktop
 * mount, which is the more visible wrong. `splitToolbarActions(actions, null)`
 * is that state, spelled out.
 *
 * **A toggle is `active`, a one-shot action is not.** Setting `active` (even to
 * `false`) makes the item announce BOTH spellings of pressed — web reads only
 * `aria-pressed`, native only `accessibilityState` — and makes its overflow row
 * a checkable one. Leaving it `undefined` keeps a plain action plain.
 *
 * Sticky behaviour is the app's: the toolbar has no opinion about scroll, and
 * chrome that follows a scroller does it through `ScrollOffsetProvider`
 * (`docs/composition.mdx`).
 */

export function NoteEditorToolbar({
  actions,
  size: sizeProp,
  disabled = false,
  accessibilityLabel,
  labels: labelsProp,
  style,
  testID,
}: NoteEditorToolbarProps) {
  const { size: inheritedSize } = useBloomAppearance(
    { size: sizeProp },
    { size: 'md', tone: 'neutral' },
  );
  const size = inheritedSize === 'xs' || inheritedSize === 'sm' ? 'sm' : 'md';
  // A grouped icon is square. Match the group's control size and the space
  // web reserves around the paint for touch. Native hit slop costs no width.
  const touch = useTouchInput();
  const density = useBloomControlDensity();
  const resolved = useFloatingControl(undefined) ? floatingControlSize(touch) : size;
  const { height } = resolveButtonGeometry(resolved, undefined, density, touch);
  const itemWidth = height + 2 * buttonTouchVisualInset(height, touch);
  const { messages } = useMessages(NOTE_EDITOR_MESSAGES);
  const { width, onLayout } = useContainerWidth();
  const labels = { ...messages.toolbar, ...labelsProp };
  const { inline, overflow } = useMemo(
    () =>
      splitToolbarActions(actions, width === null ? null : capacityForItemWidth(width, itemWidth)),
    [actions, width, itemWidth],
  );

  return (
    <View
      onLayout={onLayout}
      // The row is as wide as it is given and clips rather than pushing the
      // page during the one un-measured frame. `Button.Group` clips its own
      // items already, so this adds no new clipping to a settled layout.
      style={[
        { width: '100%', flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
        style,
      ]}
      testID={testID}
    >
      <Button.Group
        size={size}
        accessibilityLabel={accessibilityLabel}
        testID={testID ? `${testID}-group` : undefined}
      >
        {inline.map((action) => (
          <Button
            key={action.key}
            iconOnly
            leadingIcon={action.icon}
            accessibilityLabel={action.label}
            pressed={action.active === true}
            disabled={disabled || action.disabled === true}
            onPress={action.onPress}
            testID={testID ? `${testID}-${action.key}` : undefined}
          />
        ))}
        {overflow.length > 0 ? (
          <DropdownMenu key="__overflow">
            <DropdownMenuTrigger asChild label={labels.more}>
              <Button
                iconOnly
                leadingIcon={RiMore2Line}
                accessibilityLabel={labels.more}
                disabled={disabled}
                testID={testID ? `${testID}-more` : undefined}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent label={labels.moreMenu}>
              {overflow.map((action) =>
                action.active === undefined ? (
                  <DropdownMenuItem
                    key={action.key}
                    onPress={action.onPress}
                    disabled={disabled || action.disabled === true}
                    leading={<action.icon width={18} height={18} />}
                    accessibilityLabel={action.label}
                  >
                    {action.label}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuCheckboxItem
                    key={action.key}
                    checked={action.active}
                    onCheckedChange={action.onPress}
                    disabled={disabled || action.disabled === true}
                    accessibilityLabel={action.label}
                  >
                    {action.label}
                  </DropdownMenuCheckboxItem>
                ),
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </Button.Group>
    </View>
  );
}
NoteEditorToolbar.displayName = 'NoteEditorToolbar';
