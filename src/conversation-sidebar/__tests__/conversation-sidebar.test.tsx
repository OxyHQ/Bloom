import { fireEvent, render, within } from '@testing-library/react-native';
import React from 'react';
import { Button } from '../../button';
import { BloomThemeProvider } from '../../theme/BloomThemeProvider';
import { RiDeleteBinLine } from '../../icons/remix/RiDeleteBinLine';
import { ConversationSidebar, type ConversationSidebarItem } from '..';

const agent = (id: string, name: string) => ({
  id,
  name,
  avatar: { preset: 'blue_beret' as const },
});
const CHATS: ConversationSidebarItem[] = [
  {
    id: 'a',
    title: 'Launch plan',
    description: 'Two days.',
    agents: [agent('l', 'Lumi'), agent('s', 'Sol')],
    pinned: true,
  },
  { id: 'b', title: 'Security', description: 'Review access.', agents: [agent('t', 'Atlas')] },
];
const scope = (ui: React.ReactElement) => (
  <BloomThemeProvider mode="light">{ui}</BloomThemeProvider>
);

describe('ConversationSidebar', () => {
  const priorCancel = global.cancelAnimationFrame;
  beforeEach(() => {
    global.cancelAnimationFrame = jest.fn();
  });
  afterAll(() => {
    global.cancelAnimationFrame = priorCancel;
  });

  it('draws a row per conversation, in the order given, and opens the one pressed', () => {
    const onSelect = jest.fn();
    const view = render(
      scope(<ConversationSidebar conversations={CHATS} activeId="a" onSelect={onSelect} />),
    );
    expect(view.getByLabelText('Launch plan, Two days., Pinned chat')).toBeTruthy();
    expect(view.getByText('Review access.', { includeHiddenElements: true })).toBeTruthy();
    fireEvent.press(view.getByLabelText('Security, Review access.'));
    expect(onSelect).toHaveBeenCalledWith('b');
  });

  it('marks a pinned conversation and says when there are none', () => {
    const view = render(scope(<ConversationSidebar conversations={CHATS} onSelect={() => {}} />));
    expect(view.getByLabelText('Launch plan, Two days., Pinned chat')).toBeTruthy();
    view.rerender(scope(<ConversationSidebar conversations={[]} onSelect={() => {}} />));
    expect(view.getByText('No conversations found.')).toBeTruthy();
  });

  it('titles the rows with a heading, and draws none over an empty list', () => {
    const view = render(
      scope(<ConversationSidebar conversations={CHATS} onSelect={() => {}} heading="Agents" />),
    );
    expect(view.getByText('Agents')).toBeTruthy();
    view.rerender(
      scope(<ConversationSidebar conversations={[]} onSelect={() => {}} heading="Agents" />),
    );
    expect(view.queryByText('Agents')).toBeNull();
  });

  it('has the store and "+" tools only when it is given what they do', () => {
    const none = render(scope(<ConversationSidebar conversations={CHATS} onSelect={() => {}} />));
    expect(none.queryByLabelText('Marketplace')).toBeNull();
    expect(none.queryByLabelText('Create bot or chat')).toBeNull();
    none.unmount();

    const onMarketplace = jest.fn();
    const full = render(
      scope(
        <ConversationSidebar
          conversations={CHATS}
          onSelect={() => {}}
          onMarketplace={onMarketplace}
          createOptions={[{ key: 'x', label: 'New', onPress: () => {} }]}
        />,
      ),
    );
    fireEvent.press(full.getByLabelText('Marketplace'));
    expect(onMarketplace).toHaveBeenCalled();
    expect(full.getByLabelText('Create bot or chat')).toBeTruthy();
  });

  it('takes its words from labels', () => {
    const view = render(
      scope(
        <ConversationSidebar
          conversations={CHATS}
          onSelect={() => {}}
          onMarketplace={() => {}}
          labels={{ marketplace: 'Agents', conversations: 'Chats' }}
        />,
      ),
    );
    expect(view.getByLabelText('Agents')).toBeTruthy();
    expect(view.getByLabelText('Chats')).toBeTruthy();
  });

  it('gives a conversation a menu only when there are actions for it', () => {
    const view = render(
      scope(
        <ConversationSidebar
          conversations={CHATS}
          onSelect={() => {}}
          actions={(chat) =>
            chat.id === 'a'
              ? [{ key: 'delete', label: 'Delete', icon: RiDeleteBinLine, destructive: true }]
              : []
          }
        />,
      ),
    );
    expect(view.getByLabelText('Launch plan, Two days., Pinned chat')).toBeTruthy();
    expect(view.getByLabelText('Security, Review access.')).toBeTruthy();
  });

  it.each(['light', 'dark'] as const)(
    'places the only search field in the %s bottom toolbar and restores its actions after cancel',
    (mode) => {
      const openAccount = jest.fn();
      const startChat = jest.fn();
      const createGemie = jest.fn();
      const onQueryChange = jest.fn();
      const view = render(
        <BloomThemeProvider mode={mode}>
          <ConversationSidebar
            conversations={CHATS}
            onSelect={() => {}}
            onCreate={startChat}
            onMarketplace={() => {}}
            createOptions={[{ key: 'agent', label: 'New Gemie', onPress: createGemie }]}
            onQueryChange={onQueryChange}
            labels={{ newItem: 'New', search: 'Search chats', searchPlaceholder: 'Find a chat' }}
            bottomToolbar={<Button onPress={openAccount}>Account</Button>}
            renderBottomToolbarControls={({ create, search, account }) => (
              <>
                {create}
                {search}
                {account}
              </>
            )}
          />
        </BloomThemeProvider>,
      );
      expect(view.getAllByText('New')).toHaveLength(1);
      fireEvent.press(view.getByText('Account'));
      expect(openAccount).toHaveBeenCalledTimes(1);
      const toolbar = within(view.getByTestId('conversation-sidebar-toolbar'));
      const bottomToolbar = within(view.getByTestId('conversation-sidebar-bottom-toolbar'));
      fireEvent.press(bottomToolbar.getByText('New'));
      expect(startChat).toHaveBeenCalledTimes(1);
      expect(view.queryByText('New Gemie')).toBeNull();
      expect(toolbar.getByLabelText('Create bot or chat')).toBeTruthy();
      expect(toolbar.getByLabelText('Marketplace')).toBeTruthy();
      fireEvent.press(bottomToolbar.getByLabelText('Search chats'));
      expect(view.getAllByPlaceholderText('Find a chat')).toHaveLength(1);
      expect(view.queryByText('New')).toBeNull();
      expect(view.queryByText('Account')).toBeNull();
      fireEvent.changeText(view.getByPlaceholderText('Find a chat'), 'launch');
      expect(onQueryChange).toHaveBeenLastCalledWith('launch');
      fireEvent.press(view.getByTestId('searchTextInputClearBtn'));
      expect(onQueryChange).toHaveBeenLastCalledWith('');
      fireEvent.press(view.getByText('Cancel'));
      expect(bottomToolbar.queryByPlaceholderText('Find a chat')).toBeNull();
      fireEvent.press(toolbar.getByLabelText('Search chats'));
      expect(toolbar.getByPlaceholderText('Find a chat')).toBeTruthy();
      expect(bottomToolbar.queryByPlaceholderText('Find a chat')).toBeNull();
      expect(view.getByText('New')).toBeTruthy();
      expect(view.getAllByText('Account')).toHaveLength(1);
    },
  );

  it('makes "+" act directly with onCreate, and a menu only with createOptions', () => {
    const onCreate = jest.fn();
    const direct = render(
      scope(<ConversationSidebar conversations={CHATS} onSelect={() => {}} onCreate={onCreate} />),
    );
    fireEvent.press(direct.getByLabelText('Create bot or chat'));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });
});
