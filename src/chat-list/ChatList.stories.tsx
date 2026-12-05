import { fn } from 'storybook/test';
import { TopToolbar } from '../top-toolbar';
import { AvatarGroup } from '../avatar-group';
import { List, ListItem, type ListItemProps } from '../list';
import { UnreadBadge } from '../chat-indicators';
import type { ListConversationData, ListCommonProps } from '../list/types';
import type React from 'react';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { AppShell } from '../app-shell';
import { Screen, ScreenScrollView } from '../screen';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { RiArchiveLine } from '../icons/remix/RiArchiveLine';
import { RiCheckDoubleLine } from '../icons/remix/RiCheckDoubleLine';
import { RiDeleteBinLine } from '../icons/remix/RiDeleteBinLine';
import { RiNotificationOffLine } from '../icons/remix/RiNotificationOffLine';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { ChatFolderTabs } from './ChatFolderTabs';
import { ChatSearchField } from './ChatSearchField';
import { ChatSearchResults } from './ChatSearchResults';
import { NewChatButton } from './NewChatButton';
import { StoriesRow } from './StoriesRow';
import type {
  ChatFolder,
  ChatListSection,
  ChatSearchResult,
  ChatSummary,
  ChatSwipeActions,
  StoryEntry,
} from './types';

const meta: Meta = {
  id: 'blocks-chat-chat-list',
  title: 'Patterns/Chat/Chat List',
};

export default meta;

type Story = StoryObj;

// ---------------------------------------------------------------------------
//  Demo data — invented people, groups and channels
// ---------------------------------------------------------------------------

const face = (seed: string) => `https://picsum.photos/seed/${seed}/160/160`;

const SWIPE: ChatSwipeActions = {
  left: [{ key: 'read', label: 'Read', icon: RiCheckDoubleLine, tone: 'accent' }],
  right: [
    { key: 'mute', label: 'Mute', icon: RiNotificationOffLine },
    { key: 'archive', label: 'Archive', icon: RiArchiveLine, tone: 'accent' },
    { key: 'delete', label: 'Delete', icon: RiDeleteBinLine, tone: 'negative' },
  ],
};

const PINNED: ChatSummary[] = [
  {
    id: 'mirela',
    name: 'Mirela Antunes',
    avatar: face('mirela'),
    status: 'online',
    verified: true,
    time: '12:41',
    pinned: true,
    preview: { sender: 'You', text: 'Sent the floor plan over, have a look' },
    outgoingStatus: 'read',
    swipeActions: SWIPE,
  },
  {
    id: 'tramuntana',
    name: 'Tramuntana Hikers',
    kind: 'group',
    faces: [
      { source: face('hiker-1'), name: 'Nuria' },
      { source: face('hiker-2'), name: 'Pau' },
      { source: face('hiker-3'), name: 'Ivet' },
      { source: face('hiker-4'), name: 'Roc' },
    ],
    time: '12:04',
    pinned: true,
    unreadCount: 12,
    preview: { sender: 'Pau', text: 'Meeting at the car park at seven, bring water' },
    swipeActions: SWIPE,
  },
];

