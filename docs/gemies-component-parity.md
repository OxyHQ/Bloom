# Gemies component parity

Which of Bloom's components the Gemies screens use, where each is drawn (React only, a shared `.bloom` node that
draws on the DOM and on Kotlin, or Kotlin only), what is left to make the native app look like the web, and how
that is measured. Written 2026-12-05 from `OxyHQ/Gemies` (`packages/app`, `packages/sdk`) and Bloom's compilers.

Use counts are files of the app and the SDK that import the component (895 source files, tests and generated
code left out). State:

- **shared**: a language node that draws on both the DOM and Kotlin from one `.bloom`.
- **Kotlin only**: a node the Kotlin runtime draws and the DOM does not yet (a DOM build reports B0960).
- **DOM only**: a node the DOM draws and Kotlin does not.
- **React only**: no language node; the app draws it with the React component (or imitates it in `.bloom`).
- Parity is **measured** where the harness below has a case, else "not measured" (the look of a shared node is
  held equal to React's on the web by `packages/bloom-language/parity`, but nobody has set Kotlin beside it).

Cost: S a day or less, M a few days, L about a week, XL more than that.

## Inventory, by use

| Component | Used by | State | Left | Cost | Parity (390 dp) |
| --- | --- | --- | --- | --- | --- |
| `Button` | 76 | shared | pill shapes of the sidebar (below) | S | not measured |
| `Text`, `Muted` and the typography | 120 | shared | the fonts are packed on Android and on the web (`App(fonts:)`, measured on both: `app-files-device.mjs`, `web-fonts-chrome.mjs`) | M | **fonts measured** |
| `TextFieldInput`, `Textarea` | 24 | shared (`TextField`, `TextEditor`) | focus in a bottom toolbar was broken on Android (fixed) | done | checked on a device |
| `AgentAvatar`, `AvatarCharacter` | 29 | shared (the preset's still portrait; DOM 2026-12-05) | the live character on both | M | not measured |
| `Dialog` | 14 | shared (DOM `Dialog`, Kotlin host) | none known | S | not measured |
| `Badge`, `Chip`, `ChipRow` | 28 | `Badge`, `Chip` shared (DOM 2026-12-05) | `ChipRow` | S | not measured |
| `EmptyState` | 11 | shared (DOM 2026-12-05) | `.suggestions` on both | S | not measured |
| `TopToolbar` | 11 | shared (chrome modifiers) | edge to edge behind the status bar on pushed screens (below) | M | not measured |
| `Switch`, `Checkbox` | 15 | `Toggle` and `Checkbox` shared (2026-12-05) | none | S | not measured |
| `Card`, `CardHeader`, `CardBody` | 26 | `Card` shared (DOM 2026-12-05) | `CardHeader`, `CardBody`; the web's rounded content card is the reveal drawer's | M | **drawer card measured** |
| `DropdownMenu*`, `Item` | 41 | shared (`Menu`, `Item`) | none known | S | not measured |
| `ListItem`, `Item`, `GroupedSection*` | 30 | shared | none known | S | not measured |
| `SegmentedControl*`, `Tabs` | 12 | `Tabs` shared (DOM bar drawn 2026-12-05) | none known | S | not measured |
| `Search` | 5 | shared | the sidebar's search pill | S | not measured |
| `ConversationSidebar` / `Sidebar` (menu) | 7 | React only; the native app imitates it in `.bloom` | a language node on Kotlin (`conversationSidebar` is in the spec, no emitter); the three pills; icons `plug`, `store`, `shield`, `file-text`, `headset`, `login` | L | **menu measured** |
| `AiChatShell` (the reveal drawer) | 5 | shared spec; Kotlin and the DOM draw it | the DOM's `drawer: reveal` | M | **measured**, below |
| `AiChat*` (bubbles, thread, composer) | 20 | Kotlin: `AiChatUserMessage`, `AiChatAssistantMessage`, `AiChatMessageLine`, `MessageBubble`, `TypingBubble`, `Markdown`, `ChatEmptyState`, `PortableComposer` (slots: `leading`, `modeControl`, `compactModeControl`, `trailing`, `emptyAction`); DOM: `Composer` | DOM nodes for the turns, bubbles and markdown | L | **measured**, below |
| `Avatar`, `AvatarGroup` | 3 | Kotlin only | DOM node | S | not measured |
| `Skeleton`, `SkeletonGroup` | 5 | Kotlin only | DOM node | S | not measured |

| `AiChat*` (bubbles, thread, composer) | 20 | shared: `MessageBubble`, `TypingBubble`, `Markdown`, `Composer`/`ChatComposer` (DOM 2026-12-05); Kotlin only: `ChatEmptyState` | the three `AiChat*` message nodes | L | not measured |
| `Avatar`, `AvatarGroup` | 3 | `Avatar` shared (DOM 2026-12-05) | `AvatarGroup` on the DOM | S | not measured |
| `Skeleton`, `SkeletonGroup` | 5 | shared (DOM 2026-12-05) | none known | S | not measured |
| `Select`, `Field`, `Admonition` | 13 | shared | none known | S | not measured |
| `VirtualList` / `List`, `ResponsiveGrid` | 8 | Kotlin; the DOM draws a scroll | DOM list | M | not measured |
| `CameraPreview` (the composer's `+` menu Camera item; `ImagePicker.launchCameraAsync` in the RN app) | 1 | shared (2026-12-05: CameraX on Android, `getUserMedia` on the DOM) | the app's panel (`BottomSheet` attached, `.presentationCornerRadius(34)`, `.bleed()`); case `camera-panel` | M | not measured |
| `Markdown` / `ReplyMarkdown` | 6 | `Markdown` shared (DOM 2026-12-05, the React parsers) | highlighted code on both | M | not measured |
| `RecordView`, `Store`, `ActionView` (`bloom-data`) | 19 | React only | out of this document's scope: data, not drawing | XL | n/a |

## Target: the design's own screens (Codex session, with fixtures)

The reference is the session's captures (`/Users/nate/Documents/Codex/2026-12-03/v/outputs/`, 45 files), not
`gemies.ai` signed out. They are static images: the app's fixtures web (`EXPO_PUBLIC_ALIA_FIXTURES=1`,
`packages/app/fixtures`) is Expo, and serving it needs an install and a bundle, which this pass did not do, so
the harness takes a capture as the reference (`web.image`, below). What each screen needs, and what the Kotlin
runtime of this branch already has (the host is `bloom build android --target native`; an island is the React Native
route, which is not the goal):

| Screen (captures) | Components | In Kotlin today | Missing for the native host | Cost |
| --- | --- | --- | --- | --- |
| Alia welcome, suggestion cards, composer with `+`, sparkle, voice (`gemies-bienvenida-web-*`, `alia-composer-pixel`, `gemies-composer-alia`) | the card deck, the composer pill, the ambient field | composer: `ComposerBar.generated.kt`, `PortableComposer.generated.kt`, `ComposerParts.kt`, `PowerSelector.generated.kt` (power control) | the deck (React and DOM generated only); the pill's microphone and the magenta send of the design (Android draws a grey arrow); the ambient field behind (item 6 of the app's list) | L |
| Chat and group header with avatars (`gemies-cabecera*`, `gemies-detalle-de-cabecera`) | top toolbar with avatar cluster | `Chrome.kt`/`Navigation.kt` (top toolbar chrome, progressive blur `ProgressiveTopToolbar.kt`), `AvatarGroup.kt`, `AgentAvatar.kt` | `AppLayout`/`AiChatTopToolbar` as nodes on Kotlin (B-unsupported: "until the native host"); the pushed screen's edge to edge top (below) | M |
| Messages, typing, selection, hover (`gemies-conversacion`, `gemies-intercambio`, `gemies-escribiendo`, `gemies-seleccion`, `gemies-hover`) | the AI chat's own messages (`AiChatUserMessage`, `AiChatAssistantMessage`, `AiChatMessageLine`) | `Chat.kt`: `MessageBubble`, `TypingBubble`; `Markdown.kt`. These are the messenger's bubbles, not the AI chat's | the three `AiChat*` message nodes on Kotlin (the user's bubble is a translucent surface on the web and the messenger's `MessageBubble` is the primary colour: measured below); reactions; selection | L |
| Add / Share menu, Bloom menus and sheets (`bloom-menu-hoja-android`, `gemies-menu-web-*`, `bloom-hoja-*`) | `Menu`, `Item`, `BottomSheet`, `Select` | `Controls.kt` (`Menu`), `AnchoredMenu.kt` (new: the panel under the control), `Material.kt` (`GlassRenderer`, `PageLens`), `Sheets.kt`, `SheetGestures.kt`, `GlassPresentation.kt` (the matched-geometry morph, used by sheets) | **the glass menu engine is not connected to the host** (below): the panel is the sheets' glass, not `GlassMenuOverlay`'s morph, rows' icons and the sections' headings are the app's | L |
| Tinted sidebar with pinned gemies, `+` options (`gemies-sidebar-menu-tintado`, `gemies-sidebar-movil`) | `ConversationSidebar`, the reveal drawer | `AiChatShell.kt` (reveal, now measured), glass menu | `conversationSidebar` as a Kotlin node (the three pills, pinned row of avatars, grouped rows, the tint); the app imitates it in `.bloom` meanwhile | L |
| Native navigation bar with blur, drag (`barra-navegacion-*`, `gemies-barra-pixel`) | floating bottom bar, `TabPager` | `Tabs.kt`, `TabsReveal.kt`, `Chrome.kt` (bottom toolbar, optical edge, `Material.kt` lens) | the bar part of the drawer's card (wrap the whole `NavigationStack` in the shell) | S |
| Calls (`gemies-llamando`, `gemies-en-llamada`, `gemies-llamada-minimizada`) | the call screens | nothing | all of it: ring, in call, minimized (Bloom's call components are React) | XL |
| Card stack (`gemies-pila-*`, `gemies-pixel-*`, the welcome deck of `gemies-alia-tarjetas-*`) | the suggestion stack | `SuggestionStack.kt` (new): the deck, its scroll-linked unfolding, snap, cover, focus and accessibility | the island's parts as slots (heading, summary, detail), the keyboard's re-centring; the DOM | M |
| Emoji keyboard (`gemies-emojis-teclado-android`) | composer emoji picker | nothing (`EmojiPicker` is React/DOM) | the picker | M |
| Offline notice (`gemies-aviso-sin-conexion`) | the connection frame | `ConnectionFrame.kt` | none | done |

## Measuring: the visual parity harness

`packages/bloom-language-compiler/scripts/visual-parity/parity.mjs` draws one screen or component on the web (Chrome
headless, at 390 and 1280 dp) and on Android (an emulator, never a phone in use), at the same size in dp and the same
density (420 dpi on both), and writes for each shot the two captures, the difference and the share of pixels that
differ by more than a tolerance (24 of 255 in some channel):

```sh
ANDROID_SERIAL=emulator-5570 ADB=$ANDROID_HOME/platform-tools/adb BLOOM=path/to/bloom GRADLE=path/to/gradle \
  node packages/bloom-language-compiler/scripts/visual-parity/parity.mjs [--only drawer-reveal] [--threshold 5]
```

A case is a directory of `scripts/visual-parity/cases/` (`cases/README.md`). The web side is any page: the real
app (`https://gemies.ai/`), a Storybook story (`{storybook}/iframe.html?id=…`, with `bun run storybook` running) or the
DOM build of the same `.bloom`, driven by steps (click, wait, shot at N ms after the click); or a capture (`web.image`:
the design's own screenshot, resampled to the Android capture's size). The Android side is the
case's `.bloom` view in an app the harness generates, builds, installs and opens by deep link (`parity://<case>`);
for motion the animator clock runs at 1/20 so a capture lands on the same instant as the web's. The system bars are
cropped from the capture. `report.md` and `report.json` list every shot (and each named region of it); the run fails
when a shot is over `--threshold` percent, so it can gate a change.

What it does not do: the web side needs the network for `gemies.ai`; text is drawn by two engines (Chrome's and
Android's) with the fonts each has, so text carries a floor of difference until the app packs its fonts; images the
page loads (the mascots) are not in the native case.

### Measured: the design's Alia conversation (`chat-alia`), 2026-12-05

The reference is `gemies-composer-alia.png` (390 x 844), the Android side `MessageBubble`, `TypingBubble` and `ChatComposer`
on the gemies preset in the dark scheme. Nothing was changed for it yet; this is the baseline.

| Region | Differing pixels | Mean error | What differs |
| --- | --- | --- | --- |
| whole frame | 81.6 % | 15.2 % | page colour (the web's is the ambient field over the content area, Android's the preset's background), header, `Hoy`, the assistant's name rows, `Reproducir ejemplo` (not in the case) |
| bubbles | 79.2 % | 16.3 % | the user's bubble is the primary colour (neon green) where the web's is a translucent surface: the web uses the AI chat's message, not the messenger's; incoming bubbles agree in shape and fill; the face of the text is the web's (Inter), Android's Roboto |
| composer | 59.5 % | 13.7 % | the web's pill is 56 dp with a microphone and a magenta send; Android's has neither and a grey arrow |

### Measured: the AI chat's turns, the ambient field and the composer (`ai-chat-turns`), 2026-12-05

Same reference as `chat-alia` (`gemies-composer-alia.png`), the Android side now the AI chat's own turns, `AmbientField` behind
them and `ChatComposer` with its microphone and `emptyAction` (Alia's voice button), on the gemies preset in the dark scheme.

| Region | Differing pixels | Mean error | What differs |
| --- | --- | --- | --- |
| whole frame | 81.5 % | 13.8 % | the page: the web draws the field over the content card's green (`contentArea`), the case's page is the preset's near-black; the header, `Hoy`, the names rows and `Reproducir ejemplo` are not in the case |
| question | 71.3 % | 18.4 % | the surface is the right kind (translucent, 16 dp, end-aligned) but the page under it differs; the text face is Roboto, the web's is Inter |
| reply | 63.4 % | 11.5 % | the web's reply is a dark bubble of the gemie thread (`ChatBubble`), not the plain reply the case draws |
| composer | 76.0 % | 14.3 % | the composer sits at the foot of the case (the viewport is cropped there), the pill is Bloom's glass on a darker page |

The percentages are a baseline, not a pass: what this case settles is the kind of surface of each part, which the old
`chat-alia` case could not (its bubble was the primary colour). The number that moves them is the page: the content card's
colour (`contentArea`) is not a role of the Kotlin `Colors` yet.

### The menu and the select (`menu-open`), 2026-12-05

What the host's `Menu` drew: **not the glass menu**. It presented its rows in `BloomSheet`, a detached sheet from the bottom of
the window with a drag handle (the source says so: "the lens menu is next"). `Select` (`SettingsSelect`) was the same sheet
with a title and a list. The glass menu, `GlassMenuOverlay` / `GlassMenuSession` / `GlassMenuContent` (about 2,000 lines) and
its Expo view `GlassMenuAndroidView`, lives in `android/lens-expo`: its rows are data records (`GlassMenuItemRecord`, an
Expo `Record`) and its fonts and ids come from React Native (`ReactFontManager`, `com.facebook.react.R`). The engine is in
`android/lens-engine` (what the sheets and lenses already use), the menu is not. Connecting it to a host that has no React Native
means moving the overlay, session and content into the engine with plain row classes and a font from `Typeface`, and giving
`Menu` a way to hand its rows as data (its `Item`s are Compose, drawn, not described). **Stage 1 is done (2026-12-05):** the
overlay, the session, the submenu layers, the content, the glass group and the anchor's own logic (`GlassMenuAnchorCore`: the
resting lens, the press, the recording of the trigger) are in `android/lens-engine`, free of Expo and React Native; the
Expo adapter's `GlassMenuAndroidView` is a bridge of props, events, React's font and `nativeID` (`GlassHostHooks`) over a core
it owns. Checked by compiling the React Native app of Gemies (`:app:assembleLocalPreview`) and opening its glass menu on an
emulator (it opens and Back closes it), and by compiling the engine into the standalone Android host. **Stage 2 is done:** the host's `Menu` is the engine's glass menu (`GlassMenu.kt`: the trigger is Compose in a
`GlassMenuAnchorFrame`, the rows are the menu's own `Item`s, `Section`s and dividers, read as data by composing the content once with a
collector in scope), on a device that draws it (API 33, animators on); the anchored panel below remains for older ones. **Parity with the web's attach menu (`gemies-menu-web-gemies.png`), 2026-12-05:** the host's glass menu takes `.menuWidth(361)` (the
web's `ADD_PANEL_WIDTH`), draws its rows 16 semibold (Inter at 600 where the app packs its font) of 46 on a 24 corner, a
8 separator block and a 24 heading row (the engine's own are 17, 42, 34, 21 and 30, which React Native's lens menu keeps: the
measures are a `GlassMenuLook` the host sets). Measured on the case `menu-open` (the case now has the design's two sections, icons
and width): the rows' pitch (107 px at the capture's scale), the separator's distance from the row above (62 against 63) and from the
heading under it (38 against 37) and the heading's from the first row (84 against 82) agree. What still differs, and is not a
measure of the menu: the panel's translucent tint over the chat behind it (the case draws no chat), the glyphs (the case's are the
language's `fileText`, `barChartBox`, `user` and `mapPin`, the design's are the web's attachment, bar chart, contact book and pin),
and the weight, where the case's app packs no Inter. The pixel difference of the whole screen stays about 95% for those
reasons. No handle: the panel draws none.

**Stage 3 is done:** `SettingsSelect` draws its choices on the glass menu, the current one
checked (a row that is `.checked`, or a section's selection, is a checked row of the engine's menu); Back closes the menu. **Stage 4 is done:** `Submenu("Share") { Item(…) … }` is a row with a chevron whose rows replace the menu's (one level deep, the
engine's own submenu layer; its header returns); a menu that is not the glass (a device without the lens) has no second level and draws the submenu's rows
under its title, as a section.

Done instead, and measured on a device: a menu and a select are now **anchored to their control** (`AnchoredMenu.kt`): a popup
of the window, a panel under the control (above it when there is no room), 320 dp wide less the margins, on the sheets' glass
and 24 dp round, grown out of the control's corner on a spring, closed by Back, a press outside or a row; a select's
current choice is checked; a list of more than 12 choices stays a sheet. There is no handle and no bottom sheet.
`crates/native/scripts/menu-device.mjs` holds it (opens beside the control, Back closes, a row chooses and closes; the select
the same). Against `gemies-menu-web-gemies.png` the panel region differs in 46 % of pixels (mean error 7.9 %; the bottom
sheet was 40.6 %, 7.3 %: the number does not see the anchor; what is left is the design's row glyphs, its `Add`/`Share`
headings, its 16 sp semibold text and the page behind): measured, not fixed. Not done: the morph with the glass engine's
jelly and refraction and the submenus. The sheet is asked for by name: `.menuStyle(.sheet)` on a `Menu` and on a
`SettingsSelect` (a third value of the spec's `menuStyle`; the iOS backend ignores it, SwiftUI's own menu being what it draws).

### Measured: the reveal drawer (`drawer-reveal`), 2026-12-05

The web is `gemies.ai` at 390 dp, the Android side Bloom's `AiChatShell` with the menu's rows as `.bloom`.

| Shot | Before | After |
| --- | --- | --- |
| whole frame, 150 ms | 14.73 % (mean error 7.43 %) | 11.18 % (4.73 %) |
| whole frame, 450 ms | 14.71 % (7.66 %) | 11.07 % (4.40 %) |
| menu region, 450 ms | not split | 5.03 % (3.10 %) |
| card edge region, 450 ms | not split | 23.53 % (7.12 %) |

Changed in the runtime (`AiChatShell.kt`), each from a measurement of the web's pixels: the menu sits on the page's
background (the web's `--background`, 213 248 198) and not the sidebar's colour (202 236 187); the card steps back
under a tenth of black (every channel of the page's colour times 0.897); its corner is 30 dp drawn (31 before the
scale); the card slides 272 dp (260 + 12), top and bottom inset 12 dp, which already agreed. A drag opens the drawer
from just past the system's Back strip (`systemGestures`), not from the strip itself. The remaining difference in the
card edge is the web's ambient gradient behind the page and the hero art, which the case does not draw.

Back closing the drawer, the card position and the drag zones are held by `drawer-behaviour.mjs` on a device.

### Measured: the same `.bloom` on the DOM and on Android (`display-nodes`, `camera-panel`), 2026-12-05

A case with `web: { dom: true }` builds the web side from the case's own `.bloom` (`bloom build web --renderer dom`, Chrome headless
at 390 and 1280) and draws the Android side from the same file on an emulator (`emulator-5580`: 5575's adb port is taken by another
emulator's), at the same dp and 420 dpi.

| Case | Width | Differing pixels | Mean error | What differs |
| --- | --- | --- | --- | --- |
| `display-nodes` (Avatar, AgentAvatar, Badge, Chip, Skeleton, EmptyState, MessageBubble, TypingBubble, Markdown, Card) | 390 | 14.6 % | 3.0 % | text (Chrome's Inter against Android's), the skeletons' pulse phase, the empty state's glyph weight |
| `display-nodes` | 1280 | 10.5 % | 1.9 % | the same, and the column centred at 640 on both (the Android window is 21 px shorter) |
| `camera-panel` (the owner's capture) | 390 | 61 % | 21.7 % | the cameras' own frames (the emulator's virtual scene, Chrome's test pattern): the dimmed background differs by 0 % and the panel's corners, edge and controls sit where the capture has them on both |
