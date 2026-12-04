import { AvatarGroup } from '../avatar-group';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '../button';
import { BottomToolbar } from '../bottom-toolbar';
import { Search } from '../search';
import { RiEditBoxLine } from '../icons/remix/RiEditBoxLine';
import { RiSearchLine } from '../icons/remix/RiSearchLine';
import { useCommonMessages } from '../locale/common-messages';
import type * as DropdownMenuModule from '../dropdown-menu';
import { useControllableState } from '../hooks/use-controllable-state';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { RiPushpinLine } from '../icons/remix/RiPushpinLine';
import { RiStore2Line } from '../icons/remix/RiStore2Line';
import { useMessages } from '../locale/messages';
import { MULTI_AGENT_CHAT_MESSAGES } from '../multi-agent-chat/messages';
import { Sidebar, SidebarToolbar } from '../sidebar';
import { sidebarToolbarButton } from '../sidebar/toolbar-button';
import { useTouchInput } from '../styles/pointer';
import { createTokenStyles, useColorTokens } from '../theme/color-tokens';
import { useIncreasedContrast } from '../theme/increased-contrast';
import { Text } from '../typography';
import { MenuRowCopy } from '../floating/menu-row-copy';
import type { ConversationSidebarProps } from './types';

interface ConversationSidebarComponents {
  Dropdown: typeof DropdownMenuModule;
  List: typeof import('../list/List')['List'];
}

const styles = StyleSheet.create({
  bottomToolbarRow: { paddingLeft: 0, paddingRight: 0, paddingTop: 4, paddingBottom: 4 },
  createMenu: { width: 323, borderRadius: 20, padding: 6 },
  // Longhands: a desktop row's own geometry is longhand, and a shorthand loses to it.
  createRow: { borderRadius: 14, paddingTop: 8, paddingRight: 8, paddingBottom: 8, paddingLeft: 8 },
});

const useStyles = createTokenStyles((t) => ({
  // The class's 14px size lost to Text's own; its line height and weight held.
  empty: {
    paddingInline: 8,
    paddingBlock: 24,
    lineHeight: 20,
    fontWeight: 400,
    color: t.mutedForeground,
  },
}));

/**
 * `ConversationSidebar` for a platform: `Dropdown` and `ContextMenu` are platform-forked, so the
 * entry files (`index.ts` / `index.web.ts`) hand over the right ones; the body is single-source.
 */
