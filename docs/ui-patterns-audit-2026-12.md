# UI patterns audit (2026-12-13)

The owner's reference screens (a glass confirmation dialog, group chats with a share sheet, selection editing, result cards,
place sheets, a glass tab bar with a mini player, a banking home) against what Bloom and BloomUI already draw. Each pattern is
**exists** (the component that draws it), **partial** (what is missing) or **missing**. "Draws" means a renderer on the DOM and
Android at least; a node that is only in `compiler/spec/language.json`, with no renderer, stops a build at B0960 and counts as missing.

Every new piece is built on the existing bases: the one glass (the top toolbar's controls, ADR 0014/0015), the one `Button`
told apart by its tint (being unified onto that glass now), concentric corners, the spacing scale, tokens only, flow layout, no
shadows. Nothing here adds a glass, a blur, a tint of its own or a button style.

## 1. Confirmation dialog on glass

| Piece | Component | Status |
|---|---|---|
| Panel on the glass, title, message | `Dialog` (`.title`, `.message`, `.presented`), `Alert` | exists: the panel is `.bl-glass` on the web, `bloomSheetGlass` on Android, the overlay glass on SwiftUI |
| Rich body with inline bold | `Text("a") + Text("b").weight(.semibold)` runs, or `InlineMarkdown`, as the dialog's content | exists |
| Full-width stacked buttons | `.buttons([dialogButton(...)])`, a column of `lg` Buttons 8 apart on all three | exists |
| Secondary (neutral) button beside Cancel and a filled destructive one | `dialogActionColor`: `default` (accent solid), `cancel` (neutral subtle), `destructive` | partial: no neutral, non-cancel action; follows the Button unification (tints, not styles) |
| Header art: avatar → avatar with a chevron, avatar with a corner badge | `Avatar`, `Alert.icon()` (alert only) | partial: no header slot on `Dialog`, and no avatar badged with another picture (`Badge` holds a count or a label) |

## 2. Share sheet

| Piece | Component | Status |
|---|---|---|
| The sheet | `BottomSheet` / `.sheet()` | exists |
| Target row (icon, title, link) | `ListItem` with `.prefix`, `.supporting` | exists |
| People row (avatar, name, app badge; a group as a cluster with "3 People") | `Avatar`, `AvatarGroup(...).layout(.cluster)`, `ChipRow`-style scrolling row | partial: no tile (picture over a two-line caption) and no picture badge |
| Apps row and actions row (round icon tiles with labels) | none | missing: a round Button over its caption, in a sideways row |
| Hand-off to the system | `share(url:title:text:)` (stdlib `Browser`) | exists; the in-app sheet never draws other apps' marks: its targets are the app's |

## 3. Sidebar sections

| Piece | Component | Status |
|---|---|---|
| Sections with headings | `Sidebar` + `TreeSection` (`label`, `actions` at the heading) | exists |
| Avatar stack at a row's end | `TreeItem.actions` holding an `AvatarGroup` | exists (the row's trailing slot; `actionsOnHover: false` keeps it shown) |
| Profile row at the foot | `Sidebar.footer` | exists |

## 4. Chat

| Piece | Component | Status |
|---|---|---|
| Reactions under bubbles | `ThreadBubble.reactions`, `onReact` | exists |
| Sender names and avatars in group chats | `ThreadReplyIdentity` (portrait 20 and name over a run) | exists |
| Inline map with rating pins, and a place mini-card | `MapPriceMarker`, `PlaceCard`, `PlaceHours`… | missing: spec-only nodes and no map view on any runtime (needs a map provider decision) |

## 5. Selection toolbar over rich text

| Piece | Component | Status |
|---|---|---|
| Document card with a title and copy and mail actions | `Card` + `CardHeader`, `TopToolbar(...).presentation(.section)` | exists |
| Editable rich text (bold, italic, lists) | `TextEditor` (plain text), `runtime/editor-model` (headless, TypeScript) | missing: no rich text editing node |
| Floating toolbar anchored on the selection (Quick edit ⌘K, B, I, Text ▾) with a hint | `ButtonGroup`, `Kbd`, `Menu`, `Tooltip`; `Popover` anchors on a view | partial: the parts exist; anchoring on a text range does not (needs a runtime primitive on the three platforms) |

