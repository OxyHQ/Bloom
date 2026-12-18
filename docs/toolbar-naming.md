# Toolbar naming

A bar at the top or the bottom of a screen is a **toolbar**: a *top toolbar* or a *bottom toolbar*.
Bloom never calls such a bar a header or a footer. The word `header` stays only for the contents of
something (a table column, a card section, a list's first row, a dialog's own title row) and for the
platform's own words (HTML `<header>`, `role="header"`, react-navigation's `headerShown`).

This is a clean cut: the old names have no alias, no deprecated re-export and no `exports` entry.
Bloom has not been published under them. `BottomBar` / `bottom-bar` / `tab-bar` is the tab bar and
keeps its name: Apple tells tab bars and toolbars apart, and so does Bloom.

## Renamed

| Before | After |
| --- | --- |
| `PageHeader`, `src/page-header`, `@oxy.so/bloom/page-header` | `TopToolbar`, `src/top-toolbar`, `@oxy.so/bloom/top-toolbar` |
| `PageHeaderBase`, `PageHeaderIdentity`, `PageHeaderHistory`, `PageHeaderTitleInput`, `PageHeaderMedia` | `TopToolbarBase`, `TopToolbarIdentity`, `TopToolbarHistory`, `TopToolbarTitleInput`, `TopToolbarMedia` |
| `HeaderActions`, `HeaderAction`, `HeaderActionsBase`, `usePageHeaderActionWidth` | `ToolbarActions`, `ToolbarAction`, `ToolbarActionsBase`, `useTopToolbarActionWidth` |
| `PageFooter`, `src/page-footer`, `@oxy.so/bloom/page-footer` | `BottomToolbar`, `src/bottom-toolbar`, `@oxy.so/bloom/bottom-toolbar` |
| `PageFooterProvider`, `usePageFooterInset` | `BottomToolbarProvider`, `useBottomToolbarInset` |
| `AppShellHeader`, `AiChatHeader`, `AiChatMobileHeader`, `AiChatHeaderInset` | `AppShellTopToolbar`, `AiChatTopToolbar`, `AiChatMobileTopToolbar`, `AiChatTopToolbarInset` |
| `ChatHeader` (chat-screen) | `ChatTopToolbar` |
| `GlassHeader`, `lens/chrome/glass-header` | `GlassTopToolbar`, `lens/chrome/glass-top-toolbar` |
| `GlassToolbar` (the bottom pill bar that already existed) | `GlassBottomToolbar` (it would otherwise collide with the new `GlassTopToolbar` pair) |
| `HeaderDock`, `HeaderDockProvider`, `useHeaderDockInset`, `layout/header-dock` | `ToolbarDock`, `ToolbarDockProvider`, `useToolbarDockInset`, `layout/toolbar-dock` |
| `ScreenHeaderContext`, `ScreenFooterContext`, `FloatingFooter`, `useFloatingFooter` | `ScreenTopToolbarContext`, `ScreenBottomToolbarContext`, `FloatingBottomToolbar`, `useFloatingBottomToolbar` |
| `HeaderPresentation`, `HeaderTone`, `headerPresentation`, `headerTone` | `TopToolbarPresentation`, `TopToolbarTone`, `topToolbarPresentation`, `topToolbarTone` |
| `FooterPinning`, `footerPinning` | `BottomToolbarPinning`, `bottomToolbarPinning` |
| `SettingsHeader*`, `SettingsHeaderPresentation` | `SettingsTopToolbar*`, `SettingsTopToolbarPresentation` |
| `SidebarContextualHeader`, `contextualHeader` | `SidebarContextualTopToolbar`, `contextualTopToolbar` |
| `PanelHeader` (AI chat code and gallery panels) | `PanelTopToolbar` |
| `useWindowHeaderRoom` | `useWindowTopToolbarRoom` |
| `SidebarFooter`-style slots: `renderFooterControls` of `ConversationSidebar` | `renderBottomToolbarControls` |

