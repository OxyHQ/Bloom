import type { ImageSource } from '../shapes';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

import type { BloomIconComponent } from '../icons/icon-component';
import type { AgentLogToolCallProps } from '../agent-log';
import type { ComposerLoaderPhase } from '../composer-loader/types';

/** The agent a reply was delegated to, shown above it. */
export interface AgentChatAgent {
  name: string;
  /** Defaults to an initials avatar made from `name`. */
  avatar?: ReactNode;
}

/** The model's reasoning for a reply, shown as a collapsible block above it. */
export interface AgentChatReasoning {
  text: string;
  /** How long the model reasoned, in ms, for the "Thought for N s" header. */
  durationMs?: number;
  /** Still reasoning: the block opens, and closes again when this turns false. */
  streaming?: boolean;
}

/** A tool call inside a reply: an `AgentLogToolCall` row with an identity for the list key. */
export interface AgentChatToolCall
  extends Pick<
    AgentLogToolCallProps,
    'name' | 'label' | 'status' | 'detail' | 'error' | 'durationMs' | 'onPress'
  > {
  id: string;
}

/**
 * One turn of the transcript. An assistant turn can carry the agent it was
 * delegated to, its reasoning, its tool calls and its text, in that order.
 */
export interface AgentChatMessageData {
  id: string;
  /** `'user'` renders the right-aligned bubble; anything else is an assistant reply. */
  role: 'user' | 'assistant' | (string & {});
  text: string;
  /** Epoch ms the message arrived, for the hover timestamp ("3 minutes ago"). */
  at?: number;
  /** Assistant turns only. */
  agent?: AgentChatAgent;
  /** Assistant turns only. */
  reasoning?: AgentChatReasoning;
  /** Assistant turns only. */
  toolCalls?: ReadonlyArray<AgentChatToolCall>;
  /** Render the assistant `text` as Markdown instead of plain paragraphs. Default `false`. */
  markdown?: boolean;
}

/**
 * `ready` idle · `submitted` sent, nothing streamed yet · `streaming` tokens
 * arriving · `error` the last request failed. The AI SDK's `useChat().status`
 * values, so it can be passed straight through.
 */
export type AgentChatStatus = 'ready' | 'submitted' | 'streaming' | 'error';

/** A thread in the history rail. */
export interface AgentChatThread {
  id: string;
  title: string;
  /** Epoch ms of the last message; drives the compact age badge (`now`, `34m`, `5h`, `3d`). */
  updatedAt: number;
  unread?: boolean;
  /**
   * The section the row belongs to ("Today", "Previous 7 Days"). Contiguous
   * threads with the same group share one caption, in the order given: the
   * rail neither sorts nor groups for you. With any group set, the captions
   * replace the single "Recent" one.
   */
  group?: string;
}

// ---------------------------------------------------------------------------
//  AgentChatMessage
// ---------------------------------------------------------------------------

export interface AgentChatMessageLabels {
  /** `'Copy message'` in English. */
  copy?: string;
  /** `'Copied'` in English. */
  copied?: string;
  /** `'Read aloud'` in English. */
  readAloud?: string;
  /** `'Stop reading aloud'` in English. */
  stopReading?: string;
}

