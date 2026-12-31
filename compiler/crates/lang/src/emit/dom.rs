//! The DOM renderer (ADR 0004, "The web without React"): a view's lowering when
//! [`Renderer::Dom`](crate::Renderer::Dom), over the DOM runtime bloomc writes to `.bloom/dom/`.
//!
//! Only views change. Everything else in the module (structs, enums, extensions, functions,
//! `async`, `Codable`, the standard library) is the TypeScript backend's own output, and inside a
//! view every expression is still emitted by [`Emitter::expr`]; this module decides what a view
//! is, what its members are, and where its body reads state:
//!
//! - **A view is a function called once.** `function Name($props) { … return node; }`: no render,
//!   no virtual tree, no memo cache. Its `@State`s are signals (`const [x, setX] = $state("x:T", v)`),
//!   read `x()`; its derived `let`s are computations (`$derive(() => …)`), read `x()`; its props
//!   are read where they are used (`$props.title`), so a parent's getter stays live.
//! - **Fine-grained reactivity from the checker.** A node's or a modifier's argument that reads
//!   anything reactive (a state, a prop, a derived member, a body `let`, a row's item) is a getter
//!   (`$r(() => …)`) the runtime binds with its own computation, so a write updates that text or
//!   attribute alone. A closure is passed as it is: it reads its state when it runs.
//! - **Branches and lists.** `if` and `switch` in a body are a branch keyed by which arm holds
//!   (`$when`, `$switch`): drawn again only when that changes. `for` is a keyed list (`$each`, by
//!   the row's `.id()`, else by the item).
//! - **Effects.** `.task` starts after the body is built, with an `AbortSignal` that fires when the
//!   view goes away (or its `id:` changes); `.onChange(of:)` runs after a change by `==`;
//!   `effect`/`.onAppear` after the view is drawn.
//!
//! What the runtime does not draw yet is an error naming it (B0960), and what has no DOM meaning
//! without React (a TS hook, a TS component, an `@Observable` model) is B0961: coverage is
//! measurable, and nothing falls back silently.

use super::*;

/// The BloomUI nodes the DOM runtime draws (the language's `src/dom/nodes.ts`), by constructor.
pub(crate) const NODES: &[&str] = &[
    "VStack",
    "HStack",
    "ZStack",
    "Grid",
    "Spacer",
    "Divider",
    "Group",
    "Text",
    "RawText",
    "Button",
    "Toggle",
    "ScrollView",
    "TopToolbar",
    "BottomBar",
    "FAB",
    "Loading",
    // Bloom's spinner glyph alone (`spinner.ts`), and a silhouette as a picture (`display.ts`, `shapes.ts`).
    "SpinnerIcon",
    "Shape",
    "GroupedSection",
    "GroupedSectionItem",
    "SettingsSection",
    "SettingsSelect",
    "DetentTrack",
    "ComposerFocusLayout",
    "KeyboardOverlay",
    "AiChatShell",
    "PowerSelector",
    "BottomToolbar",
    "ToolbarGroup",
    "Admonition",
    "Checkbox",
    "Icon",
    "Dialog",
    "BottomSheet",
    // What `.popover($open, Popover { … })` presents against its view (`popover.ts`).
    "Popover",
    // The rows offered for what is being typed (`suggestion-list.ts`).
    "SuggestionList",
    // Bloom's `EdgeScrim`: a colour fading from one edge (an SVG gradient, as Bloom's web draws it).
    "EdgeScrim",
    // A vector mark (a brand): its path in a view box, filled with the foreground.
    "SVGIcon",
    // A menu (`menu.ts`): its trigger and rows.
    "Menu",
    "Item",
    "Section",
    "Submenu",
    "VirtualList",
    // A text field, its secure entry and a search (`text-field.ts`).
    "TextField",
    "Composer",
    "ChatComposer",
    "TextEditor",
    "SecureField",
    "Search",
    // The display, chat and Markdown nodes (`display.ts`, `chat.ts`, `markdown.ts`).
    "Skeleton",
    "SkeletonGroup",
    "StatBar",
    "SplitBar",
    "Meter",
    "ProgressBar",
    "MeterRing",
    "ProgressRing",
    // A progress stroke round the outline of the box it covers (`display.ts`).
    "ProgressOutline",
    "Sparkline",
    // A cartesian chart's plot: its series' areas and lines, the grid, the hovered category (`chart-plot.ts`).
    "ChartPlot",
    "CappedChipRow",
    // Chips in a row that scrolls sideways, its ends fading (`app-nodes.ts`).
    "ChipRow",
    "SortableChipRow",
    "SortableChip",
    // A phone number and its country's calling code (`phone-input.ts`).
    "PhoneInput",
    // A text field's shell around a control and its addons (`input-group.ts`).
    "InputGroup",
    "InputGroupAddon",
    // A day picked from a month, and a typed time of day (`date-picker.ts`).
    "DatePicker",
    "TimeField",
    "Badge",
    "Chip",
    "EmptyState",
    "Avatar",
    "AgentAvatar",
    "AgentAvatarSelection",
    "AvatarGroup",
    // A card that opens while the pointer rests on its trigger (`hover-card.ts`), and the profile it presents (`user-hover-card.ts`).
    "HoverCard",
    // A bubble of words or a view that shows while the pointer rests on its trigger, `.help`'s (`help.ts`).
    "Tooltip",
    "UserHoverCard",
    // A product's plans, the chosen one's price and benefits, and its purchase action (`subscription-plans.ts`).
    "SubscriptionPlans",
    // A contribution graph (`activity-heatmap.ts`).
    "ActivityHeatmap",
    "Card",
    // A card's header, body and footer, its title and description (`display.ts`).
    "CardHeader",
    "CardBody",
    "CardFooter",
    "CardTitle",
    "CardDescription",
    "Image",
    "Video",
    // A Lottie animation (`lottie.ts`): Oxy's stickers.
    "Lottie",
    // Bloom's map markers (`map-markers.ts`): a price pill and a cluster's count, `MapView`'s.
    "MapPriceMarker",
    "MapClusterMarker",
    // BloomUI's `Deck` (`deck.ts`): its row, panel, divider and grip.
    "DeckRow",
    "DeckPanel",
    "DeckSeparator",
    "DeckHandle",
    "DeckAdd",
    "DeckPart",
    "DeckPartSeparator",
    // The separator between two panes that resizes them (`resize-handle.ts`).
    "ResizeHandle",
    "Markdown",
    // `Text(InlineMarkdown(source))`: the source's spans as runs of the text (`markdown.ts`).
    "InlineMarkdown",
    "MessageBubble",
    "TypingBubble",
    "ImageMessage",
    "EmptyView",
    // The app's own nodes (`app-nodes.ts`): a scroll region, a gradient, tabs, and the AI chat's turns.
    "ScrollArea",
    "LinearGradient",
    "RadialGradient",
    "Tabs",
    "TabItem",
    "AiChatUserMessage",
    "AiChatAssistantMessage",
    "AiChatMessageLine",
    "ContextMenu",
    "MessageContextMenu",
    "AmbientField",
    "SuggestionStack",
    // A card's and a list's rows and groups (`rows.ts`).
    "IconCircle",
    "GroupedSectionIcon",
    "ButtonGroup",
    "ListItem",
    // A post's engagement row (`actions.ts`).
    "ActionBar",
    "Action",
    // A subtree and the fallback drawn when it fails (`error-boundary.ts`).
    "ErrorBoundary",
    // A shortcut's hint (`kbd.ts`).
    "Kbd",
    // A rating on a 5 scale: a star or five, the value and the count (`rating.ts`).
    "Rating",
    // A provider's sign-in button, its mark and "Continue with …" (`social-button.ts`).
    "SocialButton",
    // A follow toggle whose label slides between its two words (`follow-button.ts`).
    "FollowButton",
    // The command palette (`command.ts`): the palette, its groups and its commands.
    "Command",
    "CommandGroup",
    "CommandItem",
    // The full-screen media viewer `.fullScreenCover` presents (`gallery.ts`).
    "Gallery",
    // A value chosen along a track (`slider.ts`), a settings row's value field and a choice's radio mark (`nodes.ts`).
    "Slider",
    "SettingsValue",
    "RadioIndicator",
    // A segmented control and its options (`segmented.ts`).
    "Segmented",
    "Option",
    // Pages side by side, swiped one at a time (`pager.ts`).
    "Pager",
    // A form's field and label, a select and a radio group (`forms.ts`).
    "Field",
    "Label",
    "Picker",
    "RadioGroup",
    // A table of columns and rows (`table.ts`).
    "Table",
    "TableHeader",
    "TableColumn",
    "TableBody",
    "TableRow",
    "TableCell",
    // A trail of pages to the current one (`breadcrumb.ts`).
    "Breadcrumb",
    "BreadcrumbItem",
    // Children covering the view they are in (`fill.ts`).
    "Fill",
    // Sections that open and close under their headings (`accordion.ts`).
    "Accordion",
    "AccordionItem",
    "AccordionTrigger",
    "AccordionContent",
    // Children shown while a binding says so, opening by their height (`collapsible.ts`); a grouped section's rows the same way.
    "Collapsible",
    "GroupedSectionCollapse",
];

/// The modifiers of the spec's variant list (`variants.modifiers`) the DOM's recorder does not record, as the DOM
/// draws neither on a chain: `notDrawn` in `runtime/web/src/variants.ts` names the same ones.
pub(crate) const NOT_RECORDED: &[&str] = &["childSpacing", "shadow"];

/// The modifiers the DOM runtime applies (`src/dom/modifiers.ts`), universal and own.
pub(crate) const MODIFIERS: &[&str] = &[
    "navOpen",
    "alignment",
    "bottomToolbar",
    // Layout.
    "padding",
    "margin",
    "spacing",
    "align",
    "justify",
    "frame",
    "flex",
    "grow",
    "shrink",
    "basis",
    "aspectRatio",
    "alignSelf",
    "wrap",
    "sticky",
    "zIndex",
    // Paint.
    "foreground",
    "foregroundStyle",
    "background",
    "corner",
    "ring",
    "pressed",
    "accessibilityState",
    "colors",
    "border",
    // The line of the view's border (`m$borderStyle`).
    "borderStyle",
    "opacity",
    "glass",
    "blur",
    "hidden",
    // A mask (`.mask(LinearGradient(…))`: the gradient as the view's `mask-image`, placed by its frame and offset).
    "mask",
    // A circle cut out of the view, background included, at a declared place (`mask.ts`: a `mask-image`, a scroll-driven
    // animation when it follows a `.scrollLinked` view).
    "cutout",
    // The view's frame after each layout that changes it, and the room its toolbar action has (`geometry.ts`, measured
    // by the runtime).
    "onLayout",
    "onToolbarRoom",
    // A keyframe track played each time its trigger turns truthy (`keyframes.ts`, one Web Animations track).
    "keyframes",
    // Alia's aqua light while a voice is heard (`alia-voice.ts`).
    "aliaVoice",
    // Motion: a turn (`.rotationEffect`'s lowering), a scale (`.scaleEffect`'s) and the point both are about, and the browser's
    // transitions: a change of the view's box (and, with `.animatesColors()`, its colours) played over a motion.
    "rotation",
    // A turn in depth (`.rotation3DEffect`'s lowering): the view's `transform`, its perspective and its turn after its offset.
    "rotation3DEffect",
    "scale",
    "anchor",
    "animation",
    "animatesColors",
    // An item's way in and out of an id'd list (`transition.ts`).
    "transition",
    "delay",
    // A text's change rolling in, each character that changed (`.numeric`) or the whole text (`.roll`): `content-transition.ts`.
    "contentTransition",
    // Type.
    "font",
    "weight",
    "leading",
    "textAlign",
    "monospacedDigit",
    "wordBreak",
    // A text's box trimmed to its capitals' top and its baseline (`text-box`).
    "textBoxTrim",
    "lines",
    "tracking",
    "textCase",
    "underline",
    "strikethrough",
    "italic",
    "textShadow",
    // A wrapping stack's gaps, a pinned view, a view that follows the scroll.
    "horizontalSpacing",
    "verticalSpacing",
    "position",
    "scrollLinked",
    // A list row's own (`ListItem`) and a button group's (`ButtonGroup`).
    "content",
    "pinned",
    "activeIcon",
    "countFormat",
    "showZeroCounts",
    "popOnActivate",
    "rollCount",
    "link",
    // An error boundary's own (`ErrorBoundary`; `title`, `message` and `onError` are the shared ones).
    "retryLabel",
    "resetKey",
    "fallback",
    "supporting",
    "supportingLines",
    "density",
    "compactPadding",
    "active",
    "dividers",
    "separated",
    // A variant under a condition (`.when(.lg) { v in v.hidden() }`).
    "when",
    // Interaction and accessibility.
    "onPress",
    "onLongPress",
    "keyboardShortcut",
    // The document's head, claimed while the view is drawn (`document-head.ts`).
    "documentTitle",
    "documentLanguage",
    "documentMeta",
    "documentLink",
    "documentStructuredData",
    "onTap",
    "onDoubleTap",
    "hitSlop",
    "pressFade",
    // The shared hover and press layer asked for or taken away (`nodes.css`, `docs/interaction-states.mdx`).
    "interactionStates",
    // A media card's hover: the muted fill bleeding past the card (`nodes.css`, `docs/interaction-states.mdx`).
    "mediaCardHover",
    "cursor",
    "inverted",
    // A plain button drawn as a link (`Button`'s own).
    "linkTone",
    "onHover",
    "link",
    "allowsHitTesting",
    "disabled",
    "role",
    "label",
    "hint",
    // An action a screen reader offers by its name, said in the view's description on the web (`modifiers.ts`).
    "accessibilityAction",
    "liveRegion",
    "accessibilityHidden",
    "testID",
    "id",
    // Alia's light round the view (`alia-light.ts`).
    "aliaLight",
    // Environment values the web has nothing to draw for: the view itself.
    "haptics",
    // The view's own colour scheme and recipe (`theme.ts`).
    "colorScope",
    "colorPreset",
    "seed",
    // The room a framed panel keeps from the window (`--bl-panel-gap`).
    "panelGap",
    // The front screen asks its own shell or Deck column for more room.
    "expandedPanel",
    "secondarySeed",
    "tertiarySeed",
    "colorVariant",
    "contrast",
    // A colour's palette, solved where it was saved: the view draws it on its first frame (`theme.ts`).
    "colorPalette",
    // A picture's colour: the seed the engine finds in it (`image-seed.ts`).
    "imageSeed",
    // A node's own.
    "title",
    "description",
    "descriptionLines",
    "leadingView",
    "decoration",
    "value",
    "chevron",
    "trailing",
    "wrapControl",
    "separator",
    "size",
    "controlSize",
    "style",
    "tint",
    "color",
    "shape",
    // A `Shape`'s own: its paint, the border inside its outline, and the picture cut to it.
    "fill",
    "stroke",
    "image",
    "loading",
    "readOnly",
    "indeterminate",
    // A dialog's own (`Dialog`): what DeckAddPanel presents, and its declarative chrome.
    "presented",
    "sheet",
    // A dialog presented from the view (`.dialog($open, Dialog(…))`, `nodes.ts`).
    "dialog",
    // A popover against the view (`popover.ts`), and its offsets from it.
    "popover",
    "sideOffset",
    "alignOffset",
    // A suggestion list's marked row (`suggestion-list.ts`).
    "activeIndex",
    "fullScreenCover",
    "glassID",
    // The view a matched sheet unfolds (`glass-presentation.ts`).
    "matchedGeometry",
    // A view that is the same thing on two screens (`shared-element.ts`): it moves between them as the stack changes screen.
    "sharedElement",
    "glassTransition",
    "detached",
    "dragIndicator",
    "material",
    // A sheet's own fill in place of its material (`sheet.ts`): clear, its content on Bloom's one backdrop.
    "presentationBackground",
    "scrollable",
    "sizing",
    "presentationCornerRadius",
    // A bottom sheet's tallest share of the window, its widest, and which gesture moves it (`sheet.ts`).
    "maxWidth",
    "manualActivation",
    // The heights a bottom sheet rests at (`.presentationDetents([.medium, .large], selection: $detent)`).
    "presentationDetents",
    "tabBarStyle",
    "navigationBarBackButtonHidden",
    "offset",
    "titleReveal",
    // A top toolbar over a picture (`top-toolbar.ts`'s `tone`).
    "tone",
    "count",
    "iconOnly",
    "stopPropagation",
    "reorderable",
    "fullWidth",
    // A social button's verb (`social-button.ts`).
    "intent",
    "onReorder",
    // A sortable chip row's drag began or ended (`sortable-chip-row.ts`).
    "onDragChange",
    "dragTranslation",
    "pressOpenTab",
    "scrollbarSide",
    "safeAreaInset",
    "safeAreaBar",
    "selectable",
    "presentedAt",
    "actions",
    "titleLayout",
    "titleAppearance",
    "titleVisual",
    // A top toolbar's row under its row (`.accessory { … }`: a page's tabs, `top-toolbar.ts`).
    "accessory",
    "subtitle",
    "titleAction",
    "safeAreaPadding",
    "bleed",
    // A sheet the keyboard rises over (`sheet.ts`: a page's keyboard already overlays it).
    "keyboardAvoiding",
    "interactiveDismissDisabled",
    "onDismissAttempt",
    "topToolbar",
    "topToolbarPlacement",
    "screenScroll",
    "titleDisplay",
    "inPage",
    "onBack",
    "toolbar",
    "toolbarLeading",
    "action",
    // A bottom bar's fold driven by the app, and a dialog's room from the window's sides and its tallest.
    "minimize",
    // A bottom bar at a panel's foot that draws only the declared reply (`bottom-bar.ts`).
    "inPanel",
    "sideGutter",
    "maxHeightRatio",
    // Where a dialog presents: a card, a bottom sheet or a side sheet, from each breakpoint up (`dialog-placement.ts`).
    "presentAt",
    "search",
    "collapsible",
    "backLabel",
    "scrollEdge",
    "presentation",
    "titleAlign",
    // A top toolbar's title weight (`top-toolbar.ts`).
    "titleWeight",
    "headingLevel",
    "safeArea",
    "dismissOnBackdrop",
    "onDismissed",
    // A command palette's own (`Command`, `CommandItem`).
    "subtitle",
    "keywords",
    "shortcut",
    "emptyLabel",
    "query",
    "filter",
    // A menu's own (`Menu`, `Item`, `Section`).
    "icon",
    "iconSize",
    "iconForeground",
    "destructive",
    "checked",
    // A menu row's picture in its glyph's place (`menu.ts`).
    "avatar",
    "keepOpen",
    "tag",
    "selection",
    "menuStyle",
    "menuWidth",
    // A dialog's own (`Dialog`): its alert content.
    "message",
    "buttons",
    // A text field's and a search's own (`TextField`, `SecureField`, `Search`).
    "placeholder",
    // A phone number's own (`PhoneInput`).
    "country",
    "countries",
    "required",
    "showsInfo",
    // A date picker's and a time field's own (`DatePicker`, `TimeField`).
    "bounds",
    "unavailable",
    "step",
    // A slider's own (`Slider`): its keys' step, its thumb, its colours, its value shown, its commit and its value's words.
    "keyboardStep",
    "thumbSize",
    "fillTint",
    "thumbTint",
    "showsValue",
    "onCommit",
    "valueFormat",
    "hourFormat",
    "locale",
    "invalid",
    // An input group's addon's own (`input-group.ts`): its hairline on the inner edge, and its reach to the shell's edge.
    "divider",
    "flush",
    "revealable",
    "prefix",
    "suffix",
    "floatingLabel",
    "trailingIcon",
    "keyboard",
    "inputMode",
    "layout",
    "maxLines",
    "autoGrow",
    "expandOnFocus",
    "rows",
    "autoResize",
    "multiline",
    "autocapitalize",
    "autocorrect",
    "contentType",
    "textContentType",
    "submitLabel",
    "onSubmit",
    "autoFocus",
    "focusWhenPresented",
    "maxLength",
    "focused",
    // The caret's offset, both ways, and the keys an autocomplete takes first (`text-field.ts`).
    "caret",
    "onKeyCommand",
    "editable",
    "onClearText",
    // The display and chat nodes' own.
    "trackTint",
    "backdrop",
    "thickness",
    "rangeLabels",
    "segments",
    // A `Meter`'s and a `ProgressBar`'s own (`display.ts`).
    "valueText",
    "decorative",
    "barCorner",
    "fillDuration",
    "reveal",
    "revealMotion",
    // A collapsible's reveal: drawn open, it opens from nothing; shut, its content leaves the page.
    "revealsOnAppear",
    "keepsMounted",
    // A chip row's room at its ends and for its chips' focus rings.
    "contentInset",
    "ringInset",
    "filled",
    // A `ChartPlot`'s own (`chart-plot.ts`): its grid, the chart colour of its first series, a price's previous close and its
    // volume bars.
    "gridLines",
    "palette",
    "referenceLine",
    "bars",
    "dot",
    "max",
    "placement",
    "selected",
    "toggle",
    "onClose",
    // A bottom bar's search beside its tabs (`bottom-bar.ts`).
    "onSearch",
    // A grouped section's foot row ("See all", `nodes.ts`).
    "footerAction",
    "hue",
    "media",
    "secondaryAction",
    "illustration",
    "suggestions",
    "suggestionsLabel",
    "caption",
    "verified",
    "live",
    "liveBadge",
    "presence",
    "cornerRadius",
    "motion",
    "mood",
    "paused",
    "interactive",
    "portrait",
    // An avatar group's and an agent avatar selection's own.
    "total",
    "overflow",
    "ringColor",
    "initials",
    "variant",
    "selecting",
    // A list row's own selection (`rows.ts`): the binding that makes the row a checkbox, and its accessible name.
    "checkable",
    "selectionLabel",
    "onToggle",
    "revealOnHover",
    // A hover card's own.
    "openDelay",
    "closeDelay",
    "side",
    "padded",
    // An activity heatmap's own.
    "days",
    "endDate",
    "levels",
    "emptyTint",
    "cellSize",
    "weekStart",
    "labels",
    "onPressDay",
    "colorScale",
    "groupPosition",
    // A rating's own.
    "countStyle",
    "starSize",
    "starTint",
    "countTint",
    "fillValue",
    // A stack's hover wash.
    "hoverHighlight",
    "mediaFit",
    "tail",
    "metaOverlay",
    "senderTint",
    "streaming",
    "onLinkPress",
    "codeBlock",
    "radius",
    "elevation",
    "outline",
    "clipped",
    "axis",
    "contentFit",
    // A video's own (`video.ts`): played on screen, muted, looped, its poster and controls.
    "muted",
    "loops",
    "autoplay",
    // A Lottie's own (`lottie.ts`): again and again, and how fast.
    "loop",
    "speed",
    "videoGravity",
    "controls",
    "nativeControls",
    // Its position as it plays and its end (`.onTimeUpdate`, `.onEnded`).
    "onTimeUpdate",
    "onEnded",
    // Its chapters and the controls' autoplay switch (`.chapters([…])`, `.autoplayNext($on)`).
    "chapters",
    "autoplayNext",
    // The next video the app offers at the end, and going there (`.upNext(…)`, `.onAutoplayNext { … }`).
    "upNext",
    "onAutoplayNext",
    // Its caption tracks (`.captions([VideoCaption(url:lang:label:)])`).
    "captions",
    // Where it starts, in seconds (`.startAt(83)`: a link to 1:23).
    "startAt",
    // The language heard by default on a stream with more than one audio rendition (`.audioLanguage("es")`, BCP 47).
    "audioLanguage",
    // What the system's media controls say plays (`.nowPlaying(VideoNowPlaying(title:artist:artwork:))`).
    "nowPlaying",
    // The app draws the captions: the words of the cue showing (`.onCaption { text in … }`).
    "onCaption",
    // The suggestions offered at the end, and going to one (`.endScreen([…])`, `.onEndScreen { index in … }`).
    "endScreen",
    "onEndScreen",
    // The app's actions in the control bar, and pressing one (`.playerActions([…])`, `.onPlayerAction { index in … }`).
    "playerActions",
    "onPlayerAction",
    // What a paused TV player shows under its chrome (`.playerShelf { … }`): the app's views.
    "playerShelf",
    // The stretches the controls offer to skip while the playhead is in one (`.skipRanges([VideoSkipRange(…)])`: Skip intro).
    "skipRanges",
    // The card a TV player's author opens (`.playerAuthorCard { … }`): the app's views.
    "playerAuthorCard",
    // A card's preview, played while a pointer rests on it (`.hoverPreview(MEDIA_CARD_PREVIEW_DELAY)`, BloomUI's `MediaCard`).
    "hoverPreview",
    // A gallery's own.
    "page",
    "pageIndicator",
    "mediaCorner",
    // A segmented control's own: it switches what is shown under it.
    "tabs",
    "allowsPictureInPicture",
    "startsPictureInPictureAutomatically",
    "onPreviousVideo",
    "onNextVideo",
    "poster",
    // A Deck's own (`deck.ts`).
    "panelId",
    "panelWidth",
    "resizeRange",
    "deckActive",
    "onResize",
    "onMove",
    "revealPanel",
    "panelGrow",
    "deckGap",
    "deckRadius",
    "partWeight",
    "onResizePair",
    // A resize handle's own (`ResizeHandle`): its drag's start and end, and a keyboard nudge.
    "onResizeStart",
    "onResizeEnd",
    "onNudge",
    "deckAppearance",
    "partTransient",
    "crossFade",
    "onLoad",
    "onError",
    // A list's own, and the view behind a page.
    "headerContent",
    "footerContent",
    "emptyState",
    "floatingContent",
    // `.floatingContentAnchor()`: a row's view that is top chrome for its list's floating view (`list.ts`).
    "floatingContentAnchor",
    "itemKey",
    "estimatedItemSize",
    "onEndReached",
    "onAwayFromTop",
    "onAwayFromBottom",
    "defaultScrollAnchor",
    // A ScrollArea's request to go to its end (`app-nodes.ts`).
    "scrollToEnd",
    "contentMargins",
    "contentMaxWidth",
    "contentGrows",
    "itemType",
    "columns",
    // Grid's own: its fixed tracks, its least cell width, its cells at their row's height, and its cells down columns (`grid-columns.ts`).
    "fixedColumns",
    "minCellWidth",
    "stretchItems",
    "flow",
    "itemLayout",
    "refreshable",
    // SVGIcon's own: the mark as a pull to refresh's indicator (a logo that draws itself), `svg-icon.ts`.
    "trace",
    "traceLoop",
    "traceStroke",
    "traceAccent",
    "stickyIndices",
    "restorationKey",
    "headerFitsContent",
    "tuning",
    "screen",
    "scrollbar",
    "scrollButtons",
    "scrollTargetBehavior",
    "scrollDismissesKeyboard",
    "keyboardTaps",
    "keyboardNavigation",
    "scrollPosition",
    "underlay",
    // A view over this one (`m$overlay`, SwiftUI's overlay).
    "overlay",
    // The environment (`$provide`, around the chain).
    "environment",
    // What leads a root screen's top toolbar inside (`environmentValues.rootToolbarLeading`, `top-toolbar.ts`): the environment too.
    "rootToolbarLeading",
    // What ends every screen's top toolbar inside, after its own actions (`environmentValues.rootToolbarTrailing`): the environment too.
    "rootToolbarTrailing",
    // A state's own control in the shell's place while it lasts (`replacesRootToolbarLeading`): the same environment value.
    "replacesRootToolbarLeading",
    "buttonStyle",
    // A press held and let go, and a layer placed by a fraction of its stack (`gestures.ts`).
    "selectionItem",
    "onSelectionDrag",
    "onPressingChanged",
    "layerAlignment",
    // A finger dragging the view and two pinching it, as they move and where they let go (`gestures.ts`).
    "drag",
    "onDragEnded",
    // Whether a mouse drags the view too, or only a finger and a pen (`gestures.ts`).
    "mouseDrags",
    "dragFromScrollTop",
    "pinch",
    "onPinchBegan",
    "onPinchEnded",
    // The device shaken while the view is drawn (`gestures.ts`, `devicemotion`).
    "onShake",
    // The D-pad's focus and the remote's keys (`focus.ts`, `docs/tv.mdx`).
    "focusable",
    "focusSection",
    "defaultFocus",
    // Where a vertical scroll holds the view a key's focus is on (`focus.ts`).
    "focusScrollAnchor",
    "onMoveCommand",
    "onPlayPauseCommand",
    "onExitCommand",
    "onFocusChange",
    // A screensaver's helpers (`screensaver.ts`, docs/screensaver.mdx): the screen kept on while the view is drawn, and its drift.
    "keepAwake",
    "burnInDrift",
    // A shell's own layer (an `AppShell` corner) steps aside for a full-screen route (`bottom-toolbar-mode.ts`, toolbar contract §10).
    "stepsAsideForFullScreen",
    // The view hosts the toasts raised while it is in front (`toast.ts`): above its bottom toolbar, else at its foot.
    "toastHost",
    // Whether the view is on screen past a share of it (`geometry.ts`, an `IntersectionObserver`).
    "onVisible",
    // What the view does, in a tooltip and its description (`help.ts`).
    "help",
    // A destination's mark on a glyph, the bottom bar's own (`bottom-bar.ts`).
    "glyphBadge",
    // A badge on a corner of any view (`modifiers.ts`' `m$badge`).
    "badge",
    // A text editor's count of characters under it (`modifiers.ts`' `m$showCount`, `text-field.ts`).
    "showCount",
    // A pager's turn between its pages (`pager.ts`); a meter that fills over a time, paused in place (`display.ts`).
    "pageTransition",
    "timer",
    "onComplete",
    // A progress bar a finger moves (`.onScrub { value in … }`, `display.ts`).
    "onScrub",
    // A field's error and its label naming a group (`forms.ts`).
    "error",
    "multiple",
    // A table's narrowest width, its columns' and cells' width, share and sort (`table.ts`).
    "minWidth",
    "width",
    "share",
    // A table column's: the table width it drops out under (`table.ts`).
    "hiddenBelow",
    "sort",
    // A breadcrumb folded into a menu, what sits between its items, and an item's menu of related pages (`breadcrumb.ts`).
    "collapses",
    "separatorView",
    "hoverMenu",
];