export function createConversationSidebar({ Dropdown: D, List }: ConversationSidebarComponents) {
  return function ConversationSidebar({
    conversations,
    activeId,
    onSelect,
    query: queryProp,
    onQueryChange,
    searchOpen: searchOpenProp,
    onSearchOpenChange,
    onMarketplace,
    onCreate,
    createOptions,
    renderBottomToolbarControls,
    actions,
    onAction,
    labels: labelOverrides,
    heading,
    after,
    ...sidebar
  }: ConversationSidebarProps) {
    const { messages } = useMessages(MULTI_AGENT_CHAT_MESSAGES);
    const themed = useStyles();
    const common = useCommonMessages();
    const toolButton = sidebarToolbarButton(useTouchInput());
    const tokens = useColorTokens();
    const createInk = useIncreasedContrast() ? tokens.primaryForeground : '#fff';
    const createButton = {
      ...toolButton,
      appearance: 'solid',
      tone: 'accent',
      fill: tokens.primary,
      hoverFill: tokens.primary,
      color: createInk,
      hoverColor: createInk,
    } as const;
    const l = {
      conversations: messages.conversations,
      search: messages.searchConversations,
      searchPlaceholder: messages.searchConversations2,
      closeSearch: messages.closeSearch,
      marketplace: messages.marketplace,
      create: messages.createBotOrChat,
      createMenu: messages.create,
      list: messages.chatList,
      empty: messages.noConversationsFound,
      pinned: messages.pinnedChat,
      actions: messages.chatActions,
      ...labelOverrides,
    };
    const [query, setQuery] = useControllableState({
      value: queryProp,
      defaultValue: '',
      onChange: onQueryChange,
    });
    const [searchOpen, setSearchOpen] = useControllableState({
      value: searchOpenProp,
      defaultValue: false,
      onChange: onSearchOpenChange,
    });

    const [searchLocation, setSearchLocation] = useState<'toolbar' | 'bottomToolbar'>('toolbar');
    const bottomToolbarOpen = Boolean(
      renderBottomToolbarControls && searchOpen && searchLocation === 'bottomToolbar',
    );
    function openSearch(location: 'toolbar' | 'bottomToolbar') {
      setSearchLocation(location);
      setSearchOpen(true);
    }
    const searchTrigger = useRef<React.ComponentRef<typeof Button>>(null);
    const restoreFocus = useRef(false);
    useEffect(() => {
      if (searchOpen || !restoreFocus.current) return;
      restoreFocus.current = false;
      searchTrigger.current?.focus();
    }, [searchOpen]);
    function cancelBottomToolbarSearch() {
      restoreFocus.current = true;
      setQuery('');
      setSearchOpen(false);
    }
    const plusButton = (onPress?: () => void) => (
      <Button {...createButton} icon={RiAddLine} accessibilityLabel={l.create} onPress={onPress} />
    );
    const storeButton = onMarketplace ? (
      <Button
        key="marketplace"
        {...toolButton}
        fill={tokens.popover}
        hoverFill={tokens.accent}
        color={tokens.mutedForeground}
        hoverColor={tokens.mutedForeground}
        icon={RiStore2Line}
        accessibilityLabel={l.marketplace}
        onPress={onMarketplace}
      />
    ) : null;
    const hasMenu = Boolean(createOptions?.length);
    const createControl = hasMenu ? (
      <D.DropdownMenu key="create">
        <D.DropdownMenuTrigger asChild lens="surface" style={{ width: '100%' }}>
          {plusButton()}
        </D.DropdownMenuTrigger>
        <D.DropdownMenuContent label={l.createMenu} align="start" style={styles.createMenu}>
          {createOptions?.map((option) => (
            <D.DropdownMenuItem
              key={option.key}
              onPress={option.onPress}
              accessibilityLabel={option.label}
              style={styles.createRow}
              leading={option.leading}
            >
              <MenuRowCopy title={option.label} subtitle={option.description} />
            </D.DropdownMenuItem>
          ))}
        </D.DropdownMenuContent>
      </D.DropdownMenu>
    ) : onCreate ? (
      plusButton(onCreate)
    ) : null;
    const toolButtons = [storeButton, createControl].filter(
      (button): button is React.ReactElement => button != null,
    );
    const bottomToolbar = sidebar.bottomToolbar;
    const renderBottomToolbar = !renderBottomToolbarControls
      ? bottomToolbar
      : ({ collapsed }: { collapsed: boolean }) => {
          const account =
            typeof bottomToolbar === 'function'
              ? bottomToolbar({ collapsed: true })
              : bottomToolbar;
          if (collapsed) return account;
          return (
            <BottomToolbar
              position="inline"
              variant="floating"
              safeArea={false}
              scrim="none"
              bottomInset={0}
              contentContainerStyle={styles.bottomToolbarRow}
              testID="conversation-sidebar-bottom-toolbar"
              actions={
                bottomToolbarOpen ? (
                  <Button appearance="plain" tone="neutral" onPress={cancelBottomToolbarSearch}>
                    {common.cancel}
                  </Button>
                ) : undefined
              }
            >
              {bottomToolbarOpen ? (
                <Search
                  presentation="field"
                  open
                  autoFocus
                  value={query}
                  onValueChange={setQuery}
                  onClearText={() => setQuery('')}
                  label={l.search}
                  placeholder={l.searchPlaceholder}
                  onKeyPress={(event) => {
                    if (event.nativeEvent.key === 'Escape') cancelBottomToolbarSearch();
                  }}
                />
              ) : (
                renderBottomToolbarControls({
                  create: onCreate ? (
                    <Button
                      tone="accent"
                      appearance="solid"
                      style={{ borderRadius: 999 }}
                      fill={tokens.primary}
                      color={tokens.primaryForeground}
                      hoverColor={tokens.primaryForeground}
                      leadingIcon={RiEditBoxLine}
                      onPress={onCreate}
                    >
                      {l.newItem ?? l.createMenu}
                    </Button>
                  ) : null,
                  search: (
                    <Button
                      ref={searchTrigger}
                      appearance="plain"
                      tone="neutral"
                      iconOnly
                      icon={RiSearchLine}
                      accessibilityLabel={l.search}
                      onPress={() => openSearch('bottomToolbar')}
                    />
                  ),
                  account,
                })
              )}
            </BottomToolbar>
          );
        };

    return (
      <Sidebar
        accessibilityLabel={l.conversations}
        contentPadding={7}
        showSearch={false}
        showThemeToggle={false}
        {...sidebar}
        bottomToolbar={renderBottomToolbar}
        // Under the panel's own top toolbar (logo, account, collapse control), which stays; a rail has
        // no room for the tools (search, then the store and "+" buttons the app passes).
        toolbar={({ collapsed }) =>
          collapsed ? null : (
            <SidebarToolbar
              testID="conversation-sidebar-toolbar"
              search={{
                triggerOnly: bottomToolbarOpen,
                value: query,
                onValueChange: setQuery,
                open: searchOpen && !bottomToolbarOpen,
                onOpenChange: (open) => {
                  if (open) openSearch('toolbar');
                  else if (!bottomToolbarOpen) setSearchOpen(false);
                },
                accessibilityLabel: l.search,
                placeholder: l.searchPlaceholder,
                closeLabel: l.closeSearch,
              }}
              actions={toolButtons}
            />
          )
        }
        content={
          <List
            accessibilityLabel={l.list}
            sections={[
              {
                id: 'conversations',
                title: heading,
                items: conversations.map((conversation) => ({
                  id: conversation.id,
                  label: [
                    conversation.title,
                    conversation.description,
                    conversation.pinned ? l.pinned : null,
                  ]
                    .filter(Boolean)
                    .join(', '),
                  title: conversation.title,
                  supporting: conversation.description,
                  leading: (
                    <View pointerEvents="none" aria-hidden>
                      <AvatarGroup
                        layout="conversation"
                        showInitials
                        items={conversation.agents.map((agent) => ({
                          id: agent.id,
                          name: agent.name,
                          kind: 'bot' as const,
                          character: agent.avatar,
                        }))}
                        size={36}
                      />
                    </View>
                  ),
                  trailing: conversation.pinned ? (
                    <View pointerEvents="none" aria-hidden>
                      <RiPushpinLine width={14} height={14} />
                    </View>
                  ) : undefined,
                  active: activeId === conversation.id,
                  onPress: () => onSelect(conversation.id),
                  actions: actions?.(conversation).map(({ key, label, icon, destructive }) => ({
                    key,
                    label,
                    icon,
                    tone: destructive ? ('negative' as const) : ('neutral' as const),
                    onPress: () => onAction?.(conversation, key),
                  })),
                })),
              },
            ]}
            empty={!after && l.empty ? <Text style={themed.empty}>{l.empty}</Text> : undefined}
            footer={after}
          />
        }
      />
    );
  };
}