export interface AgentChatMessageProps {
  role: AgentChatMessageData['role'];
  text: string;
  agent?: AgentChatMessageData['agent'];
  reasoning?: AgentChatMessageData['reasoning'];
  toolCalls?: AgentChatMessageData['toolCalls'];
  markdown?: AgentChatMessageData['markdown'];
  /** Called with a Markdown link's URL. Only used when `markdown` is on. */
  onLinkPress?: (url: string) => void;
  /** True while this message is still being streamed — hides the action row. */
  streaming?: boolean;
  /** When the message first appeared, for the timestamp beside the actions. */
  at?: number;
  /**
   * Copy handler. Resolve (or return) to show the ✓ for 1.6s; throw to leave
   * the icon unchanged. Default: Bloom's clipboard (`writeClipboardText`) — on
   * native that needs the optional `expo-clipboard` peer; without it and with
   * no handler the copy button is not rendered.
   */
  onCopy?: (text: string) => void | Promise<void>;
  /**
   * Read-aloud handler: called with `true` to start and `false` to stop. Default
   * on web: `speechSynthesis`. With no handler on native the button is not
   * rendered.
   */
  onReadAloud?: (text: string, start: boolean) => void;
  /** Controlled "reading aloud" state, for a consumer-owned speech engine. */
  readingAloud?: boolean;
  /** "just now", "3 minutes ago"… Default: `formatAgo` in the locale's words. */
  formatTime?: (at: number) => string;
  labels?: AgentChatMessageLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  AgentChatActions
// ---------------------------------------------------------------------------

export interface AgentChatActionsLabels {
  /** `'Share chat'` in English. */
  share?: string;
  /** `'Transcript copied'` in English. */
  shared?: string;
  /** `'More actions for this chat'` in English. */
  more?: string;
  /** `'Export chats'` in English. */
  exportChats?: string;
  /** `'Mark as unread'` in English. */
  markUnread?: string;
  /** `'Delete chat'` in English. */
  deleteChat?: string;
}

export interface AgentChatActionsProps {
  /** Plain-text transcript of the open chat, for share. */
  transcript: string;
  /**
   * Share handler. Return `'copied'` (or resolve to it) to show the ✓ for 1.6s.
   * Default on web: the Web Share sheet, else the clipboard (which shows the ✓).
   */
  onShare?: (transcript: string) => void | 'copied' | Promise<void | 'copied'>;
  onExport?: () => void;
  onToggleUnread?: () => void;
  onDelete?: () => void;
  /** No chat open yet, so there is nothing to act on. */
  disabled?: boolean;
  labels?: AgentChatActionsLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  AgentChatHistory
// ---------------------------------------------------------------------------

/** A measured line under "Usage left" in the account menu. */
export interface AgentChatUsageRow {
  label: string;
  value: string;
  /** 0–100. */
  percent: number;
}

/** A plain row of the account menu (icon + label). */
export interface AgentChatAccountMenuItem {
  key: string;
  label: string;
  /** A Remix-style icon component taking `width`/`height`/`fill`. */
  icon?: BloomIconComponent;
  onPress?: () => void;
}

export interface AgentChatAccount {
  name: string;
  /** Initials for the avatar disc. Default: the name's first letter. */
  initials?: string;
  avatar?: string | ImageSource;
}

export interface AgentChatHistoryLabels {
  /** `'Chat history'` in English. */
  region?: string;
  /** `'New chat'` in English. */
  newChat?: string;
  /** `'Recent'` in English. */
  recent?: string;
  /** The search field's placeholder. The search field's own localized `'Search'` by default. */
  search?: string;
  /** `'Chats you start show up here.'` in English. */
  empty?: string;
  /** `'Rename'` in English. */
  rename?: string;
  /** `'Rename chat'` in English (the rename field's name). */
  renameField?: string;
  /** `'Mark as unread'` in English. */
  markUnread?: string;
  /** `'Delete'` in English. */
  delete?: string;
  /** `'Unread'` in English. */
  unread?: string;
  /** "More actions for {title}" in English. */
  moreFor?: (title: string) => string;
  /** "No chats to export" / "Export {count} chats" in English. */
  exportCount?: (count: number) => string;
  /** "{name} account menu" in English. */
  accountMenu?: (name: string) => string;
  /** `'Usage left'` in English. */
  usageLeft?: string;
  /** `'Upgrade to Max'` in English. */
  upgrade?: string;
  /** `'Log out'` in English. */
  logOut?: string;
}

export interface AgentChatHistoryProps {
  threads: ReadonlyArray<AgentChatThread>;
  activeId?: string;
  onSelect?: (id: string) => void;
  onNewChat?: () => void;
  onRename?: (id: string, title: string) => void;
  onToggleUnread?: (id: string) => void;
  onDelete?: (id: string) => void;
  /** Downloads the stored chats. The footer's export disc is shown when set. */
  onExport?: () => void;
  /** Disables switching mid-stream, which would strand the running response. */
  disabled?: boolean;
  /** The account strip at the foot of the rail. Omit to hide the menu trigger. */
  account?: AgentChatAccount;
  /** "Usage left" section rows. Omit to drop the section. */
  usage?: ReadonlyArray<AgentChatUsageRow>;
  /** Shows "Upgrade to Max" under the usage rows. */
  onUpgrade?: () => void;
  /** Rows between the usage section and the divider ("Invite a friend", "Settings"). */
  accountItems?: ReadonlyArray<AgentChatAccountMenuItem>;
  /** Shows the divider and "Log out". */
  onLogOut?: () => void;
  /** Compact age badge. Default: `relativeTime` in the locale's words (`now`, `34m`, `5h`, `3d`). */
  formatAge?: (at: number) => string;
  /**
   * The search field's text. With `onQueryChange` the rail draws a search
   * field above the threads; it does not filter for you, so pass the matching
   * `threads` (and an `empty` label that says nothing matched).
   */
  query?: string;
  onQueryChange?: (query: string) => void;
  /** The reader came near the end of the list: load the next page of threads. */
  onEndReached?: () => void;
  /** Distance from the end that fires `onEndReached`, px. Default `200`. */
  onEndReachedThreshold?: number;
  /** Under the last row: a loading line while a page arrives. With it, the empty text is not drawn. */
  after?: ReactNode;
  /**
   * Paint the rail as its own 260-wide card. Default `true`. `false` fills its
   * container and paints nothing, for a history shown inside a panel that
   * already owns the surface (a chat sidebar's history view).
   */
  framed?: boolean;
  labels?: AgentChatHistoryLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  AgentChatComposer
// ---------------------------------------------------------------------------

export interface AgentChatComposerLabels {
  /** `'Message'` in English (the field's accessible name). */
  field?: string;
  /** `'Ask me anything'` in English. */
  placeholder?: string;
  /** `'Add attachment'` in English. */
  attach?: string;
  /** `'Send message'` in English. */
  send?: string;
  /** `'Stop generating'` in English. */
  stop?: string;
  /** `'Not configured'` in English (status row, no provider). */
  notConfigured?: string;
  /** `'New chat'` in English (status row, no messages). */
  newChat?: string;
  /** "{count} messages" in English. */
  messageCount?: (count: number) => string;
  /** "Answering with {model}" in English. */
  answeringWith?: (model: string) => string;
}

export interface AgentChatComposerProps {
  /** Shared pill API: attachments, models, permissions, voice and keyboard integration. */
  composerProps?: Omit<
    import('../composer-panel/types').ComposerPillProps,
    'value' | 'defaultValue' | 'onValueChange' | 'onSubmit' | 'onStop' | 'busy'
  >;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Enter or the send disc. Receives the current text. */
  onSubmit?: (text: string) => void;
  onStop?: () => void;
  /** Explicit loader phase; defaults to `streaming` while `busy`, else `idle`. */
  phase?: ComposerLoaderPhase;
  /** Shows the stop disc and lights the `ComposerLoader` band. */
  busy?: boolean;
  /** Enables the shared add menu's attachment action. */
  onAttach?: () => void;
  /** Model id, e.g. `"openai/gpt-5-nano"` — shown as `gpt-5-nano` with a sparkle. */
  model?: string | null;
  /** Provider shown in the status row ("Anthropic", "Demo mode"). */
  provider?: string | null;
  messageCount?: number;
  disabled?: boolean;
  labels?: AgentChatComposerLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  AgentChat
// ---------------------------------------------------------------------------

export interface AgentChatLabels {
  /** Top toolbar title fallback. `'New chat'` in English. */
  newChat?: string;
  /** Empty-state heading. `'What can I help with?'` in English. */
  emptyTitle?: string;
  /** Empty-state line. In English "This chat runs against your own API key…". */
  emptyDescription?: string;
  /** Status label beside the thinking dots. `'Thinking'` in English. */
  thinking?: string;
  /** `'Something went wrong. Check the server logs, then try again.'` in English. */
  error?: string;
}

export interface AgentChatProps {
  /** Blocks draft editing and submission; stopping an active turn remains available. */
  disabled?: boolean;
  messages: ReadonlyArray<AgentChatMessageData>;
  /** Default `'ready'`. `submitted`/`streaming` are "busy". */
  status?: AgentChatStatus;
  /** Overrides only the visual loader phase derived from `status`. */
  composerPhase?: ComposerLoaderPhase;
  /** Shows the error line under the transcript. Default: `status === 'error'`. */
  error?: boolean;
  /** Top toolbar title. Default: the active thread's title, else `labels.newChat`. */
  title?: string;