Props of the shells and containers that carry a bar:

| Before | After |
| --- | --- |
| `header`, `footer` of `Screen`, `AppShell`, `AppShellPanel`, `AppShellPanels` layouts, `AiChatContainer`, `Sidebar`, `Rail`, `ConversationSidebar` | `topToolbar`, `bottomToolbar` |
| `headerPlacement`, `headerHeight`, `headerActions`, `safeArea="header"` | `topToolbarPlacement`, `topToolbarHeight`, `toolbarActions`, `safeArea="topToolbar"` |
| `headerLeading`, `headerIdentity`, `headerTitleAlign`, `headerMenu`, `headerLeft`, `headerRight` of the chat components | `topToolbarLeading`, `topToolbarIdentity`, `topToolbarTitleAlign`, `topToolbarMenu`, `topToolbarLeft`, `topToolbarRight` |
| `teamPlacement="header"` / `"footer"` | `teamPlacement="topToolbar"` / `"bottomToolbar"` |

Bloom Language and the native runtimes follow the same names:

| Before | After |
| --- | --- |
| node `Header(title)` (the screen's bar; it renders as Bloom's `PageHeader`) | node `TopToolbar(title)` |
| node `PageFooter(...)` | node `BottomToolbar(...)` |
| modifiers `.header()`, `.footer()`, `.headerPlacement()`, `.initialHeaderHeight()`, `.initialFooterHeight()` | `.topToolbar()`, `.bottomToolbar()`, `.topToolbarPlacement()`, `.initialTopToolbarHeight()`, `.initialBottomToolbarHeight()` |
| `AiChatHeader`, `AiChatMobileHeader`, `ChatHeader` nodes | `AiChatTopToolbar`, `AiChatMobileTopToolbar`, `ChatTopToolbar` |
| DOM `.bl-page-header`, `.bl-header-*`, `.bl-page-footer`, `.bl-footer-*`, `data-header-placement` | `.bl-top-toolbar`, `.bl-top-toolbar-*`, `.bl-bottom-toolbar`, `.bl-bottom-toolbar-*`, `data-top-toolbar-placement` |
| Kotlin `ScreenChrome(header, footer, headerPlacement, footerPlacement, footerKeyboard)`, `PageHeader`, `PageFooter`, `HeaderIconButton` | `ScreenChrome(topToolbar, bottomToolbar, topToolbarPlacement, bottomToolbarPlacement, bottomToolbarKeyboard)`, `TopToolbar`, `BottomToolbar`, `TopToolbarIconButton` |
| Swift `Header`, `.bloomHeader`, `ScreenFooter`, `.bloomScreenFooter`, `BloomHeaderScrim` | `TopToolbar`, `.bloomTopToolbar`, `ScreenBottomToolbar`, `.bloomScreenBottomToolbar`, `BloomTopToolbarScrim` |

Files and directories moved with `git mv`: `src/page-header`, `src/page-footer`,
`src/app-shell/AppShellHeader.tsx`, `src/chat-screen/ChatHeader.tsx`, `src/ai-chat/AiChatHeaderInset.tsx`,
`src/layout/header-dock.tsx`, `src/lens/chrome/glass-*.tsx`, `docs/page-header.mdx`, `docs/page-footer.mdx`,
`runtime/web/src/{platform/header-*,router/screen-header*,dom/header.ts,dom/page-footer.ts,chrome/page-footer*,entries/page-footer.ts}`,
`crates/native/runtime/{android ProgressiveHeader.kt, ios Nodes/Header.swift, Nodes/ScreenFooter.swift}` and the test files named after them.

## Kept as header or footer

These are sections of content, not bars of a screen.