/// The nodes `.link(href)` is drawn on: a stack, a text and a list row (the anchor wraps the element they are).
const LINKABLE: &[&str] = &["VStack", "HStack", "ZStack", "Group", "Text", "RawText", "ListItem"];

/// The nodes that are a link of their own with a `.link(href)`: built on an anchor (`LinkButton`), not wrapped in one.
const OWN_LINK: &[&str] = &["Button"];

/// The nodes whose `.link(href)` is their own handler (`m$link` calls it where it is written): a breadcrumb's item, an anchor inside it.
const LINK_HANDLER: &[&str] = &["BreadcrumbItem"];

/// What a linked view says of itself to assistive technology: on a link it is the link's (the anchor's), not the view inside it.
const DESCRIBES_THE_LINK: &[&str] = &["label", "hint", "accessibilityState"];

/// The `.link(href)` of a chain, and the calls that describe it.
struct LinkChain<'e> {
    link: &'e Call,
    /// `.label`, `.hint` and `.accessibilityState` of the chain, in the order they are written: the call's expression, the call, its
    /// modifier, and whether its labelled arguments are one object.
    described: Vec<(&'e Expr, &'e Call, &'e Ident, bool)>,
}

/// The modifiers that set an environment value for what is inside the view (spec §7.4): the chain
/// they are in is built under `$provide`. `.disabled()` is also the view's own.
/// `.colorScope(…)` is one too: what is inside it reads its scheme as `@Environment(\.colorScheme)` (none keeps the one above).
const ENVIRONMENT_SETTERS: &[&str] = &[
    "environment",
    "disabled",
    "controlSize",
    "buttonStyle",
    "rootToolbarLeading",
    "rootToolbarTrailing",
    "replacesRootToolbarLeading",
    "colorScope",
];

/// The kinds of the DOM's nodes that take `disabled` themselves and keep it from what they hold
/// (`ENVIRONMENT_TAKERS.disabled` but a stack: render.tsx `handsDownDisabled`). A test reads the
/// DOM runtime's generated `takers` to keep this the same.
const DISABLED_KEEPERS: &[&str] = &[
    "zstack",
    "button",
    "groupedSectionItem",
    "textField",
    "toggle",
    "checkbox",
    "search",
    "settingsSelect",
];

/// Where a file is, for the origins the development tools stamp on what it draws
/// (`Options::devtools`): its path under the page's root, and its lines.
pub(super) struct DevSite {
    file: String,
    /// The byte offset each line starts at.
    lines: Vec<u32>,
    source: String,
}

impl DevSite {
    /// The site of a standalone DOM page's file, when its build asks for the tools.
    pub(super) fn of(options: &crate::Options, filename: &str, source: &str) -> Option<Self> {
        let tools = options.devtools.as_ref()?;
        let path = std::path::Path::new(filename);
        let file = path.strip_prefix(&tools.root).unwrap_or(path).to_string_lossy().replace('\\', "/");
        let mut lines = vec![0];
        lines.extend(source.match_indices('\n').map(|(at, _)| at as u32 + 1));
        Some(DevSite { file, lines, source: source.to_string() })
    }

    /// `Sources/Shell/WelcomeHome.bloom:14:7`: the 1-based line and column (in characters) of `offset`.
    fn origin(&self, offset: u32) -> String {
        let line = self.lines.partition_point(|&start| start <= offset).max(1);
        let start = self.lines[line - 1] as usize;
        let end = (offset as usize).min(self.source.len());
        let column = self.source.get(start..end).map_or(0, |text| text.chars().count()) + 1;
        format!("{}:{line}:{column}", self.file)
    }
}

/// A view being emitted for the DOM.
#[derive(Default)]
pub(super) struct DomView {
    /// The view's name, for the origin of the nodes it draws (`Options::devtools`).
    name: String,
    /// The base calls of function views already inside their region (`$r(() => f(…).padding())`),
    /// so the chain's receiver is not a second one.
    regions: HashSet<ExprId>,
    /// Locals read through a getter, `x()`: states, derived members, body `let`s, row items.
    getters: HashSet<LocalId>,
    /// View-valued `let` bindings build under the environment at each placement.
    view_factories: HashSet<LocalId>,
    /// Props, read where they are used: `$props.title`, with its default when absent.
    props: HashMap<LocalId, String>,
    /// Optional children with a presence bit on the view's props.
    optional_slots: HashSet<LocalId>,
    /// What the view's TS hooks gave, read from the host that runs them (`props.$hooks().x`).
    hooks: HashMap<LocalId, String>,
    /// Each `@Observable` model the view reads, through its observation (`model$observed()`):
    /// a read of a field it subscribed to runs again when that field is `$set`.
    observed: HashMap<LocalId, String>,
    /// The models read while the view draws that are bound where it draws (a body `let`, an `if let`, a
    /// row's item), with the fields it reads of each: subscribed where they are bound ([`Emitter::dom_observe_bound`]).
    unbound: HashMap<LocalId, Vec<String>>,
    /// The parameters of the `.when(…) { v in … }` closures being emitted: a modifier called on one is a method
    /// of the variant's recorder (`v.hidden()`), not a modifier of a node.
    variants: Vec<String>,
    /// The calls of a chain that sets the environment, and its node, by id: the environment's
    /// entries (a `$tN` constant) the views inside it are built under.
    provided: HashMap<ExprId, String>,
    /// A chain's base that is not a node (a view, a branch), built under its chain's entries.
    provided_base: HashMap<ExprId, String>,
    /// The calls of the chains already read for a `.link(href)` (so each chain is read once, at its outermost call).
    link_scanned: HashSet<ExprId>,
    /// The `.link(href)` calls the chain's outermost call applies after the rest of the chain.
    link_hoisted: HashSet<ExprId>,
    /// The `Button` calls whose chain holds a `.link(href)`: built as `LinkButton`, the button on an anchor, which takes
    /// the address as its own option.
    link_buttons: HashSet<ExprId>,
    /// A chain's own `.bottomToolbar(mode)` calls written inside its own bar (`.bottomToolbar(view)`): applied outside the bar, so the bar
    /// steps aside only for a `.hidden` a view inside it declares, never for its own chain's (`dom_own_toolbar_modes`).
    toolbar_modes_hoisted: HashSet<ExprId>,
}

impl DomView {
    /// A view (or a function that returns one) named `name`, nothing read yet.
    pub(super) fn named(name: &str) -> Self {
        DomView { name: name.to_string(), ..DomView::default() }
    }
}

