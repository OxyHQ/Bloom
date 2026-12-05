import type { ScreenProps } from '../screen/types';
import type { BottomToolbarProps } from '../bottom-toolbar/types';
import type { AppShellBreakpoint, AppShellProps } from '../app-shell/types';
import type { SidebarProps, SidebarSurface } from '../sidebar/types';
import type { ComponentRef, ComponentType, ReactNode } from 'react';
import type {
  ImageSourcePropType,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  StyleProp,
  View,
  ViewStyle,
} from 'react-native';

import type { CodeLanguage } from '../code';
import type { BloomIconComponent } from '../icons/icon-component';
import type { Props as IconProps } from '../icons/shared';

/** A Bloom icon component (`RiFolderLine`, not `<RiFolderLine />`). */
export type AiChatIconComponent = ComponentType<IconProps>;

// ---------------------------------------------------------------------------
//  Feedback row
// ---------------------------------------------------------------------------

export interface AiChatFeedbackLabels {
  /** `'Good response'` in English. */
  like?: string;
  /** `'Bad response'` in English. */
  dislike?: string;
  /** `'Copy response'` in English. */
  copy?: string;
  /** `'Copied!'` in English — the tooltip after a copy. */
  copied?: string;
}

/**
 * What a copy handler reports. `void` (or `true`) is a copy that happened;
 * `false` is one that did not. A promise is waited for: the confirmation shows
 * once it resolves, and never if it resolves `false` or rejects.
 */
export type AiChatCopyResult = void | boolean | Promise<void | boolean>;

/**
 * One extra action on a turn — read aloud, regenerate, edit. Drawn with the
 * feedback row's own button: a 16px glyph on a 28px square, a tooltip naming it.
 */
export interface AiChatTurnAction {
  /** Stable React key, and the suffix of the button's `testID`. */
  key: string;
  /** The accessible name, and the tooltip's copy. */
  label: string;
  /** A Bloom icon component (`RiVolumeUpLine`, not `<RiVolumeUpLine />`). */
  icon: AiChatIconComponent;
  onPress: () => void;
  /**
   * Makes the action a TOGGLE (read aloud while it is speaking): `true` paints
   * the hover surface and the primary glyph, and announces it pressed. Leave it
   * undefined for a plain button — `false` announces "not pressed".
   */
  active?: boolean;
  /** Dimmed to the shared disabled opacity, unfocusable, announced disabled. */
  disabled?: boolean;
}

