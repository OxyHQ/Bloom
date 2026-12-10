# Changelog

## 0.13.0

### Added

- `bloom-parity` (`web-parity/parity.mjs`): the converted app against the original, element by element. It renders both web builds in the states of `cases.json` (routes, widths, themes, hover) from the same recorded network with a frozen clock, and fails when an element moves more than 1 px or changes a computed style. It writes a report per state, per component and per file, and the original beside the converted page with each deviating element framed. Elements the original does not draw twice the same are reported apart. A regression test (`node --test web-parity/__tests__/`) holds the pilot's three components in 15 states at 100%.
- `scripts/presentational.mjs` (which `.tsx` files are props-and-styles only, from the syntax tree), `scripts/conversion-manifest.mjs` (source, method and parity per file) and `scripts/stage2-causes.mjs` (why `bloom migrate` refuses, by lines).
- The codemod is pinned to the language it is released with (`bloomPin` in its package.json: the language's version and the digest of its spec) and reads the vocabulary of the language the app installs, not the one it runs from. An app on another language is refused before anything is written (`--allow-vocabulary-mismatch` overrides), instead of failing at its build with `Embed has no modifier .topToolbar()`.
- `bloom-language-codemod vocabulary <dir> [--write]` moves an app's own `.bloom` modules and TS that imports the language to the names the toolbar rename gave (`.header(` is `.topToolbar(`, `Header(` is `TopToolbar(`, `PageFooter(` is `BottomToolbar(`).
- `--files <list>` converts only the files named, and `--manifest <file>` writes what each file became (method, elements converted, why not).

### Changed

- The codemod carries the vocabulary it writes (`language/`: the spec, the entries and the className table) and reads the app's own installed language only when the CLI names it (`BLOOM_LANGUAGE_FROM`). The parity proof (`bloom-parity`, `--fixtures` against the language's harness) is gone with the harness. It lives in `tools/codemod/` of the repository.

### Fixed

- A file the codemod cannot read no longer stops the class pre-pass of the run; a `const` read of an inset with no initialiser no longer throws.
- A platform condition on `cursor` (`web:cursor-pointer`) wrote `.when('web', v => v.cursor('pointer'))`, which the compiler rejects (a variant cannot change `.cursor()`). The cursor is drawn on the web alone, so it is written as `.cursor('pointer')`; and what a held condition cannot change is read from the spec (`variants.held.except`).

## 0.12.0

### Added

- A className written as `cn(…)` or `clsx(…)` is converted when it is static strings plus at most
  one choice: a ternary of two static strings (or an absent branch), or `test && 'class'`. The
  choice's condition may be a plain read or a string's own pure method (`!name.trim()`). In the
  parity corpus, the call is replaced by its classes, with the choice decided by the region's
  condition hole. (Its code already shipped in 0.11.0, whose notes left it out.)
- React Native's `ScrollView` outside a Screen (a sheet's content) is the language's `ScrollView`.
  It carries `keyboardShouldPersistTaps`, the scroll indicators, `contentContainerStyle`/`ClassName`
  (as `.contentMargins`/`.contentView`) and `testID`. Parity folds its `contentContainerStyle` as a
  style.
- A padding, margin or gap class on Tailwind's spacing scale that the className table has no row
  for (`m-6`, `gap-x-1.5`) maps to its space token when its points are one
  (`.padding('all', '2xl')`).

## 0.11.0

### Added

- A style colour that is white, black or transparent, by name or hex, or white or black at a whole
  percent of opacity, is converted to that colour token: `backgroundColor: 'rgba(0, 0, 0, 0.4)'` is
  `.background('black/40')`. Any other colour written out, or a module constant that holds one
  inline, becomes a token of the file's app colour table, the way an icon's fill already did:
  `.background(appColors.color.LIVE)`.
- A StyleSheet that a file imports from an app module (`import { composeStyles as styles } from
  './ComposeScreen.styles'`) is read like the file's own. The CLI reads the module through the new
  `readModule` transform option, for relative and `@/` specifiers. Only styles whose values are
  written out are read, and the module keeps its declarations.
- A module-level number constant, or one that an app module exports, counts as its number: an icon's
  `width={SIZE}` becomes `.size(…)`, and an inline style's `height: ROW_HEIGHT` becomes `.frame(…)`.
  The parity corpus writes the number in the constant's place.
- A module-level `createTokenStyles((t) => ({ … }))` hook's styles are read where a component holds
  the hook's sheet (`const styles = useStyles()`, `styles.intro`). A colour token in the factory is
  its role, so `color: t.mutedForeground` becomes `.foreground('muted')`.