impl Emitter<'_> {
    /// Whether `f` is a function that returns a view (or one that may be nothing) and is emitted outside any view: its body is
    /// drawn by the DOM runtime as a view's is. A function inside a view is drawn under that view.
    pub(super) fn dom_free_view_function(&self, f: &FnDecl) -> bool {
        if self.dom.is_some() {
            return false;
        }
        let ret = f
            .ret
            .as_ref()
            .and_then(|r| self.ck.type_exprs.get(&r.span))
            .or_else(|| self.ck.fn_rets.get(&f.span));
        match ret {
            Some(Ty::View(_)) => true,
            Some(Ty::Option(inner)) => matches!(**inner, Ty::View(_)),
            _ => false,
        }
    }

    /// Emitting a view for the DOM renderer.
    pub(super) fn in_dom_view(&self) -> bool {
        self.dom.is_some()
    }

    /// `Sources/Shell/WelcomeHome.bloom:14:7` for `span`'s start, under `Options::devtools`.
    fn dev_origin(&self, span: Span) -> String {
        self.dev_site.as_ref().map(|site| site.origin(span.start)).unwrap_or_default()
    }

    /// `node` stamped with where it is written and the view that draws it, under `Options::devtools`
    /// (`$devAt(node, "Sources/Shell/WelcomeHome.bloom:14:7", "WelcomeHome")`); `node` itself otherwise.
    fn dev_at(&mut self, span: Span, node: Frag) -> Frag {
        if self.dev_site.is_none() {
            return node;
        }
        let view = self.dom.as_ref().map(|d| d.name.clone()).unwrap_or_default();
        let origin = self.dev_origin(span);
        let at = self.dom_import("$devAt");
        let mut out = Frag::of(format!("{at}("));
        out.f(node).s(&format!(", {origin:?}, {view:?})"));
        out
    }

    /// Whether the view being emitted reads the model `local` through its observation (`model$observed()`).
    pub(super) fn dom_observes(&self, local: LocalId) -> bool {
        self.dom.as_ref().is_some_and(|d| d.observed.contains_key(&local))
    }

    /// A stored `let` changes only when the owning instance is replaced. Reading it
    /// through the model's version also rebuilt views bound to a constant child
    /// (such as a sidebar) on unrelated writes to its parent (the current page).
    pub(super) fn dom_constant_base(&self, object: &Expr, field: &str) -> Option<String> {
        let dom = self.dom.as_ref()?;
        let NameRes::Local(local) = self.ck.names.get(&object.id)?;
        let observation = dom.observed.get(local)?;
        let ty = match self.expr_ty(object) {
            Ty::Option(inner) => *inner,
            other => other,
        };
        let Ty::Adt(def, _) = ty else { return None };
        let class = self.ck.defs[def].class.as_ref()?;
        class.constants.iter().any(|name| name == field).then(|| format!("{observation}.identity()"))
    }

    /// A name the DOM runtime exports, imported from `.bloom/dom/`.
    pub(super) fn dom_import(&mut self, name: &str) -> String {
        self.dom_imports.insert(name.to_string());
        name.to_string()
    }

    /// What the DOM renderer does not draw is an error of a web build (`Platform::Web`): a check
    /// for every platform, or a native build, compiles the module's TypeScript without it.
    pub(super) fn dom_errors(&self) -> bool {
        self.options.platform == Some(crate::Platform::Web)
    }

    fn dom_error(&mut self, code: &'static str, span: Span, message: String, help: &str) -> Frag {
        if !self.dom_errors() {
            return Frag::of("undefined");
        }
        self.diagnostics.push(
            Diagnostic::error(code, span, message)
                .label("not drawn by the DOM renderer")
                .help(help)
                .toolchain("the-dom-renderer"),
        );
        Frag::of("undefined")
    }

    pub(super) fn dom_unsupported(&mut self, span: Span, what: impl Into<String>) -> Frag {
        let what = what.into();
        self.dom_error(
            "B0960",
            span,
            format!("the DOM renderer does not draw {what} yet"),
            "write it another way, or add it to the DOM runtime (ADR 0004)",
        )
    }

    pub(super) fn dom_react_only(&mut self, span: Span, what: impl Into<String>) -> Frag {
        let what = what.into();
        self.dom_error(
            "B0961",
            span,
            format!("{what} needs React, which Bloom does not have"),
            "write it in Bloom",
        )
    }

    /// The local a binding pattern's name declares, by its span.
    fn local_at(&self, span: Span) -> Option<LocalId> {
        self.ck.locals.iter().position(|l| l.span == span)
    }

    /// Every local a pattern binds.
    fn pattern_locals(&self, pattern: &Pattern) -> Vec<LocalId> {
        let mut spans = Vec::new();
        bound_spans(pattern, &mut spans);
        spans.into_iter().filter_map(|s| self.local_at(s)).collect()
    }

    /// Testing a slot for absence is a layout decision, not a request to
    /// construct its subtree. Keep dynamic optionals reactive on the fallback.
    pub(super) fn dom_slot_presence(&self, expr: &Expr) -> Option<String> {
        let dom = self.dom.as_ref()?;
        let NameRes::Local(id) = self.ck.names.get(&expr.id)?;
        dom.optional_slots
            .contains(id)
            .then(|| format!("{}.$has${}", self.props_param(), self.ck.locals[*id].name))
    }

    /// The name a getter or prop local reads as (`x()`, `$props.title`), for [`Emitter::local_name`].
    pub(super) fn dom_local(&self, local: LocalId) -> Option<String> {
        let dom = self.dom.as_ref()?;
        if let Some(observed) = dom.observed.get(&local) {
            return Some(format!("{observed}()"));
        }
        if let Some(read) = dom.props.get(&local).or_else(|| dom.hooks.get(&local)) {
            return Some(read.clone());
        }
        if dom.getters.contains(&local) {
            let info = &self.ck.locals[local];
            let name = self.ck.renamed.get(&info.span).cloned().unwrap_or_else(|| js_name(&info.name));
            return Some(format!("{name}()"));
        }
        None
    }

    /// Whether `expr` reads anything that can change while the view is drawn, outside the
    /// closures in it (a closure reads its state when it runs). A closure given to a call is
    /// read by it now, as a trailing one is (`list.contains(where: { $0 == path })` reads `path`), and so is one called where it
    /// stands (`let loading: Bool = { if case .loading = load { return true } else { return false } }()` reads `load`).
    fn dom_reactive(&self, expr: &Expr) -> bool {
        let Some(dom) = &self.dom else { return false };
        let mut called: HashSet<ExprId> = HashSet::default();
        crate::analysis::walk_expr(expr, &mut |node| {
            if let crate::analysis::Node::Expr(e) = node
                && let ExprKind::Call(call) = &e.kind
            {
                if matches!(unparen(&call.callee).kind, ExprKind::Closure(_)) {
                    called.insert(unparen(&call.callee).id);
                }
                called.extend(
                    call.args
                        .iter()
                        .filter(|a| matches!(a.value.kind, ExprKind::Closure(_)))
                        .map(|a| a.value.id),
                );
            }
        });
        let mut inside_closures: HashSet<ExprId> = HashSet::default();
        crate::analysis::walk_expr(expr, &mut |node| {
            if let crate::analysis::Node::Expr(e) = node
                && let ExprKind::Closure(c) = &e.kind
                && !called.contains(&e.id)
            {
                for stmt in &c.body {
                    crate::analysis::walk_stmt(stmt, &mut |inner| {
                        if let crate::analysis::Node::Expr(x) = inner {
                            inside_closures.insert(x.id);
                        }
                    });
                }
            }
        });
        let mut found = false;
        crate::analysis::walk_expr(expr, &mut |node| {
            let crate::analysis::Node::Expr(e) = node else { return };
            if found || inside_closures.contains(&e.id) {
                return;
            }
            let local = match self.ck.names.get(&e.id) {
                Some(NameRes::Local(local)) => Some(*local),
                _ => self.ck.bindings.get(&e.id).map(|(l, _)| *l),
            };
            if self.dom_localizes(e) || self.dom_model_read(e) || self.dom_model_fn(e) {
                found = true;
                return;
            }
            let local = local.map(|l| self.narrowed_from.get(&l).copied().unwrap_or(l));
            if let Some(local) = local {
                let info = &self.ck.locals[local];
                if dom.getters.contains(&local)
                    || dom.props.contains_key(&local)
                    || dom.hooks.contains_key(&local)
                    || dom.observed.contains_key(&local)
                    || self.ck.whole_props.contains(&local)
                    || matches!(info.kind, LocalKind::Bound | LocalKind::Handler)
                {
                    found = true;
                }
            }
        });
        found
    }

    /// Whether `e` calls a function that reads a model's state through its type (`CheckResult::model_fns`: `unreadLabel()` over
    /// `Store.shared.unread`, `post.badge` an extension's computed property over one): placed, it is a region, so what the function
    /// reads as it runs subscribes it.
    fn dom_model_fn(&self, e: &Expr) -> bool {
        if self.ck.model_fns.is_empty() {
            return false;
        }
        match &e.kind {
            ExprKind::Call(call) => match self.ck.calls.get(&e.id) {
                Some(CallRes::Extension { func, .. }) => self.ck.model_fns.contains(&**func),
                Some(CallRes::Bloom { .. }) => matches!(
                    self.ck.names.get(&call.callee.id),
                    Some(NameRes::Local(l)) if self.ck.locals[*l].kind == LocalKind::ModuleFn
                        && self.ck.model_fns.contains(&self.ck.locals[*l].name)
                ),
                _ => false,
            },
            ExprKind::Field(..) | ExprKind::OptField(..) => matches!(
                self.ck.fields.get(&e.id),
                Some(FieldRes::Extension(func) | FieldRes::StaticGet(func)) if self.ck.model_fns.contains(&**func)
            ),
            _ => false,
        }
    }

    /// Whether `e` reads an `@Observable` model's state where no view local holds it: a field that is `$set`
    /// (`Inbox.shared.unread`, `Live.shared.inbox.unread`, read as `$get`), or a member that reads its own fields where it runs
    /// (`Inbox.shared.hasUnread`, `Inbox.shared.label("n")`, whose `self.unread` is `$get`). Placed, it is a region, so the
    /// `$get` subscribes it, exactly as `let inbox = Inbox.shared; inbox.unread` does through its `$observed`.
    fn dom_model_read(&self, e: &Expr) -> bool {
        let (ExprKind::Field(object, name) | ExprKind::OptField(object, name)) = &e.kind else {
            return false;
        };
        let ty = match self.expr_ty(object) {
            Ty::Option(inner) => *inner,
            other => other,
        };
        let Ty::Adt(def, _) = ty else { return false };
        let d = &self.ck.defs[def];
        let Some(class) = d.class.as_ref().filter(|c| c.observable) else { return false };
        let field = &name.name;
        if !d.fields().iter().any(|f| f.name == *field) {
            // A computed property or a method: what it reads of `self` is `$get`.
            return true;
        }
        // A `let`, an `@ObservationIgnored` field and a `lazy var`'s are never `$set`.
        !(field.starts_with("lazy$") || class.constants.iter().chain(&class.unobserved).any(|f| f == field))
    }

    /// Whether `e` makes a string in the reader's language: a Bloom function, method or computed property that gives a `String`
    /// (`String(localized:)`, a helper that localizes, `date.formatted()`, `count.formatted()`), which the standard library writes
    /// in the preferred locale and reads it as the runtime's signal. Placed in a view it is a getter, so a change of language draws
    /// it again where it is, though it reads nothing else that changes. A `String`'s own members (`uppercased()`) are not: they
    /// change only with their receiver.
    fn dom_localizes(&self, e: &Expr) -> bool {
        let lowered = match &e.kind {
            ExprKind::Call(_) => match self.ck.calls.get(&e.id) {
                Some(CallRes::Bloom { .. }) => None,
                Some(CallRes::Extension { func, .. }) => Some(func.clone()),
                _ => return false,
            },
            ExprKind::Field(..) => match self.ck.fields.get(&e.id) {
                Some(FieldRes::Extension(func) | FieldRes::StaticGet(func)) => Some(func.clone()),
                _ => return false,
            },
            _ => return false,
        };
        if lowered.is_some_and(|func| func.starts_with("String$") && !func.starts_with("String$$localized")) {
            return false;
        }
        let ty = self.ck.types.get(&e.id).cloned();
        matches!(ty, Some(Ty::Str)) || matches!(ty, Some(Ty::Option(inner)) if *inner == Ty::Str)
    }

    /// `expr` emitted with the statements it needs: `(prelude, value)`.
    fn dom_with_prelude(&mut self, emit: impl FnOnce(&mut Self) -> Frag) -> (Vec<Frag>, Frag) {
        self.bufs.push(Vec::new());
        let value = emit(self);
        let prelude = self.bufs.pop().expect("the value");
        (prelude, value)
    }

    /// A thunk's body: `value` alone, or `{ prelude; return value; }`.
    fn dom_thunk(prelude: Vec<Frag>, value: Frag) -> Frag {
        if prelude.is_empty() {
            let object = value.text.trim_start().starts_with('{');
            let mut out = Frag::of("() => ");
            out.f(if object { value.wrap("(", ")") } else { value });
            return out;
        }
        let mut out = Frag::of("() => {\n");
        for line in prelude {
            out.f(line).s("\n");
        }
        out.s("return ").f(value).s(";\n}");
        out
    }

    /// A value where a node or a modifier places it: a getter when it reads something reactive,
    /// a node when it is a view, the value itself otherwise.
    pub(super) fn dom_placed(&mut self, value: &Expr) -> Frag {
        if matches!(self.ck.types.get(&value.id), Some(Ty::View(_))) {
            return self.dom_child(value);
        }
        self.dom_placed_value(value)
    }

    /// [`Self::dom_placed`] of what is a value where it goes, whatever its type: a node's glyph
    /// (`Icon(on ? .volumeMute : .volumeUp)`) is the glyph's path, though a glyph component's
    /// TS type, when Bloom's types resolve, is a view's.
    fn dom_placed_value(&mut self, value: &Expr) -> Frag {
        // A closure reads when it runs; a binding (`$x`, `Binding(get:set:)`) holds its getter;
        // a `navigate(…)` reads its place when it is pressed (`$navigate`).
        if matches!(value.kind, ExprKind::Closure(_) | ExprKind::Binding(_))
            || matches!(self.ck.calls.get(&value.id), Some(CallRes::Binding { .. } | CallRes::Navigate))
            || matches!(self.ck.types.get(&value.id), Some(Ty::Fn(_) | Ty::Binding(_)))
            || !self.dom_reactive(value)
        {
            return self.expr(value);
        }
        let (prelude, text) = self.dom_with_prelude(|this| this.expr(value));
        let r = self.dom_import("$r");
        Self::dom_thunk(prelude, text).wrap(&format!("{r}("), ")")
    }

    // ---- the view ----------------------------------------------------------------

    pub(super) fn dom_view_decl(&mut self, index: usize, item: &Item, v: &ViewDecl) -> Frag {
        let name = v.name.name.clone();
        if !matches!(v.kind, ViewKind::View | ViewKind::Screen | ViewKind::Layout) {
            return self
                .dom_unsupported(v.name.span, format!("a `{name}` of this kind (menus and view modifiers)"));
        }
        // A view generic over its rows (`DataTable<Row>`) is a generic TS function: JS erases the parameters. One whose parameters
        // conform to a protocol needs its witnesses passed, which the DOM's views do not take yet.
        if !v.constraints.is_empty() {
            return self
                .dom_unsupported(v.name.span, "a generic view whose type parameters conform to a protocol");
        }
        if self.ck.view_handles.contains_key(&name) {
            return self
                .dom_unsupported(v.name.span, "a view with a handle (`public func`s or `@Forwarded`)");
        }
        let info = self.ck.views.get(&index).cloned().unwrap_or_default();
        let mut setters = HashMap::default();
        for locals in &info.members {
            for local in locals {
                if self.ck.locals[*local].kind == LocalKind::State {
                    let plain = format!("set{}", capitalised(&self.ck.locals[*local].name));
                    let name = if self.names.contains(&plain) { format!("${plain}") } else { plain };
                    setters.insert(*local, name);
                }
            }
        }
        self.view = Some(ViewState { setters });
        // Its type parameters: the function's, its props', and a closure's hoisted out of it (`view_generics`).
        let generics = self.generics(&v.generics);
        let saved_generics = std::mem::replace(&mut self.view_generics, generics.clone());
        self.dom = Some(DomView { name: name.clone(), ..DomView::default() });
        self.bufs.push(Vec::new());
        let props = self.props_param();
        // Props: read where they are used, so a getter the parent passed stays live.
        let mut fields = Vec::new();
        let params = v.params.as_deref().unwrap_or_default();
        let mut locals = info.props.iter();
        for param in params {
            if param.spread {
                return self.dom_unsupported(param.span, "a view whose props spread a type (`..Props`)");
            }
            let Some(local) = locals.next() else { break };
            let mut ty = self.ck.locals[*local].ty.clone();
            if self.ck.locals[*local].kind == LocalKind::Bound {
                ty = Ty::Binding(Box::new(ty));
            }
            let key = prop_key(&param.name.name);
            let optional = if param.default.is_some() { "?" } else { "" };
            fields.push(format!("  readonly {key}{optional}: {};", self.ts_type(&ty)));
            // A concrete child in an optional slot is known to exist without calling
            // its getter. Other callers (including JS) keep the normal null check.
            if matches!(&ty, Ty::Option(inner) if matches!(**inner, Ty::View(_))) {
                fields.push(format!("  readonly $has${}?: true;", param.name.name));
                self.dom.as_mut().expect("the view").optional_slots.insert(*local);
            }
            let read = member(Frag::of(props), &param.name.name).text;
            let read = match &param.default {
                // `var postId: String? = none`: left out, the prop is already `undefined`.
                Some(default) if matches!(default.kind, ExprKind::None) => read,
                Some(default) => {
                    let default = self.expr(default);
                    format!("({read} ?? {})", default.text)
                }
                None => read,
            };
            self.dom.as_mut().expect("the view").props.insert(*local, read);
        }
        let export = if !item.visibility.exported(self.options.modules) { "" } else { "export " };
        let props_name = format!("{name}Props");
        let observed = self.ck.observed.get(&index).cloned().unwrap_or_default();
        // The view's TS hooks (`let user = useAuth()`) run in React, in the host that mounts the
        // view (`BloomDomHost`, the migration's temporary bridge): the view reads what they gave.
        let hook_members: Vec<(&LetStmt, &Vec<LocalId>)> = v
            .members
            .iter()
            .zip(&info.members)
            .filter_map(|(m, locals)| match m {
                Member::Let(l) if self.is_hook_let(l, locals) => Some((l, locals)),
                _ => None,
            })
            .collect();
        // React runs a TS hook; a Bloom page has no React.
        for (l, _) in &hook_members {
            self.dom_react_only(l.value.span, "a TS hook");
        }
        for (_, locals) in &hook_members {
            for local in locals.iter() {
                let name = self.bound_local_name(*local);
                let read = format!("{props}.$hooks!().{name}");
                self.dom.as_mut().expect("the view").hooks.insert(*local, read);
            }
        }
        if !hook_members.is_empty() {
            fields.push(format!("  readonly $hooks?: () => ReturnType<typeof {name}$hooks>;"));
        }
        // Each `@Observable` model it reads (a state, a prop, a member): observed for the fields it
        // reads (`$observed`), every read of it through the observation, so a `$set` of one runs
        // again what read it, and a new model is subscribed in its place. A member's model (a `let` or a `@State`) is observed
        // right after the member that holds it, so the members after it (a function that looks something up in it) read through
        // the observation too; a prop's, after all of them.
        let mut done: HashSet<LocalId> = HashSet::default();
        let observe = |this: &mut Self, local: LocalId, fields: &Vec<String>| {
            let read = this.dom_local(local).unwrap_or_else(|| this.bound_local_name(local));
            let observation = format!("{}$observed", this.bound_local_name(local));
            let function = this.dom_import("$observed");
            let fields: Vec<String> = fields.iter().map(|f| format!("{f:?}")).collect();
            this.push_stmt(Frag::of(format!(
                "const {observation} = {function}(() => {read}, [{}]);",
                fields.join(", ")
            )));
            this.dom.as_mut().expect("the view").observed.insert(local, observation);
        };
        for (member, locals) in v.members.iter().zip(&info.members) {
            self.dom_member(member, locals);
            // A state's model too: a method declared after it (a `status()` the body draws) reads it through the observation.
            if !matches!(member, Member::Let(_) | Member::State(_)) {
                continue;
            }
            for local in locals {
                if let Some((_, fields)) = observed.iter().find(|(l, _)| l == local) {
                    observe(self, *local, fields);
                    done.insert(*local);
                }
            }
        }
        for (local, fields) in &observed {
            if done.contains(local) {
                continue;
            }
            let member = info.props.contains(local) || info.members.iter().any(|m| m.contains(local));
            if !member {
                // A model bound where the view draws (a body `let`, an `if let`, a row's item) is subscribed
                // there; one only a handler reads (a method's `if let p = player`) is read when it runs.
                if !fields.is_empty() && self.ck.observed_drawn.contains(&(index, *local)) {
                    self.dom.as_mut().expect("the view").unbound.insert(*local, fields.clone());
                }
                continue;
            }
            observe(self, *local, fields);
        }
        // The body: its `let`s (computations), then its one view.
        let root = v
            .body
            .stmts
            .iter()
            .rev()
            .find_map(|s| if let StmtKind::Expr(e) = &s.kind { Some(e) } else { None });
        let mut drawn = Frag::of("null");
        let mut kids = self.dom_children(&v.body.stmts);
        let left: Vec<LocalId> = {
            let mut left: Vec<LocalId> =
                self.dom.as_ref().expect("the view").unbound.keys().copied().collect();
            left.sort_unstable();
            left
        };
        for local in left {
            let span = self.ck.locals[local].span;
            self.dom_unsupported(
                span,
                "an `@Observable` model bound by a pattern or a closure (hold it in a member, a body `let`, an `if let` or a `for` row)",
            );
        }
        if kids.len() == 1 {
            drawn = kids.pop().expect("one");
        } else if !kids.is_empty() {
            drawn = Frag::join(kids, ", ").wrap("[", "]");
        }
        // A body that is one reactive read (`$r(() => pick(…))`): the nodes it gives, built again when it changes.
        if is_getter_call(&drawn.text) {
            let nodes = self.dom_import("$nodes");
            drawn = drawn.wrap(&format!("{nodes}("), ")");
        }
        self.push_stmt(Frag::of("const $view = ").f(drawn).s(";").clone());
        // Effects, once the body is built: in the order they are written.
        if let Some(root) = root {
            for (call, watched) in self.effects(root) {
                match watched {
                    Some(ty) => self.dom_change_effect(call, &ty),
                    None => self.dom_task_effect(call),
                }
            }
        }
        self.push_stmt(Frag::of("return $view;"));
        let lines = self.bufs.pop().expect("the view");
        self.dom = None;
        let hooks = if hook_members.is_empty() {
            Frag::default()
        } else {
            self.dom_hooks_fn(&name, &props_name, v, &info, export)
        };
        self.view = None;
        self.view_generics = saved_generics;
        let mut out = Frag::default();
        if !fields.is_empty() {
            out.s(&format!("{export}interface {props_name}{generics} {{\n{}\n}}\n", fields.join("\n")));
        }
        let props_name = format!("{props_name}{generics}");
        let node = self.dom_import("Node");
        let param = if fields.is_empty() {
            format!("{props}: Record<string, never> = {{}}")
        } else if fields.iter().all(|f| f.split_once(": ").is_some_and(|(key, _)| key.ends_with('?'))) {
            // Every prop has a default: the view is drawn with `()`, and its props are what it was given, none.
            format!("{props}: {props_name} = {{}}")
        } else {
            format!("{props}: {props_name}")
        };
        let prefix = match v.kind {
            ViewKind::View => export.to_string(),
            // A route's default export: the router mounts it (ADR 0004: the router on the DOM is
            // its own family; a screen built here is mounted with `mount`).
            _ => "export default ".to_string(),
        };
        out.mark(item.span).s(&format!("{prefix}function {name}{generics}({param}): {node} {{\n"));
        out.reserve_lines(&lines);
        for line in lines {
            out.f(line).s("\n");
        }
        out.s("}\n");
        // The view is a hot-swappable one in the tools' registry (`$devView`): called as before, its
        // body replaced when its module is.
        if self.dev_site.is_some() && v.kind == ViewKind::View {
            let origin = self.dev_origin(v.name.span);
            let view = self.dom_import("$devView");
            out.s(&format!("{name} = {view}({name:?}, {origin:?}, {name});\n"));
        }
        if !hooks.text.is_empty() {
            out.f(hooks);
            out.s(&format!("{name}.$hooks = {name}$hooks;\n"));
        }
        if v.kind == ViewKind::View && item.visibility == Visibility::PubDefault {
            out.s(&format!("export default {name};\n"));
        }
        out
    }

    fn dom_member(&mut self, member: &Member, locals: &[LocalId]) {
        match member {
            Member::Equal(_) => {}
            Member::Effect(e) => self.dom_effect(e),
            Member::State(state) => {
                let local = locals[0];
                let ty = self.ck.locals[local].ty.clone();
                let ts = self.ts_type(&ty);
                let name = js_name(&self.ck.locals[local].name);
                match state.attr {
                    // A view with a handle stops at `dom_view_decl`.
                    StateAttr::Forwarded => {}
                    StateAttr::Namespace => {
                        self.push_stmt(Frag::at(
                            state.span,
                            format!("const {name} = {{ frames: new Map() }};"),
                        ));
                    }
                    StateAttr::Ref => {
                        let value =
                            if self.is_view_ref(local) { Frag::of("null") } else { self.expr(&state.value) };
                        let inner = match &ty {
                            Ty::Option(inner) if self.is_view_ref(local) => {
                                format!("{} | null", self.ts_type(inner))
                            }
                            _ => ts,
                        };
                        let mut line = Frag::at(
                            state.span,
                            format!("const {name}: {{ current: {inner} }} = {{ current: "),
                        );
                        line.f(value).s(" };");
                        self.push_stmt(line);
                    }
                    StateAttr::State if self.ck.unique_ids.contains(&state.value.id) => {
                        let id = self.dom_import("$uniqueId");
                        self.push_stmt(Frag::at(state.span, format!("const {name} = {id}();")));
                    }
                    StateAttr::State => {
                        let setter = self.setter(local);
                        let mut value = self.expr(&state.value);
                        // The initial value is read once, when the view is made (SwiftUI's `@State`): never by the computation that is
                        // building the view. Read in it, a prop the initial value names (`page = start(users, start)`) made that
                        // computation draw the whole view again, with fresh state and its `.task`s run again, each time the prop
                        // changed: the stories viewer's `.task` marked an item seen, the seen mark changed the ring's person, which
                        // its `start` read, and the viewer was made again, without end (the page hung, then ran out of memory).
                        if !reads_nothing(&state.value) {
                            self.dom_import("untrack as $untrack");
                            value = value.wrap("$untrack(() => (", "))");
                        }
                        // The cell is found again by its name and type: by the hot swap, in the view instance it belongs to; by a
                        // `VirtualList`, in the row it is built in, when the row is drawn again (`row-state.ts`).
                        let key = format!("{:?}", format!("{}:{ts}", self.ck.locals[local].name));
                        // A View's DOM and effects belong to this render. Keep them as long as the instance lives (for example
                        // AppShell moving its main stack), but never borrow them from a disposed hot-swap or recycled row.
                        let mut line = if holds_views(Some(&ty)) {
                            let cell = self.dom_import("$signal");
                            Frag::at(state.span, format!("const [{name}, {setter}] = {cell}<{ts}>("))
                        } else if self.dev_site.is_some() {
                            let cell = self.dom_import("$devState");
                            Frag::at(state.span, format!("const [{name}, {setter}] = {cell}<{ts}>({key}, "))
                        } else {
                            let cell = self.dom_import("$state");
                            Frag::at(state.span, format!("const [{name}, {setter}] = {cell}<{ts}>({key}, "))
                        };
                        line.f(value).s(");");
                        self.push_stmt(line);
                        self.dom.as_mut().expect("the view").getters.insert(local);
                    }
                    StateAttr::List | StateAttr::Record => {
                        self.dom_unsupported(
                            state.attr_span,
                            "`@list` and `@record` (Bloom Data on the DOM)",
                        );
                    }
                    // `@Environment(\.openURL)`: the system's action (SwiftUI's `OpenURLAction`), a
                    // function, the same for the view's life: no getter, read `openURL(url)`.
                    StateAttr::Env if self.open_url(state) => {
                        let action = self.dom_import("openURLAction");
                        self.push_stmt(Frag::at(state.span, format!("const {name} = {action};")));
                    }
                    // `@Environment(\.scrollToTop)`: the screen's stack's action (`scrollToTopAction`), read where the view is
                    // built so it is the view's own stack; a function, the same for the view's life, read `scrollToTop()`.
                    StateAttr::Env if self.scroll_to_top(state) => {
                        let action = self.dom_import("scrollToTopAction");
                        self.push_stmt(Frag::at(state.span, format!("const {name} = {action}();")));
                    }
                    // `@Environment(\.scrollTo)`: its sibling (`scrollToAction`), read where the view is built for the same reason; called
                    // `scrollTo(id)`, it takes the screen's list that holds the row `id` to it.
                    StateAttr::Env if self.scroll_to(state) => {
                        let action = self.dom_import("scrollToAction");
                        self.push_stmt(Frag::at(state.span, format!("const {name} = {action}();")));
                    }
                    // `@Environment(\.safeAreaInsets)` and `\.contentInsets`: the runtime's getters of
                    // the std's `EdgeInsets`, the device's safe area (and the screen's chrome around
                    // the view), as the React path reads them with hooks.
                    StateAttr::Env if self.insets_key(state).is_some() => {
                        // Imported under a name of its own: the member is often named as the key (`contentInsets`).
                        let key = self.insets_key(state).expect("an insets key");
                        self.dom_import(&format!("{key} as ${key}"));
                        let getter = format!("${key}");
                        self.push_stmt(Frag::at(state.span, format!("const {name} = {getter}();")));
                        self.dom.as_mut().expect("the view").getters.insert(local);
                    }
                    // `@Environment(\.locale)`: the standard library's `Locale` of the one strings are shown
                    // in (the app's `Locale.prefer`, else the device's), as Kotlin's `Environment.localeIdentifier`:
                    // the same observation `String(localized:)` draws from, so a change of language draws the
                    // places that read it again.
                    // `@Environment(\.pathname)`: the path of the screen in front, the navigator's, a getter read `x()`.
                    StateAttr::Env if self.pathname_key(state) => {
                        let getter = self.dom_import("$pathname");
                        self.push_stmt(Frag::at(state.span, format!("const {name} = {getter}();")));
                        self.dom.as_mut().expect("the view").getters.insert(local);
                    }
                    StateAttr::Env if self.locale_key(state) => {
                        let observe = self.dom_import("$observe");
                        let derive = self.dom_import("$derive");
                        self.push_stmt(Frag::at(
                            state.span,
                            format!(
                                "const {name}$id = {observe}(($prev, $onChange) => observeLocalization($onChange, $prev));"
                            ),
                        ));
                        self.push_stmt(Frag::of(format!(
                            "const {name} = {derive}(() => ({{ identifier: {name}$id() }}));"
                        )));
                        self.dom.as_mut().expect("the view").getters.insert(local);
                    }
                    // `@Environment(\.k)`: the value set above where the view is built (`$provide`),
                    // a getter read `x()`, so a reactive value reaches what reads it.
                    StateAttr::Env => {
                        // `\.accessibilityReduceMotion`: the page's `prefers-reduced-motion`, a getter that follows it.
                        if matches!(self.ck.env_keys.get(&state.span).copied(), Some(None))
                            && matches!(&state.value.kind, ExprKind::KeyPath { path, .. }
                                if path.first().is_some_and(|p| p.name == "accessibilityReduceMotion"))
                        {
                            let reduce = self.dom_import("$reduceMotion");
                            self.push_stmt(Frag::at(state.span, format!("const {name} = {reduce}();")));
                            self.dom.as_mut().expect("the view").getters.insert(local);
                            return;
                        }
                        // `\.colorScheme`: the scheme of the nearest `.colorScope(…)` that names one, else the page's
                        // `prefers-color-scheme`, a getter that follows both.
                        if matches!(self.ck.env_keys.get(&state.span).copied(), Some(None))
                            && matches!(&state.value.kind, ExprKind::KeyPath { path, .. }
                                if matches!(path.as_slice(), [key] if key.name == "colorScheme"))
                        {
                            let scheme = self.dom_import("$colorScheme");
                            self.push_stmt(Frag::at(state.span, format!("const {name} = {scheme}();")));
                            self.dom.as_mut().expect("the view").getters.insert(local);
                            return;
                        }
                        let key = match (self.ck.env_keys.get(&state.span).copied(), &state.value.kind) {
                            (Some(Some(key)), _) => {
                                let mut key = self.local_name(key);
                                // `@Environment(\.session) var session`: the key under another name.
                                if key == name {
                                    let alias = format!("$env_{key}");
                                    self.hoisted.push(Frag::of(format!("const {alias} = {key};")));
                                    key = alias;
                                }
                                key
                            }
                            (Some(None), ExprKind::KeyPath { path, .. })
                                if path.first().is_some_and(|p| {
                                    matches!(
                                        p.name.as_str(),
                                        "disabled"
                                            | "controlSize"
                                            | "buttonStyle"
                                            | "isInButtonGroup"
                                            | "screensaver"
                                    )
                                }) =>
                            {
                                let values = self.dom_import("environmentValues");
                                member_path(&values, &path[0].name)
                            }
                            _ => {
                                let key = match &state.value.kind {
                                    ExprKind::KeyPath { path, .. } => {
                                        path.iter().map(|p| p.name.as_str()).collect::<Vec<_>>().join(".")
                                    }
                                    _ => String::from("?"),
                                };
                                self.dom_unsupported(
                                    state.value.span,
                                    format!("this `@Environment` value (`\\.{key}`)"),
                                );
                                return;
                            }
                        };
                        let env = self.dom_import("$env");
                        self.push_stmt(Frag::at(state.span, format!("const {name} = {env}({key});")));
                        self.dom.as_mut().expect("the view").getters.insert(local);
                    }
                }
            }
            // A keyed query: the std's reader with no renderer, a getter of its state.
            Member::Let(l) if let Some(observe) = self.dom_query(l) => self.dom_observe(l, locals, observe),
            // A hook runs in the host (`dom_hooks_fn`); the view reads what it gave.
            Member::Let(l) if self.is_hook_let(l, locals) => {}
            Member::Let(l) => self.dom_let(l),
            Member::Fn(f) => {
                let local = locals[0];
                let ty = self.ck.locals[local].ty.clone();
                let function = self.function(f, Some(()));
                // A generic function's type is its own arrow's (its type parameters, its witnesses' parameters).
                let annotation =
                    if f.generics.is_empty() { format!(": {}", self.ts_type(&ty)) } else { String::new() };
                let mut line = Frag::of(format!("const {}{annotation} = ", js_name(&f.name.name)));
                line.f(function).s(";");
                self.push_stmt(line);
            }
        }
    }

    /// The subscription of an `@Observable` model bound where the view draws (a body `let`, an `if let`, a
    /// `for` row's item): `const x$observed = $observed(() => x, [fields])`, every read of it after through it,
    /// as a member's. `None` when the view reads nothing of it, or only in a handler.
    fn dom_observe_bound(
        &mut self,
        local: LocalId,
        name: Option<&str>,
        read: Option<String>,
    ) -> Option<(String, String)> {
        let fields = self.dom.as_mut()?.unbound.remove(&local)?;
        let read = read.or_else(|| self.dom_local(local)).unwrap_or_else(|| self.bound_local_name(local));
        let observation = match name {
            Some(name) => format!("{name}$observed"),
            None => self.temp(),
        };
        let function = self.dom_import("$observed");
        let fields: Vec<String> = fields.iter().map(|f| format!("{f:?}")).collect();
        let line = format!("const {observation} = {function}(() => {read}, [{}]);", fields.join(", "));
        self.dom.as_mut()?.observed.insert(local, observation.clone());
        Some((observation, line))
    }

    /// A `let` of a view (a member, or a line of its body): a computation when it reads something
    /// reactive, read `x()`; a constant otherwise.
    fn dom_let(&mut self, l: &LetStmt) {
        self.dom_let_bound(l);
        // A model the body binds is observed from here on.
        if let PatternKind::Bind(name) = &l.pattern.kind
            && let Some(local) = self.pattern_locals(&l.pattern).first().copied()
        {
            let name = self.bound_name(name);
            if let Some((_, line)) = self.dom_observe_bound(local, Some(&name), None) {
                self.push_stmt(Frag::of(line));
            }
        }
    }

    fn dom_let_bound(&mut self, l: &LetStmt) {
        let locals = self.pattern_locals(&l.pattern);
        // A view bound to a name is built where it is placed (`label()`), as React draws a node
        // where it is placed: under the environment there, once per place.
        if let (PatternKind::Bind(name), [local]) = (&l.pattern.kind, locals.as_slice())
            && holds_views(Some(&self.ck.locals[*local].ty))
        {
            let local = *local;
            let name = self.bound_name(name);
            let (prelude, value) = self.dom_with_prelude(|this| this.dom_child(&l.value));
            let mut line = Frag::at(l.span, format!("const {name} = "));
            line.f(Self::dom_thunk(prelude, value)).s(";");
            self.push_stmt(line);
            let dom = self.dom.as_mut().expect("the view");
            dom.getters.insert(local);
            dom.view_factories.insert(local);
            return;
        }
        if !self.dom_reactive(&l.value) {
            let (prelude, value) = self.dom_with_prelude(|this| this.expr(&l.value));
            for line in prelude {
                self.push_stmt(line);
            }
            let target = self.binding_target(&l.pattern);
            let head = if l.pattern.kind == PatternKind::Wildcard {
                String::new()
            } else {
                format!("const {target} = ")
            };
            let mut line = Frag::at(l.span, head);
            line.f(value).s(";");
            self.push_stmt(line);
            return;
        }
        let derive = self.dom_import("$derive");
        let (prelude, value) = self.dom_with_prelude(|this| this.expr(&l.value));
        let thunk = Self::dom_thunk(prelude, value);
        match &l.pattern.kind {
            PatternKind::Bind(name) => {
                let name = self.bound_name(name);
                let mut line = Frag::at(l.span, format!("const {name} = {derive}("));
                line.f(thunk).s(");");
                self.push_stmt(line);
                if let Some(local) = locals.first() {
                    self.dom.as_mut().expect("the view").getters.insert(*local);
                }
            }
            PatternKind::Wildcard => {
                let mut line = Frag::at(l.span, "");
                line.f(thunk).s("();");
                self.push_stmt(line);
            }
            // `let { a, b } = f(state)`: one computation, each name a read of it.
            PatternKind::Record(fields) => {
                let temp = self.temp();
                let mut line = Frag::at(l.span, format!("const {temp} = {derive}("));
                line.f(thunk).s(");");
                self.push_stmt(line);
                for (field, sub) in fields {
                    match sub {
                        None => {
                            if let Some(local) = self.local_at(field.span) {
                                self.aliases.insert(local, format!("{temp}().{}", field.name));
                            }
                        }
                        Some(Pattern { kind: PatternKind::Bind(name), .. }) => {
                            if let Some(local) = self.local_at(name.span) {
                                self.aliases.insert(local, format!("{temp}().{}", field.name));
                            }
                        }
                        Some(other) => {
                            self.dom_unsupported(other.span, "a nested pattern in a reactive `let`");
                        }
                    }
                }
            }
            _ => {
                self.dom_unsupported(l.pattern.span, "this pattern in a reactive `let`");
            }
        }
    }

    fn is_hook_let(&self, l: &LetStmt, locals: &[LocalId]) -> bool {
        if self.dom_query(l).is_some() {
            return false;
        }
        locals.first().is_some_and(|l| self.ck.locals[*l].kind == LocalKind::Hook)
            || self.ck.hook_lets.contains(&l.span)
    }

    /// The std's reader with no renderer (`observeKeyedQuery`) for a keyed query member: what
    /// `@Query(key:)`, `@Query var x = spec` and `@PagedQuery` lowered onto (the std's
    /// `useKeyedQuery`, `useQuerySpec`, `usePagedQuery`), its twin taking the same arguments.
    fn dom_query(&self, l: &LetStmt) -> Option<&'static str> {
        let ExprKind::Call(call) = &l.value.kind else { return None };
        let ExprKind::Name(name) = &call.callee.kind else { return None };
        let observe = if name == crate::i18n::LOCALE_HOOK {
            "observeLocalization"
        } else {
            crate::model::query_observer(name)?
        };
        matches!(self.ck.calls.get(&l.value.id), Some(CallRes::Bloom { .. })).then_some(observe)
    }

    /// A keyed query member on the DOM (ADR 0004; lang-dom-5's `$observe`, the std's
    /// `QueryObservation`): `const feed = $observe(($prev, $onChange) => observeKeyedQuery(…,
    /// $onChange, $prev))`, read `feed()`. The arguments are the hook's, in its parameters' order,
    /// each left out given as `undefined` (its default), then the twin's `onChange:` and
    /// `reusing:`. `$observe` runs it again when what the arguments read changes, with the
    /// observation it gave (`reusing:` reads the new arguments into it), and ends it with the view.
    fn dom_observe(&mut self, l: &LetStmt, locals: &[LocalId], observe: &str) {
        let ExprKind::Call(call) = &l.value.kind else { return };
        let Some(CallRes::Bloom { order, rest, .. }) = self.ck.calls.get(&l.value.id).cloned() else {
            return;
        };
        let (Some(local), PatternKind::Bind(name)) = (locals.first(), &l.pattern.kind) else {
            self.dom_unsupported(l.pattern.span, "a query member bound to a pattern");
            return;
        };
        let local = *local;
        let name = self.bound_name(name);
        let (prelude, args) = self.dom_with_prelude(|this| {
            let mut values = this.ordered_args(call, &order, &rest);
            while values.len() < order.len() {
                values.push(Frag::of("undefined"));
            }
            values.push(Frag::of("$onChange"));
            values.push(Frag::of("$prev"));
            Frag::of(format!("{observe}(")).f(Frag::join(values, ", ")).s(")").clone()
        });
        let function = self.dom_import("$observe");
        let mut line = Frag::at(l.span, format!("const {name} = {function}(($prev, $onChange) => "));
        if prelude.is_empty() {
            line.f(args);
        } else {
            line.s("{\n");
            for stmt in prelude {
                line.f(stmt).s("\n");
            }
            line.s("return ").f(args).s(";\n}");
        }
        line.s(");");
        self.push_stmt(line);
        self.dom.as_mut().expect("the view").getters.insert(local);
    }

    /// A local's name as its declaration writes it (`x`, or `x$1` where it shadows).
    fn bound_local_name(&self, local: LocalId) -> String {
        let info = &self.ck.locals[local];
        self.ck.renamed.get(&info.span).cloned().unwrap_or_else(|| js_name(&info.name))
    }

    /// `Name$hooks(props)`: the view's TS hooks, in the order it declares them, with the props and
    /// the plain `let`s they read before them, returning what each one gave. The host
    /// (`BloomDomHost`) calls it every render, as a React component calls its hooks, and the view
    /// reads its latest result. A hook that reads the view's state is B0961: React would not run
    /// it again when the state changed.
    fn dom_hooks_fn(
        &mut self,
        name: &str,
        props_name: &str,
        v: &ViewDecl,
        info: &crate::check::ViewInfo,
        export: &str,
    ) -> Frag {
        self.bufs.push(Vec::new());
        let props = self.props_param();
        let params = v.params.as_deref().unwrap_or_default();
        let mut targets = Vec::new();
        for (param, local) in params.iter().zip(&info.props) {
            let mut target = Frag::of(self.bound_local_name(*local));
            if let Some(default) = &param.default {
                target.s(" = ").f(self.expr(default));
            }
            targets.push(target);
        }
        if !targets.is_empty() {
            let mut line = Frag::of("const ");
            line.f(Frag::join(targets, ", ").wrap("{ ", " }")).s(&format!(" = {props};"));
            self.push_stmt(line);
        }
        let last = v
            .members
            .iter()
            .zip(&info.members)
            .rposition(|(m, locals)| matches!(m, Member::Let(l) if self.is_hook_let(l, locals)))
            .unwrap_or(0);
        let mut given = Vec::new();
        for (member, locals) in v.members.iter().zip(&info.members).take(last + 1) {
            let Member::Let(l) = member else { continue };
            let reads_state = {
                let mut found = false;
                crate::analysis::walk_expr(&l.value, &mut |node| {
                    if let crate::analysis::Node::Expr(e) = node
                        && let Some(NameRes::Local(local)) = self.ck.names.get(&e.id)
                        && self.ck.locals[*local].kind == LocalKind::State
                    {
                        found = true;
                    }
                });
                found
            };
            if reads_state {
                self.dom_react_only(l.value.span, "a hook's argument that reads the view's `@State`");
                continue;
            }
            let value = self.expr(&l.value);
            let target = self.binding_target(&l.pattern);
            let mut line = Frag::at(l.span, format!("const {target} = "));
            line.f(value).s(";");
            self.push_stmt(line);
            if self.is_hook_let(l, locals) {
                given.extend(locals.iter().map(|local| self.bound_local_name(*local)));
            }
        }
        self.push_stmt(Frag::of(format!("return {{ {} }};", given.join(", "))));
        let lines = self.bufs.pop().expect("the hooks");
        let mut out = Frag::of(format!(
            "/** {name}'s TS hooks, run by the React host that mounts it (temporary: ADR 0004's migration bridge). */\n{export}function {name}$hooks({props}: Omit<{props_name}, \"$hooks\">) {{\n"
        ));
        for line in lines {
            out.f(line).s("\n");
        }
        out.s("}\n");
        out
    }

    /// A TS React component drawn inside a view: Bloom has no React to draw it (B0961).
    pub(super) fn dom_component(&mut self, call: &Call) -> Frag {
        let what = match &call.callee.kind {
            ExprKind::Name(name) => format!("a TS component (`{name}`)"),
            _ => "a TS component".to_string(),
        };
        self.dom_react_only(call.callee.span, what)
    }

    // ---- the body ----------------------------------------------------------------

    /// A builder's lines as children: `let`s are computations, `for` a keyed list.
    fn dom_children(&mut self, stmts: &[Stmt]) -> Vec<Frag> {
        let mut out = Vec::new();
        for stmt in stmts {
            match &stmt.kind {
                StmtKind::Let(l) => self.dom_let(l),
                StmtKind::Expr(expr) => out.push(self.dom_child(expr)),
                StmtKind::For(f) => out.push(self.dom_for(f, stmt.span)),
                _ => {
                    self.dom_unsupported(stmt.span, "this statement in a view's body");
                }
            }
        }
        out
    }

    /// A branch's builder: `() => child`, its `let`s inside it.
    fn dom_branch(&mut self, stmts: &[Stmt]) -> Frag {
        self.conditional += 1;
        self.bufs.push(Vec::new());
        let children = self.dom_children(stmts);
        self.dom_arm_effects(stmts);
        let prelude = self.bufs.pop().expect("the branch");
        self.conditional -= 1;
        let value = match children.len() {
            0 => Frag::of("null"),
            1 => children.into_iter().next().expect("one"),
            _ => Frag::join(children, ", ").wrap("[", "]"),
        };
        Self::dom_thunk(prelude, value)
    }

    /// The `.task`s and `.onChange`s of an arm's view (`if on { Row().task { … } }`, a body's branch, where the checker takes them):
    /// started in the arm's builder, so they run while the arm is drawn and stop with it. They were dropped from the web's code.
    fn dom_arm_effects(&mut self, stmts: &[Stmt]) {
        let Some(root) =
            stmts.iter().rev().find_map(|s| if let StmtKind::Expr(e) = &s.kind { Some(e) } else { None })
        else {
            return;
        };
        for (call, watched) in self.effects(root) {
            match watched {
                Some(ty) => self.dom_change_effect(call, &ty),
                None => self.dom_task_effect(call),
            }
        }
    }

    /// The arm of a reactive `switch` whose pattern binds values (`case let .watch(id, index)`): `const $t = $unwrapped(() => holds ? subject :
    /// undefined)`, and each name it binds reads its member of `$t()`, a getter. What the arm draws from `id` follows the subject while the arm
    /// stays drawn (the same case with other values: a screen's route at another address of its case), and the arm is drawn again only when the case
    /// changes, as `if let` does; once the case is another, what still runs in the arm (a cleanup, a task's cancellation) reads the values it had.
    fn dom_held_arm(&mut self, pattern: &Pattern, holds: &str, subject: &str, stmts: &[Stmt]) -> Frag {
        self.conditional += 1;
        self.bufs.push(Vec::new());
        let unwrapped = self.dom_import("$unwrapped");
        let held = self.temp();
        self.push_stmt(Frag::of(format!(
            "const {held} = {unwrapped}(() => ({holds}) ? {subject} : undefined);"
        )));
        // The names alias their members of the held value (the tests this gives are the subject's, already made).
        let _ = self.pattern_test(pattern, &format!("{held}()"));
        for local in self.pattern_locals(pattern) {
            self.dom.as_mut().expect("the view").getters.insert(local);
        }
        let children = self.dom_children(stmts);
        self.dom_arm_effects(stmts);
        let prelude = self.bufs.pop().expect("the arm");
        self.conditional -= 1;
        let value = match children.len() {
            0 => Frag::of("null"),
            1 => children.into_iter().next().expect("one"),
            _ => Frag::join(children, ", ").wrap("[", "]"),
        };
        Self::dom_thunk(prelude, value)
    }

    /// `if a { … } else if b { … } else { … }`'s tests and arms, each arm a builder (`dom_branch`), and whether a test reads state;
    /// none for a test the DOM cannot switch on (`if case`, an `if let` that destructures).
    fn dom_if_arms(&mut self, if_expr: &IfExpr) -> Option<(Vec<Frag>, Vec<Frag>, bool)> {
        let mut tests = Vec::new();
        let mut arms = Vec::new();
        let mut at = if_expr;
        let mut reactive = false;
        loop {
            let (test, test_reactive) = self.dom_condition(&at.cond)?;
            reactive |= test_reactive;
            tests.push(test);
            arms.push(self.dom_branch(&at.then.stmts));
            match at.otherwise.as_deref() {
                Some(Else::If(next)) => {
                    let ExprKind::If(next) = &next.kind else {
                        arms.push(self.dom_branch(std::slice::from_ref(&Stmt {
                            kind: StmtKind::Expr(next.clone()),
                            span: next.span,
                        })));
                        break;
                    };
                    at = next;
                }
                Some(Else::Block(block)) => {
                    arms.push(self.dom_branch(&block.stmts));
                    break;
                }
                None => break,
            }
        }
        Some((tests, arms, reactive))
    }

    /// A switch selects by case. Its payload stays live inside the selected arm, whether the
    /// switch appears directly in a builder or in a function returning its view.
    fn dom_match_arms(&mut self, m: &MatchExpr, reactive: bool) -> (Vec<Frag>, Vec<Frag>) {
        // A reactive subject that needs a temp (even a path through a class) must be
        // tracked by the switch. A plain temp would subscribe the surrounding view.
        let subject = if self.direct_subject(&m.scrutinee) {
            self.expr(&m.scrutinee).text
        } else if !reactive && is_path(&m.scrutinee) {
            self.subject(&m.scrutinee, &[])
        } else {
            let derive = self.dom_import("$derive");
            let (prelude, value) = self.dom_with_prelude(|this| this.expr(&m.scrutinee));
            let temp = self.temp();
            let mut line = Frag::of(format!("const {temp} = {derive}("));
            line.f(Self::dom_thunk(prelude, value)).s(");");
            self.push_stmt(line);
            format!("{temp}()")
        };
        let mut tests = Vec::new();
        let mut arms = Vec::new();
        for arm in &m.arms {
            let mut test = self.pattern_test(&arm.pattern, &subject);
            // A reactive subject's arm reads what its pattern binds through the subject while the arm holds (`held`).
            let held = (reactive && !self.pattern_locals(&arm.pattern).is_empty()).then(|| {
                (if test.is_empty() { "true".to_string() } else { test.join(" && ") }, subject.clone())
            });
            if let Some(guard) = &arm.guard {
                test.push(self.operand(guard).text);
            }
            tests.push(Frag::of(if test.is_empty() { "true".to_string() } else { test.join(" && ") }));
            let stmts = match &arm.body {
                ArmBody::Expr(e) => vec![Stmt { kind: StmtKind::Expr(e.clone()), span: e.span }],
                ArmBody::Block(b) => b.stmts.clone(),
            };
            let body = match held {
                Some((holds, subject)) => self.dom_held_arm(&arm.pattern, &holds, &subject, &stmts),
                None => self.dom_branch(&stmts),
            };
            arms.push(body);
        }
        (tests, arms)
    }

    /// Only lift a direct choice of views. A branch with imperative statements, a guard or
    /// other control flow keeps normal function semantics, including its early returns.
    fn dom_view_choice(&mut self, stmts: &[Stmt]) -> Option<(Vec<Frag>, Vec<Frag>)> {
        let (head, tail) = stmts.split_first()?;
        let StmtKind::Expr(expr) = &head.kind else { return None };
        let returned = |stmts: &[Stmt]| {
            let [Stmt { kind: StmtKind::Return(Some(e)), .. }] = stmts else { return None };
            matches!(e.kind, ExprKind::Call(_))
                .then(|| Stmt { kind: StmtKind::Expr(e.clone()), span: e.span })
        };
        match &expr.kind {
            ExprKind::If(branch) if tail.is_empty() && self.dom_view_chain(branch) => {
                let (tests, arms, _) = self.dom_if_arms(branch)?;
                Some((tests, arms))
            }
            ExprKind::If(branch) if branch.otherwise.is_none() && matches!(branch.cond, Cond::Expr(_)) => {
                let yes = returned(&branch.then.stmts)?;
                let no = returned(tail)?;
                let (test, _) = self.dom_condition(&branch.cond)?;
                Some((vec![test], vec![self.dom_branch(&[yes]), self.dom_branch(&[no])]))
            }
            ExprKind::Match(m) if tail.is_empty() && self.dom_reactive(&m.scrutinee) => {
                let mut choice = m.clone();
                for arm in &mut choice.arms {
                    if arm.guard.is_some() {
                        return None;
                    }
                    let ArmBody::Block(block) = &mut arm.body else { return None };
                    block.stmts = vec![returned(&block.stmts)?];
                }
                Some(self.dom_match_arms(&choice, true))
            }
            _ => None,
        }
    }

    /// Key a view helper by the choice it makes (`$choose`), not by every value its tests
    /// read. A refresh of a model in the same arm must not recreate a chat's toolbar,
    /// an editor with a selection or a list at its current scroll position.
    pub(super) fn dom_view_branch_body(&mut self, f: &FnDecl, ret: &Ty) -> Option<Frag> {
        if self.dom.is_none() || f.is_async || !matches!(ret, Ty::View(_)) {
            return None;
        }
        // Built as a body's branch is: its reads are the arm's views' own.
        let depth = std::mem::replace(&mut self.handler_depth, 0);
        self.bufs.push(Vec::new());
        let chosen = self.dom_view_choice(&f.body.stmts);
        let lines = self.bufs.pop().expect("the branch's buffer");
        self.handler_depth = depth;
        let (tests, arms) = chosen?;
        let mut index = Frag::default();
        for (i, test) in tests.iter().enumerate() {
            index.f(test.clone().wrap("(", ")")).s(&format!(" ? {i} : "));
        }
        index.s(&format!("{}", tests.len()));
        let choose = self.dom_import("$choose");
        let mut out = Frag::of("{\n");
        for line in lines {
            out.f(line).s("\n");
        }
        out.s(&format!("return {choose}(() => ")).f(index).s(", ");
        out.f(Frag::join(arms, ", ").wrap("[", "]")).s(");\n}");
        Some(out)
    }

    /// Whether an `if` chain is one `$choose` draws: each test one it switches on (an expression, an `if let` of a plain name), each arm
    /// `let`s then one view that is no branch of its own (an `if`, a ternary or a `switch` there is a region, not the call's node).
    fn dom_view_chain(&self, if_expr: &IfExpr) -> bool {
        let clause = |c: &Cond| match c {
            Cond::Expr(_) => true,
            Cond::Let(pattern, value) => {
                matches!(pattern.kind, PatternKind::Bind(_))
                    && super::unwrapped(&self.ck.pattern_tys.get(&value.span).cloned().unwrap_or(Ty::Unknown))
            }
            _ => false,
        };
        let tests = match &if_expr.cond {
            Cond::List(clauses) => clauses.iter().all(clause),
            other => clause(other),
        };
        let arm = |stmts: &[Stmt]| -> bool {
            let Some((last, lets)) = stmts.split_last() else { return false };
            let one_view = match &last.kind {
                StmtKind::Expr(e) => !matches!(
                    e.kind,
                    ExprKind::If(_) | ExprKind::Ternary(..) | ExprKind::Match(_) | ExprKind::Paren(_)
                ),
                _ => false,
            };
            one_view
                && lets.iter().all(|s| {
                    matches!(&s.kind, StmtKind::Let(l) if !l.is_async && matches!(l.pattern.kind, PatternKind::Bind(_)))
                })
        };
        tests
            && arm(&if_expr.then.stmts)
            && match if_expr.otherwise.as_deref() {
                None => true,
                Some(Else::Block(block)) => arm(&block.stmts),
                Some(Else::If(next)) => match &next.kind {
                    ExprKind::If(next) => self.dom_view_chain(next),
                    _ => false,
                },
            }
    }

    /// One child: a node, a view, or a branch.
    pub(super) fn dom_child(&mut self, expr: &Expr) -> Frag {
        match &expr.kind {
            ExprKind::Paren(inner) => self.dom_child(inner),
            ExprKind::If(if_expr) => {
                // `if a { … } else if b { … } else { … }`: one switch on the first that holds.
                let Some((tests, arms, reactive)) = self.dom_if_arms(if_expr) else {
                    return self.dom_unsupported(
                        expr.span,
                        "`if case`, and an `if let` that destructures, in a view's body",
                    );
                };
                self.dom_select(expr.span, tests, arms, reactive)
            }
            // `c ? Text("a") : Text("b")`: the branch `if c { … } else { … }` is, switched when `c`
            // changes. (A ternary of components named as values, a glyph's, stays a value.)
            ExprKind::Ternary(cond, then, otherwise)
                if !self.dom_component_ref(then) && !self.dom_component_ref(otherwise) =>
            {
                let Some((test, reactive)) = self.dom_condition(&Cond::Expr(cond.clone())) else {
                    return self.expr(expr);
                };
                let arms = [then, otherwise]
                    .map(|arm| {
                        self.dom_branch(std::slice::from_ref(&Stmt {
                            kind: StmtKind::Expr((**arm).clone()),
                            span: arm.span,
                        }))
                    })
                    .to_vec();
                self.dom_select(expr.span, vec![test], arms, reactive)
            }
            ExprKind::Match(m) => {
                let reactive = self.dom_reactive(&m.scrutinee);
                let (tests, arms) = self.dom_match_arms(m, reactive);
                self.dom_select(expr.span, tests, arms, reactive)
            }
            // A function that returns a view (`filterRow(langs, selected: language)`, a view's `fn` member) runs once where it is
            // placed: when it reads something reactive, it is a region built again when that changes, as SwiftUI calls it again
            // with the body. A live view function (`NavigationStack(root:, tabs: [… .badge(Inbox.shared.unread > 0 ? .dot : none)])`)
            // is handed each such argument of its data as a getter, which its body reads where it uses it (`$v(tabs)`): read by a
            // node, a modifier or a closure it is theirs, and the region is built again only for what the body reads as it builds
            // (an `if` on it, a `let`), so the stack, its screens and what they hold stay.
            _ if let Some(base) = self.dom_function_view(expr) => {
                let live = self.dom_live_call(base);
                self.live_args.extend(live);
                let base = base.id;
                self.dom.as_mut().expect("the view").regions.insert(base);
                let (prelude, value) = self.dom_with_prelude(|this| this.expr(expr));
                let r = self.dom_import("$r");
                Self::dom_thunk(prelude, value).wrap(&format!("{r}("), ")")
            }
            // Reading a supplied view is distinct from constructing a control. Its host can
            // replace the child while the surrounding DOM row stays mounted.
            ExprKind::Name(_)
                if let Some(NameRes::Local(local)) = self.ck.names.get(&expr.id)
                    && self.dom.as_ref().is_some_and(|dom| dom.view_factories.contains(local)) =>
            {
                self.expr(expr)
            }
            ExprKind::Name(_)
            | ExprKind::Field(..)
            | ExprKind::OptField(..)
            | ExprKind::Index(..)
            | ExprKind::OptIndex(..)
            | ExprKind::KeyPathIndex(..)
            | ExprKind::Force(_)
                if holds_views(self.ck.types.get(&expr.id)) =>
            {
                self.dom_placed_value(expr)
            }
            _ => self.expr(expr),
        }
    }

    /// Whether `expr` names a TS component as a value (`GlyphMetaHeartpano`), not a view drawn.
    fn dom_component_ref(&self, expr: &Expr) -> bool {
        match &expr.kind {
            ExprKind::Paren(inner) => self.dom_component_ref(inner),
            ExprKind::Name(_) => matches!(
                self.ck.names.get(&expr.id),
                Some(NameRes::Local(local)) if matches!(self.ck.locals[*local].kind, LocalKind::Component { .. })
            ),
            _ => false,
        }
    }

    /// A branch's test and whether it reads anything reactive; `None` for what the DOM does not
    /// draw yet (`if case`, an `if let` with a pattern other than a name).
    ///
    /// `if let x = v` (with Swift's condition list, `if let x = v, x.count > 0`): each unwrapped
    /// value is a computation made before the branch (`const $t = $derive(() => v)`; a later
    /// clause's only once the clauses before it hold), its test `$t() != null`, and `x` reads
    /// `$t$()` (`const $t$ = $unwrapped($t)`): a getter, so what the arm draws from `x` follows `v`
    /// while the arm stays drawn, and the arm is drawn again only when the test changes. Once `v`
    /// is none `x` keeps its last value: what still runs in the leaving arm never reads `undefined`.
    fn dom_condition(&mut self, cond: &Cond) -> Option<(Frag, bool)> {
        let clauses: Vec<&Cond> = match cond {
            Cond::List(clauses) => clauses.iter().collect(),
            other => vec![other],
        };
        let single = clauses.len() == 1;
        let mut tests: Vec<Frag> = Vec::new();
        let mut reactive = false;
        for clause in clauses {
            match clause {
                Cond::Expr(e) => {
                    let test_reactive = self.dom_reactive(e);
                    reactive |= test_reactive;
                    // What the test needs (`account.phase == .resolving` holds the phase in a temp) is read in the switch's own
                    // getter when the test is reactive: a temp before the switch would be read once, and the branch never change.
                    let (prelude, test) = self.dom_with_prelude(|this| this.condition(clause));
                    let test = if prelude.is_empty() {
                        test
                    } else if test_reactive {
                        Self::dom_thunk(prelude, test).wrap("(", ")()")
                    } else {
                        for line in prelude {
                            self.push_stmt(line);
                        }
                        test
                    };
                    // One clause is the test as it is (`if a`); a list's are each parenthesized.
                    tests.push(if single { test } else { test.wrap("(", ")") });
                }
                Cond::Let(pattern, value) => {
                    let PatternKind::Bind(name) = &pattern.kind else { return None };
                    let ty = self.ck.pattern_tys.get(&value.span).cloned().unwrap_or(Ty::Unknown);
                    if !super::unwrapped(&ty) {
                        return None;
                    }
                    let value_reactive = self.dom_reactive(value);
                    reactive |= value_reactive;
                    let derive = self.dom_import("$derive");
                    let (prelude, read) = self.dom_with_prelude(|this| this.expr(value));
                    // A later clause's value is read only once the clauses before it hold.
                    // An optional View prop is a builder. Tracking each read of the
                    // preceding clauses inside the builder would replace its node
                    // (and lose focus) even when their combined answer stays true.
                    if !tests.is_empty() && self.dom_slot_presence(value).is_some() {
                        let gate = self.temp();
                        let mut line = Frag::at(value.span, format!("const {gate} = {derive}(() => "));
                        line.f(Frag::join(std::mem::take(&mut tests), " && ")).s(");");
                        self.push_stmt(line);
                        tests.push(Frag::of(format!("{gate}()")));
                    }
                    let read = if tests.is_empty() {
                        read
                    } else {
                        let mut guarded = Frag::join(tests.clone(), " && ").wrap("(", ") ? ");
                        guarded.f(read).s(" : undefined");
                        guarded
                    };
                    let temp = self.temp();
                    let mut line = Frag::at(value.span, format!("const {temp} = {derive}("));
                    line.f(Self::dom_thunk(prelude, read)).s(");");
                    self.push_stmt(line);
                    if let Some(local) = self.ck.pattern_locals.get(&name.span).copied() {
                        // The name reads `$unwrapped($t)`: the value while there is one, and the last one once it is none, so an
                        // arm being torn down (a cleanup, a task's cancellation, a closure called after) never reads `undefined`.
                        let unwrapped = self.dom_import("$unwrapped");
                        let bound = format!("{temp}$");
                        self.push_stmt(Frag::of(format!("const {bound} = {unwrapped}({temp});")));
                        self.aliases.insert(local, format!("{bound}()"));
                        if value_reactive {
                            self.dom.as_mut().expect("the view").getters.insert(local);
                        }
                        // A model it binds is observed: its reads go through the subscription.
                        if let Some((observation, line)) =
                            self.dom_observe_bound(local, None, Some(format!("{bound}()")))
                        {
                            self.push_stmt(Frag::of(line));
                            self.aliases.insert(local, format!("{observation}()!"));
                        }
                    }
                    tests.push(Frag::of(format!("({temp}() != null)")));
                }
                Cond::Case(..) | Cond::List(_) => return None,
            }
        }
        Some((Frag::join(tests, " && "), reactive))
    }

    /// The base call of `expr` when it is a function's view (its chain's base a call that is no node, no Bloom view
    /// and no TS component) whose call reads something reactive: its arguments, or the view's own
    /// state through a `fn` member. Modifiers bind their own arguments, so only the base counts.
    fn dom_function_view<'e>(&self, expr: &'e Expr) -> Option<&'e Expr> {
        // A view, or a view that may be nothing (`-> View?`, an `if` with no `else`).
        match self.ck.types.get(&expr.id) {
            Some(Ty::View(_)) => {}
            Some(Ty::Option(inner)) if matches!(**inner, Ty::View(_)) => {}
            _ => return None,
        }
        let mut base = expr;
        loop {
            match &base.kind {
                ExprKind::Paren(inner) => base = inner,
                ExprKind::Call(call) => match self.ck.calls.get(&base.id) {
                    Some(CallRes::Modifier { .. } | CallRes::Task | CallRes::OnChange(_)) => {
                        let ExprKind::Field(receiver, _) = &call.callee.kind else { return None };
                        base = receiver;
                    }
                    Some(CallRes::Node(_) | CallRes::View { .. } | CallRes::Component) => return None,
                    _ if self.dom.as_ref().is_some_and(|d| d.regions.contains(&base.id)) => return None,
                    _ => return self.dom_reactive(base).then_some(base),
                },
                _ => return None,
            }
        }
    }

    /// The arguments of the reactive function view call `base` to hand as getters: those that read what changes and are a live
    /// view function's live parameters (`CheckResult::live_view_fns`, `check::live_param_ty`). Any other argument is read as it is,
    /// in the call's region.
    fn dom_live_call(&self, base: &Expr) -> Vec<ExprId> {
        let ExprKind::Call(call) = &base.kind else { return Vec::new() };
        let Some(CallRes::Bloom { order, .. }) = self.ck.calls.get(&base.id) else { return Vec::new() };
        let Some(NameRes::Local(callee)) = self.ck.names.get(&call.callee.id) else { return Vec::new() };
        if !self.ck.live_view_fns.contains(callee) || self.ck.callable_calls.contains(&base.id) {
            return Vec::new();
        }
        let Ty::Fn(f) = &self.ck.locals[*callee].ty else { return Vec::new() };
        order
            .iter()
            .zip(&f.params)
            .filter_map(|(slot, param)| {
                let arg = call.args.get((*slot)?)?;
                let live = !arg.spread
                    && !param.rest
                    && !param.inout
                    && crate::check::live_param_ty(&param.ty)
                    && !self.ck.inouts.contains_key(&arg.value.id)
                    && self.dom_reactive(&arg.value);
                live.then_some(arg.value.id)
            })
            .collect()
    }

    /// A live view function's argument handed as a getter: `$r(() => …)`, what it needs read inside it.
    pub(super) fn dom_live_arg(&mut self, value: &Expr) -> Frag {
        let (prelude, read) = self.dom_with_prelude(|this| this.expr(value));
        let r = self.dom_import("$r");
        Self::dom_thunk(prelude, read).wrap(&format!("{r}("), ")")
    }

    /// The parameters of the live view function `f` being emitted that are live (`check::live_param_ty`): each read where it
    /// is used through `$v` (a getter's value, or the value the caller gave), so what the body builds from it follows it.
    pub(super) fn dom_live_params(&mut self, f: &FnDecl) {
        let locals = self.ck.fn_params.get(&f.span).cloned().unwrap_or_default();
        let v = self.dom_import("$v");
        for (param, local) in f.params.iter().zip(locals) {
            if param.inout || param.rest || !crate::check::live_param_ty(&self.ck.locals[local].ty) {
                continue;
            }
            self.live_params.insert(local);
            let read = format!("{v}({})", js_name(&param.name.name));
            self.dom.as_mut().expect("the function's view").props.insert(local, read);
        }
    }

    /// Arms tried in order: the first whose test holds is drawn (`tests.len()` or one more, the
    /// `else`). A reactive choice is `$switch(() => index, [arms])`, drawn again only when the
    /// index changes; a constant one is chosen once.
    fn dom_select(&mut self, span: Span, tests: Vec<Frag>, arms: Vec<Frag>, reactive: bool) -> Frag {
        let mut index = Frag::default();
        for (i, test) in tests.iter().enumerate() {
            index.f(test.clone().wrap("(", ")")).s(&format!(" ? {i} : "));
        }
        index.s(&format!("{}", tests.len()));
        let switch = self.dom_import("$switch");
        let mut out = Frag::at(span, format!("{switch}("));
        if reactive {
            out.s("() => ").f(index);
        } else {
            out.f(index);
        }
        out.s(", ").f(Frag::join(arms, ", ").wrap("[", "]")).s(")");
        out
    }

    /// `for x in xs { … }` in a body: `$each(() => xs, (x, i) => row, key)`. A row's item and
    /// index are getters, so a row kept by its key reads its item's new value.
    fn dom_for(&mut self, f: &ForStmt, span: Span) -> Frag {
        if f.case || f.filter.is_some() {
            return self.dom_unsupported(span, "`for case` and `for … where` in a view's body");
        }
        let iter_ty = self.ck.types.get(&f.iter.id).cloned().unwrap_or(Ty::Unknown);
        let swapped = match (self.enumerated_list(&f.iter), &f.pattern.kind) {
            (Some(list), PatternKind::Tuple(items)) if items.len() == 2 => {
                Some((list, items[0].clone(), items[1].clone()))
            }
            _ => None,
        };
        let (list, item, index) = match &swapped {
            Some((list, i, x)) => ((*list).clone(), x.clone(), Some(i.clone())),
            None => (f.iter.clone(), f.pattern.clone(), None),
        };
        let (prelude, mut iter) = self.dom_with_prelude(|this| {
            if matches!(iter_ty, Ty::Range(..)) && swapped.is_none() {
                this.range_array(&list)
            } else {
                this.operand(&list)
            }
        });
        if matches!(iter_ty, Ty::Map(_)) {
            iter = iter.wrap("Object.entries(", ")");
        } else if matches!(iter_ty, Ty::JsMap(..) | Ty::Set(_) | Ty::Dict(..)) {
            iter = iter.wrap("[...", "]");
        }
        let names = |this: &mut Self, p: &Pattern, fallback: &str| -> Option<String> {
            match &p.kind {
                PatternKind::Bind(name) => {
                    if let Some(local) = this.local_at(name.span) {
                        this.dom.as_mut().expect("the view").getters.insert(local);
                    }
                    Some(this.bound_name(name))
                }
                PatternKind::Wildcard => Some(fallback.to_string()),
                _ => None,
            }
        };
        let Some(item_name) = names(self, &item, "$item") else {
            return self.dom_unsupported(f.pattern.span, "this pattern in a view's `for`");
        };
        let index_name = match &index {
            Some(p) => match names(self, p, "$index") {
                Some(n) => n,
                None => return self.dom_unsupported(f.pattern.span, "this pattern in a view's `for`"),
            },
            None => "$index".to_string(),
        };
        // The row's key: its `.id(k)`, read from the item (through an `if … else` that picks the row, each arm's own); else the
        // item itself.
        let key = {
            self.bufs.push(Vec::new());
            let key = self.dom_rows_key(&f.body.stmts);
            let prelude = self.bufs.pop().expect("the key");
            // What the key needed computed first (a temp) is the key function's, not the view's.
            key.map(|key| {
                if prelude.is_empty() {
                    return key;
                }
                let mut out = Frag::of("{\n");
                for line in prelude {
                    out.f(line).s("\n");
                }
                out.s("return ").f(key).s(";\n}");
                out
            })
        };
        // A row's item that is an `@Observable` model is subscribed in the row, for the fields it reads.
        let observation = match &item.kind {
            PatternKind::Bind(name) => self.local_at(name.span).and_then(|local| {
                self.dom_observe_bound(local, None, Some(format!("{item_name}()"))).map(|(_, line)| line)
            }),
            _ => None,
        };
        let row = self.dom_branch(&f.body.stmts);
        // `() => row` as `(item, index) => row`.
        let row_text = row.text.strip_prefix("() => ").map(str::to_string).unwrap_or(row.text.clone());
        let row_text = match observation {
            None => row_text,
            Some(line) => match row_text.strip_prefix("{\n") {
                Some(block) => format!("{{\n{line}\n{block}"),
                None => format!("{{ {line} return {row_text}; }}"),
            },
        };
        let each = self.dom_import("$each");
        let mut out = Frag::at(span, format!("{each}("));
        out.f(Self::dom_thunk(prelude, iter));
        out.s(&format!(", ({item_name}, {index_name}) => {row_text}"));
        if let Some(key) = key {
            out.s(&format!(", ({item_name}, {index_name}) => ")).f(key);
        }
        out.s(")");
        out
    }

    /// A row's key from its body: the `.id(k)` of its one view, or `c ? k1 : k2` for a row that is an `if c { A.id(k1) } else
    /// { B.id(k2) }` (each arm keyed; `else if` chains too). Without it a row whose `.id` sits in an arm was kept by its item: an item
    /// that is a value (a struct) is a new one after each edit, so every edit made its row again, with fresh `@State` and a new
    /// field. Mention's composer, whose box's row is such an `if`, lost the caret to the start on each key typed ("hola" came out
    /// "aloh").
    fn dom_rows_key(&mut self, stmts: &[Stmt]) -> Option<Frag> {
        let [Stmt { kind: StmtKind::Expr(row), .. }] = stmts else {
            return None;
        };
        self.dom_row_expr_key(row)
    }

    fn dom_row_expr_key(&mut self, row: &Expr) -> Option<Frag> {
        match &row.kind {
            ExprKind::Paren(inner) => self.dom_row_expr_key(inner),
            ExprKind::If(if_expr) => {
                let Cond::Expr(cond) = &if_expr.cond else {
                    return None;
                };
                let then = self.dom_rows_key(&if_expr.then.stmts)?;
                let otherwise = match if_expr.otherwise.as_deref()? {
                    Else::If(next) => self.dom_row_expr_key(next)?,
                    Else::Block(block) => self.dom_rows_key(&block.stmts)?,
                };
                let mut out = Frag::of("(");
                out.f(self.expr(cond)).s(") ? (").f(then).s(") : (").f(otherwise).s(")");
                Some(out)
            }
            _ => self.dom_row_key(row),
        }
    }

    /// The `.id(k)` at the outside of a row's chain, emitted as the row's key.
    fn dom_row_key(&mut self, row: &Expr) -> Option<Frag> {
        let mut at = row;
        while let ExprKind::Call(call) = &at.kind
            && let ExprKind::Field(receiver, name) = &call.callee.kind
            && matches!(self.ck.calls.get(&at.id), Some(CallRes::Modifier { .. }))
        {
            if name.name == "id" {
                return call.args.first().map(|a| self.expr(&a.value));
            }
            at = receiver;
        }
        None
    }

    // ---- nodes, modifiers, views -------------------------------------------------

    /// A call in a view's body under the DOM renderer, or `None` for [`Emitter::call_inner`]'s own.
    pub(super) fn dom_call(&mut self, expr: &Expr, call: &Call) -> Option<Frag> {
        let res = self.ck.calls.get(&expr.id)?.clone();
        if matches!(
            res,
            CallRes::Modifier { .. }
                | CallRes::Task
                | CallRes::OnChange(_)
                | CallRes::Node("ToolbarGroup" | "ButtonGroup")
        ) {
            self.dom_provide_chain(expr);
        }
        Some(match res {
            // A lazy view loads through React's `lazy` and `Suspense` (`import lazy`).
            // `Deferred { Panel(…) } placeholder: { … }`: the content, shown once each lazy view in it has loaded (`$deferred`).
            CallRes::Deferred => {
                let content_end = call.trailing.as_ref().map_or(u32::MAX, |c| c.span.end);
                if let Some(after) =
                    call.args.iter().find(|a| a.label.as_ref().is_some_and(|l| l.name == "after"))
                {
                    return Some(self.dom_unsupported(after.span, "`Deferred(after:)`"));
                }
                let content = match &call.trailing {
                    Some(closure) => self.dom_branch(&closure.body),
                    None => Frag::of("() => null"),
                };
                let placeholder = call.args.iter().find_map(|arg| match (&arg.label, &arg.value.kind) {
                    (Some(label), ExprKind::Closure(closure))
                        if label.name == "placeholder" && arg.span.start >= content_end =>
                    {
                        Some(closure)
                    }
                    _ => None,
                });
                let deferred = self.dom_import("$deferred");
                let mut out = Frag::at(call.callee.span, format!("{deferred}("));
                out.f(content);
                if let Some(placeholder) = placeholder {
                    out.s(", ");
                    out.f(self.dom_branch(&placeholder.body));
                }
                out.s(")");
                out
            }
            // `preload(Panel)`: the lazy view's module, asked for now (`$preload`).
            CallRes::Preload => {
                let preload = self.dom_import("$preload");
                let mut out = Frag::at(call.callee.span, format!("{preload}("));
                if let Some(arg) = call.args.first() {
                    out.f(self.expr(&arg.value));
                }
                out.s(")");
                out
            }
            CallRes::Node(ctor) => {
                if matches!(ctor, "Composer" | "ChatComposer")
                    && let Err(reason) = crate::portable_composer::option_fields(
                        call,
                        ctor == "ChatComposer",
                        ctor != "ChatComposer",
                    )
                {
                    return Some(self.dom_unsupported(call.callee.span, reason));
                }
                if !NODES.contains(&ctor) {
                    return Some(self.dom_unsupported(call.callee.span, format!("`{ctor}`")));
                }
                let link_button = self.dom.as_ref().is_some_and(|d| d.link_buttons.contains(&expr.id));
                // `Pager($page, count) { index in … }`: the pager that draws its pages near the one in front (`pager.ts`'s `PagerPages`).
                let pages = ctor == "Pager"
                    && call.trailing.as_ref().is_some_and(|t| self.ck.pager_pages.contains(&t.span));
                let name = self.dom_import(if link_button {
                    "LinkButton"
                } else if pages {
                    "PagerPages"
                } else {
                    ctor
                });
                let signature = crate::ui::signature(ctor);
                let rest_at = signature.iter().position(|p| p.starts_with("..."));
                if let Some(trailing) = &call.trailing
                    && self.ck.row_closures.contains_key(&trailing.span)
                    && ctor != "VirtualList"
                {
                    return Some(
                        self.dom_unsupported(call.callee.span, format!("`{ctor}` with a row closure")),
                    );
                }
                // What the node holds (a view it is given, its children) is built under its chain's
                // environment; the node itself, and its other arguments, take what is set above it,
                // as on the React path.
                let provided = self.dom.as_ref().and_then(|d| d.provided.get(&expr.id).cloned());
                // The container owns its content. An error boundary catches and retries construction.
                // A dialog starts its child tasks on presentation and releases them after the exit.
                if ctor == "ErrorBoundary"
                    || (ctor == "Dialog" && (!call.args.is_empty() || call.trailing.is_some()))
                {
                    let (prelude, kids) = self.dom_with_prelude(|this| {
                        let mut kids: Vec<Frag> =
                            call.args.iter().map(|a| this.dom_placed(&a.value)).collect();
                        if let Some(trailing) = &call.trailing {
                            kids.extend(this.dom_children(&trailing.body));
                        }
                        Frag::join(kids, ", ").wrap("[", "] as const")
                    });
                    let mut build = Self::dom_thunk(prelude, kids);
                    if let Some(entries) = &provided {
                        // The builder keeps the environment of the chain that declared it.
                        let provide = self.dom_import("$provide");
                        let mut wrapped = Frag::of(format!("() => {provide}({entries}, "));
                        wrapped.f(build).s(")");
                        build = wrapped;
                    }
                    let mut out = Frag::at(call.callee.span, name);
                    out.f(build.wrap("(", ")"));
                    return Some(self.dev_at(call.callee.span, out));
                }
                // A hover card holds its trigger, built with the page, and its card, built when it opens: the card is one function, so a
                // feed of a hundred posts builds none, and each opening builds it afresh under the chain's environment.
                if ctor == "HoverCard"
                    && let Some(first) = call.args.first()
                {
                    let trigger = match &provided {
                        Some(entries) => {
                            let (prelude, value) =
                                self.dom_with_prelude(|this| this.dom_placed(&first.value));
                            let provide = self.dom_import("$provide");
                            let mut out = Frag::of(format!("{provide}({entries}, "));
                            out.f(Self::dom_thunk(prelude, value)).s(")");
                            out
                        }
                        None => self.dom_placed(&first.value),
                    };
                    let (prelude, card) = self.dom_with_prelude(|this| {
                        let mut kids: Vec<Frag> =
                            call.args[1..].iter().map(|a| this.dom_placed(&a.value)).collect();
                        if let Some(trailing) = &call.trailing {
                            kids.extend(this.dom_children(&trailing.body));
                        }
                        Frag::join(kids, ", ").wrap("[", "] as const")
                    });
                    let mut build = Self::dom_thunk(prelude, card);
                    if let Some(entries) = &provided {
                        let provide = self.dom_import("$provide");
                        let mut wrapped = Frag::of(format!("() => {provide}({entries}, "));
                        wrapped.f(build).s(")");
                        build = wrapped;
                    }
                    let mut out = Frag::at(call.callee.span, name);
                    out.f(Frag::join(vec![trigger, build], ", ").wrap("(", ")"));
                    return Some(self.dev_at(call.callee.span, out));
                }
                let mut values = Vec::new();
                // `VirtualList(posts.enumerated()) { i, post in … }`: the list itself; the row reads the index from the
                // runtime's `{ item, index }`.
                let row = call.trailing.as_ref().and_then(|t| self.ck.row_closures.get(&t.span).copied());
                for (index, arg) in call.args.iter().enumerate() {
                    if ctor == "VirtualList"
                        && row == Some(true)
                        && let ExprKind::Call(inner) = &arg.value.kind
                        && let ExprKind::Field(list, _) = &inner.callee.kind
                    {
                        values.push(self.dom_placed(list));
                        continue;
                    }
                    // `VirtualList(people, renderRow)`: a function of the item, called with the row's.
                    if self.ck.row_values.contains(&arg.value.id) {
                        let mut value = Frag::of("(({ item }) => (");
                        value.f(self.expr(&arg.value)).s(")(item))");
                        values.push(value);
                        continue;
                    }
                    // `BottomBar(tabs)`: the tabs as a list (the one declaration an app hands its stack's tabs too), read where the bar draws
                    // them: a getter, so a badge or a picture that changes changes that tab alone and the bar is not built again.
                    if ctor == "BottomBar" && matches!(self.expr_ty(&arg.value), Ty::List(_)) {
                        // Under a name of its own: an app's function of the same name (its list of tabs) is not shadowed.
                        self.dom_import("barTabs as $barTabs");
                        let mut tabs = Frag::of("...$barTabs(() => ");
                        tabs.f(self.expr(&arg.value)).s(")");
                        values.push(tabs);
                        continue;
                    }
                    if ctor == "BottomBar"
                        && let Some(((title, route, glyph, span), extras)) = bottom_tab_chain(&arg.value)
                    {
                        self.import_name(crate::dom_runtime::GLYPHS, &glyph);
                        let name = self.dom_import("barTab");
                        let mut tab = Frag::at(span, format!("{name}("));
                        tab.f(self.dom_placed(title)).s(", ").f(self.dom_placed(route)).s(", ").s(&glyph);
                        let filled = crate::bloomui::filled_glyph(&glyph);
                        if let Some(filled) = &filled {
                            self.import_name(crate::dom_runtime::GLYPHS, filled);
                        }
                        if filled.is_some() || extras.badge.is_some() || extras.avatar.is_some() {
                            tab.s(", ").s(filled.as_deref().unwrap_or(&glyph));
                        }
                        if extras.badge.is_some() || extras.avatar.is_some() {
                            tab.s(", ");
                            // `.badge(…)`: read again as what it is written from changes (an unread count).
                            match extras.badge {
                                Some(badge) => {
                                    let value = self.dom_placed_value(badge);
                                    tab.f(value)
                                }
                                None => tab.s("undefined"),
                            };
                        }
                        // `.avatar(picture)`: read again as what it is written from changes (a session that loads the reader).
                        if let Some(avatar) = extras.avatar {
                            let value = self.dom_placed_value(avatar);
                            tab.s(", ").f(value);
                        }
                        tab.s(")");
                        values.push(tab);
                        continue;
                    }
                    // The glyph of a node whose first parameter is an icon (`Icon`): a value.
                    let glyph =
                        index == 0 && arg.label.is_none() && crate::bloomui::ICON_NODES.contains(&ctor);
                    let view = !glyph && holds_views(self.ck.types.get(&arg.value.id));
                    let value = match &provided {
                        _ if matches!(ctor, "AiChatShell" | "Composer" | "ChatComposer")
                            && index == 1
                            && let ExprKind::Record(fields) = &arg.value.kind =>
                        {
                            // Give each slot the same getter as a view prop. Reading a scalar
                            // (busy, disabled) must not mount a menu or a sidebar as a side effect.
                            let entries = fields
                                .iter()
                                .map(|field| match field {
                                    RecordEntry::Field { key, value } => self.dom_view_prop(&key.name, value),
                                    RecordEntry::Spread(value) => self.operand(value).wrap("...", ""),
                                })
                                .collect::<Vec<_>>();
                            Frag::join(entries, ", ").wrap("{ ", " }")
                        }
                        Some(entries) if view => {
                            let (prelude, value) = self.dom_with_prelude(|this| this.dom_placed(&arg.value));
                            let provide = self.dom_import("$provide");
                            let mut out = Frag::of(format!("{provide}({entries}, "));
                            out.f(Self::dom_thunk(prelude, value)).s(")");
                            out
                        }
                        _ if glyph => self.dom_placed_value(&arg.value),
                        _ => self.dom_placed(&arg.value),
                    };
                    let spread = arg.label.is_none()
                        && rest_at.is_some_and(|at| index >= at)
                        && matches!(self.expr_ty(&arg.value), Ty::List(_));
                    // A static list is spread (`...list`); a list the view reads is a getter, which cannot be: its nodes are a region.
                    values.push(if spread && value.text.starts_with("$r(") {
                        let nodes = self.dom_import("$nodes");
                        value.wrap(&format!("{nodes}("), ")")
                    } else if spread {
                        value.wrap("...", "")
                    } else {
                        value
                    });
                }
                if let Some(trailing) = &call.trailing {
                    // A list's row closure (`VirtualList(rows) { row in … }`) is the closure the runtime calls
                    // with each row's `{ item, index }`, as the React path's list is given it.
                    if (ctor == "VirtualList" && self.ck.row_closures.contains_key(&trailing.span)) || pages {
                        values.push(self.closure(trailing));
                    } else {
                        match &provided {
                            Some(entries) => {
                                let (prelude, kids) = self.dom_with_prelude(|this| {
                                    Frag::join(this.dom_children(&trailing.body), ", ")
                                });
                                let provide = self.dom_import("$provide");
                                let build = Self::dom_thunk(prelude, kids.wrap("[", "] as const"));
                                let mut out = Frag::of(format!("...{provide}({entries}, "));
                                out.f(build).s(")");
                                values.push(out);
                            }
                            None => values.extend(self.dom_children(&trailing.body)),
                        }
                    }
                }
                let mut out = Frag::at(call.callee.span, name);
                out.f(Frag::join(values, ", ").wrap("(", ")"));
                // An action's glyph with a filled form (`.like`, `.bookmark`) draws it while the action is active: the compiler names
                // it, as a tab's selected glyph (`.activeIcon(…)` chained after wins).
                if ctor == "Action"
                    && let Some(first) = call.args.first().filter(|a| a.label.is_none())
                    && let ExprKind::Name(component) = &first.value.kind
                    && let Some(active) = crate::bloomui::filled_glyph(component)
                {
                    self.import_name(crate::dom_runtime::GLYPHS, &active);
                    let wrap = self.dom_import("m$activeIcon");
                    let mut wrapped = Frag::of(format!("{wrap}("));
                    wrapped.f(out).s(&format!(", {active})"));
                    return Some(self.dev_at(call.callee.span, wrapped));
                }
                self.dev_at(call.callee.span, out)
            }
            CallRes::Modifier { .. } if self.ck.view_modifiers.contains_key(&expr.id) => {
                self.dom_unsupported(call.callee.span, "`.modifier(…)` with a `ViewModifier`")
            }
            CallRes::Modifier { object } => {
                let ExprKind::Field(receiver, name) = &call.callee.kind else { return None };
                // Platform guards are settled at compile time. Never ask the DOM
                // recorder to implement a modifier in a native-only branch.
                if name.name == "when"
                    && matches!(literal_condition(call), Some("native" | "android" | "ios"))
                {
                    return Some(self.dom_receiver(receiver));
                }
                // A modifier of a variant's chain (`v.hidden().frame(…)`): the recorder's method, which records what it can (`dom_variant_call`).
                if self.dom_in_variant(receiver) {
                    return Some(self.dom_variant_call(receiver, name, call));
                }
                if !MODIFIERS.contains(&name.name.as_str()) {
                    return Some(self.dom_unsupported(name.span, format!("`.{}`", name.name)));
                }
                // A chain's own mode written inside its own bar: the bar applies it outside itself (`dom_own_toolbar_modes`).
                if self.dom.as_ref().is_some_and(|d| d.toolbar_modes_hoisted.contains(&expr.id)) {
                    return Some(self.dom_receiver(receiver));
                }
                // `.link(href)` in the chain: the link wraps what the rest of the chain built, and says what the view says of itself.
                if let Some(chain) = self.dom_hoist_link(expr) {
                    let built = self.dom_call(expr, call)?;
                    let Some(href) = chain.link.args.first() else { return Some(built) };
                    let function = self.dom_import("m$link");
                    let mut out = Frag::at(chain.link.callee.span, format!("{function}("));
                    out.f(built).s(", ").f(self.dom_placed(&href.value)).s(")");
                    for (at, call, name, object) in chain.described {
                        out = self.dom_apply_modifier(at, call, name, object, out);
                    }
                    return Some(out);
                }
                let variant_param = (name.name == "when")
                    .then(|| {
                        call.trailing
                            .as_deref()
                            .or_else(|| {
                                call.args.get(1).and_then(|a| match &a.value.kind {
                                    ExprKind::Closure(c) => Some(c),
                                    _ => None,
                                })
                            })
                            .and_then(|c| c.params.first())
                            .map(|p| p.name.name.clone())
                    })
                    .flatten();
                if let Some(param) = &variant_param {
                    self.dom.as_mut().expect("the view").variants.push(param.clone());
                }
                let own_modes = if name.name == "bottomToolbar" && !self.dom_is_toolbar_mode(call) {
                    self.dom_own_toolbar_modes(receiver)
                } else {
                    Vec::new()
                };
                let receiver = self.dom_receiver(receiver);
                // Hoisted: the outermost call of the chain applies it (`dom_hoist_link`).
                if self.dom.as_ref().is_some_and(|d| d.link_hoisted.contains(&expr.id)) {
                    return Some(receiver);
                }
                // A value for what is inside: its chain is built under `$provide`, which holds it.
                if matches!(
                    name.name.as_str(),
                    "environment"
                        | "controlSize"
                        | "buttonStyle"
                        | "rootToolbarLeading"
                        | "rootToolbarTrailing"
                        | "replacesRootToolbarLeading"
                ) {
                    return Some(receiver);
                }
                let mut out = self.dom_apply_modifier(expr, call, name, object, receiver);
                for (at, call, name, object) in own_modes {
                    out = self.dom_apply_modifier(at, call, name, object, out);
                }
                if variant_param.is_some() {
                    self.dom.as_mut().expect("the view").variants.pop();
                }
                out
            }
            // The chain under a `.task` or an `.onChange`: they are the view's effects.
            CallRes::Task | CallRes::OnChange(_) => {
                let ExprKind::Field(receiver, _) = &call.callee.kind else { return None };
                self.dom_receiver(receiver)
            }
            CallRes::View { params, trailing, witnesses } => {
                if !witnesses.is_empty() {
                    return Some(self.dom_unsupported(call.callee.span, "a generic view"));
                }
                if let ExprKind::Name(name) = &call.callee.kind
                    && self.screens.contains(name.as_str())
                {
                    return Some(self.dom_unsupported(call.callee.span, "a screen built as a value"));
                }
                let props = self.dom_view_props(call, &params, trailing.as_deref());
                let empty = props.is_empty();
                let props = if empty { Frag::of("{}") } else { Frag::join(props, ", ").wrap("{ ", " }") };
                let mut out = self.operand(&call.callee);
                if empty {
                    out.s("()");
                } else {
                    out.f(props.wrap("(", ")"));
                }
                out
            }
            CallRes::Component => self.dom_component(call),
            // `Redirect(to: path)`: draws nothing; once it appears, the stack it is in puts the path's route in place of the screen in front.
            CallRes::Redirect => {
                let to = call.args.first()?;
                let redirect = self.dom_import("$redirect");
                self.dom_placed_value(&to.value).wrap(&format!("{redirect}("), ")")
            }
            CallRes::Slot => self.dom_unsupported(call.callee.span, "`Slot()` (the router's slot)"),
            _ => return None,
        })
    }

    /// A Bloom view's props as an object: a prop that reads something reactive, or that is a
    /// view, is a getter (`get title() { return … }`), read by the view where it uses it.
    fn dom_view_prop(&mut self, name: &str, value: &Expr) -> Frag {
        let lazy = !matches!(value.kind, ExprKind::Closure(_))
            && (matches!(self.ck.types.get(&value.id), Some(Ty::View(_))) || self.dom_reactive(value));
        if !lazy {
            let mut out = Frag::of(format!("{}: ", prop_key(name)));
            out.f(self.expr(value));
            return out;
        }
        let (prelude, value) = self.dom_with_prelude(|this| {
            if matches!(this.ck.types.get(&value.id), Some(Ty::View(_))) {
                this.dom_child(value)
            } else {
                this.expr(value)
            }
        });
        let mut out = Frag::of(format!("get {}() {{\n", prop_key(name)));
        for line in prelude {
            out.f(line).s("\n");
        }
        out.s("return ").f(value).s(";\n}");
        out
    }

    fn dom_view_props(&mut self, call: &Call, params: &[String], trailing: Option<&str>) -> Vec<Frag> {
        let mut given: Vec<(String, Frag)> = Vec::new();
        let mut next = 0;
        for arg in &call.args {
            if arg.spread {
                given.push((String::new(), self.dom_unsupported(arg.span, "a spread of props into a view")));
                continue;
            }
            let name = match &arg.label {
                Some(label) => label.name.clone(),
                None => {
                    while next < params.len() && given.iter().any(|(n, _)| *n == params[next]) {
                        next += 1;
                    }
                    params.get(next).cloned().unwrap_or_default()
                }
            };
            let mut value = self.dom_view_prop(&name, &arg.value);
            if matches!(self.ck.types.get(&arg.value.id), Some(Ty::View(_)))
                && let Some(Ty::Fn(sig)) = self.ck.types.get(&call.callee.id)
                && sig.params.iter().any(|p| {
                    p.name.as_deref() == Some(name.as_str())
                        && matches!(&p.ty, Ty::Option(inner) if matches!(**inner, Ty::View(_)))
                })
            {
                value.s(&format!(", $has${name}: true"));
            }
            given.push((name, value));
        }
        if let Some(closure) = &call.trailing
            && let Some(name) = trailing
                .map(str::to_string)
                .or_else(|| params.iter().rev().find(|p| !given.iter().any(|(n, _)| n == *p)).cloned())
        {
            let value = if self.ck.builder_props.contains(&closure.span) {
                let (prelude, value) = self.dom_with_prelude(|this| {
                    let children = this.dom_children(&closure.body);
                    match children.len() {
                        0 => Frag::of("null"),
                        1 => children.into_iter().next().expect("one child"),
                        _ => Frag::join(children, ", ").wrap("[", "]"),
                    }
                });
                let mut out = Frag::of(format!("get {}() {{\n", prop_key(&name)));
                for line in prelude {
                    out.f(line).s("\n");
                }
                out.s("return ").f(value).s(";\n}");
                out
            } else {
                let mut out = Frag::of(format!("{}: ", prop_key(&name)));
                out.f(self.closure(closure));
                out
            };
            given.push((name, value));
        }
        given.into_iter().map(|(_, f)| f).collect()
    }

    // ---- the environment -------------------------------------------------------------

    /// A chain's receiver: a chain's base that is not a node is built under the chain's entries.
    fn dom_receiver(&mut self, receiver: &Expr) -> Frag {
        let base = unparen(receiver);
        let Some(entries) = self.dom.as_ref().and_then(|d| d.provided_base.get(&base.id).cloned()) else {
            return self.dom_child(receiver);
        };
        let (prelude, value) = self.dom_with_prelude(|this| this.dom_child(receiver));
        let provide = self.dom_import("$provide");
        let mut out = Frag::of(format!("{provide}({entries}, "));
        out.f(Self::dom_thunk(prelude, value)).s(")");
        out
    }

    /// Whether `receiver`'s chain starts at the parameter of a `.when(…) { v in … }` closure being emitted.
    fn dom_in_variant(&self, receiver: &Expr) -> bool {
        let Some(dom) = &self.dom else { return false };
        if dom.variants.is_empty() {
            return false;
        }
        let mut at = receiver;
        loop {
            match &at.kind {
                ExprKind::Paren(inner) => at = inner,
                ExprKind::Call(c) => match &c.callee.kind {
                    ExprKind::Field(inner, _) => at = inner,
                    _ => return false,
                },
                ExprKind::Name(n) => return dom.variants.iter().any(|p| p == n),
                _ => return false,
            }
        }
    }

    /// `v.frame(width: .full)` in a variant: `v.frame({ width: "full" })`, the recorder's method with its
    /// positional arguments, then its labelled ones as one record.
    ///
    /// The recorder has a method for each modifier of the spec's list (`variants.modifiers`, `variants.ts`), and only
    /// those: any other (one a condition the view settles as it renders lets the chain take, `v.lines(2)`) is
    /// refused here, as is a live condition (a breakpoint, a state) inside a variant, which the stylesheet has no rule
    /// for, so the page never meets a method its recorder does not have.
    fn dom_variant_call(&mut self, receiver: &Expr, name: &Ident, call: &Call) -> Frag {
        let recorded = bloom_language_compiler::spec::VARIANT_MODIFIERS.contains(&name.name.as_str())
            && !NOT_RECORDED.contains(&name.name.as_str());
        if !recorded {
            return self.dom_unsupported(name.span, format!("`.{}` in a `.when(…)` variant", name.name));
        }
        // `v.when(.hovered) { w in … }`: a live condition inside a variant.
        if name.name == "when"
            && let Some(live) = live_condition(call)
        {
            return self.dom_unsupported(name.span, format!("`.when(.{live})` inside a `.when(…)` variant"));
        }
        // `v.when(on) { w in w.opacity(.half) }`: `w`'s chain is the recorder's too.
        let inner = (name.name == "when")
            .then(|| {
                call.trailing
                    .as_deref()
                    .or_else(|| {
                        call.args.get(1).and_then(|a| match &a.value.kind {
                            ExprKind::Closure(c) => Some(c),
                            _ => None,
                        })
                    })
                    .and_then(|c| c.params.first())
                    .map(|p| p.name.name.clone())
            })
            .flatten();
        if let Some(param) = &inner {
            self.dom.as_mut().expect("the view").variants.push(param.clone());
        }
        let out = self.dom_variant_args(receiver, name, call);
        if inner.is_some() {
            self.dom.as_mut().expect("the view").variants.pop();
        }
        out
    }

    /// The recorder's method of a variant's chain with its arguments: positional, then labelled as one record, then a trailing closure.
    fn dom_variant_args(&mut self, receiver: &Expr, name: &Ident, call: &Call) -> Frag {
        let mut out = self.expr(receiver);
        out.s(&format!(".{}", js_name(&name.name)));
        let mut args: Vec<Frag> =
            call.args.iter().filter(|a| a.label.is_none()).map(|a| self.expr(&a.value)).collect();
        let labelled: Vec<&Arg> = call.args.iter().filter(|a| a.label.is_some()).collect();
        if !labelled.is_empty() {
            let entries: Vec<Frag> = labelled
                .iter()
                .map(|a| {
                    let label = a.label.as_ref().expect("labelled");
                    let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                    entry.f(self.expr(&a.value));
                    entry
                })
                .collect();
            args.push(Frag::join(entries, ", ").wrap("{ ", " }"));
        }
        if let Some(trailing) = &call.trailing {
            args.push(self.closure(trailing));
        }
        out.f(Frag::join(args, ", ").wrap("(", ")"));
        out
    }

    /// At a chain's outermost call: when the chain sets an environment value (`.environment(k, v)`,
    /// `.controlSize`, `.buttonStyle`, and `.disabled` on a view that hands it down), its entries
    /// as one constant (`const $tN = [[key, value], …] as const`, in chain order, so a later one
    /// wins), and every call of the chain marked to build what it holds under them (`$provide`).
    /// The DOM builds a node's content before its modifiers run, so this cannot be a modifier.
    fn dom_provide_chain(&mut self, outer: &Expr) {
        let Some(dom) = &self.dom else { return };
        if dom.provided.contains_key(&outer.id) {
            return;
        }
        let mut calls = Vec::new();
        let mut setters: Vec<(&str, &Call)> = Vec::new();
        let mut at = outer;
        while let ExprKind::Call(call) = &at.kind {
            let ExprKind::Field(receiver, name) = &call.callee.kind else { break };
            if !matches!(
                self.ck.calls.get(&at.id),
                Some(CallRes::Modifier { .. } | CallRes::Task | CallRes::OnChange(_))
            ) {
                break;
            }
            calls.push(at.id);
            if (ENVIRONMENT_SETTERS.contains(&name.name.as_str()) || name.name == "presentation")
                && !self.ck.view_modifiers.contains_key(&at.id)
            {
                setters.push((name.name.as_str(), call));
            }
            // Parentheses are transparent, as they are to the checker and `dom_child`.
            at = unparen(receiver);
        }
        let base = at;
        let toolbar_group = matches!(self.ck.calls.get(&base.id), Some(CallRes::Node("ToolbarGroup")));
        // A button group tells what it holds that it is one (`\.isInButtonGroup`, Kotlin's `LocalButtonGroup`).
        let button_group = matches!(self.ck.calls.get(&base.id), Some(CallRes::Node("ButtonGroup")));
        let bottom_toolbar = matches!(self.ck.calls.get(&base.id), Some(CallRes::Node("BottomToolbar")));
        setters.retain(|(name, _)| *name != "presentation" || bottom_toolbar);
        if setters.is_empty() && !toolbar_group && !button_group {
            return;
        }
        // Nothing is built inside a node that holds no view (`Loading().controlSize(.sm)`).
        let holds_view = |this: &Self, call: &Call| {
            call.args.iter().any(|a| holds_views(this.ck.types.get(&a.value.id)))
                || call
                    .trailing
                    .as_ref()
                    .is_some_and(|t| this.ck.closures.get(&t.span).is_none_or(|c| c.builder))
        };
        let holds = match &base.kind {
            ExprKind::Call(call) if matches!(self.ck.calls.get(&base.id), Some(CallRes::Node(_))) => {
                holds_view(self, call) || chain_calls(outer).any(|c| holds_view(self, c))
            }
            _ => true,
        };
        if !holds {
            return;
        }
        let node_kind = match (&base.kind, self.ck.calls.get(&base.id)) {
            (ExprKind::Call(_), Some(CallRes::Node(ctor))) => {
                crate::ui::node_by_constructor(ctor).map(|n| n.kind)
            }
            _ => None,
        };
        let hands_down = node_kind.is_none_or(|kind| !DISABLED_KEEPERS.contains(&kind));
        let mut entries = Vec::new();
        if toolbar_group {
            let env = self.dom_import("environmentValues");
            entries.push(Frag::of(format!("[{env}.buttonStyle, \"plain\"]")));
            entries.push(Frag::of(format!("[{env}.inputPlate, \"group\"]")));
        }
        if button_group {
            let env = self.dom_import("environmentValues");
            entries.push(Frag::of(format!("[{env}.isInButtonGroup, true]")));
        }
        for (name, call) in setters.into_iter().rev() {
            let positional: Vec<&Arg> = call.args.iter().filter(|a| a.label.is_none()).collect();
            let (key, value) = match name {
                "presentation" => {
                    if let Some(arg) = positional.first() {
                        let environment = self.dom_import("bottomToolbarControlEnvironment");
                        entries.push(self.dom_placed(&arg.value).wrap(&format!("...{environment}("), ")"));
                    }
                    continue;
                }
                "environment" => {
                    let (Some(key), Some(value)) = (positional.first(), positional.get(1)) else { continue };
                    (self.expr(&key.value), self.dom_placed(&value.value))
                }
                "disabled" if !hands_down => continue,
                // `.rootToolbarLeading { view }`: the builder each root screen's top toolbar inside builds its leading item with; `none` takes it away.
                // `.rootToolbarTrailing { view }`: the builder every screen's top toolbar inside ends its actions with, the same way.
                "rootToolbarLeading" | "rootToolbarTrailing" => {
                    let values = self.dom_import("environmentValues");
                    let value = match (positional.first(), &call.trailing) {
                        (Some(arg), _) => self.dom_placed(&arg.value),
                        (None, Some(trailing)) => self.closure(trailing),
                        (None, None) => Frag::of("undefined"),
                    };
                    (Frag::of(member_path(&values, name)), value)
                }
                // `.replacesRootToolbarLeading(active) { view }`: the same value, the view while `active` and the shell's around it otherwise, read
                // here, where the value is made, outside the chain: a getter the root screens' toolbars follow (`top-toolbar.ts`).
                "replacesRootToolbarLeading" => {
                    let Some(active) = positional.first() else { continue };
                    let builder = match (positional.get(1), &call.trailing) {
                        (Some(arg), _) => self.dom_placed(&arg.value),
                        (None, Some(trailing)) => self.closure(trailing),
                        (None, None) => continue,
                    };
                    let values = self.dom_import("environmentValues");
                    let env = self.dom_import("$env");
                    let r = self.dom_import("$r");
                    let v = self.dom_import("$v");
                    let key = member_path(&values, "rootToolbarLeading");
                    let active = self.dom_placed(&active.value);
                    let mut value = Frag::of(format!("((outer) => {r}(() => ({v}("));
                    value.f(active).s(") ? ").f(builder).s(&format!(" : {v}(outer))))({env}({key}))"));
                    (Frag::of(key), value)
                }
                // The scheme the chain names (none: the one above, which the key's `inherit` keeps), as `\.colorScheme`.
                "colorScope" => {
                    let Some(arg) = positional.first() else { continue };
                    let values = self.dom_import("environmentValues");
                    (Frag::of(member_path(&values, "colorScheme")), self.dom_placed(&arg.value))
                }
                _ => {
                    let values = self.dom_import("environmentValues");
                    let value = match positional.first() {
                        Some(arg) => self.dom_placed(&arg.value),
                        None => Frag::of("true"),
                    };
                    (Frag::of(member_path(&values, name)), value)
                }
            };
            let mut entry = Frag::of("[");
            entry.f(key).s(", ").f(value).s("]");
            entries.push(entry);
        }
        if entries.is_empty() {
            return;
        }
        let name = self.temp();
        let mut line = Frag::of(format!("const {name} = "));
        line.f(Frag::join(entries, ", ").wrap("[", "] as const")).s(";");
        self.push_stmt(line);
        let dom = self.dom.as_mut().expect("the view");
        for id in calls {
            dom.provided.insert(id, name.clone());
        }
        if node_kind.is_some() {
            dom.provided.insert(base.id, name);
        } else {
            dom.provided_base.insert(base.id, name);
        }
    }

    /// A modifier of a chain, `receiver` the view it modifies: the runtime's `m$name(receiver, …)`, its arguments placed as the node's
    /// and modifier's are (a value or a getter, a view under the chain's environment, the labelled ones as one object).
    fn dom_apply_modifier(
        &mut self,
        expr: &Expr,
        call: &Call,
        name: &Ident,
        object: bool,
        receiver: Frag,
    ) -> Frag {
        let provided = self.dom.as_ref().and_then(|d| d.provided.get(&expr.id).cloned());
        // A view the chain reads (`$r(() => row$())`, an `if let`'s bound view): its nodes as a region, which a modifier takes as any node.
        let receiver = if is_getter_call(&receiver.text) {
            let nodes = self.dom_import("$nodes");
            receiver.wrap(&format!("{nodes}("), ")")
        } else {
            receiver
        };
        let mut values = vec![receiver];
        for arg in call.args.iter().filter(|a| a.label.is_none()) {
            let view = holds_views(self.ck.types.get(&arg.value.id));
            let value = self.dom_placed(&arg.value);
            values.push(match &provided {
                Some(entries) if view => {
                    let provide = self.dom_import("$provide");
                    let mut out = Frag::of(format!("{provide}({entries}, () => "));
                    out.f(value).s(")");
                    out
                }
                _ => value,
            });
        }
        // `.accessibilityState(checked: on, …)`: the runtime binds each state on its own (a record of values), so each
        // is placed as a node's argument is, never one getter of the whole record.
        if object && name.name == "accessibilityState" {
            let entries: Vec<Frag> = call
                .args
                .iter()
                .filter_map(|a| a.label.as_ref().map(|label| (label, a)))
                .map(|(label, a)| {
                    let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                    entry.f(self.dom_placed(&a.value));
                    entry
                })
                .collect();
            values.push(Frag::join(entries, ", ").wrap("{ ", " }"));
        } else if object {
            let labelled: Vec<&Arg> = call.args.iter().filter(|a| a.label.is_some()).collect();
            let reactive = labelled.iter().any(|a| self.dom_reactive(&a.value));
            let (prelude, entries) = self.dom_with_prelude(|this| {
                let entries: Vec<Frag> = labelled
                    .iter()
                    .map(|a| {
                        let label = a.label.as_ref().expect("labelled");
                        let mut entry = Frag::of(format!("{}: ", prop_key(&label.name)));
                        entry.f(this.expr(&a.value));
                        entry
                    })
                    .collect();
                Frag::join(entries, ", ").wrap("{ ", " }")
            });
            if reactive || !prelude.is_empty() {
                let r = self.dom_import("$r");
                values.push(Self::dom_thunk(prelude, entries).wrap(&format!("{r}("), ")"));
            } else {
                values.push(entries);
            }
        }
        if let Some(trailing) = &call.trailing {
            if self.ck.closures.get(&trailing.span).is_some_and(|c| c.builder) {
                match &provided {
                    Some(entries) => {
                        let (prelude, kids) =
                            self.dom_with_prelude(|this| Frag::join(this.dom_children(&trailing.body), ", "));
                        let provide = self.dom_import("$provide");
                        let build = Self::dom_thunk(prelude, kids.wrap("[", "] as const"));
                        let mut out = Frag::of(format!("...{provide}({entries}, "));
                        out.f(build).s(")");
                        values.push(out);
                    }
                    None => values.extend(self.dom_children(&trailing.body)),
                }
            } else {
                values.push(self.closure(trailing));
            }
        }
        if name.name == "sheet"
            && let Some(open) = call.args.first()
            && let Some(NameRes::Local(local)) = self.ck.names.get(&open.value.id)
        {
            let setter = match self.ck.locals[*local].kind {
                LocalKind::State => Some(self.setter(*local)),
                LocalKind::Bound => Some(format!("{}[1]", self.local_name(*local))),
                _ => None,
            };
            if let Some(setter) = setter {
                if values.len() == 3 {
                    values.push(Frag::of("undefined"));
                }
                values.push(Frag::of(format!("() => {setter}(false)")));
            }
        }
        // `.bottomToolbar(.reply(…))`: a `BottomToolbarMode` for the app's one toolbar (`m$bottomToolbarMode`), not a view of the
        // screen's own bar.
        let mode = name.name == "bottomToolbar"
            && call.args.first().is_some_and(|arg| self.ck.toolbar_modes.contains(&arg.value.id));
        let function = self.dom_import(&if mode {
            "m$bottomToolbarMode".to_string()
        } else {
            format!("m${}", name.name)
        });
        let mut out = Frag::at(name.span, function);
        out.f(Frag::join(values, ", ").wrap("(", ")"));
        out
    }

    /// At a chain's outermost call: the `.link(href)` the chain holds, when it is not the outermost call itself.
    /// The runtime's link is an `<a>` around the view (`m$link`), so it is applied last: every other modifier of
    /// the chain, whichever side of `.link` it is written, reaches the view and not the anchor. The chain's own
    /// `.link` then builds as its receiver. The exceptions are what a view says of itself to assistive technology
    /// (`.label`, `.hint`, `.accessibilityState`): on a link they describe the link, so they are applied to the
    /// anchor after it. A button is the anchor itself (an anchor may not hold a `<button>`): its chain builds a
    /// `LinkButton` and the `.link` is its own option, applied where it is written. Any other node the DOM has no
    /// link for is B0960, once.
    /// Whether `.bottomToolbar(…)`'s call is a `BottomToolbarMode` for the app's toolbar, not a screen's own bar.
    fn dom_is_toolbar_mode(&self, call: &Call) -> bool {
        call.trailing.is_none()
            && call.args.len() == 1
            && call.args.first().is_some_and(|arg| self.ck.toolbar_modes.contains(&arg.value.id))
    }

    /// The `.bottomToolbar(mode)` calls of the chain under a screen's own bar (`receiver`, the chain inside `.bottomToolbar(view)`), innermost
    /// first, marked so that chain builds without them: the bar applies them outside itself. A `.hidden` the chain writes beside its own bar
    /// (a compose screen's beside its Publish row) is then the bar's own, in whatever order it is written, and the bar steps aside only for a
    /// view inside it that declares `.hidden` (an app's foot bar around a full-screen route), as Android's chrome and SwiftUI read it.
    fn dom_own_toolbar_modes<'e>(
        &mut self,
        receiver: &'e Expr,
    ) -> Vec<(&'e Expr, &'e Call, &'e Ident, bool)> {
        let mut modes = Vec::new();
        let mut at = unparen(receiver);
        while let ExprKind::Call(call) = &at.kind {
            let ExprKind::Field(inner, name) = &call.callee.kind else { break };
            let res = self.ck.calls.get(&at.id);
            if !matches!(res, Some(CallRes::Modifier { .. } | CallRes::Task | CallRes::OnChange(_))) {
                break;
            }
            if let Some(CallRes::Modifier { object }) = res
                && name.name == "bottomToolbar"
            {
                // Another bar of its own further in: what is inside it is that bar's.
                if !self.dom_is_toolbar_mode(call) {
                    break;
                }
                modes.push((at, call, name, *object));
            }
            at = unparen(inner);
        }
        if let Some(dom) = self.dom.as_mut() {
            dom.toolbar_modes_hoisted.extend(modes.iter().map(|(expr, ..)| expr.id));
        }
        modes.reverse();
        modes
    }

    fn dom_hoist_link<'e>(&mut self, outer: &'e Expr) -> Option<LinkChain<'e>> {
        if self.dom.as_ref().is_none_or(|d| d.link_scanned.contains(&outer.id)) {
            return None;
        }
        let mut ids = Vec::new();
        let mut link: Option<&'e Expr> = None;
        // Outermost first while the chain is walked; applied innermost first, as they are written.
        let mut described: Vec<(&'e Expr, &'e Call, &'e Ident, bool)> = Vec::new();
        let mut at = outer;
        while let ExprKind::Call(call) = &at.kind {
            let ExprKind::Field(receiver, name) = &call.callee.kind else { break };
            let res = self.ck.calls.get(&at.id);
            if !matches!(res, Some(CallRes::Modifier { .. } | CallRes::Task | CallRes::OnChange(_))) {
                break;
            }
            ids.push(at.id);
            if let Some(CallRes::Modifier { object }) = res {
                if name.name == "link" {
                    link = Some(at);
                } else if DESCRIBES_THE_LINK.contains(&name.name.as_str()) {
                    described.push((at, call, name, *object));
                }
            }
            at = unparen(receiver);
        }
        let dom = self.dom.as_mut().expect("the view");
        dom.link_scanned.extend(ids);
        let link = link?;
        // A button is the anchor itself: the address is its own option, applied where it is written.
        if let (ExprKind::Call(_), Some(CallRes::Node(ctor))) = (&at.kind, self.ck.calls.get(&at.id))
            && OWN_LINK.contains(ctor)
        {
            self.dom.as_mut().expect("the view").link_buttons.insert(at.id);
            return None;
        }
        // A node that takes the address itself: applied where it is written, nothing wraps it.
        if let (ExprKind::Call(_), Some(CallRes::Node(ctor))) = (&at.kind, self.ck.calls.get(&at.id))
            && LINK_HANDLER.contains(ctor)
        {
            return None;
        }
        if let (ExprKind::Call(_), Some(CallRes::Node(ctor))) = (&at.kind, self.ck.calls.get(&at.id))
            && !LINKABLE.contains(ctor)
        {
            let ExprKind::Call(call) = &link.kind else { return None };
            let ExprKind::Field(_, name) = &call.callee.kind else { return None };
            let (ctor, span) = (*ctor, name.span);
            self.dom_unsupported(span, format!("`.link` on a `{ctor}` (only a stack, a text or a button)"));
            return None;
        }
        if link.id == outer.id && described.is_empty() {
            return None;
        }
        let dom = self.dom.as_mut().expect("the view");
        dom.link_hoisted.insert(link.id);
        dom.link_hoisted.extend(described.iter().map(|(expr, ..)| expr.id));
        let ExprKind::Call(call) = &link.kind else { return None };
        described.reverse();
        Some(LinkChain { link: call, described })
    }

    // ---- effects -----------------------------------------------------------------

    /// `.task { … }`, `.task(id: v) { … }`: started once the view is drawn, aborted when it goes
    /// away, and started again (the last one aborted) when `id` changes.
    fn dom_task_effect(&mut self, call: &Call) {
        let Some(trailing) = &call.trailing else { return };
        let task = self.dom_import("$task");
        let signal = "$signal".to_string();
        let saved = self.signal.replace(signal.clone());
        // Runs after the view is drawn: a path it reads live is bound once (`dom_live_path`).
        self.handler_depth += 1;
        let body = self.block_body(&trailing.body, Tail::Discard, Some(&signal));
        self.handler_depth -= 1;
        self.signal = saved;
        let mut line = Frag::at(call.callee.span, format!("{task}(async ({signal}: AbortSignal) => "));
        line.f(body);
        if let Some(id) = call.args.first() {
            let (prelude, value) = self.dom_with_prelude(|this| {
                let values = this.dep_values(&id.value);
                Frag::join(values, ", ").wrap("[", "]")
            });
            line.s(", ").f(Self::dom_thunk(prelude, value));
        }
        line.s(");");
        self.push_stmt(line);
    }

    /// `.onChange(of: value) { old, new in … }`: after `value` changes by `==`, not on its first.
    fn dom_change_effect(&mut self, call: &Call, ty: &Ty) {
        let (Some(trailing), Some(arg)) = (&call.trailing, call.args.first()) else { return };
        let on_change = self.dom_import("$onChange");
        let (prelude, value) = self.dom_with_prelude(|this| this.expr(&arg.value));
        let info = self.ck.closures.get(&trailing.span).cloned();
        let params = info.as_ref().map(|i| i.params.clone()).unwrap_or_default();
        let old = match params.first() {
            Some(local) => self.local_name(*local),
            None => "$old".to_string(),
        };
        let new = match params.get(1) {
            // `{ _, _ in … }`: the second wildcard a name of its own (JS refuses a parameter name twice).
            Some(local) if self.local_name(*local) == "_" => param_js_name(1, "_"),
            Some(local) => self.local_name(*local),
            None => "$new".to_string(),
        };
        let ts = self.ts_type(ty);
        let same = self.equal("$a", "$b", ty, &mut Vec::new());
        self.handler_depth += 1;
        let body = self.block_body(&trailing.body, Tail::Discard, None);
        self.handler_depth -= 1;
        let asyn = if info.is_some_and(|i| i.is_async) { "async " } else { "" };
        let mut line = Frag::at(call.callee.span, format!("{on_change}<{ts}>("));
        line.f(Self::dom_thunk(prelude, value))
            .s(&format!(", ($a: {ts}, $b: {ts}) => {same}, {asyn}({old}: {ts}, {new}: {ts}) => "))
            .f(body)
            .s(");");
        self.push_stmt(line);
    }

    /// `effect { … }` (`.onAppear`, `.onDisappear`): after the view is drawn, again when what it
    /// reads (or its `id:`) changes; its `defer`s are its cleanup.
    fn dom_effect(&mut self, e: &EffectDecl) {
        // `.onScreenFocus`/`.onScreenBlur`: each time the screen comes into focus, its cleanup each time it loses it.
        let effect = self.dom_import(if e.focus { "$screenFocus" } else { "$effect" });
        let deps = match &e.id {
            _ if e.focus => None,
            Some(Expr { kind: ExprKind::Unit, .. }) => Some(Frag::of("() => []")),
            Some(id) => {
                let (prelude, value) = self.dom_with_prelude(|this| {
                    let values = this.dep_values(id);
                    Frag::join(values, ", ").wrap("[", "]")
                });
                Some(Self::dom_thunk(prelude, value))
            }
            None => None,
        };
        self.bufs.push(Vec::new());
        self.handler_depth += 1;
        let mut cleanups = Vec::new();
        for stmt in &e.body.stmts {
            if let StmtKind::Defer(block) = &stmt.kind {
                cleanups.push(self.block_body(&block.stmts, Tail::Discard, None));
            } else {
                self.stmt(stmt);
            }
        }
        self.handler_depth -= 1;
        let lines = self.bufs.pop().expect("the effect");
        let mut out = Frag::at(e.keyword, format!("{effect}(() => {{\n"));
        for line in lines {
            out.f(line).s("\n");
        }
        if !cleanups.is_empty() {
            out.s("return () => {\n");
            for cleanup in cleanups.into_iter().rev() {
                // A block of statements of its own: the effect's cleanup is what `.onDisappear { … }` says.
                out.f(cleanup).s("\n");
            }
            out.s("};\n");
        }
        out.s("}");
        if let Some(deps) = deps {
            out.s(", ").f(deps);
        }
        // `.onScreenFocus(initial: false)`: only when the screen comes into focus again.
        if e.focus && !e.initial {
            out.s(", false");
        }
        out.s(");");
        self.push_stmt(out);
    }
}