  /** Composer text, controlled. Uncontrolled when omitted (cleared on submit). */
  value?: string;
  onValueChange?: (value: string) => void;
  /** A trimmed message while not busy; attachment-only turns may pass empty text. */
  onSubmit?: (text: string) => void;
  onStop?: () => void;
  onAttach?: () => void;
  model?: string | null;
  provider?: string | null;

  /** Suggestion pills in the empty state. Default three (localised). `[]` hides them. */
  suggestions?: ReadonlyArray<string>;
  /** Replaces the whole empty state (e.g. an "Add an API key" notice). */
  emptyState?: ReactNode;

  /** Leading top toolbar slot — a phone nav toggle mounts here. */
  topToolbarLeading?: ReactNode;
  /** Avatar/name composition in TopToolbar's title slot. Owns its accessible semantics. */
  topToolbarIdentity?: ReactNode;
  /** Defaults to center when topToolbarIdentity is supplied, otherwise start. */
  topToolbarTitleAlign?: import('../top-toolbar/types').TopToolbarTitleAlign;
  /** Shared ComposerPill integrations; draft, submit and generation state are owned by AgentChat. */
  composerProps?: AgentChatComposerProps['composerProps'];

  // Actions (top toolbar, right)
  onShare?: AgentChatActionsProps['onShare'];
  /** Also shown in the history rail footer. */
  onExport?: () => void;
  onCopyMessage?: AgentChatMessageProps['onCopy'];
  onReadAloud?: AgentChatMessageProps['onReadAloud'];
  /** Called with a Markdown link's URL in messages that set `markdown`. */
  onLinkPress?: AgentChatMessageProps['onLinkPress'];

  // History rail
  /** Omit to hide the rail. */
  threads?: ReadonlyArray<AgentChatThread>;
  activeThreadId?: string;
  onSelectThread?: (id: string) => void;
  onNewChat?: () => void;
  onRenameThread?: (id: string, title: string) => void;
  onToggleUnread?: (id: string) => void;
  onDeleteThread?: (id: string) => void;
  /**
   * Show the history rail. Default: when `threads` is given AND the window is at
   * least 1280 wide.
   */
  showHistory?: boolean;
  /** Rail props that are not wired above (account, usage, labels…). */
  historyProps?: Partial<
    Omit<
      AgentChatHistoryProps,
      | 'threads'
      | 'activeId'
      | 'onSelect'
      | 'onNewChat'
      | 'onRename'
      | 'onToggleUnread'
      | 'onDelete'
      | 'onExport'
      | 'disabled'
    >
  >;
  labels?: AgentChatLabels;
  actionsLabels?: AgentChatActionsLabels;
  composerLabels?: AgentChatComposerLabels;
  messageLabels?: AgentChatMessageLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