### Fixed

- The corpus parity record (`parity-web.json`, `parity-native.json`) holds what each test reports: a region is `true` exactly when its `toEqual` passes. It compared the two trees' JSON, which a key order or an undefined value made `false` where the test passed (Inbox's compose form, alias panel, message detail and six more).
- A text's child that the file types as a React node (`meta?: ReactNode`, `ReactElement` or
  `JSX.Element`) is embedded in the text, not written as a run of text. Before, it became
  `Text(meta)`, which tsc refuses and which would draw an element as text.

## 0.10.0

### Compatibility

- Its peer is `@oxy.so/bloom-language` 2.8.0 or newer: it writes `.borderColor()`, which 2.8.0
  adds.

### Added

- Maps a style's `borderColor` read from the theme beside edge widths with no colour of their own (`borderLeftWidth`, `borderBottomWidth`) to `.borderColor(role)` and `.border(undefined, width, edge)` for each edge; the sample app's `Borders.tsx` adds Mention's reply elbow and a notification row.
- A `borderWidth` beside an edge's own width (`borderWidth: 1, borderBottomWidth: 2`) stays a reason: React Native takes the edge's over the whole, the language would line the edge twice. A class's border colour beside a style's `borderColor` stays a reason (`border-color-overlap`): the inline colour wins in the JSX, the class's in the chain.

## 0.9.0

### Added