/// The calls of a modifier chain, outermost first.
fn chain_calls(outer: &Expr) -> impl Iterator<Item = &Call> {
    let mut at = Some(outer);
    std::iter::from_fn(move || {
        let ExprKind::Call(call) = &at?.kind else { return None };
        let ExprKind::Field(receiver, _) = &call.callee.kind else { return None };
        at = Some(unparen(receiver));
        Some(call)
    })
}

/// `expr` without the parentheses around it.
fn unparen(mut expr: &Expr) -> &Expr {
    while let ExprKind::Paren(inner) = &expr.kind {
        expr = inner;
    }
    expr
}

/// Whether `expr` is a literal that reads nothing reactive (a number, a plain string, `none`, a list or a map of those): a `@State`
/// starting from it needs no `untrack` round it.
fn reads_nothing(expr: &Expr) -> bool {
    match &unparen(expr).kind {
        ExprKind::Int(_) | ExprKind::Float(_) | ExprKind::Bool(_) | ExprKind::None | ExprKind::Unit => true,
        ExprKind::Str { parts, .. } => parts.iter().all(|part| matches!(part, StrPart::Text(_))),
        ExprKind::List(items) => items.iter().all(reads_nothing),
        ExprKind::Map(entries) => {
            entries.iter().all(|(key, value)| reads_nothing(key) && reads_nothing(value))
        }
        _ => false,
    }
}

