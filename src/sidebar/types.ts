import type { SidebarArrangement } from './arrangement';
import type { ComponentRef, ReactNode, Ref } from 'react';
import type { ScrollAreaScrollbarSide } from '../layout/types';
import type { DropZoneProps } from '../drop-zone/types';
import type { BloomIconComponent } from '../icons/icon-component';
import type {
  StyleProp,
  ViewStyle,
  ScrollViewProps,
  GestureResponderEvent,
  View,
} from 'react-native';

/** A Remix-style icon: `width` / `height` / `fill`. */
/** @deprecated Use `BloomIconComponent` from `@oxy.so/bloom/icons`; this is an alias of it. */
export type SidebarIcon = BloomIconComponent;

/**
 * The avatar tints for initials: `neutral`, `blue` (the accent ramp),
 * `lime` (the success ramp) and `pink` (the accent rotated to pink).
 */
export type SidebarAvatarColor = 'neutral' | 'blue' | 'lime' | 'pink';

export interface SidebarAvatar {
  /** Image URI. Wins over `initials`. */
  source?: string;
  initials?: string;
  color?: SidebarAvatarColor;
  /**
   * `circle` (the default) is a person; `squircle` is a team, a workspace or an
   * organisation, so the two read apart in the same menu.
   */
  shape?: 'circle' | 'squircle';
}

/** A navigation row. Rows without `href` / `onPress` are decoration only. */
export interface SidebarNavItem {
  style?: StyleProp<ViewStyle>;
  key: string;
  label: string;
  icon: BloomIconComponent;
  /** The glyph while selected, e.g. the filled icon. Used by the `rail` variant. */
  activeIcon?: BloomIconComponent;
  /** Link target. On web the row renders a real anchor. */
  href?: string;
  /** Counter badge at the row's end (the right in LTR); primary-tinted when the row is selected. */
  badge?: string | number;
  /**
   * An ACTION row (Settings → a modal): intercepts the navigation. When set,
   * `onNavigate` is not called for this row.
   */
  onPress?: () => void;
  /** Secondary touch action. Also expose it through a keyboard-accessible menu. */
  onLongPress?: () => void;
  /**
   * Web: a keyboard shortcut, e.g. `⌥⌃1`, `Ctrl+Shift+H` or `Mod+K` (⌘ on
   * Apple platforms, Ctrl elsewhere — drawn that way too). Shown on hover and
   * BOUND by the sidebar — pressing it does what pressing the row does. Don't
   * bind it again in the app.
   */
  shortcut?: string;
  /**
   * Who binds `shortcut`. `sidebar` (the default): the sidebar does, while it
   * is mounted, and not while typing in a field. `app`: the app's own keymap
   * already does — a key that must work from inside an editor, or with the
   * navigation in a closed drawer — and the row only shows the hint.
   */
  shortcutBinding?: 'sidebar' | 'app';
}

/** One mode of a {@link SidebarModeSwitcherProps.modes} switcher. */
export interface SidebarMode {
  key: string;
  label: string;
  icon: BloomIconComponent;
  /**
   * Web: a keyboard shortcut, e.g. `⌥⌃1`. Shown on hover and BOUND by the
   * `Sidebar` that lists the mode — the key calls `onModeChange(key)`. Don't bind
   * it again in the app.
   */
  shortcut?: string;
}