- Maps `textAlign` (`center`, `left`, `right`) in a Bloom or React Native Text's style to `.textAlign()`, and a Text's `selectable` to `.selectable()`.
- Maps a Bloom Button's `icon` component to its leading glyph, `Button(Icon(X), Text(label))`; with no label it is `.shape('circle')`, the square button Bloom draws. A label set at runtime stays a reason (`button:icon`): Bloom draws the button square when it is nothing.
- Maps NativeWind's safe-area classes: `p-safe`, `pt-safe`, `pb-safe`, `px-safe`, `py-safe`, `pl-safe`, `pr-safe` to `.safeAreaPadding(edge)`, and `pt-safe-offset-N`/`pb-safe-offset-N` to `.safeAreaPadding(edge).padding(edge, token)`. A safe-area padding beside another padding of its side (`p-6 pt-safe`), or one a variant pads (`pt-safe md:pt-0`), is a reason (`padding-overlap`): NativeWind replaces the side, the language adds the two.
- Two paddings of one side from a class and a style (`className="p-4" style={{ padding: 16 }}`) stay a reason, as before.
- The sample app's `TextAndGlyphs.tsx` joins the parity corpus. The safe-area classes are proven by unit tests only: NativeWind's web form writes `env(safe-area-inset-*)` where the language writes the measured insets, and the corpus's native NativeWind draws no `pt-safe` padding under Bloom's Jest mock of the insets.
- A Bloom glyph's side is read from its `width` alone (`<RiGroupFill width={18} />`), as Bloom sizes it (`size ?? width`, drawn square): a `height` beside it never changes it, and a height alone stays a reason (Mention's WhoToFollowTab, BannerSection, MediaGrid).
- A Bloom Loading's `style` that only unsets keys Loading never writes (`style={{ flex: undefined }}`) is no style (Mention's lanes, DraftsList, ScheduledPostsList, LocationDisplay).
- A ScreenScrollView's `contentView` with a static `contentContainerStyle` is the language's `.contentView((v) => …)`, the style's declarations as that view's layout (`ScreenScrollViewBase` styles its content view with it; Mention's 14 screens that write it).

## 0.8.1

### Fixed

- A Text child expression that draws elements (`{authors.map((a) => <Link …/>)}`,
  `{open ? <Less /> : ' Read more'}`) becomes an element run (`Embed(…)`), not a text run. A
  text run takes a string or a number, so the element was dropped: Mention's collaborative byline
  drew no names and its settings' radio indicators were gone. A Button whose child draws elements
  stays JSX.
- A style length that may not be a number is not carried as points. That covers a default that is
  not one (`width = '100%'`), a `const` of a string, and a prop its props type declares other than
  `number` (`width?: DimensionValue`). `.frame({ width })` dropped a string length, so Mention's
  Vibbr, Homiio and podcast cards lost their full width.

## 0.8.0

### Added

- `bloom-language-codemod imports <dir> [--write]` moves each TS import of the language to the entry that exports it now. Since 2.0.0's family entries, `Row` comes from `@oxy.so/bloom-language/containers`, `TextField` from `/inputs` and `VirtualList` from `/list`. The language's `package.json#exports` is the source of truth, for values and types. Aliases and `type` imports are kept, and a second run changes nothing. Mention's 139 files moved 352 names.

## 0.7.0

### Compatibility

- Its peer is `@oxy.so/bloom-language` 2.1.0 or newer, whose root under an `asChild` element takes the element's props (what an `asChild` child it converts relies on).

### Changed

- The child of an `asChild` element outside a language view converts (`<Link asChild>{toElement(…)}</Link>`): its root takes the element's props on its outermost host. Inside a view it is still `Embed((render) => …)`, and a file that names `render` keeps it JSX (`as-child`).

## 0.6.0

### Compatibility

- Its peer is `@oxy.so/bloom-language` 2.0.0 or newer, the language it writes (each family's names from its own entry).

### Changed

- Imports each language name from its entry: the root, `/router`, or its family's (`@oxy.so/bloom-language/inputs`…), from the language's `spec/entries.generated.json`; a file's existing import of a name from any entry is reused.

## 0.5.0

### Compatibility

- Its peer is `@oxy.so/bloom-language` 1.7.0 or newer, the language it writes (an offset in points, the frame length `'auto'`, the stacking level `'1000'` and a border width with no colour).

### Added

- Maps a transform of translations alone as `.offset()` (a number written out as its space token, one computed at render as points), an `aspectRatio` computed at render, `width: 'auto'` and `w-auto`/`h-auto`/`size-auto` as the frame length `'auto'` (no longer dropped: on a Bloom component it takes back the component's own length), and `zIndex: 1000`/`z-[1000]` as `.zIndex('1000')`.
- Maps `absolute` with no inset (a class or `position: 'absolute'` in a style) to `.position({})`, a view taken out of the flow where it sits, where it gave up (`absolute-without-edges`); an edge computed at render stays the position on its own.
- Maps a border width with no colour, a style's `borderWidth` (or an edge's, `borderBottomWidth`…) beside no border colour and a `border` / `border-b-2` class beside no colour class, to `.border(undefined, width, edge?)`: the line in the platform's default colour, where it was left JSX. A sample-app pill and rule join the corpus.
- Maps a `pointerEvents` in a style where it draws. A StyleSheet's style is compiled by react-native-web into the prop's classes, so it is `.allowsHitTesting()` on every platform (`none` `false`, `box-none` `'children'`, `box-only` `'self'`, `auto` `true`); in an inline object or a module style constant react-native-web writes `box-none` and `box-only` as CSS the browser drops, so it is `.when('native', (v) => v.allowsHitTesting('children'))` (or `'self'`), as Mention's attachment move row draws. An inline `none` or `auto` stays JSX with its own reason (the browser keeps it, and what is inside inherits it instead of taking the prop's rule). A style modifier can hold on one platform, a variant as a `native:` class's.
- Maps a Text's (and a span's) `onPress` and `onLongPress` to `.onPress()` and `.onLongPress()`.
- An element inside a Text that the codemod does not convert (a router's `Link`, an app's component) is an element run, `Embed(element)`, so the Text converts around it; an embedded `asChild` element around one text it converts is `Embed((render) => <Link … asChild>{render(Text(…))}</Link>)`.

### Fixed