/// Whether a value of this type is what a node holds: a view, a list of them, an optional one.
fn holds_views(ty: Option<&Ty>) -> bool {
    match ty {
        Some(Ty::View(_)) => true,
        Some(Ty::List(inner) | Ty::Option(inner)) => holds_views(Some(inner)),
        _ => false,
    }
}

/// Whether `text` is one `$r(() => …)` getter, whole (not a call that starts with one).
fn is_getter_call(text: &str) -> bool {
    let Some(rest) = text.strip_prefix("$r(") else { return false };
    let mut depth = 1usize;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for (at, c) in rest.char_indices() {
        if let Some(q) = quote {
            if escaped {
                escaped = false;
            } else if c == '\\' {
                escaped = true;
            } else if c == q {
                quote = None;
            }
            continue;
        }
        match c {
            '"' | '\'' | '`' => quote = Some(c),
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return at + 1 == rest.len();
                }
            }
            _ => {}
        }
    }
    false
}

fn literal_condition(call: &Call) -> Option<&str> {
    Some(match &call.args.first()?.value.kind {
        ExprKind::ImplicitMember(m) => m.name.as_str(),
        ExprKind::Str { parts, .. } => match parts.as_slice() {
            [StrPart::Text(t)] => t.as_str(),
            _ => return None,
        },
        _ => return None,
    })
}