const ALL: ChatSummary[] = [
  {
    id: 'ines',
    name: 'Inés Bordoy',
    avatar: face('ines'),
    status: 'online',
    typingLabel: 'typing…',
    time: '11:58',
    unreadCount: 3,
    swipeActions: SWIPE,
  },
  {
    id: 'dario',
    name: 'Darío Quintana',
    avatar: face('dario'),
    status: 'idle',
    time: '11:20',
    preview: { draft: true, text: 'about the deposit — can we' },
    swipeActions: SWIPE,
  },
  {
    id: 'saltwater',
    name: 'Saltwater Studio',
    kind: 'channel',
    avatar: face('saltwater'),
    time: '10:32',
    muted: true,
    unreadCount: 148,
    preview: { attachment: { kind: 'photo', label: 'Photo' }, text: 'Three new rooms, same light' },
    swipeActions: SWIPE,
  },
  {
    id: 'oriol',
    name: 'Oriol Nadal',
    avatar: face('oriol'),
    status: 'offline',
    time: '09:47',
    preview: { attachment: { kind: 'voice', label: 'Voice message 0:12' } },
    unreadDot: true,
    swipeActions: SWIPE,
  },
  {
    id: 'flat-4b',
    name: 'Flat 4B',
    kind: 'group',
    faces: [
      { source: face('flat-1'), name: 'Lia' },
      { source: face('flat-2'), name: 'Teo' },
      { name: 'Rut' },
    ],
    time: 'Yesterday',
    muted: true,
    preview: {
      sender: 'Lia',
      attachment: { kind: 'poll', label: 'Poll' },
      text: 'Who is cooking?',
    },
    swipeActions: SWIPE,
  },
  {
    id: 'ledger',
    name: 'Ledger Assistant',
    kind: 'bot',
    avatar: face('ledger'),
    time: 'Yesterday',
    preview: { text: 'Your weekly summary is ready' },
    outgoingStatus: 'delivered',
    swipeActions: SWIPE,
  },
  {
    id: 'bru',
    name: 'Bru Ferragut',
    avatar: face('bru'),
    status: 'busy',
    time: 'Mon',
    preview: { sender: 'You', attachment: { kind: 'location', label: 'Location' } },
    outgoingStatus: 'sent',
    swipeActions: SWIPE,
  },
  {
    id: 'nit',
    name: 'Nit de Sant Joan',
    kind: 'group',
    faces: [
      { source: face('nit-1'), name: 'Ada' },
      { source: face('nit-2'), name: 'Vidal' },
    ],
    time: 'Sun',
    preview: { sender: 'Ada', text: 'Bring the speaker, the small one' },
    outgoingStatus: 'sending',
    swipeActions: SWIPE,
  },
];

const SECTIONS: ChatListSection[] = [
  { key: 'pinned', title: 'Pinned', chats: PINNED },
  { key: 'all', title: 'All', chats: ALL },
];

const FOLDERS: ChatFolder[] = [
  { key: 'all', label: 'All', unreadCount: 15 },
  { key: 'unread', label: 'Unread', unreadCount: 4 },
  { key: 'groups', label: 'Groups', unreadCount: 12 },
  { key: 'channels', label: 'Channels', unreadCount: 148, muted: true },
  { key: 'bots', label: 'Bots' },
];

const STORIES: StoryEntry[] = [
  { id: 'ines', name: 'Inés', avatar: face('ines'), state: 'seen' },
  { id: 'mirela', name: 'Mirela', avatar: face('mirela'), state: 'unseen' },
  { id: 'dario', name: 'Darío', avatar: face('dario'), state: 'seen' },
  { id: 'bru', name: 'Bru Ferragut', avatar: face('bru'), state: 'unseen' },
  { id: 'oriol', name: 'Oriol', avatar: face('oriol'), state: 'unseen' },
  { id: 'lia', name: 'Lia', avatar: face('flat-1'), state: 'seen' },
];

const RESULTS: ChatSearchResult[] = [
  {
    id: 'r-mirela',
    kind: 'chat',
    name: 'Mirela Antunes',
    avatar: face('mirela'),
    status: 'online',
    verified: true,
    detail: 'Sent the floor plan over',
    time: '12:41',
  },
  {
    id: 'r-flat',
    kind: 'chat',
    name: 'Flat 4B',
    chatKind: 'group',
    faces: [
      { source: face('flat-1'), name: 'Lia' },
      { source: face('flat-2'), name: 'Teo' },
      { name: 'Rut' },
    ],
    detail: 'Who is cooking?',
    time: 'Yesterday',
  },
  {
    id: 'r-msg-1',
    kind: 'message',
    name: 'Tramuntana Hikers',
    chatKind: 'group',
    faces: [
      { source: face('hiker-1'), name: 'Nuria' },
      { source: face('hiker-2'), name: 'Pau' },
    ],
    detail: 'the flat above the bakery is free from March',
    time: '12:04',
  },
  {
    id: 'r-msg-2',
    kind: 'message',
    name: 'Darío Quintana',
    avatar: face('dario'),
    detail: 'the flat viewing is at six, not five',
    time: 'Mon',
  },
  {
    id: 'r-contact',
    kind: 'contact',
    name: 'Flavia Roselló',
    avatar: face('flavia'),
    status: 'idle',
    detail: 'last seen recently',
  },
];