export interface AiChatFeedbackRowProps {
  onLike?: () => void;
  onDislike?: () => void;
  /**
   * Copy handler. The glyph swaps to a check and the tooltip reads "Copied!"
   * for 1.6s once the copy has happened: at once for a handler that returns
   * nothing (or `true`), after the promise resolves for an async one, and not
   * at all when it returns or resolves `false`, throws or rejects.
   */
  onCopy?: () => AiChatCopyResult;
  /** More buttons after copy, in order — read aloud, regenerate… */
  actions?: ReadonlyArray<AiChatTurnAction>;
  labels?: AiChatFeedbackLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  Messages
// ---------------------------------------------------------------------------

export interface AiChatUserMessageProps {
  /** Style the bubble itself; a callback receives its measured column width.
   * The callback receives 0 before the initial layout. */
  bubbleStyle?: StyleProp<ViewStyle> | ((columnWidth: number) => StyleProp<ViewStyle>);
  /** `AiChatMessageLine`s — or a string, wrapped in one. */
  children: ReactNode;
  /**
   * Buttons under the card, right-aligned — copy, edit. On a web pointer they
   * fade in while the turn is hovered or holds focus; they stay in the tab order
   * and the accessibility tree throughout, and on native (and touch web) they
   * are always shown.
   */
  actions?: ReadonlyArray<AiChatTurnAction>;
  /** Skip the blur-in (a turn restored from history). Default `true`. */
  animate?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface AiChatAssistantMessageProps {
  /**
   * The reply's blocks, top to bottom: `AiChatMessageLine`, `AiChatBulletList`,
   * a `CodeBlock`… Each blurs in on its own beat (180ms apart).
   */
  children: ReactNode;
  /** The like / dislike / copy row under the reply. Default `true`. */
  feedback?: boolean;
  /** Feedback handlers, extra `actions` and labels. */
  feedbackProps?: Omit<AiChatFeedbackRowProps, 'style' | 'testID'>;
  /** Skip the staggered blur-in. Default `true`. */
  animate?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface AiChatMessageLineProps {
  /** Paragraph text; strings and inline nodes (`AiChatStrong`, `AiChatLinkChip`) flow together. */
  children: ReactNode;
  /** `secondary` for status lines such as "Worked for 5m 32s". Default `primary`. */
  tone?: 'primary' | 'secondary';
  /** Render `children` as a block (a code card, an image) instead of a paragraph. */
  block?: boolean;
  /**
   * Whether the line's text can be selected. Default `true`: a reply's lines
   * are content. `false` for a status line ("Worked for 5m 32s"), which is the
   * interface talking, not the answer.
   */
  selectable?: boolean;
  style?: StyleProp<ViewStyle>;
}

export interface AiChatBulletListProps {
  /** `AiChatBullet`s. They blur in one after another. */
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}

export interface AiChatBulletProps {
  children: ReactNode;
}

export interface AiChatStrongProps {
  children: ReactNode;
}

export interface AiChatLinkChipProps {
  /** The link text, e.g. `figma.com/project/hse82s...`. */
  children: string;
  onPress?: () => void;
}

// ---------------------------------------------------------------------------
//  Image generation
// ---------------------------------------------------------------------------

export interface AiChatImageGenerationLabels {
  /** `'Image generated'` in English. */
  generated?: string;
  /** `'Generating image'` in English. */
  generating?: string;
  /** `(seconds) => \`${seconds} seconds remaining\`` in English. */
  remaining?: (seconds: number) => string;
  /** `"Thanks for the feedback"` in English. */
  likeToast?: string;
  /** `"Thanks — we'll use this to improve"` in English. */
  dislikeToast?: string;
}

export interface AiChatImageGenerationProps {
  /** The finished artwork. */
  source: ImageSourcePropType;
  /** Describes the artwork once revealed. */
  alt: string;
  /** How long the scripted generation runs, ms. Default `4000`. */
  duration?: number;
  /** Controlled: `true` reveals the image now (a real generation landing). Uncontrolled it lands after `duration`. */
  ready?: boolean;
  /** Fires once when the image lands. */
  onGenerated?: () => void;
  /** Hide the "Image generated" line above the frame. */
  hideHeader?: boolean;
  /** Feedback handlers under the landed image. */
  onLike?: () => void;
  onDislike?: () => void;
  onCopy?: () => AiChatCopyResult;
  labels?: AiChatImageGenerationLabels;
  feedbackLabels?: AiChatFeedbackLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  Panels
// ---------------------------------------------------------------------------

export interface AiChatPanelTab {
  value: string;
  label: string;
  icon?: BloomIconComponent;
}

export interface AiChatPanelAction {
  key: string;
  label: string;
  icon: AiChatIconComponent;
  onPress?: () => void;
}

export interface AiChatChangedFile {
  path: string;
  /** Lines added, shown after the path. */
  additions?: number;
  /** Status chip, e.g. `New`. */
  status?: string;
  /** A 16px mark before the path (e.g. the React logo). */
  icon?: ReactNode;
}

export interface AiChatCodePanelLabels {
  /** `'Changes'` in English. */
  changes?: string;
  /** `'Browser'` in English. */
  browser?: string;
  /** `'Panel view'` in English. */
  tabs?: string;
  /** `(count) => \`${count} Uncomitted changes\`` in English (intentionally misspelled). */
  uncommitted?: (count: number) => string;
  /** `'Undo changes'` in English. */
  undo?: string;
  /** `'Browser preview'` in English. */
  browserPreview?: string;
}

export interface AiChatCodePanelProps {
  /** The file shown in the code view. */
  code: string;
  /** Its grammar (`tsx`, `ts`, `js`…); omit for plain text. */
  language?: CodeLanguage;
  /** Changed files in the summary card. Default none. */
  changedFiles?: ReadonlyArray<AiChatChangedFile>;
  /** Summary counts. Omit `changeCount` to hide the summary card. */
  changeCount?: number;
  additions?: number;
  deletions?: number;
  /** Reverts the changes. Without it the summary draws no undo glyph. */
  onUndo?: () => void;
  /** Controlled tab (`'changes' | 'browser'`). */
  tab?: 'changes' | 'browser';
  defaultTab?: 'changes' | 'browser';
  onTabChange?: (tab: 'changes' | 'browser') => void;
  /**
   * The Browser tab's content. Omitted, the tab shows a "Browser preview"
   * placeholder; `null` drops the tab, for a host with no preview to show.
   */
  browser?: ReactNode;
  /** Top toolbar actions. Default terminal / expand / toggle glyphs. */
  actions?: ReadonlyArray<AiChatPanelAction>;
  /** Column width; `'100%'` inside a drawer. Default `410`. */
  width?: number | `${number}%`;
  labels?: AiChatCodePanelLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface AiChatGeneration {
  id: string;
  prompt: string;
  /** Artwork. Without one the tile draws a placeholder wash. */
  source?: ImageSourcePropType;
  /** Intrinsic aspect ratio (width / height) — what gives the masonry its rhythm. */
  aspectRatio: number;
}

export interface AiChatGalleryPanelLabels {
  /** `'Gallery'` in English. */
  gallery?: string;
  /** `'Styles'` in English. */
  styles?: string;
  /** `'Panel view'` in English. */
  tabs?: string;
  /** `'Style presets'` in English. */
  stylePresets?: string;
  /** `(prompt) => \`Enlarge ${prompt}\`` in English. */
  enlarge?: (prompt: string) => string;
  /** `(prompt) => \`Minimize ${prompt}\`` in English. */
  minimize?: (prompt: string) => string;
  /** `(prompt) => \`Download ${prompt}\`` in English. */
  download?: (prompt: string) => string;
  /** `(prompt) => \`More actions for ${prompt}\`` in English. */
  more?: (prompt: string) => string;
}

export interface AiChatGalleryPanelProps {
  /** The wall, in cascade order. */
  generations: ReadonlyArray<AiChatGeneration>;
  /** Freshly generated images, newest first — they land at the top-left and push that column down. */
  generated?: ReadonlyArray<AiChatGeneration>;
  /** Column count. Default `3`. */
  columns?: number;
  /** Saves a tile's image. Without it the tiles draw no download action. */
  onDownload?: (generation: AiChatGeneration) => void;
  /** Opens a tile's own actions. Without it the tiles draw no more action. */
  onMore?: (generation: AiChatGeneration) => void;
  /** Controlled tab (`'gallery' | 'styles'`). */
  tab?: 'gallery' | 'styles';
  defaultTab?: 'gallery' | 'styles';
  onTabChange?: (tab: 'gallery' | 'styles') => void;
  /**
   * The Styles tab's content. Omitted, the tab shows a "Style presets"
   * placeholder; `null` drops the tab, for a host with no style presets.
   */
  stylePresets?: ReactNode;
  /** Top toolbar actions. Default new generation / expand / toggle. */
  actions?: ReadonlyArray<AiChatPanelAction>;
  /** Column width; `'100%'` inside a drawer. Default `410`. */
  width?: number | `${number}%`;
  labels?: AiChatGalleryPanelLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

// ---------------------------------------------------------------------------
//  Container, thread, shell
// ---------------------------------------------------------------------------

export interface AiChatContainerLabels {
  /** `'Chat location'` in English. */
  breadcrumb?: string;
  /** `'Share chat'` in English. */
  share?: string;
  /** `'More options'` in English. */
  more?: string;
}

export interface AiChatContainerProps {
  /** A screen-bound list supplies content scrolling and receives the measured chrome insets. */
  scroll?: ScreenProps['scroll'];
  /**
   * The project crumb, after its folder glyph. Omit it for a chat that belongs
   * to no project: the breadcrumb is then the title alone, with no empty crumb
   * and no folder glyph.
   */
  project?: string;
  /** The optional current chat crumb. Omit with project to use only your top toolbar slot. */
  title?: string;
  /** The project crumb's glyph. Default `RiFolderLine`. */
  projectIcon?: BloomIconComponent;
  onProjectPress?: () => void;
  onShare?: () => void;
  onMore?: () => void;
  /** Custom breadcrumb actions, replacing the default share/more controls. */
  actions?: ReactNode;
  /** Replaces the shared TopToolbar; the route owns its title and actions. */
  topToolbar?: ReactNode;
  /** The thread — usually an `AiChatThread`. */
  children: ReactNode;
  /** The composer and status bar under the thread. */
  composer?: ReactNode;
  /** A full-screen conversation follows the IME; an embedded conversation may pass its host the keyboard. */
  composerKeyboard?: 'follow' | 'host';
  /** Override the resting gesture-bar inset when a host supplies its own safe area. */
  composerBottomInset?: number;
  /** Shows `AgentThinking` (infinity) above the composer while the agent works. */
  working?: boolean;
  /** `AgentThinking`'s label. Default `'Thinking'`. */
  workingLabel?: string;
  /**
   * A layer filling the container, drawn ABOVE its own surface and BELOW every
   * turn, top toolbar and composer — a host's wallpaper, gradient or animated field.
   * It is clipped to the container's radius and never interactive
   * (`pointerEvents: 'none'`), so an opaque node needs nothing else.
   *
   * Set `surface={false}` beside it when the node is translucent and should
   * show what the container is sitting on rather than background-secondary.
   */
  background?: ReactNode;
  /**
   * Paint the container's own background-secondary surface. Default `true`;
   * `false` leaves the root transparent.
   */
  surface?: boolean;
  /**
   * Float the top toolbar and the composer OVER the transcript instead of stacking
   * them around it. Default `false`: top toolbar row, thread, bottom toolbar, as siblings.
   *
   * With it, `children` fill the whole card and scroll BEHIND both: the top toolbar
   * slot and breadcrumb row are pinned to the top with no band of their own,
   * the bottom toolbar (`AgentThinking` + `composer`) to the bottom. Each edge paints a
   * fade of the card's surface only while the transcript actually runs under
   * it, ramping in over the first px of overlap. An `AiChatThread` inside pads
   * its content by the measured heights of both, so the first and last turns
   * rest clear of them; a custom child reads the same numbers from
   * `useAiChatChromeInsets()`.
   *
   * The fades are background-secondary; with `surface={false}` there is no
   * known colour to fade to, so the chrome floats without them.
   */
  floatingChrome?: boolean;
  /** Reserve the measured top toolbar inside the scrolling content or let the screen overlay it. */
  topToolbarPlacement?: ScreenProps['topToolbarPlacement'];
  /** Position the composer independently of the top toolbar. Defaults to the floatingChrome setting. */
  composerPlacement?: ScreenProps['bottomBarPlacement'];
  /** Extent of the fade behind the composer, including when attachments or a reply expand it. */
  composerScrimExtent?: BottomToolbarProps['scrimExtent'];
  labels?: AiChatContainerLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * What a `ref` on `AiChatThread` hands back: enough to drive the scroll a host
 * cannot drive from props — a cursor jump, a restore, a follow of its own.
 */
export interface AiChatThreadHandle {
  /** Jump to the newest turn. `animated` defaults to `true`. */
  scrollToEnd: (options?: { animated?: boolean }) => void;
  /** Scroll to an absolute offset, px from the top. `animated` defaults to `false`. */
  scrollToOffset: (options: { offset: number; animated?: boolean }) => void;
  /** Current native scroll measurements. A programmatic jump may observe them without re-rendering the thread. */
  getScrollPosition?: () => { offset: number; maxOffset: number; awaitingPrepend: boolean };
  /** Measure a mounted turn against the scroller, leaving its first line below the visible top toolbar. */
  measureTargetOffset?: (
    target: ComponentRef<typeof View>,
    measured: (offset: number) => void,
    unavailable: () => void,
  ) => void;
  /** Keep the currently visible messages still while the host mounts an earlier window above them. */
  preserveNextPrepend?: () => void;
  /** The `ScrollView` itself, for anything this handle does not cover. */
  getScrollView: () => ComponentRef<typeof ScrollView> | null;
}

export interface AiChatThreadProps {
  /** The turns. The thread follows the newest one with a smooth scroll as it grows. */
  children: ReactNode;
  /** Defaults to a centered reading column with side gutters. Use full-width for rows that supply their own reading column or scroll edge to edge. */
  contentLayout?: 'reading' | 'full-width';
  /**
   * Follow the newest turn as the content grows. Default `true` — the thread's
   * behaviour since it shipped. `false` leaves every scroll to the host (and to
   * the `ref`).
   */
  autoFollow?: boolean;
  /** Animate the follow. Default `true`; `false` for a restore that must not be seen travelling. */
  followAnimated?: boolean;
  /**
   * Follow only while the reader is within this many px of the bottom, measured
   * before the growth. Omit to follow every growth (the default), which is what
   * the thread has always done.
   */
  followThreshold?: number;
  /**
   * The reader came within `onStartReachedThreshold` of the top — a chat pages
   * UPWARD, so this is its pagination signal, not `onEndReached`. It fires once
   * per approach and re-arms when the reader leaves the zone.
   */
  onStartReached?: () => void;
  /** Distance from the top that fires `onStartReached`, px. Default `300`. */
  onStartReachedThreshold?: number;
  /**
   * Keep the reader on the same turn while a page lands ABOVE them: the growth
   * that follows an `onStartReached` is added to the offset instead of moving
   * the content under the reader. Default `false`, and inert without
   * `onStartReached` — the thread only anchors growth it asked for.
   *
   * This is the web-safe half of `maintainVisibleContentPosition`, which
   * react-native-web ignores.
   */
  maintainStartPosition?: boolean;
  /** The raw scroll event, for a host tracking its own position. */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** Default `16`. Only applied when something is listening to the scroll. */
  scrollEventThrottle?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface AiChatShellLabels {
  /** `'Open navigation'` in English. */
  openNavigation?: string;
  /** `'Close navigation'` in English. */
  closeNavigation?: string;
  /** `(panel) => \`Open ${panel.toLowerCase()}\`` in English. */
  openPanel?: (panel: string) => string;
  /** `(panel) => \`Close ${panel.toLowerCase()}\`` in English. */
  closePanel?: (panel: string) => string;
  /** `'Resize panels'` in English. */
  resize?: string;
}

export interface AiChatShellProps {
  /** App-wide navigation below the composer. AppShell measures it and owns the safe area. */
  bottomBar?: AppShellProps['bottomBar'];

  /**
   * The floating sidebar shown from `lg` (1024).
   *
   * A function receives the shell's resolved sidebar props (`collapsed`, `onCollapsedChange`,
   * `variant`, `mobile`...) and returns the sidebar: spread them into a `ConversationSidebar` or a
   * `Sidebar` and the shell owns the collapse: its control, the track's width and the motion that
   * hands the room to the conversation. A node is drawn as it is, and never collapses the track.
   */
  sidebar: ReactNode | ((props: SidebarProps) => ReactNode);
  /**
   * The in-flow sidebar's column width from `lg` up. Omit and the sidebar sizes
   * itself, as it always has.
   */
  sidebarWidth?: number;
  /** Outer edges of the shared panel frame. Unspecified edges retain AppShell's gutter. */
  frameInset?: AppShellProps['frameInset'];
  /**
   * Control the in-flow sidebar's collapsed state. Omitted with a function `sidebar`, the shell owns
   * it; omitted with a node it is `false`.
   */
  sidebarCollapsed?: boolean;
  /**
   * The in-flow sidebar's panel. `plain` (default) runs it flush to the window edge on the page;
   * `card` frames it as a raised panel, and the shell then keeps the gutter around it and between
   * it and the conversation that a card needs. The shell lays out by this value, so a sidebar that
   * draws a different surface than it declares gets the wrong gaps.
   */
  sidebarSurface?: SidebarSurface;
  /**
   * Which inline edge the in-flow sidebar's scrollbar sits on (the sidebar's `scrollbarSide`).
   * Omit for the default, the end edge; `start` keeps it off the conversation beside a flush
   * `plain` sidebar. A `sidebar` function receives it in its props; a node draws its own.
   */
  sidebarScrollbarSide?: SidebarProps['scrollbarSide'];
  /** Optional collapsed column width override. Omit to let the sidebar size and animate itself. */
  collapsedSidebarWidth?: number;
  /** Navigation content for integrations without an in-flow sidebar. */
  mobileSidebar?: ReactNode;
  /** The chat container. */
  children: ReactNode;
  /** Context content fills its AppShell track; receives '100%'. */
  panel?: (width: number | '100%') => ReactNode;
  /** The panel's name in the drawer top toolbar and its buttons ("Gallery"). `'Code'` in English. */
  panelLabel?: string;
  /** Glyph of the top toolbar button that opens the panel drawer. Default `RiCodeSLine`. */
  panelIcon?: BloomIconComponent;
  /** Initial panel width. Default `410`; dragging clamps it to 320–560. */
  defaultPanelWidth?: number;
  minPanelWidth?: number;
  maxPanelWidth?: number;
  /**
   * Whether the divider beside the panel can be dragged. Default `true`. A panel with a width of
   * its own (an editor, a form) turns it off, and the panel keeps `defaultPanelWidth`.
   */
  panelResizable?: boolean;
  /** Controlled nav drawer (below `lg`). */
  navOpen?: boolean;
  onNavOpenChange?: (open: boolean) => void;
  /**
   * The width below which the panel stops sitting beside the conversation and floats over it as a
   * dialog (opened and closed by `panelOpen`). Default `'xl'`. A panel that is narrow and is worked
   * in beside the thing it edits (an editor) can stay in flow lower down, as far as the sidebar,
   * the conversation's own minimum and the panel still fit.
   */
  panelFloatingBelow?: AppShellBreakpoint;
  /** Controlled panel drawer (below `panelFloatingBelow`). */
  panelOpen?: boolean;
  onPanelOpenChange?: (open: boolean) => void;
  /**
   * A layer filling the shell, drawn ABOVE its own background-full and BELOW
   * the sidebar, workspace and drawers. Not interactive
   * (`pointerEvents: 'none'`).
   *
   * The workspace paints background-full of its own, so a shell background is
   * covered wherever the chat sits: pass `surface={false}` with it, which drops
   * the paint on both, and let the chat's own `AiChatContainer` decide what it
   * paints. A `background` on the container is the closer slot when the layer
   * belongs to the chat rather than to the page.
   */
  background?: ReactNode;
  /**
   * Paint the shell's own background-full, on its root and on the workspace.
   * Default `true`; `false` leaves both transparent.
   */
  surface?: boolean;
  /**
   * Use true for all native safe-area edges, or "top" to inset the entire frame at the top.
   * With "top toolbar" the surface and its underlay extend behind the camera and only top toolbar controls
   * clear it. AiChatContainer handles its top toolbar; wrap standalone top toolbars with AiChatTopToolbarInset.
   * Default false; web is unchanged. Use TopToolbar safeArea={false} inside
   * this shell. BottomBar automatically excludes the bottom inset supplied
   * here; modal descendants retain the original device inset context.
   */
  safeArea?: boolean | 'top' | 'topToolbar';
  /**
   * What scrolls the page — `AppShell`'s contract.
   *
   * - `container` (default) — the shell fills its parent and the conversation
   *   scrolls inside the card, in the thread's own `ScrollView`.
   * - `document` — WEB: the chat grows the document and the browser scrolls it:
   *   the page's scrollbar, scroll restoration, the mobile address bar
   *   collapsing and `window.scrollTo` all behave as on any page. The sidebar
   *   and the panel stay pinned (`position: sticky`); the chat's top toolbar and
   *   composer float over the conversation, pinned to the top and the bottom of
   *   the screen, and it passes behind them. The drawers and the backdrop are
   *   `position: fixed`, so they cover the screen rather than the page.
   *
   *   Nothing between the shell and the document may be a scroll container: an
   *   app's `html`/`body`/root reset of `height: 100%; overflow: hidden` pins
   *   everything to one screen, so it has to let the document grow. Native has
   *   no document and treats it as `container`.
   */
  scroll?: 'container' | 'document';
  labels?: AiChatShellLabels;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface AiChatTopToolbarProps {
  /** The title, drawn as is and centred: the conversation's participants, say. */
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface AiChatMobileTopToolbarProps {
  /** The chat's name beside the menu button ("Agentic chat"). */
  title: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