/// A live breakpoint or interaction state, as opposed to a platform or app boolean.
fn live_condition(call: &Call) -> Option<String> {
    let name = literal_condition(call)?;
    let conditions = bloom_language_compiler::spec::TOKEN_SETS.iter().find(|(set, _)| *set == "condition")?.1;
    let settled = matches!(name, "web" | "native" | "ios" | "android" | "disabled");
    (conditions.contains(&name) && !settled).then(|| name.to_string())
}

#[cfg(test)]
mod tests {
    /// `DISABLED_KEEPERS` are the DOM runtime's generated `disabled` takers but a stack.
    #[test]
    fn the_disabled_keepers_follow_the_runtimes_takers() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../runtime/web/src/tokens.generated.ts");
        let source = std::fs::read_to_string(path).expect("the DOM runtime's tokens");
        let line = source.lines().find(|l| l.starts_with("export const takers")).expect("its takers");
        let disabled = line.split("\"disabled\":").nth(1).expect("disabled");
        let kinds = disabled.split("\"kinds\":[").nth(1).and_then(|k| k.split(']').next()).expect("kinds");
        let mut kinds: Vec<&str> =
            kinds.split(',').map(|k| k.trim_matches('"')).filter(|k| *k != "stack").collect();
        let mut keepers = super::DISABLED_KEEPERS.to_vec();
        kinds.sort_unstable();
        keepers.sort_unstable();
        assert_eq!(kinds, keepers);
    }

    /// The other way: every modifier the DOM runtime declares its own (`ownModifier('name')` in `modifiers.ts`) is one the
    /// emitter lowers. Bloom #2205 drew a list row's `.checkable` and `.selectionLabel` in the runtime but left them out of
    /// `MODIFIERS`, so every app that wrote them failed B0960 ("the DOM renderer does not draw `.selectionLabel` yet").
    #[test]
    fn every_modifier_the_runtime_draws_is_one_the_emitter_lowers() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../runtime/web/src/modifiers.ts");
        let source = std::fs::read_to_string(path).expect("the DOM runtime's modifiers");
        let mut missing: Vec<&str> = source
            .split("ownModifier('")
            .skip(1)
            .filter_map(|rest| rest.split('\'').next())
            .filter(|name| !super::MODIFIERS.contains(name))
            .collect();
        missing.sort_unstable();
        missing.dedup();
        assert!(
            missing.is_empty(),
            "the runtime draws these but `MODIFIERS` does not lower them (B0960): {missing:?}"
        );
    }

    /// Every node the emitter lowers is a runtime export, and every modifier an `m$` function of
    /// `modifiers.ts`, `sheet.ts`, `gallery.ts`, `variants.ts`, `mask.ts`, `geometry.ts`, `keyframes.ts`, `alia-voice.ts`, `gestures.ts`, `focus.ts`, `screensaver.ts` or `list.ts`
    /// (but the ones lowered to the environment around their chain): a name in the
    /// tables with nothing behind it would be a bundle that fails to link, not B0960.
    #[test]
    fn every_node_and_modifier_the_emitter_lowers_is_the_runtimes() {
        let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../runtime/web/src");
        let index = std::fs::read_to_string(format!("{dir}/index.ts")).expect("the runtime's index");
        let words: std::collections::HashSet<&str> =
            index.split(|c: char| !(c.is_ascii_alphanumeric() || c == '$' || c == '_')).collect();
        for node in super::NODES {
            assert!(words.contains(node), "`{node}` is not exported by src/dom/index.ts");
        }
        let modifiers = [
            "modifiers.ts",
            "sheet.ts",
            "popover.ts",
            "suggestion-list.ts",
            "gallery.ts",
            "variants.ts",
            "mask.ts",
            "geometry.ts",
            "keyframes.ts",
            "alia-voice.ts",
            "gestures.ts",
            "focus.ts",
            "screensaver.ts",
            "help.ts",
            "bottom-bar.ts",
            "bottom-toolbar-mode.ts",
            "list.ts",
            "selection-drag.ts",
            "scroll-buttons.ts",
            "toast.ts",
        ]
        .map(|file| std::fs::read_to_string(format!("{dir}/{file}")).expect(file));
        for name in super::MODIFIERS {
            if matches!(
                *name,
                "environment"
                    | "buttonStyle"
                    | "rootToolbarLeading"
                    | "rootToolbarTrailing"
                    | "replacesRootToolbarLeading"
            ) {
                continue;
            }
            let exported = [
                format!("export function m${name}("),
                format!("export function m${name}<"),
                format!("export const m${name} ="),
                format!("export const m${name}:"),
            ];
            assert!(
                exported.iter().any(|e| modifiers.iter().any(|module| module.contains(e.as_str()))),
                "`.{name}` has no `m${name}` in src/dom/modifiers.ts"
            );
        }
    }
}