// ---------------------------------------------------------------------------
//  Story chrome
// ---------------------------------------------------------------------------

function Surface({ children, width }: { children: React.ReactNode; width?: number }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: '100%',
        maxWidth: width,
        minWidth: 0,
        backgroundColor: theme.colors.background,
        borderRadius: width === undefined ? 0 : 20,
        overflow: 'hidden',
      }}
    >
      {children}
    </View>
  );
}

/** The same block in both modes, side by side — every colour here flips. */
function Caption({ children }: { children: string }) {
  const theme = useTheme();
  return (
    <Text
      variant="caption-1-medium"
      style={{ color: theme.colors.textSecondary, paddingLeft: 16, paddingTop: 12 }}
    >
      {children}
    </Text>
  );
}

// ---------------------------------------------------------------------------
//  Stories
// ---------------------------------------------------------------------------

const ARCHIVED_NAMES = [
  'Vera Soler',
  'Weekend plans',
  'Júlia Costa',
  'Design notes',
  'Marc Vidal',
  'Old studio',
];
const ARCHIVED_PREVIEW = ARCHIVED_NAMES.join(', ');

const ARCHIVED = {
  id: 'archived',
  label: `Archived chats, ${ARCHIVED_NAMES.length}: ${ARCHIVED_PREVIEW}`,
  title: 'Archived chats',
  supporting: ARCHIVED_PREVIEW,
  leading: <RiArchiveLine size="md" />,
  trailing: <UnreadBadge count={ARCHIVED_NAMES.length} muted size="sm" />,
  onPress: fn().mockName('onPress'),
};