## 6. Result and widget cards

| Piece | Component | Status |
|---|---|---|
| Unit converter (big value, unit picker, divider) | `Card`, `TextField`, `Picker`, `Divider` | partial: composable, no shared card |
| Schedule list (logo, name, date and time, dividers) | `GroupedSection(...).separator(.line)`, `ListItem` | exists as composition |
| Reply action row (copy, read aloud, thumbs, regenerate, share) | `ActionBar` + `Action`; Gemies' SDK draws its own votes | partial: no shared reply-actions row in `Conversation` |

## 7. Entity and place cards

| Piece | Component | Status |
|---|---|---|
| Inline image strip, peeking | `MediaShelf`, `ScrollView(.horizontal)` | exists |
| Full-bleed image carousel | `Pager`; `Carousel` (#1985, centred restack) | exists (`Pager`) |
| Close ✕ on glass | `Button(Icon(.close)).iconOnly().shape(.circle)` on the toolbar glass | exists |
| Chip row: filled Directions, outline Website and Call | `ChipRow`, `Chip(...).style(.solid / .outline)` | exists |
| Info rows with an expandable section (open hours) | `GroupedSection`, `GroupedSectionCollapse`, `Collapsible` | exists |
| The sheet as one piece | `PlaceCard(.detail)` | partial: spec only; no shared entity sheet |

## 8. Tab bar as a glass island

| Piece | Component | Status |
|---|---|---|
| Tabs in one glass capsule, the selected one on a capsule highlight | `BottomBar(...).style(.glass)` | exists (web, Android, SwiftUI) |
| Separate round search button beside it | `BottomBar.action(...)` (a `FAB`, accent `glassProminent`) | partial: the slot exists; a neutral round search beside the capsule, at its height, is not a documented role |
| Mini player floating above the bar | `MediaDock` (a docked video in the wide context column) | missing on compact windows: no accessory slot above the bar; coordinate with the bottom toolbar's visibility rework in `AppShell` |

## 9. Hero and dashboard

| Piece | Component | Status |
|---|---|---|
| Top row: avatar, search capsule, two round icon buttons | `TopToolbar` `.toolbarLeading(Avatar)`, `Search`, `.toolbar(Button…)` | exists |
| Gradient hero with a centred figure and an "Accounts" pill | `LinearGradient`, `Text` (display ramp), `Button` | partial: composable, no shared hero |
| Page dots | `CarouselDots`; `Carousel(...).dots()` | missing: spec-only (no DOM, Android or SwiftUI renderer); `Pager` draws none |
| Round action buttons with labels underneath | none | missing: the same tile as the share sheet's actions |
| Grouped list card with leading logos, trailing amounts and a "See all" foot | `GroupedSection(.filled)`, `GroupedSectionItem` (`.leadingView`, `.value`) | partial: no action at the section's foot (`.caption` is text) |
| Section heading with a trailing + | `TopToolbar(...).presentation(.section)`, `MediaShelfHeader` | exists |

## What to build

In this order, each one a BloomUI module with its page, signatures, tests and a gallery example, shipped through the queue:

1. **Dialog**: a header slot on `Dialog` and a neutral action; an avatar badged with a second picture.
2. **Action tile** (a round `Button` over its caption) and a **tile row**: shared by the share sheet and the dashboard.
3. **Share sheet**: target row, people row (tiles, groups as clusters), the app's targets, actions; the system share as its last target.
4. **Tab bar island**: the neutral round search beside the capsule and the accessory above the bar (the mini player), on the bottom
   toolbar's visibility rework, not beside it.
5. **Reply actions row** in `Conversation`.
6. **Entity sheet**: `Pager` with dots, close on glass, chip row, info rows with a collapsible one.
7. **Dashboard parts**: page dots renderer, hero, a grouped section's foot action.

Needs a decision before building: the selection toolbar (a text-range anchor and rich text editing on three runtimes) and the map
card (a map provider).