- The child of an `asChild` element is no longer made a `toElement` root outside a language view: the element hands its child its own props (expo-router's `Link asChild`: the href and the press), which a root took in place of its host and dropped. It stays JSX, with the reason `as-child`.

## 0.4.0

### Compatibility

- Its peer is `@oxy.so/bloom-language` 1.6.0 or newer, the language it writes.

### Added

- Maps the React Native props the language 1.6.0 takes: `accessible`, `tabIndex` 0 / -1, `collapsable`, a static `delayLongPress` with an `onLongPress`, a text shadow written out, `insetInline` / `insetBlock`, `sticky` with `top-0` / `bottom-0` (bare or `web:`), a `TextFieldInput`'s `textContentType`, a field's `inputMode` and `inputRef`, Search's `ref` and `onSelectionChange`, Item's `role="option"` and a view's `role`, and `{...hoverGroupProps}` as `.hoverGroup()`.
- Maps Bloom component props: Dialog's `control`, `detached` and a `panelStyle` of static frame lengths; an Avatar style that is its radius alone; AvatarGroup's `ringColor`, `variant` and a one-parameter `renderItemAction`; Avatar's and AvatarGroup's `motion`; Search's `editable`; `stickyHeaderIndices`; `Loading`'s `color` and `PageHeader`'s `scrimColor`.
- A handler or none chosen by a plain condition is mapped as written where the modifier takes `undefined`: `onEndReached`, a list's `onRefresh`, an `Item`'s `onPress`, and PageHeader's `onBack` between a handler, `undefined` and `null`.
- A padding computed at render is points; an inset read from `useContentSafeAreaInsets()` is `.safeAreaPadding(side, 'content')`; `flexShrink: 20` is `.shrink('20')`; the className table maps `cursor-*`, `shrink-[n]`, `bg-primary/5`, `bg-foreground/5` and `bg-white/5`.
- A glyph-alone render function (`(color) => <X fill={color} />`, or with a busy spinner as its other branch) is `Group(Icon(X))`; an icon's `style` of margins, and `fill="currentColor"` with its `color` as `.foreground(c)`.
- A style a component's caller hands in (`style={[styles.row, style]}`, `props.containerStyle`) is the reason `caller-style`, with the documented form.

### Fixed

- A `Pressable` whose children are a render function of its press state stays JSX (`render-children`): it wrote `Embed(({ pressed }) => …)`, but `Embed`'s function is handed the child, not the press state.

## 0.3.0

### Compatibility

- Its peer is `@oxy.so/bloom-language` 1.4.0 or newer, the language it writes.

### Added

- A `VirtualList`'s `overrideItemLayout` is `.itemLayout(handler)`, as written, and a `ListHeaderComponentStyle` of exactly `{ flexGrow: 0, flexShrink: 0, alignSelf: 'stretch' }` (a literal or a module constant) is `.headerFitsContent()`. Any other header style stays a reason.

## 0.2.1

### Changed

- A `VirtualList`'s `stickyHeaderIndices` is `.stickyIndices()`. A row arrow that returns `toElement(chain)` is that chain, so the language draws each row with no boundary of its own.

## 0.2.0

### Compatibility

- Its peer is `@oxy.so/bloom-language` 1.1.0 or newer, the language it writes.

### Added

- Converts more of an app: `TouchableOpacity` as `.pressFade()`, the accessibility state, value and live region, auto margins, a gap per axis and border lines, a style's radius, stacking level and aspect ratio by value, inset as its edges, a hit slop per side, a ref and a layout handler.
- Bloom components: a `Button`'s runtime look, glyph size, press, spinner, open state, inks and static style; a `Card`'s and a `Tabs`' style; a `Chip`'s variant, accent colour and views beside its label; a `Field` of several controls; a `DropdownMenu` tree as `Menu(trigger, ...rows).menuStyle('dropdown')`; `Fab` as `FAB(...).glass(identity)`; `PageFooter`; a `Dialog`'s `onDismissed`; a `VirtualList`'s content style, refreshing and `onRefresh`, and a `RefreshControl`, as one refresh.
- `screen()` wraps a component whose every return is a `Screen`; a padding by `useSafeAreaInsets()` as `.safeAreaPadding()`; `useColorTokens()` reads, style constants, flex triples, a `Pressable`'s pressed style as `.when('pressed')`, `StyleSheet.absoluteFill`, a text's `fontSize`, `lineHeight` and `fontWeight`, geometry computed at render as points, and React Native's edge precedence.

## 0.1.0

First release. Moves an app's NativeWind `className` JSX and Bloom JSX to the Bloom language only where the rendered result stays the same, keeps everything else as JSX with its reason, and writes a report. See `docs/bloom-language-codemod.mdx` in the Bloom repository.

It is 0.x on purpose: the Bloom components it maps grow with each release, and a minor release may convert more or change a report's reasons.

### Compatibility

- Runs on Node 20.19 or newer: `npx bloom-language-codemod <app dir>` (`--help` for the options).
- Reads the language it writes for from the app's install: `@oxy.so/bloom-language` 1.0.0 or newer is its peer (the spec, the className table and the exports it ships).
- Compiles the app's NativeWind entry with Tailwind 4 from the app's own install (`tailwindcss`, `nativewind`, `@oxy.so/bloom`, `@oxy.so/app-preset`); `--package <name>=<dir>` reads one from a checkout instead.
- The parity proof (`--fixtures` and the parity suites) runs from a Bloom checkout: it renders each region with Bloom's Jest environment, the before side with Bloom 22 where the app hands a Bloom component a class.

### Added

- The CLI, `bloom-language-codemod`: the report (`report.md`, `report.generated.json`), the converted files (`--write` in place) and the parity corpus (`--fixtures`).
- A README for the npm page.
- The library entry: `transformSource`, `report`, `loadTable`, `overriddenClasses` and `tailwind`.