function ConversationsScreen() {
  const [folder, setFolder] = useState('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [checked, setChecked] = useState<string[]>([]);
  const [chats, setChats] = useState([...PINNED, ...ALL]);
  const [archived, setArchived] = useState(false);
  const [status, setStatus] = useState('');
  const visible = chats.filter(
    (chat) =>
      `${chat.name} ${chat.preview?.text ?? ''}`.toLowerCase().includes(query.toLowerCase()) &&
      (folder === 'all' ||
        (folder === 'unread'
          ? Boolean(chat.unreadCount)
          : chat.kind ===
            ({ groups: 'group', channels: 'channel', bots: 'bot' } as Record<string, string>)[
              folder
            ])),
  );

  return (
    <AppShell topToolbar={null} scroll="fixed" contentMaxWidth="none">
      <Screen
        topToolbar={
          <TopToolbar
            title={archived ? 'Archived chats' : 'Chats'}
            onBack={archived ? () => setArchived(false) : null}
            safeArea={false}
          />
        }
        primaryAction={
          <NewChatButton
            onPress={() => {
              const id = `new-${Date.now()}`;
              setChats((items) => [
                { id, name: 'New conversation', preview: { text: 'Start writing' } },
                ...items,
              ]);
              setQuery('');
              setFolder('all');
              setArchived(false);
              setSelected(id);
            }}
          />
        }
      >
        <ScreenScrollView>
          {status ? <Text>{status}</Text> : null}
          <List
            items={[
              ...(archived
                ? ARCHIVED_NAMES.map((name) => ({
                    id: name,
                    conversation: { name, preview: { text: 'Archived conversation' } },
                    onPress: () => setStatus(`Opened ${name}`),
                  }))
                : [{ ...ARCHIVED, onPress: () => setArchived(true) }]),
              ...(archived ? [] : visible).map((chat) => ({
                ...conversationItem(chat),
                id: chat.id,
                active: chat.id === selected,
                checked: checked.includes(chat.id),
                selecting: checked.length > 0,
                onPress: () => setSelected(chat.id),
                onCheckedChange: (next: boolean) =>
                  setChecked((ids) =>
                    next
                      ? [...ids.filter((id) => id !== chat.id), chat.id]
                      : ids.filter((id) => id !== chat.id),
                  ),
              })),
            ]}
            header={
              <View>
                <View style={{ paddingLeft: 16, paddingRight: 16, paddingTop: 12 }}>
                  <ChatSearchField
                    value={query}
                    onChangeText={setQuery}
                    onClear={() => setQuery('')}
                  />
                </View>
                <StoriesRow
                  stories={STORIES}
                  own={{ avatar: face('you') }}
                  onStoryPress={(id) =>
                    setStatus(`Viewing ${STORIES.find((story) => story.id === id)?.name}’s story`)
                  }
                  onOwnPress={() => setStatus('Your story is ready to create')}
                />
                <ChatFolderTabs
                  folders={FOLDERS}
                  value={folder}
                  onValueChange={setFolder}
                  accessibilityLabel="Chat folders"
                />
              </View>
            }
          />
        </ScreenScrollView>
      </Screen>
    </AppShell>
  );
}

/** The conversations screen using the shared list and Storybook theme. */
export const ConversationsPhone: Story = {
  parameters: { layout: 'fullscreen' },
  render: () => <ConversationsScreen />,
};

/** The same list as a 360px desktop pane beside the open conversation. */
export const DesktopPane: Story = {
  parameters: { layout: 'fullscreen' },
  render: function DesktopPaneStory() {
    const [selected, setSelected] = useState<string | undefined>('ines');
    return <PaneAndDetail selected={selected} onSelect={setSelected} />;
  },
};

function PaneAndDetail({
  selected,
  onSelect,
}: {
  selected?: string;
  onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [detailOpen, setDetailOpen] = useState(false);
  const [archived, setArchived] = useState(false);
  const open = useMemo(() => [...PINNED, ...ALL].find((chat) => chat.id === selected), [selected]);
  return (
    <AppShell
      topToolbar={null}
      scroll="fixed"
      contentMaxWidth="none"
      panelLayout={{
        collapseBelow: 'sm',
        activePanel: detailOpen ? 'conversation' : 'conversations',
        panels: [
          {
            id: 'conversations',
            width: 360,
            minWidth: 280,
            content: (
              <Screen
                topToolbar={
                  <TopToolbar
                    title={archived ? 'Archived chats' : 'Chats'}
                    onBack={archived ? () => setArchived(false) : null}
                    accessory={
                      <ChatSearchField
                        value={query}
                        onChangeText={setQuery}
                        onClear={() => setQuery('')}
                      />
                    }
                  />
                }
              >
                <ScreenScrollView>
                  <List
                    items={
                      archived
                        ? ARCHIVED_NAMES.filter((name) =>
                            name.toLowerCase().includes(query.toLowerCase()),
                          ).map((name) => ({
                            id: name,
                            title: name,
                            supporting: 'Archived conversation',
                          }))
                        : [
                            { ...ARCHIVED, onPress: () => setArchived(true) },
                            ...SECTIONS.flatMap((section) => section.chats)
                              .filter((chat) =>
                                chat.name.toLowerCase().includes(query.toLowerCase()),
                              )
                              .map((chat) => ({
                                ...conversationItem(chat),
                                id: chat.id,
                                active: chat.id === selected,
                                onPress: () => {
                                  onSelect(chat.id);
                                  setDetailOpen(true);
                                },
                              })),
                          ]
                    }
                  />
                </ScreenScrollView>
              </Screen>
            ),
          },
          {
            id: 'conversation',
            span: 1,
            content: (
              <Screen
                topToolbar={
                  <TopToolbar
                    title={open?.name ?? 'Conversation'}
                    onBack={() => setDetailOpen(false)}
                  />
                }
              >
                <ScreenScrollView contentContainerStyle={{ padding: 24 }}>
                  <Text>{open?.preview?.text ?? 'Pick a conversation'}</Text>
                </ScreenScrollView>
              </Screen>
            ),
          },
        ],
      }}
    />
  );
}

/**
 * Every preview shape and every right-column state, one per row — the reference
 * for what a row can say.
 */
export const RowVariants: Story = {
  render: function RowVariantsStory() {
    return (
      <Surface width={390}>
        <View style={{ paddingBottom: 16 }}>
          <Caption>Preview shapes</Caption>
          <ListItem
            {...conversationItem({
              name: 'Mirela Antunes',
              avatar: face('mirela'),
              status: 'online',
              verified: true,
              time: '12:41',
              preview: { sender: 'You', text: 'Sent the floor plan over, have a look' },
              outgoingStatus: 'read',
            })}
          />
          <ListItem
            {...conversationItem({
              name: 'Darío Quintana',
              avatar: face('dario'),
              time: '11:20',
              preview: { draft: true, text: 'about the deposit — can we' },
            })}
          />
          <ListItem
            {...conversationItem({
              name: 'Oriol Nadal',
              avatar: face('oriol'),
              time: '09:47',
              preview: { attachment: { kind: 'voice', label: 'Voice message 0:12' } },
            })}
          />
          <ListItem
            {...conversationItem({
              name: 'Inés Bordoy',
              avatar: face('ines'),
              status: 'online',
              typingLabel: 'typing…',
              time: '11:58',
              unreadCount: 3,
            })}
          />
          <Caption>States</Caption>
          <ListItem
            {...conversationItem({
              name: 'Saltwater Studio',
              kind: 'channel',
              avatar: face('saltwater'),
              time: '10:32',
              muted: true,
              unreadCount: 148,
              preview: { text: 'Three new rooms, same light' },
            })}
          />
          <ListItem
            {...conversationItem({
              name: 'Tramuntana Hikers',
              kind: 'group',
              faces: PINNED[1]?.faces,
              time: '12:04',
              pinned: true,
              unreadCount: 12,
              preview: { sender: 'Pau', text: 'Meeting at the car park at seven' },
            })}
          />
          <ListItem
            {...conversationItem({
              name: 'Bru Ferragut',
              avatar: face('bru'),
              status: 'busy',
              time: 'Mon',
              active: true,
              preview: { sender: 'You', text: 'On my way' },
              outgoingStatus: 'sending',
            })}
          />
          <Caption>More content types</Caption>
          <ListItem
            {...conversationItem({
              name: 'Ledger Assistant',
              kind: 'bot',
              avatar: face('ledger'),
              time: 'Yesterday',
              preview: { text: 'Your weekly summary is ready' },
              outgoingStatus: 'delivered',
            })}
          />
          <ListItem
            {...conversationItem({
              name: 'Flat 4B',
              kind: 'group',
              faces: ALL[4]?.faces,
              time: 'Yesterday',
              muted: true,
              unreadDot: true,
              preview: {
                sender: 'Lia',
                attachment: { kind: 'poll', label: 'Poll' },
                text: 'Who is cooking?',
              },
            })}
          />
        </View>
      </Surface>
    );
  },
};

/**
 * Row actions. On web they are the hover buttons over the right column; on touch
 * the same actions are behind a swipe.
 */
export const Actions: Story = {
  render: function ActionsStory() {
    return (
      <Surface width={390}>
        <View style={{ paddingTop: 8, paddingBottom: 16 }}>
          <Caption>Hover a row (web) — swipe it on touch</Caption>
          {ALL.slice(0, 4).map((chat) => (
            <ListItem
              key={chat.id}
              {...conversationItem({ ...chat, onAction: fn().mockName('onAction') })}
            />
          ))}
        </View>
      </Surface>
    );
  },
};

/**
 * Your own entry: the avatar is the ACCOUNT's (name and picture), the caption
 * is always the label, and the caption takes the entry's whole slot (or two
 * lines) rather than truncating a short phrase.
 */
export const StoriesOwnEntry: Story = {
  render: () => (
    <Surface width={390}>
      <Caption>no name or picture — the placeholder, never the label's first letter</Caption>
      <StoriesRow stories={STORIES} own={{}} labels={{ own: 'Your status' }} />
      <Caption>a name — its initial and tint; the caption is still the label</Caption>
      <StoriesRow
        stories={STORIES}
        own={{ name: 'Mireia Solans' }}
        labels={{ own: 'Your status' }}
      />
      <Caption>a picture and a two-line label</Caption>
      <StoriesRow
        stories={STORIES}
        own={{ name: 'Mireia Solans', avatar: face('you') }}
        labels={{ own: 'Add to your status' }}
      />
    </Surface>
  ),
};

/** Two to four faces in one avatar-sized cluster. */
export const GroupAvatars: Story = {
  render: () => (
    <Surface width={390}>
      <View style={{ flexDirection: 'row', gap: 20, padding: 20, alignItems: 'center' }}>
        {[1, 2, 3, 4].map((count) => (
          <AvatarGroup
            layout="conversation"
            showInitials
            key={count}
            size={56}
            items={[
              { uri: face('hiker-1'), name: 'Nuria' },
              { uri: face('hiker-2'), name: 'Pau' },
              { uri: face('hiker-3'), name: 'Ivet' },
              { name: 'Roc' },
            ].slice(0, count)}
          />
        ))}
      </View>
    </Surface>
  ),
};

/** The search field with grouped results and the matched run highlighted. */
export const Search: Story = {
  render: () => (
    <Surface width={390}>
      <SearchPane />
    </Surface>
  ),
};

function SearchPane() {
  const theme = useTheme();
  const [query, setQuery] = useState('fla');
  const results = useMemo(
    () =>
      query.trim().length === 0
        ? []
        : RESULTS.filter((result) =>
            `${result.name} ${result.detail ?? ''}`
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase()),
          ),
    [query],
  );
  return (
    <View style={{ backgroundColor: theme.colors.background, paddingBottom: 16 }}>
      <View style={{ padding: 16 }}>
        <ChatSearchField
          value={query}
          onChangeText={setQuery}
          onClear={() => setQuery('')}
          placeholder="Search chats and messages"
        />
      </View>
      <ChatSearchResults
        query={query}
        results={results}
        onResultPress={fn().mockName('onResultPress')}
      />
    </View>
  );
}

/** Nothing yet, and waiting for the conversations to arrive. */
export const EmptyAndLoading: Story = {
  render: () => (
    <Surface width={390}>
      <View style={{ paddingBottom: 16 }}>
        <Caption>Empty</Caption>
        <List items={[]} empty={<Text>No conversations yet</Text>} />
        <Caption>Loading</Caption>
        <List loading loadingCount={5} />
      </View>
    </Surface>
  ),
};

/** Fixture mapping; content and interactions are rendered by the shared ListItem. */
function conversationItem({
  active,
  onPress,
  onLongPress,
  href,
  onAction,
  swipeEnabled,
  swipeActions,
  label,
  ...conversation
}: ListConversationData & ListCommonProps): ListItemProps {
  return {
    conversation,
    active,
    onPress,
    onLongPress,
    href,
    onAction,
    swipeEnabled,
    swipeActions,
    label,
  };
}