export interface SidebarModeSwitcherProps {
  /** A compact switch for two modes; its icon is the second mode and checked means selected. */
  presentation?: 'segmented' | 'toggle';
  modes: ReadonlyArray<SidebarMode>;
  /** Key of the selected mode. */
  value: string;
  onValueChange: (key: string) => void;
  /** Collapses the labels and hints, leaving the icons. */
  collapsed?: boolean;
  /** The radio group's accessible name (`"Mode"` in English). */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface SidebarItemProps {
  icon?: BloomIconComponent;
  /** An avatar or other visual in place of the icon. Kept visible while collapsed. */
  leading?: ReactNode;
  label: string;
  /** Secondary information under the label. Hidden with the label on collapse. */
  description?: string;
  /** Accent selection is the default; neutral uses the sidebar's tertiary surface. */
  selectedAppearance?: 'accent' | 'neutral';
  ref?: Ref<ComponentRef<typeof View>>;
  disabled?: boolean;
  nativeID?: string;
  accessibilityLabel?: string;
  'aria-expanded'?: boolean;
  'aria-haspopup'?: 'menu' | 'dialog' | 'listbox' | 'tree' | 'grid';
  'aria-describedby'?: string;
  /**
   * The row's size. Inside a `Sidebar` it is inherited from the panel — pass
   * it only for a row standing on its own.
   */
  size?: SidebarSize;
  href?: string;
  /** Sits at the row's end while expanded; over the icon's top-end corner while collapsed. */
  badge?: ReactNode;
  /**
   * The badge shown over the icon while collapsed, when it should differ from
   * `badge` — e.g. a capped count (`max={99}`) that fits the square. Defaults
   * to `badge`.
   */
  collapsedBadge?: ReactNode;
  /** Web: a shortcut hint at the row's end, shown on hover. Binding it is the `Sidebar`'s job. */
  shortcut?: string;
  selected?: boolean;
  /** Icon-only square matching the sidebar size (40px for md). */
  collapsed?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  /** Secondary touch action. Also expose it through a keyboard-accessible menu. */
  onLongPress?: (event: GestureResponderEvent) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A fixed top toolbar row whose search expands across the adjacent action slots. */
export interface SidebarToolbarProps {
  actions?: ReadonlyArray<ReactNode>;
  search: {
    /** Another search location owns the shared editor; keep only the toolbar trigger. */
    triggerOnly?: boolean;
    value: string;
    onValueChange: (value: string) => void;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    accessibilityLabel?: string;
    placeholder?: string;
    closeLabel?: string;
  };
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface SidebarRailItemProps {
  /** Keep the accessible name while hiding the visual caption. Default visible. */
  labelVisibility?: 'visible' | 'hidden';
  /** Selected pill, or emphasis on the glyph alone. Default pill. */
  selectedAppearance?: 'pill' | 'icon';
  icon: BloomIconComponent;
  /** The glyph while selected (e.g. the filled icon); defaults to `icon`. */
  activeIcon?: BloomIconComponent;
  label: string;
  href?: string;
  /** Sits over the indicator's top-end corner (top-right in LTR). */
  badge?: ReactNode;
  selected?: boolean;
  onPress?: () => void;
  /** Secondary touch action. Also expose it through a keyboard-accessible menu. */
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * - `panel`  the floating sidebar: account, quick search, rows, theme toggle,
 *            team or plan card; collapsible
 * - `rail`   an 80px navigation rail: icon over label, items centred, the
 *            selected icon on a 48 × 32 pill. Navigation only
 */
export type SidebarVariant = 'panel' | 'rail';

/**
 * The panel's own SURFACE — what the sidebar looks like as an object on the
 * page, independent of what it contains. It is the axis two apps differ on
 * most: the same rows read as a different product behind a different edge.
 *
 * - `card` (default) the floating panel: shared panel radius (28 by default), a hairline and the panel
 *   shadow, on the panel fill. A sidebar that sits IN the page.
 * - `plain` no edge at all — no radius, no border, no shadow: the rows sit
 *   straight on the page. The social/reader look, and what a revealed mobile
 *   drawer uses.
 * - `docked` a column flush to the window's edge: no radius, one hairline on
 *   the INNER edge only, the panel fill, and it stretches the full height.
 *   The workspace look (a channel list, a file tree).
 */
export type SidebarSurface = 'card' | 'plain' | 'docked';

/**
 * How big the rows are, and with them the panel. One axis, three rungs, every
 * measurement in `SIDEBAR_METRICS`:
 *
 * - `sm`  a 30px square, an 18px glyph, `body-2-medium`; 232 expanded, 46 collapsed
 * - `md` (default) 40 / 22 / `headline-medium`; 260 expanded, 56 collapsed
 * - `lg`  44 / 24 / `title-3-medium`; 300 expanded, 60 collapsed — the
 *   destination-first rail a social app reads with at arm's length
 */
export type SidebarSize = 'sm' | 'md' | 'lg';

/** A row in the team or account menu. */
export interface SidebarMenuItem {
  key: string;
  label: string;
  /** The glyph before the label. */
  icon?: BloomIconComponent;
  /**
   * An avatar before the label, in place of `icon`: a row that IS a workspace
   * or a person (a switcher's choices).
   */
  avatar?: SidebarAvatar;
  /** A second line under the label ("Personal", "Admin"). */
  description?: string;
  badge?: string | number;
  selected?: boolean;
  /** `destructive` paints the row in the danger role: sign out, leave. Defaults to `neutral`. */
  tone?: 'neutral' | 'destructive';
  href?: string;
  onPress?: () => void;
}

export interface SidebarMenuGroup {
  /** Optional controls below the group rows (for example, appearance settings). */
  content?: ReactNode;
  id: string;
  /** Section label above the rows ("Company"). */
  label?: string;
  /**
   * `single` makes the group a choice of one — the workspaces to switch
   * between: the rows are radios and the `selected` one carries a check.
   */
  selection?: 'single';
  items: SidebarMenuItem[];
}

/** The team card at the bottom of the rail and the menu it opens. */
export interface SidebarTeam {
  name: string;
  email?: string;
  avatar?: SidebarAvatar;
  groups?: SidebarMenuGroup[];
  /** Footer line: product name and an optional version chip. */
  footer?: { label: string; version?: string };
  /** Names the menu the card opens. Default `` `${name} menu` ``. */
  menuLabel?: string;
}

export interface SidebarAccountUser {
  id: string;
  name: string;
  avatar?: SidebarAvatar;
  selected?: boolean;
  onPress?: () => void;
}

/**
 * The brand at the top of the sidebar. Give a mark, a wordmark or both.
 */
export interface SidebarLogo {
  /**
   * The mark (a logo glyph, an SVG, an image). Centred in a 36 × 36 box and
   * kept while the sidebar is collapsed; size it yourself — 24–28px reads right.
   */
  icon?: ReactNode;
  /**
   * The wordmark beside the mark, hidden while collapsed. A string renders as
   * the product name in `headline-semibold`; anything else renders as given.
   */
  wordmark?: ReactNode;
  /** Link target (a real anchor on web). On native, pass `onPress` too. */
  href?: string;
  /** Called on press — a router's navigation to home, say. */
  onPress?: () => void;
  /** The logo's accessible name. Defaults to a string `wordmark`. */
  accessibilityLabel?: string;
}

export interface SidebarLogoViewProps {
  logo: SidebarLogo;
  /** Collapses the wordmark, keeping the mark. */
  collapsed?: boolean;
  /** Renders the mark only (the navigation rail). Defaults to true. */
  showWordmark?: boolean;
  testID?: string;
}

/** The account switcher at the top of the rail and the menu it opens. */
export interface SidebarAccount {
  name: string;
  /**
   * A second line: the email or handle. The card form (`teamPlacement="topToolbar"`
   * puts the account at the foot) draws it under the name, and the menu heads
   * with the avatar, name and this line in that form.
   */
  email?: string;
  avatar?: SidebarAvatar;
  /**
   * Rows after "Users with access" and before the add/manage actions: the
   * account's own pages, legal links, sign out.
   */
  groups?: SidebarMenuGroup[];
  /** "Users with access". */
  users?: SidebarAccountUser[];
  usersLabel?: string;
  onAddUser?: () => void;
  onManage?: () => void;
  addUserLabel?: string;
  manageLabel?: string;
  /** Names the menu the switcher opens (`"Account menu"` in English). */
  menuLabel?: string;
}

/**
 * How an identity menu's trigger is drawn:
 *
 * - `switcher` the top toolbar's trigger: avatar, name and an up/down chevron, a
 *   hover pill drawn outside its box; the menu opens top-aligned
 * - `card`     the foot's card: a filled, rounded row with the avatar, name and
 *   second line, and a chevron chip; the menu opens bottom-aligned
 */
export type SidebarIdentityForm = 'switcher' | 'card';

export interface SidebarTeamMenuProps {
  team: SidebarTeam;
  /** Defaults to `card`; a `Sidebar` with `teamPlacement="topToolbar"` draws `switcher`. */
  form?: SidebarIdentityForm;
  collapsed?: boolean;
  /** Switcher form: suppresses the hover pill until the pointer next leaves (set after expanding). */
  suppressHover?: boolean;
  onHoverSuppressionEnd?: () => void;
  /** Switcher form: background of the 32px avatar (the flat mobile variant repaints it). */
  avatarBackground?: string;
  /** Repaints the expanded card (the flat mobile variant). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface SidebarUserMenuProps {
  account: SidebarAccount;
  /** Defaults to `switcher`; a `Sidebar` with `teamPlacement="topToolbar"` draws `card`. */
  form?: SidebarIdentityForm;
  collapsed?: boolean;
  /** Suppresses the hover pill until the pointer next leaves (set after expanding). */
  suppressHover?: boolean;
  onHoverSuppressionEnd?: () => void;
  /** Background of the 32px avatar (the flat mobile variant repaints it). */
  avatarBackground?: string;
  /** Repaints the card form (a `plain` panel sits it on the panel colour). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface SidebarContextualTopToolbar {
  title: ReactNode;
  leading?: ReactNode;
  actions?: ReactNode;
}

export interface SidebarProps {
  /**
   * Replaces the account/logo top toolbar row (logo, account, the collapse control). The panel still
   * owns its fixed chrome and scroll area. `false` draws no top toolbar row at all.
   */
  topToolbar?: ReactNode | ((state: { collapsed: boolean }) => ReactNode);
  /**
   * Replace the expanded TopToolbar's identity and add actions, while keeping the sidebar's
   * collapse or drawer-close control. The normal identity returns in a collapsed panel.
   * `topToolbar` takes precedence when it replaces the whole row.
   */
  contextualTopToolbar?: SidebarContextualTopToolbar;
  /**
   * A sticky row UNDER the top toolbar, above the modes and quick search: the top toolbar (logo, account,
   * collapse control) stays. A conversations sidebar puts its search and tools here.
   */
  toolbar?: ReactNode | ((state: { collapsed: boolean }) => ReactNode);
  /** Expanded panel inset, also used to measure app-owned scroll content. Defaults to the size's inset. */
  contentPadding?: number;
  /**
   * `center` is the preset that centres the logo, the destinations and the primary action as one
   * group in the room above the persistent bottom toolbar; `start` (default) pins the logo at the top and
   * the primary action above the bottom toolbar. Say `arrangement` for a part-by-part choice.
   */
  contentAlignment?: 'start' | 'center';
  /**
   * Where each part sits, overriding what `contentAlignment` implies: the logo pinned at the top
   * or grouped with the destinations, the primary action pinned above the bottom toolbar or grouped with
   * them. The controls (collapse, mode toggle) are always pinned at the top and the `bottomToolbar` at
   * the bottom. Panel variant; a rail keeps its own column.
   */
  arrangement?: SidebarArrangement;
  /** App-owned destination content after the built-in rows/tree, inside the same
   * scroll viewport. Hidden and noninteractive while collapsed; remains mounted
   * so pagination and disclosure state survive. Not rendered in variant="rail".
   * Compose rows here, never another ScrollView. Quick search filters only the
   * built-in items/tree; disable it when your content owns search.
   */
  content?: ReactNode;
  /** Observes the whole-sidebar viewport after Bloom updates its edge fades.
   * Useful for loading another page of history. No separate scroll owner.
   */
  onScroll?: ScrollViewProps['onScroll'];
  /** Additional sticky bottom content inside the shared sidebar scroll viewport.
   * Receives the rendered state: true in a rail, false in a mobile panel.
   * Existing account/theme/team controls remain; omit account when supplying your own account bottom toolbar.
   */
  bottomToolbar?: ReactNode | ((state: { collapsed: boolean }) => ReactNode);
  /** Persistent primary action below destinations. Its label collapses to a named icon button. */
  primaryAction?: {
    label: string;
    icon: BloomIconComponent;
    onPress: (event: GestureResponderEvent) => void;
    disabled?: boolean;
  };
  /**
   * Where `primaryAction` sits. `bottom` (the default) is the sticky bottom toolbar, below the destinations.
   * `top` draws the same button in the fixed top toolbar, under the top toolbar row and `toolbar` and above the
   * modes and search, so the app's main command (Compose, New post) leads the sidebar. `variant="rail"`
   * keeps it at the bottom.
   */
  primaryActionPlacement?: 'bottom' | 'top';
  /** Defaults to `panel`. */
  variant?: SidebarVariant;
  /** Rail captions; hidden retains accessible names and native browser tooltips. */
  railLabels?: 'visible' | 'hidden';
  /** Rail selection uses an accent pill by default, or only an emphasized icon. */
  railSelection?: 'pill' | 'icon';
  /** Rail width, owned by the navigation layout. Default 80, minimum 64. */
  railWidth?: number;
  /** Primary navigation rows. */
  items?: SidebarNavItem[];
  /**
   * A mode switcher under the top toolbar (Search / Computer): a vertical segmented
   * control of icon + label rows. Rendered when given; see `SidebarModeSwitcher`.
   */
  modes?: ReadonlyArray<SidebarMode>;
  /** Compact two-mode switch, or the default labeled segmented control. */
  modesPresentation?: SidebarModeSwitcherProps['presentation'];
  /** Key of the selected mode. */
  mode?: string;
  onModeChange?: (key: string) => void;
  /** The mode group's accessible name (`"Mode"` in English). */
  modesLabel?: string;
  /** Rows pinned to the bottom above the team card (Support, Settings). */
  secondaryItems?: SidebarNavItem[];
  /** Key of the selected row. */
  selected?: string;
  /**
   * Called when a row with `href` is pressed. When provided on web, the
   * browser's own navigation is prevented, so a router can take over.
   */
  onNavigate?: (item: SidebarNavItem) => void;

  /** Controlled collapsed state. */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Disable the collapse control while the containing layout requires its current size. */
  collapseDisabled?: boolean;

  /** Rendered inside a mobile drawer: always expanded, close button instead of collapse. */
  mobile?: boolean;
  onClose?: () => void;
  /**
   * The height of the window's controls' room at the top of this panel
   * (`@oxy.so/bloom/window`), when the panel sits in the window's top leading
   * corner. The panel's content starts below it, and the band is a window drag
   * region. `AppShell` sets it on its in-flow sidebar; a `render` sidebar
   * receives it with the rest of its props. Default 0.
   */
  windowControlsRoom?: number;

  /** The landmark's accessible name (`"Sidebar"` in English). */
  accessibilityLabel?: string;
  /** Names the collapse control while expanded (`"Collapse sidebar"` in English). */
  collapseLabel?: string;
  /** Names the same control while collapsed (`"Expand sidebar"` in English). */
  expandLabel?: string;
  /** Names the `mobile` close button (`"Close sidebar"` in English). */
  closeLabel?: string;
  /** Expanded width fills the container instead of the size's own width. */
  fluid?: boolean;
  /** The panel's edge. Defaults to `card`. */
  surface?: SidebarSurface;
  /**
   * Which inline edge the scrolling area's scrollbar sits on. `end` (default) is the right edge in
   * LTR; `start` moves it to the left (right in RTL), away from the neighbour of a flush `plain`
   * sidebar. Web only: a native indicator is the system's and stays where the platform draws it.
   */
  scrollbarSide?: ScrollAreaScrollbarSide;
  /** The row size, and the panel width that follows it. Defaults to `md`. */
  size?: SidebarSize;

  /** Shows `ThemeToggle` above the secondary rows. Defaults to true. */
  showThemeToggle?: boolean;
  /** Quick search over the rows. Defaults to true. */
  showSearch?: boolean;
  /** Controlled quick-search text; also lets app-owned content filter the same query. */
  searchQuery?: string;
  onSearchQueryChange?: (query: string) => void;
  /** Shortcut hint on the quick-search button. Defaults to "⌘L". */
  searchShortcutLabel?: string;
  /** Binds ⌘L / Ctrl+L on web. Defaults to true. */
  searchShortcut?: boolean;
  /** Names the quick-search button (`"Quick Search"` in English). */
  searchLabel?: string;
  /** Names the search button in a flat `mobile` top toolbar (`"Search"` in English). */
  searchButtonLabel?: string;
  /** Placeholder. Defaults `"Search navigation…"`, or `"Search..."` in a flat `mobile` top toolbar. */
  searchPlaceholder?: string;
  /** Names the search field (`"Filter navigation"` in English). */
  filterLabel?: string;
  /** Names the button that clears and closes the search (`"Clear navigation search"` in English). */
  clearSearchLabel?: string;
  /** (`"No results"` in English). */
  noResultsLabel?: string;

  /**
   * The brand at the top: a mark and/or a wordmark. In the panel it takes the
   * top toolbar row beside the collapse control — the account switcher, if given
   * too, moves to its own row under it. The rail shows the mark above its
   * items.
   */
  logo?: SidebarLogo;
  account?: SidebarAccount;
  team?: SidebarTeam;
  /**
   * Which identity leads. `bottomToolbar` (the default): the account switcher heads
   * the panel and the team is the card at its foot — a product whose person
   * comes first. `topToolbar`: the team (the workspace you are in) is the switcher
   * at the top and the account becomes the card at the foot — a workspace app,
   * where changing workspace is the first thing in the panel.
   */
  teamPlacement?: 'topToolbar' | 'bottomToolbar';

  /**
   * Labelled sections under the primary rows: each lists its own rows directly
   * (a "Recently viewed" list) and/or expandable folders (the AI chat's
   * "Repositories", a user's saved folders). One section or several, in order.
   * Quick search filters them too. With a tree, the top toolbar and search stay put
   * and only the rows scroll. Hidden while collapsed.
   */
  tree?: SidebarTree | ReadonlyArray<SidebarTree>;
  /** Content that scrolls above the expanded tree sections, such as pinned destinations. */
  beforeTree?: ReactNode;
  /** Key of the selected tree row, in any section. */
  selectedTreeItem?: string;
  /**
   * A tree row was pressed. `folder` is the row's folder, absent for a row
   * listed directly under its section label.
   */
  // Method form keeps an existing `(item, folder: SidebarTreeFolder) => …`
  // handler assignable now that `folder` can be absent.
  onTreeItemPress?(item: SidebarTreeItem, folder?: SidebarTreeFolder): void;
  /**
   * A `draggable` tree row was dropped. Enables dragging: on web the row is
   * an HTML drag source; on touch a long press lifts it and it follows the
   * finger. Native also offers the moves as accessibility actions and web as
   * Alt+Shift+Arrow keys on the focused row. The sidebar only reports where
   * the row landed; the app moves it (and re-renders the tree).
   */
  onTreeItemDrop?(drop: SidebarTreeDrop): void;
  /** The plan card at the foot of the rail, in place of the team card. */
  plan?: SidebarPlan;

  /** Getting-started card below navigation and above content. Hidden in a collapsed panel or rail. */
  onboarding?: SidebarOnboardingCardProps;

  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A row of a tree section, directly under its label, inside a folder or under another row. */
export interface SidebarTreeItem
  extends Pick<
    import('../list/types').ListCommonProps,
    | 'checked'
    | 'onCheckedChange'
    | 'selecting'
    | 'selectionLabel'
    | 'renderSelectionIndicator'
    | 'contextMenu'
    | 'disabled'
  > {
  /** Secondary controls beside the row, never nested inside its press target. */
  actions?: ReactNode;
  /**
   * `hover`: on a pointer device the actions show while the row is hovered or
   * holds focus (a page tree's add and more buttons); touch always draws them.
   * Defaults to `always`.
   */
  actionsVisibility?: 'always' | 'hover';
  /** Warm navigation data on hover/touch and before selection. */
  onPrefetch?: () => void;
  /** Secondary touch action. On a `draggable` row it fires when a lifted row is let go where it was. */
  onLongPress?: () => void;
  /** An action row ("Browse teamspaces"): called on press, before `onTreeItemPress`. */
  onPress?: () => void;
  key: string;
  label: string;
  /**
   * A line under the label, one line and truncated, as a conversation row's last message is.
   * The row takes two lines; without it, one.
   */
  description?: string;
  /** A glyph before the label, in the row's icon colour. */
  icon?: BloomIconComponent;
  /**
   * Anything else before the label in place of `icon` — an emoji, an image — in
   * the same 20px box (`tree.icon`), or a taller one (`tree.avatar`, 36px at the default size)
   * when the row has a `description`: a contact's picture.
   */
  leading?: ReactNode;
  /** A short chip at the row's end (the right in LTR), e.g. a relative time (`34m`, `now`). */
  meta?: string;
  /** Link target (a real anchor on web). */
  href?: string;
  /**
   * Draws the row selected whatever `selectedTreeItem` says — the same page
   * listed in two sections (a favourite and its place) under two keys.
   */
  selected?: boolean;
  /**
   * Rows under this one, one indent deeper, to any depth (pages in pages). The
   * row gains a disclosure; its state is `open` / `defaultOpen` /
   * `onOpenChange`.
   */
  items?: ReadonlyArray<SidebarTreeItem>;
  /** Draws the disclosure with no `items` too (a page with nothing in it yet). */
  expandable?: boolean;
  /** Under an open row that has no `items` ("No pages inside"). */
  emptyLabel?: string;
  /** Controlled disclosure. */
  open?: boolean;
  /** Open on first render. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The row can be dragged (`onTreeItemDrop` on the sidebar). */
  draggable?: boolean;
  /** Rows may be dropped INSIDE this one. Defaults to true. */
  droppable?: boolean;
  /**
   * `false`: nothing lands before or after this row — a container among
   * containers (a teamspace's row, whose neighbours are teamspaces, not pages):
   * a row dropped on it goes inside. Defaults to true.
   */
  dropBeside?: boolean;
  /**
   * The row takes drops from any application (`DropZone`), as a Finder
   * sidebar place takes files: what it accepts, its actions and `folder`, and
   * its callbacks. While a drag it would take is over it, the row is drawn as
   * Finder draws a sidebar row under a drag, the accent's rounded highlight
   * with its label and glyph in the accent's foreground. The sidebar's own row
   * drags (`draggable`, `onTreeItemDrop`) are unchanged.
   */
  drop?: SidebarTreeItemDrop;
}

/** What a tree row takes dropped on it: `DropZone`'s props but its style and children. */
export type SidebarTreeItemDrop = Omit<DropZoneProps, 'style' | 'children' | 'testID'>;

/**
 * Where a dragged tree row landed: `before` or `after` `target` (as its
 * sibling), or `inside` it (as its last child). With no `target` the row was
 * dropped on the section's label: `inside` the section, after its last row.
 */
export interface SidebarTreeDrop {
  item: SidebarTreeItem;
  /** The section the row was dragged from. */
  from: SidebarTree;
  target?: SidebarTreeItem;
  position: 'before' | 'inside' | 'after';
  /** The section it landed in. */
  section: SidebarTree;
}

export interface SidebarTreeFolder {
  /** Secondary controls beside the disclosure, such as edit/create menus. */
  actions?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  key: string;
  label: string;
  items: ReadonlyArray<SidebarTreeItem>;
  /** Expanded on first render. */
  defaultOpen?: boolean;
}

/** One labelled section of the sidebar's tree. */
export interface SidebarTree {
  /** Identity among several sections; defaults to `label`. */
  key?: string;
  /** Collection actions, e.g. create a project, beside the section label. */
  actions?: ReactNode;
  /** The section label, e.g. `Repositories`. */
  label: string;
  /**
   * Rows listed directly under the label, before any folders — a section that
   * IS its list (`Recently viewed`). Same row, selection, meta, actions, link
   * and prefetch behaviour as a folder's rows.
   */
  items?: ReadonlyArray<SidebarTreeItem>;
  /** Expandable folders, for collections the user made (saved folders). */
  folders?: ReadonlyArray<SidebarTreeFolder>;
  /** `hover` reveals `actions` on hover or focus on a pointer device, as a row's can. */
  actionsVisibility?: 'always' | 'hover';
  /**
   * The label becomes a disclosure that shows and hides the section's rows;
   * its state is `open` / `defaultOpen` (true) / `onOpenChange`.
   */
  collapsible?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The rows are loading: a quiet "Loading…" line stands in for them. */
  loading?: boolean;
  /** The rows failed to load: this message, announced as an alert, stands in for them. */
  error?: string;
  /** Shown when the section has no rows. Without it an empty section is not drawn. */
  emptyLabel?: string;
  /**
   * `false`: nothing can be dropped into this section (a read-only list that is
   * shared with you). Defaults to true when the sidebar takes drops.
   */
  droppable?: boolean;
}

export interface SidebarFolderProps {
  folder: SidebarTreeFolder;
  /** Controlled expansion. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Hold the folder open regardless (a search is filtering it). */
  forceOpen?: boolean;
  selectedItem?: string;
  onItemPress?: (item: SidebarTreeItem, folder: SidebarTreeFolder) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** The plan card: an avatar, the workspace and its plan, and an action button. */
export interface SidebarPlan {
  name: string;
  /** The plan line under the name, e.g. `Pro Plan`. */
  plan: string;
  avatar?: SidebarAvatar;
  /** (`'Upgrade'` in English). */
  actionLabel?: string;
  onAction?: () => void;
}

export interface SidebarPlanCardProps {
  plan: SidebarPlan;
  /** The 36px avatar-only form for a collapsed rail. */
  collapsed?: boolean;
  /** Repaints the card (the flat variant sits it on the panel colour). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** An app-owned task. Pressing starts its flow; only `completed` removes it from the card. */
export interface SidebarOnboardingStep {
  key: string;
  label: string;
  completed?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}

export interface SidebarOnboardingCardProps {
  title: string;
  /** Product mark or avatar, centred in a decorative 20px slot. */
  leading?: ReactNode;
  steps: ReadonlyArray<SidebarOnboardingStep>;
  /** Number of incomplete steps shown, in caller order. Default 2. */
  visibleCount?: number;
  /** Opens the welcome flow from the top toolbar; without it the title is static. */
  onPress?: () => void;
  /** Opens the full guide. Omit to hide the bottom toolbar action. */
  onSeeAll?: () => void;
  /** Localized "See all" by default. */
  seeAllLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