| Name | Why it stays |
| --- | --- |
| `DialogHeader`, `DialogNavHeader`, `DialogFooter`, `DialogHeaderConfig`, `Dialog` `header` / `footer` props | A dialog's own title row and action row; the dialog is not a screen. The language modifiers `.topToolbar()` / `.bottomToolbar()` still map onto these two props, because the language has one modifier for every container that carries a bar. |
| `CardHeader`, `CardFooter`, `PopoverHeader`, `PopoverFooter`, `SheetFooter`, `bottom-sheet/footer-position` | Sections of a card, a popover or a sheet. |
| `TableHeader`, `DataTable` column `header`, `renderColumnHeader`, `renderColumnFooter`, `renderLaneHeader` | Table, board column and lane headers. |
| `ChatDateHeader`, `CalendarViewHeader`, `PeriodChartHeader`, `ChartHeader`, `ActionCardHeader` | A date separator, a calendar's month row, a chart card's title row. |
| `MediaHeader`, `ProfileHeader`, `CollectionHeader`, `EpisodeHeader`, `AudiobookHeader`, `PodcastShowHeader`, `CoverHeader`, `ListingHeader*`, `src/media-header`, `src/cover-header` | Hero blocks at the top of a page's content. |
| `FilterFooter`, `WizardFooter*`, `SheetFooter` | The action row of a filter sheet or a wizard step. |
| `MailComposeHeader` (To / Cc / Subject block), `NoteEditorHeader` (title and save status above the text) | Forms above a writing surface, not a bar. `FormattingToolbar` (BloomUI's `RichTextEditor`) is the editor's formatting toolbar and is unrelated. |
| `.headerContent()`, `.footerContent()`, `.headerFitsContent()`, `.stickyHeader()`, `.stickyFooter()`, `.stickyHeaders()`, `ListHeaderComponent`, `ListFooterComponent` | The first and last rows of a list or a scroll surface, and react-native's own prop names. |
| `team.footer` of `Sidebar` (product name and version chip), `GroupedSection` `footer`, `EmptyState` `footer`, `List` `header` / `footer`, `Carousel` `header` / `footer`, `arrowsPlacement` tokens, BloomUI `StatCards`' `.footer` look | Content slots of those components. |
| The generic `Header` Text node of a section (`SettingsSection`, `GroupHeader`, `*Header` row parts), `role="header"`, `accessibilityRole="header"`, `.isHeader` | A heading for assistive technology, not a bar. |
| HTML `<header>` / `<footer>` elements | The platform's landmark elements; they now carry the `bl-top-toolbar` / `bl-bottom-toolbar` classes. |
| `headerShown`, `headerBackVisible`, `headerLargeTitle`, `headerTitle`, `headerRight`, `headerTransparent`, `headerShadowVisible` | react-navigation and expo-router option names. |
| HTTP, Intl and file-format headers | Unrelated. |
| `docs/migrating-to-*.mdx`, `docs/adr/*`, `docs/audits/*`, every `CHANGELOG.md` | Historical records of what the names were then. |
| `scripts/lens/sync-from-upstream.sh` | It copies files from the upstream lens repository under their upstream names (`glass-header`, `glass-toolbar`) and renames them on the way in. |

## Decisions the owner may want to review

- The language node `Header` was renamed to `TopToolbar`, not kept as a generic text node: its docs
  and its host (`header-page.tsx`, "Bloom's PageHeader") say it is the screen's bar.
- The modifiers `.header()` and `.footer()` are shared by `Screen`, `Dialog`, `BottomSheet`, `Sidebar`,
  `Rail` and `Group`, so they were renamed for all of them. The Dialog and BottomSheet React props
  keep `header` / `footer`.
- `GlassToolbar` already existed as the bottom pill bar of the lens harness. It became
  `GlassBottomToolbar` so the pair reads `GlassTopToolbar` / `GlassBottomToolbar`.
- `Sidebar` and `Rail` carry `topToolbar` / `bottomToolbar` (the logo and account row on top, the
  account control at the foot), as `ConversationSidebar` carries `renderBottomToolbarControls`.
