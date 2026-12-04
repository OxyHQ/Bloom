/**
 * The long-press / right-click menu for one message: the quick reaction bar on
 * top, then the rows the app decided apply.
 *
 * Built on `DropdownMenu`, which is already an anchored panel on a pointer and
 * a native Lens menu on supported phones — so the rows, their destructive colour, their
 * dismissal and their keyboard behaviour are the ones Bloom already gates,
 * and this part only decides what goes in them.
 *
 * `items` is a prop and not a fixed list: which actions exist depends on who
 * sent the message, how old it is and what the channel allows, and a menu that
 * hid its own rows would be deciding policy the app owns.
 */
import React from 'react';
import { Platform, View } from 'react-native';

import type {
  DropdownMenu as DropdownMenuComponent,
  DropdownMenuContent as DropdownMenuContentComponent,
  DropdownMenuItem as DropdownMenuItemComponent,
  DropdownMenuSeparator as DropdownMenuSeparatorComponent,
  DropdownMenuShortcut as DropdownMenuShortcutComponent,
  DropdownMenuTrigger as DropdownMenuTriggerComponent,
} from '../dropdown-menu';
import { useTheme } from '../theme/use-theme';
import type { ReactionPicker as ReactionPickerComponent } from './ReactionPicker';
import { REACTION_PICKER_EMOJIS, resolveChatComposerPalette } from './shared';
import type { MessageContextMenuProps } from './types';
import { useMessages } from '../locale/messages';
import { CHAT_COMPOSER_MESSAGES } from './messages';

/** Platform dependencies are bound once; shared rendering adds no wrapper. */
export function createMessageContextMenu({
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  ReactionPicker,
  renderNativeReactions,
}: {
  DropdownMenu: typeof DropdownMenuComponent;
  DropdownMenuContent: typeof DropdownMenuContentComponent;
  DropdownMenuItem: typeof DropdownMenuItemComponent;
  DropdownMenuSeparator: typeof DropdownMenuSeparatorComponent;
  DropdownMenuShortcut: typeof DropdownMenuShortcutComponent;
  DropdownMenuTrigger: typeof DropdownMenuTriggerComponent;
  ReactionPicker: typeof ReactionPickerComponent;
  renderNativeReactions?: (props: {
    emojis: ReadonlyArray<string>;
    label: string;
    moreLabel: string;
    selected?: string;
    choose?: (emoji: string) => void;
    more?: () => void;
  }) => React.ReactNode;
}) {
  function MessageContextMenu({
    children,
    anchorClearance,
    open,
    defaultOpen,
    onOpenChange,
    items,
    onSelect,
    reactions = REACTION_PICKER_EMOJIS,
    selectedReaction,
    onSelectReaction,
    onMoreReactions,
    label: labelProp,
    style,
    reactionBarStyle,
    testID,
  }: MessageContextMenuProps) {
    const theme = useTheme();
    const { messages } = useMessages(CHAT_COMPOSER_MESSAGES);
    const label = labelProp ?? messages.messageActions;
    const palette = resolveChatComposerPalette(theme);
    const showReactions = reactions !== false && reactions.length > 0;

    const nativeReactions = showReactions
      ? renderNativeReactions?.({
          emojis: reactions,
          label: messages.quickReactions,
          moreLabel: messages.moreReactions,
          selected: selectedReaction,
          choose: onSelectReaction,
          more: onMoreReactions,
        })
      : undefined;

    return (
      <DropdownMenu open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent
          nativeFallback="anchored"
          anchorClearance={anchorClearance}
          label={label}
          minWidth={224}
          style={style}
          testID={testID}
        >
          {nativeReactions ??
            (showReactions ? (
              <View style={{ paddingBottom: 4 }}>
                <ReactionPicker
                  emojis={reactions}
                  selected={selectedReaction}
                  onSelectEmoji={onSelectReaction}
                  onMorePress={onMoreReactions}
                  size="sm"
                  surface={false}
                  style={[
                    { alignSelf: 'stretch', justifyContent: 'space-between' },
                    reactionBarStyle,
                  ]}
                  testID={testID ? `${testID}-reactions` : undefined}
                />
                <View style={{ height: 1, backgroundColor: palette.border, marginTop: 4 }} />
              </View>
            ) : null)}
          {items.map((item) => (
            <React.Fragment key={item.id}>
              {item.separated ? <DropdownMenuSeparator /> : null}
              <DropdownMenuItem
                disabled={item.disabled}
                variant={item.variant}
                leading={
                  item.icon ? (
                    <item.icon
                      width={18}
                      height={18}
                      fill={
                        item.variant === 'destructive' ? palette.destructive : palette.iconSecondary
                      }
                    />
                  ) : undefined
                }
                trailing={
                  Platform.OS === 'web' && item.shortcut ? (
                    <DropdownMenuShortcut>{item.shortcut}</DropdownMenuShortcut>
                  ) : undefined
                }
                onPress={() => onSelect?.(item.id, item)}
                testID={testID ? `${testID}-${item.id}` : undefined}
              >
                {item.label}
              </DropdownMenuItem>
            </React.Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return MessageContextMenu;
}
