# Bloom language codemod: app

- Files: 355 read, 165 changed
- Elements considered (React Native View, Pressable, Text, Image; Bloom Text, Button, icons and mapped components): 2430
- Converted: 1954 (80.4%), in 895 regions
- Classes the app's theme draws differently from Bloom's: 2

## Why elements stayed JSX

| Reason | Elements | Most frequent |
| --- | ---: | --- |
| style | 123 | `style` 58, `backgroundColor` 9, `borderBottomWidth` 7, `marginLeft` 6, `opacity` 5, `color` 5 |
| caller-style | 46 | `style` 46 |
| unknown | 32 | `h-4.5` 5, `bg-black/45` 2, `px-1.75` 2, `sm:w-[164px]` 2, `bg-black/55` 2, `min-w-8.5` 2 |
| dynamic-className | 28 | `className` 28 |
| icon-fill | 27 | `fill` 27 |
| icon-fill:theme-handed-in | 22 | `fill` 22 |
| border | 21 | `border-border` 21 |
| screen:beside | 14 | `Screen` 14 |
| app-theme | 13 | `rounded-lg` 8, `rounded-md` 6 |
| spread | 12 | `{...spread}` 13 |
| screen:returns | 11 | `Screen` 11 |
| button:icon | 10 | `icon` 10 |
| app | 9 | `text-error-primary` 5, `web:min-h-[var(--bloom-screen-viewport-height)]` 2, `grow-0` 2 |
| TextField:inside-Field | 9 | `Field` 9 |
| token | 9 | `max-h-[600px]` 4, `w-[138px]` 2, `leading-none` 2, `leading-[26px]` 1 |
| ScrollView:style | 9 | `style` 9 |
| prop:ellipsizeMode | 8 | `ellipsizeMode` 8 |
| Avatar:size | 6 | `size` 6 |
| icon-size | 6 | `width` 5, `size` 1 |
| ScrollView:horizontal | 6 | `horizontal` 6 |
| structure | 6 | `inset-0` 3, `aspect-video` 3, `md:flex` 1, `md:flex-row` 1 |
| pressable-without-press | 6 | `Pressable` 6 |
| Badge:color | 5 | `color` 5 |
| prop:accessibilityElementsHidden | 5 | `accessibilityElementsHidden` 5 |
| ScrollView:contentContainerStyle | 5 | `contentContainerStyle` 5 |
| Dialog:onClose | 4 | `onClose` 4 |
| Search:inside-Field | 4 | `Field` 4 |
| TextEditor:inside-Field | 4 | `Field` 4 |
| VirtualList:ListHeaderComponent | 4 | `ListHeaderComponent` 4 |
| prop:importantForAccessibility | 4 | `importantForAccessibility` 4 |
| screen:bottomBar | 4 | `bottomBar` 4 |
| prop:role | 4 | `role` 4 |
| button:leadingIcon | 3 | `leadingIcon` 3 |
| ScrollView:className | 3 | `className` 3 |
| Chip:leadingIcon | 3 | `leadingIcon` 3 |
| role | 3 | `accessibilityRole` 3 |
| prop:onHoverIn | 3 | `onHoverIn` 3 |
| prop:aria-level | 3 | `aria-level` 3 |
| padding-overlap | 2 | `pb-4 paddingBottom` 1, `p-4 pt-2` 1 |
| DropdownMenu:row | 2 | `row` 2 |
| text-style-className | 2 | `className` 2 |
| annotated | 2 | `hidden` 1, `md:hidden` 1 |
| prop:aria-hidden | 2 | `aria-hidden` 2 |
| react-native-image | 2 | `Image` 2 |
| TextField:aria-invalid | 2 | `aria-invalid` 2 |
| TextField:inside-TextField | 2 | `TextField` 2 |
| ScrollView:ref | 2 | `ref` 2 |
| ScrollView:nestedScrollEnabled | 2 | `nestedScrollEnabled` 2 |
| VirtualList:style | 2 | `style` 2 |
| VirtualList:contentContainerStyle | 2 | `contentContainerStyle` 2 |
| VirtualList:ListEmptyComponent | 2 | `ListEmptyComponent` 2 |
| VirtualList:ListFooterComponent | 2 | `ListFooterComponent` 2 |
| prop:onHoverOut | 2 | `onHoverOut` 2 |
| Action:hitSlop | 2 | `hitSlop` 2 |
| TextField:autoCapitalize | 2 | `autoCapitalize` 2 |
| screen:style | 2 | `style` 2 |
| TabItem:part | 2 | `TabsTrigger` 2 |
| button:fullWidth | 2 | `fullWidth` 2 |
| button-child | 2 | `child` 2 |
| prop:color | 2 | `color` 2 |
| Avatar:style | 1 | `style` 1 |
| kept:AppShell | 1 | `AppShell` 1 |
| ScrollView:refreshControl | 1 | `refreshControl` 1 |
| render-children | 1 | `children` 1 |
| Chip:onClose | 1 | `onClose` 1 |
| ScrollView:contentView | 1 | `contentView` 1 |
| as-child | 1 | `Button` 1 |
| Divider:vertical | 1 | `vertical` 1 |
| Divider:style | 1 | `style` 1 |
| AvatarGroup:size | 1 | `size` 1 |
| DropdownMenu:content | 1 | `content` 1 |
| TopToolbar:style | 1 | `style` 1 |
| ScrollView:accessibilityLabel | 1 | `accessibilityLabel` 1 |
| prop:delayLongPress | 1 | `delayLongPress` 1 |
| Chip:children | 1 | `children` 1 |
| button:iconSize | 1 | `iconSize` 1 |
| ScrollView:scrollEnabled | 1 | `scrollEnabled` 1 |
| ScrollView:overScrollMode | 1 | `overScrollMode` 1 |
| VirtualList:ref | 1 | `ref` 1 |
| prop:focusable | 1 | `focusable` 1 |
| Loading:style | 1 | `style` 1 |
| Card:style | 1 | `style` 1 |
| ScrollView:bounces | 1 | `bounces` 1 |
| prop:onStartShouldSetResponder | 1 | `onStartShouldSetResponder` 1 |
| ScrollView:directionalLockEnabled | 1 | `directionalLockEnabled` 1 |
| ScrollView:onTouchStart | 1 | `onTouchStart` 1 |
| ScrollView:onMoveShouldSetResponderCapture | 1 | `onMoveShouldSetResponderCapture` 1 |
| ScrollView:onStartShouldSetResponderCapture | 1 | `onStartShouldSetResponderCapture` 1 |
| ScrollView:onStartShouldSetResponder | 1 | `onStartShouldSetResponder` 1 |
| DropdownMenu:children | 1 | `children` 1 |
| screen:colorPreset | 1 | `colorPreset` 1 |
| screen:seed | 1 | `seed` 1 |
| screen:header | 1 | `header` 1 |
| button:renderLeadingIcon | 1 | `renderLeadingIcon` 1 |
| not-a-part | 1 | `children` 1 |
| conflict | 1 | `variant` 1 |
| button:href | 1 | `href` 1 |
| button:target | 1 | `target` 1 |
| prop:accessible | 1 | `accessible` 1 |
| button:leading | 1 | `leading` 1 |
| button:aria-pressed | 1 | `aria-pressed` 1 |
| Fab:size | 1 | `size` 1 |
| Avatar:motion | 1 | `motion` 1 |
| AvatarGroup:items | 1 | `items` 1 |
| AvatarGroup:motion | 1 | `motion` 1 |
| Avatar:shape | 1 | `shape` 1 |

## Bloom components left as JSX

Not mapped by the codemod yet (each needs its prop rules and parity first):

| Component | Elements |
| --- | ---: |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuItem` | 12 |
| `@oxy.so/bloom/segmented-control` `SegmentedControlItemText` | 10 |
| `@oxy.so/bloom/error-boundary` `ErrorBoundary` | 6 |
| `@oxy.so/bloom/chart-cards` `ChartCardSurface` | 5 |
| `@oxy.so/bloom/chart-cards` `BarListCard` | 5 |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuTrigger` | 4 |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuContent` | 4 |
| `@oxy.so/bloom/layout` `HeaderDockProvider` | 4 |
| `@oxy.so/bloom/layout` `StickySection` | 4 |
| `@oxy.so/bloom/chart-cards` `ChartHeadline` | 4 |
| `@oxy.so/bloom/chart-cards` `ChartStatTiles` | 4 |
| `@oxy.so/bloom/video-playback` `VideoViewabilityProvider` | 3 |
| `@oxy.so/bloom/select` `Select` | 3 |
| `@oxy.so/bloom/select` `SelectTrigger` | 3 |
| `@oxy.so/bloom/select` `SelectValue` | 3 |
| `@oxy.so/bloom/select` `SelectContent` | 3 |
| `@oxy.so/bloom/select` `SelectItem` | 3 |
| `@oxy.so/bloom/select` `SelectItemText` | 3 |
| `@oxy.so/bloom/media-inset-border` `MediaInsetBorder` | 3 |
| `@oxy.so/bloom/text-field` `TextFieldLabel` | 3 |
| `@oxy.so/bloom/media-flight` `MediaFlightHost` | 2 |
| `@oxy.so/bloom/chip` `ChipRow` | 2 |
| `@oxy.so/bloom/provider` `BloomProvider` | 2 |
| `@oxy.so/bloom/layout` `ScrollArea` | 2 |
| `@oxy.so/bloom/video-view` `VideoView` | 2 |
| `@oxy.so/bloom/link-preview` `LinkPreviewCard` | 2 |
| `@oxy.so/bloom/text-field` `TextFieldHint` | 2 |
| `@oxy.so/bloom/video-playback` `VideoViewabilityScope` | 2 |
| `@oxy.so/bloom/subtle-hover` `SubtleHover` | 2 |
| `@oxy.so/bloom/engagement-bar` `EngagementBar` | 2 |
| `@oxy.so/bloom/list` `ListItem` | 2 |
| `@oxy.so/bloom/portal` `Portal` | 2 |
| `@oxy.so/bloom/accordion` `Accordion` | 2 |
| `@oxy.so/bloom/accordion` `AccordionItem` | 2 |
| `@oxy.so/bloom/accordion` `AccordionTrigger` | 2 |
| `@oxy.so/bloom/accordion` `AccordionContent` | 2 |
| `@oxy.so/bloom/shapes` `Image` | 2 |
| `@oxy.so/bloom/screen` `ScreenPager` | 1 |
| `@oxy.so/bloom/connection-status` `ConnectionStatusToasts` | 1 |
| `@oxy.so/bloom/rating` `RatingInput` | 1 |
| `@oxy.so/bloom/rating` `Rating` | 1 |
| `@oxy.so/bloom/subscription-plans` `SubscriptionPrice` | 1 |
| `@oxy.so/bloom/notifications` `NotificationPermissionGate` | 1 |
| `@oxy.so/bloom/portal` `PortalProvider` | 1 |
| `@oxy.so/bloom/portal` `OverlayInertBoundary` | 1 |
| `@oxy.so/bloom/portal` `PortalOutlet` | 1 |
| `@oxy.so/bloom/media-flight` `MediaFlightLayer` | 1 |
| `@oxy.so/bloom/error-boundary` `AppErrorFallback` | 1 |
| `@oxy.so/bloom/date-picker` `DatePicker` | 1 |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuSeparator` | 1 |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuGroup` | 1 |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuSub` | 1 |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuSubTrigger` | 1 |
| `@oxy.so/bloom/dropdown-menu` `DropdownMenuSubContent` | 1 |
| `@oxy.so/bloom/video-playback` `VideoPlaybackProvider` | 1 |
| `@oxy.so/bloom/aspect-ratio` `AspectRatio` | 1 |
| `@oxy.so/bloom/chat-composer` `CompactComposer` | 1 |
| `@oxy.so/bloom/stat-bar` `StatBar` | 1 |
| `@oxy.so/bloom/engagement-bar` `EngagementGroup` | 1 |
| `@oxy.so/bloom/overlay` `Backdrop` | 1 |
| `@oxy.so/bloom/markdown` `InlineMarkdown` | 1 |
| `@oxy.so/bloom/tabs/expo-router` `RouterTabs` | 1 |
| `@oxy.so/bloom/chip` `CappedChipRow` | 1 |
| `@oxy.so/bloom/cover-header` `CoverHeader` | 1 |
| `@oxy.so/bloom/hover-card` `HoverCard` | 1 |
| `@oxy.so/bloom/hover-card` `HoverCardTrigger` | 1 |
| `@oxy.so/bloom/bottom-promo` `BottomPromo` | 1 |
| `@oxy.so/bloom/zoomable-media-gallery` `ZoomableMediaGallery` | 1 |
| `@oxy.so/bloom/media-controls` `PlayButton` | 1 |
| `@oxy.so/bloom/theme` `BloomColorScope` | 1 |
| `@oxy.so/bloom/media-controls` `PlaybackProgress` | 1 |
| `@oxy.so/bloom/panel-routing` `PanelRouterProvider` | 1 |
| `@oxy.so/bloom/error-boundary` `PanelErrorBoundary` | 1 |
| `@oxy.so/bloom/panel-routing` `PanelRouteSlot` | 1 |
| `@oxy.so/bloom/chart-cards` `ContributionsCard` | 1 |
| `@oxy.so/bloom/chart-cards` `Sparkline` | 1 |
| `@oxy.so/bloom/chart-cards` `StepsCard` | 1 |
| `@oxy.so/bloom/chart-cards` `LineChartCard` | 1 |
| `@oxy.so/bloom/chart-cards` `RadarChartCard` | 1 |
| `@oxy.so/bloom/chart-cards` `HeatmapChartCard` | 1 |
| `@oxy.so/bloom/chart-cards` `StageBarsCard` | 1 |
| `@oxy.so/bloom/chart-cards` `SleepScoreCard` | 1 |
| `@oxy.so/bloom/tab-pager/expo-router` `TabPagerProvider` | 1 |
| `@oxy.so/bloom/sidebar` `Sidebar` | 1 |
| `@oxy.so/bloom/surfaces` `SurfaceHost` | 1 |
| `@oxy.so/bloom/chart-cards/sparkline` `Sparkline` | 1 |

## Each element

- app/(app)/(tabs)/activity.tsx:601 `<Text>`: `textTransform` (style: a style `textTransform` whose value no Tailwind utility writes exactly)
- app/(app)/(tabs)/activity.tsx:746 `<TouchableOpacity>`: `borderBottomWidth` (style: a style `borderBottomWidth` whose value no Tailwind utility writes exactly)
- app/(app)/(tabs)/activity.tsx:805 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/(tabs)/activity.tsx:815 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/(tabs)/activity.tsx:826 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/(tabs)/activity.tsx:837 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/(tabs)/activity.tsx:847 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/(tabs)/index.tsx:169 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/(tabs)/videos.tsx:394 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- app/(app)/(tabs)/videos.tsx:410 `<RiVideoLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- app/(app)/(tabs)/videos.tsx:680 `<View>`: `borderRadius` (style: a style `borderRadius` whose value no Tailwind utility writes exactly)
- app/(app)/(tabs)/videos.tsx:688 `<View>`: `bg-black/45` (unknown: not in the className table)
- app/(app)/(tabs)/videos.tsx:695 `<View>`: `{...spread}` (spread: spread props: the codemod cannot see what they set)
- app/(app)/(tabs)/videos.tsx:707 `<View>`: `h-1.25` (unknown: not in the className table)
- app/(app)/(tabs)/videos.tsx:1021 `<View>`: `pb-4 paddingBottom` (padding-overlap: two paddings of one side)
- app/(app)/(tabs)/videos.tsx:1043 `<Avatar>`: `style` (Avatar:style: Avatar's `style` (or its form here) has no mapping)
- app/(app)/(tabs)/videos.tsx:1059 `<Text>`: `style` (style: a style built at runtime)
- app/(app)/(tabs)/videos.tsx:1080 `<Text>`: `style` (style: a style built at runtime)
- app/(app)/(tabs)/videos.tsx:1158 `<View>`: `style` (style: a style chosen at runtime whose branches write more than utilities); `web:min-h-[var(--bloom-screen-viewport-height)]` (app: not a Bloom or Tailwind utility (an app’s own class))
- app/(app)/(tabs)/videos.tsx:1850 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/_layout.tsx:233 `<AppShell>`: `AppShell` (kept:AppShell: a Bloom AppShell is a layout route’s `AppLayout(navigator)` in the language (`.shellLayout()`, `.panels(Panel(…))`); no node a region holds draws one)
- app/(app)/activity/pokes.tsx:127 `<TouchableOpacity>`: `style` (style: a style chosen at runtime whose branches write more than utilities)
- app/(app)/activity/pokes.tsx:139 `<RiHand>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- app/(app)/activity/pokes.tsx:322 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/activity/pokes.tsx:330 `<ScreenScrollView>`: `refreshControl` (ScrollView:refreshControl: ScrollView's `refreshControl` (or its form here) has no mapping)
- app/(app)/feeds.tsx:95 `<TouchableOpacity>`: `style` (style: a style chosen at runtime whose branches write more than utilities)
- app/(app)/feeds.tsx:134 `<View>`: `borderBottomWidth` (style: a style `borderBottomWidth` whose value no Tailwind utility writes exactly)
- app/(app)/feeds.tsx:189 `<View>`: `borderBottomWidth` (style: a style `borderBottomWidth` whose value no Tailwind utility writes exactly)
- app/(app)/feeds.tsx:233 `<View>`: `borderBottomWidth` (style: a style `borderBottomWidth` whose value no Tailwind utility writes exactly)
- app/(app)/feeds.tsx:550 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/feeds/[id].tsx:107 `<Pressable>`: `children` (render-children: children as a render function (a Pressable's `({ pressed }) => …`): a view takes no function child, and `Embed`'s function is handed the child, not the press state)
- app/(app)/feeds/[id].tsx:115 `<View>`: `opacity` (style: a style `opacity` whose value no Tailwind utility writes exactly)
- app/(app)/feeds/[id].tsx:159 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/feeds/[id].tsx:213 `<Avatar>`: `size` (Avatar:size: Avatar's `size` (or its form here) has no mapping)
- app/(app)/feeds/[id].tsx:261 `<Button>`: `leadingIcon` (button:leadingIcon: Button's `leadingIcon` (or its form here) has no mapping)
- app/(app)/feeds/[id].tsx:347 `<View>`: `borderBottomWidth` (style: a style `borderBottomWidth` whose value no Tailwind utility writes exactly)
- app/(app)/feeds/[id].tsx:395 `<Dialog>`: `onClose` (Dialog:onClose: Dialog's `onClose` (or its form here) has no mapping)
- app/(app)/feeds/[id].tsx:528 `<View>`: `borderBottomWidth` (style: a style `borderBottomWidth` whose value no Tailwind utility writes exactly)
- app/(app)/jobs/[id].tsx:222 `<Badge>`: `color` (Badge:color: Badge's `color` (or its form here) has no mapping)
- app/(app)/jobs/[id].tsx:234 `<Avatar>`: `size` (Avatar:size: Avatar's `size` (or its form here) has no mapping)
- app/(app)/jobs/[id]/applications.tsx:197 `<Badge>`: `color` (Badge:color: Badge's `color` (or its form here) has no mapping)
- app/(app)/jobs/[id]/apply.tsx:344 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/jobs/[id]/apply.tsx:370 `<Chip>`: `onClose` (Chip:onClose: Chip's `onClose` (or its form here) has no mapping)
- app/(app)/jobs/mine.tsx:247 `<Badge>`: `color` (Badge:color: Badge's `color` (or its form here) has no mapping)
- app/(app)/lanes.tsx:270 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- app/(app)/lanes.tsx:296 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/lanes.tsx:339 `<RiAddCircleLine>`: `size` (icon-size: an icon size that is no icon rung, or set at runtime); `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- app/(app)/lists.tsx:163 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/lists/[id].tsx:164 `<Avatar>`: `size` (Avatar:size: Avatar's `size` (or its form here) has no mapping)
- app/(app)/lists/[id].tsx:171 `<Text>`: `leading-[26px]` (token: .leading(…))
- app/(app)/lists/[id].tsx:281 `<Button>`: `leadingIcon` (button:leadingIcon: Button's `leadingIcon` (or its form here) has no mapping)
- app/(app)/lists/[id].tsx:553 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- app/(app)/lists/[id]/edit.tsx:203 `<ScreenScrollView>`: `contentView` (ScrollView:contentView: ScrollView's `contentView` (or its form here) has no mapping)
- app/(app)/lists/[id]/edit.tsx:224 `<Search>`: `Field` (Search:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/lists/create.tsx:88 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/lists/create.tsx:98 `<Textarea>`: `Field` (TextEditor:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/lists/create.tsx:119 `<Search>`: `Field` (Search:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/live-rooms/[id].tsx:115 `<Avatar>`: `size` (Avatar:size: Avatar's `size` (or its form here) has no mapping)
- app/(app)/live-rooms/[id].tsx:117 `<BloomText>`: `style` (style: a style the codemod cannot read)
- app/(app)/live-rooms/[id].tsx:129 `<BloomText>`: `style` (style: a style the codemod cannot read)
- app/(app)/live-rooms/[id].tsx:282 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/live-rooms/[id].tsx:289 `<DropdownMenu>`: `row` (DropdownMenu:row: a row that is no item with one text, or a separator)
- app/(app)/live-rooms/[id].tsx:294 `<Button>`: `Button` (as-child: the child of an `asChild` element inside a view: it is `Embed((render) => …)` there, which this file cannot write (it names `render`))
- app/(app)/live-rooms/[id].tsx:422 `<View>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- app/(app)/live-rooms/[id].tsx:445 `<BloomText>`: `style` (style: a style the codemod cannot read)
- app/(app)/live-rooms/[id].tsx:528 `<Divider>`: `vertical` (Divider:vertical: Divider's `vertical` (or its form here) has no mapping); `style` (Divider:style: Divider's `style` (or its form here) has no mapping)
- app/(app)/live-rooms/index.tsx:49 `<BloomText>`: `style` (style: a style the codemod cannot read)
- app/(app)/live-rooms/index.tsx:153 `<View>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- app/(app)/live-rooms/index.tsx:157 `<RiBroadcastLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- app/(app)/live-rooms/index.tsx:194 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/moderation/labelers.tsx:63 `<View>`: `rounded-md` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- app/(app)/moderation/labelers.tsx:72 `<TouchableOpacity>`: `style` (style: a style chosen at runtime whose branches write more than utilities)
- app/(app)/moderation/labelers.tsx:230 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- app/(app)/moderation/labelers.tsx:272 `<View>`: `p-4 pt-2` (padding-overlap: two paddings of one side)
- app/(app)/moderation/labelers/[id].tsx:62 `<View>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- app/(app)/moderation/labelers/[id].tsx:63 `<Text>`: `color` (style: a style `color` whose value no Tailwind utility writes exactly)
- app/(app)/moderation/labelers/[id].tsx:92 `<TouchableOpacity>`: `borderColor` (style: a style `borderColor` whose value no Tailwind utility writes exactly)
- app/(app)/moderation/labelers/[id].tsx:252 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- app/(app)/moderation/labelers/[id].tsx:269 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- app/(app)/moderation/labelers/[id].tsx:294 `<View>`: `rounded-md` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- app/(app)/moderation/labelers/[id].tsx:327 `<TouchableOpacity>`: `style` (style: a style chosen at runtime whose branches write more than utilities)
- app/(app)/moderation/labelers/[id].tsx:383 `<View>`: `px-1.75` (unknown: not in the className table)
- app/(app)/moderation/labelers/[id].tsx:422 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- app/(app)/p/[id]/corrections.tsx:81 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/plus.tsx:192 `<Title>`: `className` (text-style-className: a className on a typography component drops its own style)
- app/(app)/plus.tsx:195 `<Subtitle>`: `className` (text-style-className: a className on a typography component drops its own style)
- app/(app)/saved.tsx:309 `<Screen>`: `Screen` (screen:beside: beside `SEO`, `Dialog`, `Dialog`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/search/index.tsx:1152 `<View>`: `accessibilityElementsHidden` (prop:accessibilityElementsHidden: a boolean prop the codemod does not map)
- app/(app)/search/index.tsx:1510 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/search/index.tsx:1528 `<VirtualList>`: `ListHeaderComponent` (VirtualList:ListHeaderComponent: VirtualList's `ListHeaderComponent` (or its form here) has no mapping)
- app/(app)/starter-packs/[id].tsx:149 `<AvatarGroup>`: `size` (AvatarGroup:size: AvatarGroup's `size` (or its form here) has no mapping)
- app/(app)/starter-packs/[id].tsx:227 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/starter-packs/[id]/edit.tsx:264 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/starter-packs/[id]/edit.tsx:274 `<Textarea>`: `Field` (TextEditor:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/starter-packs/[id]/edit.tsx:293 `<Search>`: `Field` (Search:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/starter-packs/[id]/edit.tsx:329 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/starter-packs/[id]/edit.tsx:340 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/starter-packs/[id]/edit.tsx:407 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- app/(app)/starter-packs/create.tsx:97 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/starter-packs/create.tsx:107 `<Textarea>`: `Field` (TextEditor:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/starter-packs/create.tsx:117 `<Search>`: `Field` (Search:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- app/(app)/t/[name].tsx:211 `<DropdownMenu>`: `content` (DropdownMenu:content: a content whose label is not its trigger’s, or with other props)
- app/(app)/t/[name].tsx:239 `<Text>`: `letterSpacing` (style: a style `letterSpacing` whose value no Tailwind utility writes exactly)
- app/(app)/t/[name].tsx:278 `<PageHeader>`: `style` (TopToolbar:style: TopToolbar's `style` (or its form here) has no mapping)
- app/(app)/trend-graph.tsx:93 `<Screen>`: `Screen` (screen:beside: beside `SEO`: `screen()` wraps the whole component, so a view beside the Screen would draw inside it (one that draws nothing, a head element, moves into the Screen by hand))
- app/(app)/trend-graph.tsx:200 `<View>`: `border-border` (border: a border colour with no width class (no border is drawn))
- app/(app)/trend-graph.tsx:213 `<View>`: `border-border` (border: a border colour with no width class (no border is drawn))
- app/(app)/trend-graph.tsx:266 `<View>`: `border-border` (border: a border colour with no width class (no border is drawn))
- app/(app)/trend-graph.tsx:308 `<Text>`: `style` (style: a style chosen at runtime whose branches write more than utilities)
- app/(app)/trend-graph.tsx:339 `<ScrollView>`: `horizontal` (ScrollView:horizontal: ScrollView's `horizontal` (or its form here) has no mapping)
- app/(app)/trend-graph.tsx:354 `<Text>`: `style` (style: a style chosen at runtime whose branches write more than utilities)
- app/(app)/watch/index.tsx:130 `<View>`: `paddingHorizontal` (style: a style `paddingHorizontal` whose value no Tailwind utility writes exactly)
- app/(app)/watch/index.tsx:136 `<View>`: `paddingHorizontal` (style: a style `paddingHorizontal` whose value no Tailwind utility writes exactly)
- app/(app)/watch/index.tsx:147 `<ScrollView>`: `horizontal` (ScrollView:horizontal: ScrollView's `horizontal` (or its form here) has no mapping); `accessibilityLabel` (ScrollView:accessibilityLabel: ScrollView's `accessibilityLabel` (or its form here) has no mapping); `className` (ScrollView:className: ScrollView's `className` (or its form here) has no mapping); `contentContainerStyle` (ScrollView:contentContainerStyle: ScrollView's `contentContainerStyle` (or its form here) has no mapping)
- app/(app)/watch/index.tsx:155 `<View>`: `w-[138px]` (token: .frame({ width: … })); `sm:w-[164px]` (unknown: not in the className table)
- app/(app)/watch/index.tsx:167 `<View>`: `w-[138px]` (token: .frame({ width: … })); `sm:w-[164px]` (unknown: not in the className table)
- app/(app)/watch/index.tsx:184 `<View>`: `paddingHorizontal` (style: a style `paddingHorizontal` whose value no Tailwind utility writes exactly)
- app/(auth)/index.tsx:52 `<View>`: `hidden` (annotated: .hidden() (or a conditional child, `show && view`)); `md:flex` (structure: a stack (HStack or VStack)); `md:flex-row` (structure: HStack(…))
- app/(auth)/index.tsx:70 `<View>`: `md:hidden` (annotated: .hidden() (or a conditional child, `show && view`))
- assets/illustrations/ThemedIllustration.tsx:100 `<View>`: `aria-hidden` (prop:aria-hidden: a boolean prop the codemod does not map)
- components/AccountBadge.tsx:114 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/AccountBadge.tsx:126 `<Pressable>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/AddToStarterPackSheet.tsx:234 `<ScrollView>`: `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping)
- components/AddToStarterPackSheet.tsx:252 `<View>`: `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/AddToStarterPackSheet.tsx:278 `<View>`: `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/AppSplashScreen.tsx:149 `<View>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- components/Camera/CameraCapture.tsx:425 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CameraCapture.tsx:428 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CameraCapture.tsx:488 `<View>`: `top-13` (unknown: not in the className table)
- components/Camera/CameraCapture.tsx:520 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CameraCapture.tsx:525 `<View>`: `top-15` (unknown: not in the className table); `bg-black/45` (unknown: not in the className table)
- components/Camera/CameraCapture.tsx:527 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CameraCapture.tsx:538 `<View>`: `bottom-37` (unknown: not in the className table)
- components/Camera/CameraCapture.tsx:546 `<Pressable>`: `bg-black/55` (unknown: not in the className table); `min-w-8.5` (unknown: not in the className table); `min-w-8.5` (unknown: not in the className table)
- components/Camera/CameraCapture.tsx:556 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CameraCapture.tsx:564 `<View>`: `bottom-18.5` (unknown: not in the className table)
- components/Camera/CameraCapture.tsx:572 `<Pressable>`: `delayLongPress` (prop:delayLongPress: a long press delay that is no duration token, or set at runtime)
- components/Camera/CameraCapture.tsx:598 `<View>`: `borderRadius` (style: a style `borderRadius` whose value no Tailwind utility writes exactly)
- components/Camera/CameraCapture.tsx:599 `<View>`: `borderRadius` (style: a style `borderRadius` whose value no Tailwind utility writes exactly)
- components/Camera/CameraCapture.tsx:643 `<View>`: `bottom-7.5` (unknown: not in the className table)
- components/Camera/CameraCapture.tsx:657 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CameraCapture.tsx:696 `<Pressable>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Camera/CameraCapture.tsx:707 `<View>`: `top-0.25` (unknown: not in the className table); `right-0.25` (unknown: not in the className table)
- components/Camera/CameraCapture.tsx:708 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CaptureReview.tsx:101 `<Image>`: `Image` (react-native-image: React Native’s Image: the language’s Image is Bloom’s BloomImage (expo-image on a device))
- components/Camera/CaptureReview.tsx:104 `<Pressable>`: `left-5` (unknown: not in the className table)
- components/Camera/CaptureReview.tsx:110 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CaptureReview.tsx:113 `<View>`: `left-5` (unknown: not in the className table)
- components/Camera/CaptureReview.tsx:118 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CaptureReview.tsx:125 `<Text>`: `style` (style: a style the codemod cannot read)
- components/Camera/CaptureReview.tsx:135 `<Text>`: `style` (style: a style the codemod cannot read)
- components/ChannelScreen.tsx:467 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:3259 `<View>`: `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeScreen.tsx:3293 `<Text>`: `pointerEvents` (style: an inline style `pointerEvents: 'none'`: react-native-web writes it as CSS that what is inside inherits, not as its prop's rule)
- components/Compose/ComposeScreen.tsx:3321 `<Button>`: `icon` (button:icon: Button's `icon` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:3463 `<View>`: `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeScreen.tsx:3502 `<ScrollView>`: `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:3524 `<View>`: `style` (style: a style the codemod cannot read); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeScreen.tsx:3537 `<View>`: `style` (style: a style the codemod cannot read)
- components/Compose/ComposeScreen.tsx:3614 `<ScrollView>`: `horizontal` (ScrollView:horizontal: ScrollView's `horizontal` (or its form here) has no mapping); `contentContainerStyle` (ScrollView:contentContainerStyle: ScrollView's `contentContainerStyle` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:3775 `<Pressable>`: `borderWidth` (style: a style `borderWidth` whose value no Tailwind utility writes exactly)
- components/Compose/ComposeScreen.tsx:3993 `<View>`: `marginLeft` (style: a style `marginLeft` whose value no Tailwind utility writes exactly)
- components/Compose/ComposeScreen.tsx:4006 `<View>`: `marginLeft` (style: a style `marginLeft` whose value no Tailwind utility writes exactly)
- components/Compose/ComposeScreen.tsx:4284 `<View>`: `style` (style: a style the codemod cannot read)
- components/Compose/ComposeScreen.tsx:4287 `<TouchableOpacity>`: `Pressable` (pressable-without-press: a Pressable with no onPress or onLongPress stays a focusable pressable)
- components/Compose/ComposeScreen.tsx:4322 `<View>`: `style` (style: a style the codemod cannot read); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeScreen.tsx:4337 `<Chip>`: `children` (Chip:children: Chip's `children` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:4405 `<Chip>`: `leadingIcon` (Chip:leadingIcon: Chip's `leadingIcon` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:4444 `<Chip>`: `leadingIcon` (Chip:leadingIcon: Chip's `leadingIcon` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:4460 `<Chip>`: `leadingIcon` (Chip:leadingIcon: Chip's `leadingIcon` (or its form here) has no mapping)
- components/Compose/ComposeScreen.tsx:4477 `<Text>`: `accessibilityRole` (role: a role the language does not take, or set at runtime)
- components/Compose/ComposeThreadItem.tsx:340 `<View>`: `style` (style: a style that is no object literal); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeThreadItem.tsx:349 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:350 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:353 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:384 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:422 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:428 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:429 `<ScrollView>`: `horizontal` (ScrollView:horizontal: ScrollView's `horizontal` (or its form here) has no mapping); `contentContainerStyle` (ScrollView:contentContainerStyle: ScrollView's `contentContainerStyle` (or its form here) has no mapping)
- components/Compose/ComposeThreadItem.tsx:438 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeThreadItem.tsx:460 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:461 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:470 `<RiArrowLeftLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Compose/ComposeThreadItem.tsx:480 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:489 `<RiArrowRightSLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Compose/ComposeThreadItem.tsx:501 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:514 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:515 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeThreadItem.tsx:536 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:548 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:549 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeThreadItem.tsx:569 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:580 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:582 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:597 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:598 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Compose/ComposeThreadItem.tsx:609 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:621 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:622 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:646 `<TouchableOpacity>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Compose/ComposeThreadItem.tsx:689 `<View>`: `style` (style: a style that is no object literal)
- components/Compose/EventEditor.tsx:199 `<TextField>`: `aria-invalid` (TextField:aria-invalid: TextField's `aria-invalid` (or its form here) has no mapping)
- components/Compose/EventEditor.tsx:200 `<TextFieldInput>`: `TextField` (TextField:inside-TextField: inside a TextField, whose context the Bloom component reads and the language's node does not); `aria-invalid` (TextField:aria-invalid: TextField's `aria-invalid` (or its form here) has no mapping)
- components/Compose/GifPickerSheet.tsx:118 `<TouchableOpacity>`: `borderColor` (style: a style `borderColor` whose value no Tailwind utility writes exactly)
- components/Compose/GifPickerSheet.tsx:142 `<View>`: `inset-0` (structure: Fill(…), or .overlay(view) on the parent)
- components/Compose/JobPickerSheet.tsx:125 `<Badge>`: `color` (Badge:color: Badge's `color` (or its form here) has no mapping)
- components/Compose/UnpublishedSheet.tsx:44 `<TouchableOpacity>`: `borderBottomColor` (style: a style `borderBottomColor` whose value no Tailwind utility writes exactly)
- components/Compose/UnpublishedSheet.tsx:52 `<Text>`: `color` (style: a style `color` whose value no Tailwind utility writes exactly)
- components/Compose/UnpublishedSheet.tsx:59 `<View>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- components/Compose/UnpublishedSheet.tsx:63 `<Text>`: `color` (style: a style `color` whose value no Tailwind utility writes exactly)
- components/Compose/UnpublishedSheet.tsx:200 `<View>`: `max-h-[600px]` (token: .frame({ maxHeight: … }))
- components/Compose/UnpublishedSheet.tsx:217 `<View>`: `max-h-[600px]` (token: .frame({ maxHeight: … }))
- components/Compose/UnpublishedSheet.tsx:234 `<View>`: `max-h-[600px]` (token: .frame({ maxHeight: … }))
- components/Compose/UnpublishedSheet.tsx:250 `<View>`: `max-h-[600px]` (token: .frame({ maxHeight: … }))
- components/Compose/UnpublishedSheet.tsx:267 `<View>`: `accessibilityElementsHidden` (prop:accessibilityElementsHidden: the prop `accessibilityElementsHidden` has no mapping); `importantForAccessibility` (prop:importantForAccessibility: the prop `importantForAccessibility` has no mapping)
- components/ComposeToolbar.tsx:165 `<ScrollView>`: `horizontal` (ScrollView:horizontal: ScrollView's `horizontal` (or its form here) has no mapping); `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping); `contentContainerStyle` (ScrollView:contentContainerStyle: ScrollView's `contentContainerStyle` (or its form here) has no mapping)
- components/ComposeToolbar.tsx:178 `<MediaAttachmentIcon>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:188 `<GifAttachmentIcon>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:198 `<RiEmotionHappyLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:209 `<RiBarChartHorizontalLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:221 `<RiLinksLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:232 `<RiFileList2Line>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:243 `<RiCalendarEventLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:254 `<RiBroadcastLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:264 `<RiShoppingBag3Line>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:274 `<RiMic2Line>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:285 `<RiBriefcase4Line>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:322 `<RiNodeTree>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:338 `<RiMapPinLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ComposeToolbar.tsx:382 `<Button>`: `iconSize` (button:iconSize: Button's `iconSize` (or its form here) has no mapping)
- components/Fediverse/FediverseInfoDialog.tsx:157 `<Dialog>`: `onClose` (Dialog:onClose: Dialog's `onClose` (or its form here) has no mapping)
- components/Feed/Feed.native.tsx:210 `<View>`: `{...spread}` (spread: spread props: the codemod cannot see what they set); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Feed/Feed.native.tsx:215 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Feed/Feed.native.tsx:221 `<ScrollView>`: `{...spread}` (spread: spread props: the codemod cannot see what they set); `ref` (ScrollView:ref: ScrollView's `ref` (or its form here) has no mapping); `scrollEnabled` (ScrollView:scrollEnabled: ScrollView's `scrollEnabled` (or its form here) has no mapping); `nestedScrollEnabled` (ScrollView:nestedScrollEnabled: ScrollView's `nestedScrollEnabled` (or its form here) has no mapping); `overScrollMode` (ScrollView:overScrollMode: ScrollView's `overScrollMode` (or its form here) has no mapping)
- components/Feed/Feed.native.tsx:609 `<View>`: `grow-0` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/Feed/Feed.native.tsx:624 `<View>`: `style` (style: a style that is no object literal)
- components/Feed/Feed.web.tsx:69 `<View>`: `style` (style: a style the codemod cannot read)
- components/Feed/Feed.web.tsx:77 `<View>`: `style` (style: a style the codemod cannot read)
- components/Feed/Feed.web.tsx:234 `<VirtualList>`: `ref` (VirtualList:ref: VirtualList's `ref` (or its form here) has no mapping); `style` (VirtualList:style: VirtualList's `style` (or its form here) has no mapping); `contentContainerStyle` (VirtualList:contentContainerStyle: VirtualList's `contentContainerStyle` (or its form here) has no mapping); `ListEmptyComponent` (VirtualList:ListEmptyComponent: VirtualList's `ListEmptyComponent` (or its form here) has no mapping); `ListFooterComponent` (VirtualList:ListFooterComponent: VirtualList's `ListFooterComponent` (or its form here) has no mapping)
- components/Feed/PostErrorBoundary.tsx:27 `<View>`: `borderBottomWidth` (style: a style `borderBottomWidth` whose value no Tailwind utility writes exactly); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Feed/PostItem.tsx:889 `<View>`: `h-4.5` (unknown: not in the className table)
- components/Feed/PostItem.tsx:890 `<View>`: `marginLeft` (style: a style `marginLeft` whose value no Tailwind utility writes exactly)
- components/Feed/PostItem.tsx:891 `<RiRepeat2Line>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Feed/PostItem.tsx:947 `<Pressable>`: `h-4.5` (unknown: not in the className table)
- components/Feed/PostItem.tsx:959 `<View>`: `marginLeft` (style: a style `marginLeft` whose value no Tailwind utility writes exactly)
- components/Feed/PostItem.tsx:961 `<RiRepeat2Line>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Feed/PostItem.tsx:963 `<RiHeartFill>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Feed/PostItem.tsx:977 `<View>`: `h-4.5` (unknown: not in the className table)
- components/Feed/PostItem.tsx:982 `<View>`: `marginLeft` (style: a style `marginLeft` whose value no Tailwind utility writes exactly)
- components/Feed/PostItem.tsx:983 `<RiPushpinLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Feed/PostItem.tsx:1016 `<View>`: `h-4.5` (unknown: not in the className table)
- components/Feed/PostItem.tsx:1017 `<View>`: `marginLeft` (style: a style `marginLeft` whose value no Tailwind utility writes exactly)
- components/Feed/PostItem.tsx:1018 `<RiCornerDownRightLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Feed/PostItem.tsx:1060 `<BloomText>`: `accessibilityRole` (role: a role the language does not take, or set at runtime)
- components/Feed/PostItem.tsx:1104 `<Pressable>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `focusable` (prop:focusable: the prop `focusable` has no mapping); `{...spread}` (spread: spread props: the codemod cannot see what they set); `{...spread}` (spread: spread props: the codemod cannot see what they set); `border-border` (border: a border colour with no width class (no border is drawn)); `Pressable` (pressable-without-press: a Pressable with no onPress or onLongPress stays a focusable pressable)
- components/Feed/PostItem.tsx:1181 `<View>`: `width` (style: a style `width` whose value no Tailwind utility writes exactly); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Feed/PostItem.tsx:1196 `<View>`: `gap` (style: a style `gap` whose value no Tailwind utility writes exactly)
- components/Feed/PostItem.tsx:1260 `<View>`: `gap` (style: a style `gap` whose value no Tailwind utility writes exactly)
- components/Feed/feedRows.tsx:480 `<Pressable>`: `paddingLeft` (style: a style `paddingLeft` whose value no Tailwind utility writes exactly); `onHoverIn` (prop:onHoverIn: the prop `onHoverIn` has no mapping); `onHoverOut` (prop:onHoverOut: the prop `onHoverOut` has no mapping); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Feed/feedRows.tsx:586 `<View>`: `style` (style: a style that is no object literal); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Feed/feedRows.tsx:591 `<View>`: `width` (style: a style `width` whose value no Tailwind utility writes exactly)
- components/Feed/feedRows.tsx:618 `<Pressable>`: `paddingLeft` (style: a style `paddingLeft` whose value no Tailwind utility writes exactly)
- components/Feed/feedRows.tsx:620 `<View>`: `width` (style: a style `width` whose value no Tailwind utility writes exactly)
- components/Feed/postMenuActions.tsx:232 `<RiBarChartBoxLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:246 `<RiBookmarkLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:252 `<RiBookmarkFill>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:276 `<RiEditBoxLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:286 `<RiUnpinLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:288 `<RiPushpinLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:324 `<RiNodeTree>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:333 `<RiEyeOffLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:347 `<RiChat3Line>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:356 `<RiCloseCircleLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:403 `<RiDeleteBinLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:414 `<RiFileList2Line>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:428 `<RiLinksLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:580 `<RiThumbDownLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:591 `<RiMicOffLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:601 `<RiMicOffLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:607 `<RiSpamLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:619 `<RiListUnordered>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:645 `<RiEyeOffLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:689 `<RiSpamLine>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Feed/postMenuActions.tsx:740 `<RiLinkM>`: `fill` (icon-fill:theme-handed-in: a theme colour read from a theme handed in (a prop, a parameter), not from `useTheme()` here: the scheme it was read in may not be the one the icon is drawn in)
- components/Jobs/JobApplicationDetailSheet.tsx:125 `<ScrollView>`: `className` (ScrollView:className: ScrollView's `className` (or its form here) has no mapping); `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping)
- components/Jobs/JobApplicationDetailSheet.tsx:134 `<Badge>`: `color` (Badge:color: Badge's `color` (or its form here) has no mapping)
- components/Jobs/JobApplicationDetailSheet.tsx:225 `<Loading>`: `style` (Loading:style: Loading's `style` (or its form here) has no mapping)
- components/Jobs/JobLocationField.tsx:126 `<ScrollView>`: `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping)
- components/Lists/AddToListSheet.tsx:179 `<ScrollView>`: `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping)
- components/Lists/AddToListSheet.tsx:197 `<View>`: `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/Lists/AddToListSheet.tsx:223 `<View>`: `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/OperatedAccounts/OperatedAccountSettingsScreen.tsx:123 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- components/OperatedAccounts/OperatedAccountsScreen.tsx:168 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- components/Post/Attachments/CommerceCard.tsx:31 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/Post/Attachments/ExternalEmbedPlayer.web.tsx:40 `<View>`: `style` (style: a style that is no object literal)
- components/Post/Attachments/PostAttachmentArticle.tsx:25 `<TouchableOpacity>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Post/Attachments/PostAttachmentEvent.tsx:48 `<Card>`: `style` (Card:style: a style that is no object literal)
- components/Post/Attachments/PostAttachmentExternalEmbed.tsx:95 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Post/Attachments/PostAttachmentExternalEmbed.tsx:111 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Post/Attachments/PostAttachmentMedia.tsx:255 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (style: a style that is no object literal)
- components/Post/Attachments/PostAttachmentMedia.tsx:320 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (style: a style that is no object literal)
- components/Post/Attachments/PostAttachmentMedia.tsx:447 `<View>`: `style` (style: a style that is no object literal)
- components/Post/Attachments/PostAttachmentMedia.tsx:479 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `width` (style: a style `width` whose value no Tailwind utility writes exactly)
- components/Post/Attachments/PostAttachmentMedia.tsx:499 `<Pressable>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (style: a style that is no object literal)
- components/Post/Attachments/PostAttachmentPoll.tsx:30 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Post/Attachments/PostAttachmentPoll.tsx:37 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Post/Attachments/PostAttachmentPoll.tsx:46 `<View>`: `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/Post/Boost/BoostSheet.tsx:455 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- components/Post/JobCard.tsx:105 `<Pressable>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/Post/PollCard.tsx:120 `<Pressable>`: `style` (style: a pressed style chosen with another condition (`pressed || locked`))
- components/Post/PostActions.tsx:135 `<DropdownMenu>`: `row` (DropdownMenu:row: a row that is no item with one text, or a separator)
- components/Post/PostActions.tsx:169 `<EngagementAction>`: `{...spread}` (spread: spread props: the codemod cannot see what they set)
- components/Post/PostActions.tsx:206 `<EngagementAction>`: `hitSlop` (Action:hitSlop: Action's `hitSlop` (or its form here) has no mapping)
- components/Post/PostActions.tsx:215 `<EngagementAction>`: `hitSlop` (Action:hitSlop: Action's `hitSlop` (or its form here) has no mapping)
- components/Post/PostArticleModal.tsx:165 `<View>`: `style` (style: a style that is no object literal)
- components/Post/PostArticleModal.tsx:175 `<Text>`: `style` (style: a style that is no object literal)
- components/Post/PostArticleModal.tsx:182 `<ScrollView>`: `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping)
- components/Post/PostArticleModal.tsx:186 `<ScrollView>`: `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping); `bounces` (ScrollView:bounces: ScrollView's `bounces` (or its form here) has no mapping)
- components/Post/PostArticleModal.tsx:192 `<View>`: `max-w-275` (unknown: not in the className table)
- components/Post/PostArticleModal.tsx:205 `<Text>`: `style` (style: a style that is no object literal)
- components/Post/PostAttachmentsRow.tsx:1169 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Post/PostAttachmentsRow.tsx:1173 `<View>`: `style` (style: a style that is no object literal); `onStartShouldSetResponder` (prop:onStartShouldSetResponder: the prop `onStartShouldSetResponder` has no mapping)
- components/Post/PostAttachmentsRow.tsx:1178 `<ScrollView>`: `ref` (ScrollView:ref: ScrollView's `ref` (or its form here) has no mapping); `horizontal` (ScrollView:horizontal: ScrollView's `horizontal` (or its form here) has no mapping); `nestedScrollEnabled` (ScrollView:nestedScrollEnabled: ScrollView's `nestedScrollEnabled` (or its form here) has no mapping); `directionalLockEnabled` (ScrollView:directionalLockEnabled: ScrollView's `directionalLockEnabled` (or its form here) has no mapping); `onTouchStart` (ScrollView:onTouchStart: ScrollView's `onTouchStart` (or its form here) has no mapping); `onMoveShouldSetResponderCapture` (ScrollView:onMoveShouldSetResponderCapture: ScrollView's `onMoveShouldSetResponderCapture` (or its form here) has no mapping); `onStartShouldSetResponderCapture` (ScrollView:onStartShouldSetResponderCapture: ScrollView's `onStartShouldSetResponderCapture` (or its form here) has no mapping); `onStartShouldSetResponder` (ScrollView:onStartShouldSetResponder: ScrollView's `onStartShouldSetResponder` (or its form here) has no mapping); `contentContainerStyle` (ScrollView:contentContainerStyle: ScrollView's `contentContainerStyle` (or its form here) has no mapping)
- components/Post/PostAttachmentsRow.tsx:1198 `<View>`: `style` (style: a style that is no object literal)
- components/Post/PostCommunityRow.tsx:45 `<View>`: `h-4.5` (unknown: not in the className table)
- components/Post/PostDetailScreen.tsx:605 `<Screen>`: `bottomBar` (screen:bottomBar: screen's `bottomBar` (or its form here) has no mapping)
- components/Post/PostDetailScreen.tsx:626 `<Screen>`: `bottomBar` (screen:bottomBar: screen's `bottomBar` (or its form here) has no mapping)
- components/Post/PostDetailScreen.tsx:638 `<Screen>`: `bottomBar` (screen:bottomBar: screen's `bottomBar` (or its form here) has no mapping)
- components/Post/PostDetailScreen.tsx:664 `<Screen>`: `bottomBar` (screen:bottomBar: screen's `bottomBar` (or its form here) has no mapping)
- components/Post/PostDetailStats.tsx:144 `<View>`: `style` (style: a style that is no object literal); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Post/PostDetailStats.tsx:166 `<View>`: `style` (style: a style that is no object literal); `border-border` (border: a border colour with no width class (no border is drawn))
- components/Post/PostHeader.tsx:398 `<TouchableOpacity>`: `marginTop` (style: a style `marginTop` whose value no Tailwind utility writes exactly)
- components/Post/PostHeader.tsx:434 `<DropdownMenu>`: `children` (DropdownMenu:children: children that are no trigger and content)
- components/Post/PostHeader.tsx:436 `<TouchableOpacity>`: `marginTop` (style: a style `marginTop` whose value no Tailwind utility writes exactly); `Pressable` (pressable-without-press: a Pressable with no onPress or onLongPress stays a focusable pressable)
- components/Post/PostHeader.tsx:463 `<Text>`: `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping)
- components/Post/PostHeader.tsx:540 `<View>`: `className` (dynamic-className: a className whose two branches differ in their layout axis or variants, or add a modifier a variant cannot change)
- components/Post/PostInsightsSheet.tsx:75 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- components/Post/PostLaneChip.tsx:76 `<Text>`: `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping)
- components/Post/PostLaneChip.tsx:95 `<Text>`: `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping)
- components/PresenceIndicator.tsx:39 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/Profile/ConnectionsScreen.tsx:532 `<VirtualList>`: `ListHeaderComponent` (VirtualList:ListHeaderComponent: VirtualList's `ListHeaderComponent` (or its form here) has no mapping)
- components/Profile/ConnectionsScreen.tsx:555 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- components/Profile/ExperienceEditor.tsx:123 `<TextField>`: `autoCapitalize` (TextField:autoCapitalize: TextField's `autoCapitalize` (or its form here) has no mapping)
- components/Profile/ExperienceEditor.tsx:124 `<TextFieldInput>`: `TextField` (TextField:inside-TextField: inside a TextField, whose context the Bloom component reads and the language's node does not); `autoCapitalize` (TextField:autoCapitalize: TextField's `autoCapitalize` (or its form here) has no mapping)
- components/Profile/ExperienceEditor.tsx:140 `<Text>`: `text-error-primary` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/Profile/ExperienceEditor.tsx:156 `<Dialog>`: `onClose` (Dialog:onClose: Dialog's `onClose` (or its form here) has no mapping)
- components/Profile/ExperienceEditor.tsx:163 `<ScrollView>`: `style` (ScrollView:style: ScrollView's `style` (or its form here) has no mapping)
- components/Profile/ExperienceEditor.tsx:226 `<Text>`: `text-error-primary` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/Profile/ExperienceEmployerField.tsx:311 `<Text>`: `text-error-primary` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/Profile/ExperienceEmployerField.tsx:316 `<Text>`: `text-error-primary` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/Profile/ExperienceEmployerField.tsx:355 `<Text>`: `text-error-primary` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/Profile/MediaPickerSheet.tsx:148 `<View>`: `rounded-md` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/Profile/MediaPickerSheet.tsx:207 `<View>`: `rounded-md` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/Profile/MediaPickerSheet.tsx:371 `<Pressable>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- components/Profile/MediaPickerSheet.tsx:379 `<Text>`: `color` (style: a style `color` whose value no Tailwind utility writes exactly)
- components/Profile/MediaPickerSheet.tsx:386 `<Pressable>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- components/Profile/MediaPickerSheet.tsx:394 `<Text>`: `color` (style: a style `color` whose value no Tailwind utility writes exactly)
- components/Profile/MediaPickerSheet.tsx:525 `<View>`: `rounded-md` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/Profile/MediaPickerSheet.tsx:548 `<Pressable>`: `opacity` (style: a style `opacity` whose value no Tailwind utility writes exactly)
- components/Profile/MediaPickerSheet.tsx:557 `<Text>`: `leading-none` (token: .leading(…))
- components/Profile/MediaPickerSheet.tsx:562 `<Pressable>`: `opacity` (style: a style `opacity` whose value no Tailwind utility writes exactly)
- components/Profile/MediaPickerSheet.tsx:571 `<Text>`: `leading-none` (token: .leading(…))
- components/Profile/MediaPickerSheet.tsx:577 `<Pressable>`: `opacity` (style: a style `opacity` whose value no Tailwind utility writes exactly)
- components/Profile/MediaPickerSheet.tsx:611 `<View>`: `rounded-md` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/Profile/MediaPickerSheet.tsx:630 `<Pressable>`: `opacity` (style: a style `opacity` whose value no Tailwind utility writes exactly)
- components/Profile/ProfileCommunities.tsx:44 `<View>`: `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override)); `w-25` (unknown: not in the className table); `h-25` (unknown: not in the className table)
- components/Profile/ProfileCommunities.tsx:45 `<Image>`: `Image` (react-native-image: React Native’s Image: the language’s Image is Bloom’s BloomImage (expo-image on a device))
- components/Profile/ProfileContent.tsx:70 `<View>`: `paddingHorizontal` (style: a style `paddingHorizontal` whose value no Tailwind utility writes exactly)
- components/Profile/ProfileExperience.tsx:31 `<Avatar>`: `size` (Avatar:size: Avatar's `size` (or its form here) has no mapping)
- components/Profile/ProfileExperience.tsx:151 `<View>`: `accessibilityElementsHidden` (prop:accessibilityElementsHidden: a boolean prop the codemod does not map); `importantForAccessibility` (prop:importantForAccessibility: the prop `importantForAccessibility` has no mapping)
- components/Profile/ProfileGridList.tsx:131 `<View>`: `marginRight` (style: a style `marginRight` whose value no Tailwind utility writes exactly)
- components/Profile/ProfileGridList.tsx:158 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/Profile/ProfileGridList.tsx:159 `<VirtualList>`: `contentContainerStyle` (VirtualList:contentContainerStyle: VirtualList's `contentContainerStyle` (or its form here) has no mapping); `ListHeaderComponent` (VirtualList:ListHeaderComponent: VirtualList's `ListHeaderComponent` (or its form here) has no mapping)
- components/Profile/ProfileGridList.tsx:184 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/Profile/ProfileGridList.web.tsx:72 `<VirtualList>`: `ListEmptyComponent` (VirtualList:ListEmptyComponent: VirtualList's `ListEmptyComponent` (or its form here) has no mapping)
- components/Profile/ProfileLinkChips.tsx:40 `<RiArrowRightUpLine>`: `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/Profile/ProfileShell.tsx:164 `<View>`: `grow-0` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/Profile/ProfileShell.tsx:203 `<Screen>`: `colorPreset` (screen:colorPreset: screen's `colorPreset` (or its form here) has no mapping); `seed` (screen:seed: screen's `seed` (or its form here) has no mapping); `header` (screen:header: screen's `header` (or its form here) has no mapping); `style` (screen:style: screen's `style` (or its form here) has no mapping)
- components/Profile/VideosGrid.tsx:73 `<Pressable>`: `Pressable` (pressable-without-press: a Pressable with no onPress or onLongPress stays a focusable pressable)
- components/Profile/hooks/usePersonProfileView.tsx:642 `<Button>`: `leadingIcon` (button:leadingIcon: Button's `leadingIcon` (or its form here) has no mapping)
- components/Profile/hooks/usePersonProfileView.tsx:660 `<Button>`: `renderLeadingIcon` (button:renderLeadingIcon: Button's `renderLeadingIcon` (or its form here) has no mapping)
- components/Profile/hooks/usePersonProfileView.tsx:663 `<RiSendPlaneFill>`: `width` (icon-size: an icon height with no static width, or beside a size); `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/ProfileScreen.tsx:86 `<Tabs>`: `children` (not-a-part: a child that is none of its parts (`TabsTrigger`))
- components/ProfileScreen.tsx:100 `<TabsTrigger>`: `TabsTrigger` (TabItem:part: a part of `Tabs`, converted only with it, which stays JSX here)
- components/ProfileScreen.tsx:103 `<TabsTrigger>`: `TabsTrigger` (TabItem:part: a part of `Tabs`, converted only with it, which stays JSX here)
- components/StarterPackCard.tsx:146 `<Avatar>`: `size` (Avatar:size: Avatar's `size` (or its form here) has no mapping)
- components/StarterPackCard.tsx:166 `<Text>`: `variant` (conflict: a variant and a className font)
- components/StarterPackCard.tsx:206 `<View>`: `gap-1.75` (unknown: not in the className table)
- components/StatsRow/StatsRow.tsx:25 `<Text>`: `lineHeight` (style: a style `lineHeight` whose value no Tailwind utility writes exactly)
- components/StatsRow/StatsRow.tsx:33 `<Pressable>`: `accessibilityRole` (role: a role the language does not take, or set at runtime); `onHoverIn` (prop:onHoverIn: the prop `onHoverIn` has no mapping); `onHoverOut` (prop:onHoverOut: the prop `onHoverOut` has no mapping)
- components/TopicContext/TopicStatReports.tsx:18 `<Button>`: `href` (button:href: Button's `href` (or its form here) has no mapping); `target` (button:target: Button's `target` (or its form here) has no mapping)
- components/TopicContext/TopicStatReports.tsx:45 `<Text>`: `role` (prop:role: the prop `role` has no mapping); `aria-level` (prop:aria-level: the prop `aria-level` has no mapping)
- components/TopicContext/TopicStatScreen.tsx:24 `<Text>`: `role` (prop:role: the prop `role` has no mapping); `aria-level` (prop:aria-level: the prop `aria-level` has no mapping)
- components/TopicContext/TopicStatScreen.tsx:51 `<Text>`: `role` (prop:role: the prop `role` has no mapping); `aria-level` (prop:aria-level: the prop `aria-level` has no mapping)
- components/Trust/TrustInfoDialog.tsx:121 `<Dialog>`: `onClose` (Dialog:onClose: Dialog's `onClose` (or its form here) has no mapping)
- components/Trust/TrustInfoDialog.tsx:173 `<View>`: `aria-hidden` (prop:aria-hidden: a boolean prop the codemod does not map)
- components/UserName.tsx:85 `<Text>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (style: a style that is no object literal); `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping)
- components/UserName.tsx:95 `<View>`: `marginBottom` (style: a style `marginBottom` whose value no Tailwind utility writes exactly)
- components/UserName.tsx:119 `<Text>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping)
- components/UserName.tsx:131 `<Text>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping)
- components/UserName.tsx:149 `<Text>`: `style` (style: a style that is no object literal); `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping); `role` (prop:role: the prop `role` has no mapping)
- components/UserName.tsx:176 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/UserName.tsx:200 `<RiSparklingLine>`: `width` (icon-size: an icon height with no static width, or beside a size)
- components/UserName.tsx:203 `<RiRobot2Line>`: `width` (icon-size: an icon height with no static width, or beside a size)
- components/UserName.tsx:211 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/WhoToFollowTab.tsx:171 `<TouchableOpacity>`: `border-border` (border: a border colour with no width class (no border is drawn))
- components/WhoToFollowTab.tsx:177 `<View>`: `borderRadius` (style: a style `borderRadius` whose value no Tailwind utility writes exactly)
- components/WhoToFollowTab.tsx:229 `<VirtualList>`: `ListHeaderComponent` (VirtualList:ListHeaderComponent: VirtualList's `ListHeaderComponent` (or its form here) has no mapping); `ListFooterComponent` (VirtualList:ListFooterComponent: VirtualList's `ListFooterComponent` (or its form here) has no mapping); `style` (VirtualList:style: VirtualList's `style` (or its form here) has no mapping)
- components/common/LinkifiedText.tsx:78 `<Text>`: `style` (style: a style that is no object literal); `{...spread}` (spread: spread props: the codemod cannot see what they set)
- components/common/LinkifiedText.tsx:134 `<Text>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/common/LinkifiedText.tsx:169 `<Text>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`)); `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/common/LinkifiedText.tsx:201 `<Text>`: `style` (style: a style that is no object literal); `{...spread}` (spread: spread props: the codemod cannot see what they set)
- components/common/LinkifiedText.tsx:210 `<Text>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/common/SensitiveMediaCover.tsx:41 `<Pressable>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/common/SensitiveMediaCover.tsx:75 `<View>`: `accessible` (prop:accessible: a boolean prop the codemod does not map)
- components/common/SensitiveMediaCover.tsx:82 `<RiEyeOffLine>`: `width` (icon-size: an icon height with no static width, or beside a size); `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/common/VideoPlayer.tsx:559 `<View>`: `style` (caller-style: a style the caller hands in: the caller chains modifiers on the view it places, and a part inside takes a `ViewModifier` (`look?: ViewModifier`, `.modifier(look)`))
- components/common/VideoPlayer.tsx:626 `<View>`: `bg-black/55` (unknown: not in the className table)
- components/common/VideoPlayer.tsx:633 `<Pressable>`: `onHoverIn` (prop:onHoverIn: the prop `onHoverIn` has no mapping)
- components/common/VideoPlayer.tsx:673 `<View>`: `inset-0` (structure: Fill(…), or .overlay(view) on the parent)
- components/common/VideoPlayer.tsx:701 `<Pressable>`: `px-1.75` (unknown: not in the className table)
- components/common/VideoPlayer.tsx:710 `<Text>`: `fontVariant` (style: a style `fontVariant` whose value no Tailwind utility writes exactly)
- components/common/VideoPlayer.tsx:769 `<View>`: `bg-black/12` (unknown: not in the className table)
- components/common/VideoPlayer.tsx:782 `<View>`: `gap-4.25` (unknown: not in the className table)
- components/common/VideoPlayer.tsx:809 `<View>`: `className` (dynamic-className: a className whose two branches differ in their layout axis or variants, or add a modifier a variant cannot change)
- components/common/VideoPlayer.tsx:811 `<View>`: `style` (style: a style chosen at runtime whose branches write more than utilities)
- components/common/VideoPlayer.tsx:815 `<Text>`: `fontVariant` (style: a style `fontVariant` whose value no Tailwind utility writes exactly)
- components/common/VideoPlayer.tsx:816 `<Text>`: `fontVariant` (style: a style `fontVariant` whose value no Tailwind utility writes exactly)
- components/common/VideoPlayer.tsx:817 `<Text>`: `fontVariant` (style: a style `fontVariant` whose value no Tailwind utility writes exactly)
- components/common/VideoPosterCell.tsx:140 `<View>`: `style` (style: a style that is no object literal)
- components/common/VideoPosterCell.tsx:145 `<RiFilmLine>`: `width` (icon-size: an icon height with no static width, or beside a size); `fill` (icon-fill: a fill set at runtime, or read from outside the file)
- components/common/VideoPosterCell.tsx:171 `<View>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly); `inset-0` (structure: Fill(…), or .overlay(view) on the parent)
- components/deck/DeckColumn.tsx:241 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- components/deck/lazyDeckPanels.tsx:22 `<Screen>`: `Screen` (screen:returns: a return of its component that is no Screen (`null`, another view, a choice): `screen()` would draw a Screen around it)
- components/feeds/FeedBuilder.tsx:523 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- components/feeds/FeedBuilder.tsx:540 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- components/feeds/FeedBuilder.tsx:978 `<TextFieldInput>`: `Field` (TextField:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- components/feeds/FeedBuilder.tsx:988 `<Textarea>`: `Field` (TextEditor:inside-Field: inside a Field, whose context the Bloom component reads and the language's node does not)
- components/insights/InsightsDashboard.tsx:285 `<Button>`: `leading` (button:leading: Button's `leading` (or its form here) has no mapping)
- components/interests/TopicPicker.tsx:234 `<Button>`: `aria-pressed` (button:aria-pressed: Button's `aria-pressed` (or its form here) has no mapping)
- components/loading/ContentSkeleton.tsx:146 `<View>`: `web:min-h-[var(--bloom-screen-viewport-height)]` (app: not a Bloom or Tailwind utility (an app’s own class))
- components/navigation/useMentionSidebar.tsx:70 `<Button>`: `fullWidth` (button:fullWidth: Button's `fullWidth` (or its form here) has no mapping)
- components/navigation/useMentionSidebar.tsx:79 `<Button>`: `fullWidth` (button:fullWidth: Button's `fullWidth` (or its form here) has no mapping)
- components/navigation/useMentionSidebar.tsx:162 `<Fab>`: `size` (Fab:size: a Fab's `size` (or its form here) has no mapping)
- components/notifications/NotificationItem.tsx:764 `<Text>`: `ellipsizeMode` (prop:ellipsizeMode: the prop `ellipsizeMode` has no mapping)
- components/notifications/NotificationItem.tsx:808 `<View>`: `backgroundColor` (style: a style `backgroundColor` whose value no Tailwind utility writes exactly)
- components/notifications/NotificationItem.tsx:840 `<Pressable>`: `accessibilityElementsHidden` (prop:accessibilityElementsHidden: a boolean prop the codemod does not map); `importantForAccessibility` (prop:importantForAccessibility: the prop `importantForAccessibility` has no mapping)
- components/notifications/NotificationItem.tsx:859 `<Pressable>`: `accessibilityElementsHidden` (prop:accessibilityElementsHidden: a boolean prop the codemod does not map); `importantForAccessibility` (prop:importantForAccessibility: the prop `importantForAccessibility` has no mapping)
- components/notifications/NotificationItem.tsx:1001 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (style: a style that is no object literal)
- components/notifications/NotificationItem.tsx:1014 `<Pressable>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (style: a style that is no object literal)
- components/providers/TermsNotice.tsx:13 `<View>`: `max-w-[620px]` (unknown: not in the className table)
- components/settings/pages/privacy/blocked.tsx:324 `<Button>`: `child` (button-child: a Button child that draws elements, not text)
- components/settings/pages/privacy/restricted.tsx:392 `<Button>`: `child` (button-child: a Button child that draws elements, not text)
- components/suggestions/SuggestedUsers.tsx:117 `<Text>`: `style` (style: a style the codemod cannot read)
- components/trending/TrendItemRow.tsx:168 `<TouchableOpacity>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `style` (style: a style chosen at runtime whose branches write more than utilities)
- components/trending/TrendItemRow.tsx:181 `<Text>`: `fontVariant` (style: a style `fontVariant` whose value no Tailwind utility writes exactly)
- components/trending/TrendItemRow.tsx:194 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/trending/TrendItemRow.tsx:203 `<Text>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/trending/TrendItemRow.tsx:295 `<View>`: `style` (style: a style chosen at runtime whose branches write more than utilities); `border-border` (border: a border colour with no width class (no border is drawn))
- components/ui/AccountAvatar.tsx:6 `<Avatar>`: `{...spread}` (spread: spread props: the codemod cannot see what they set); `motion` (Avatar:motion: Avatar's `motion` (or its form here) has no mapping)
- components/ui/AccountAvatar.tsx:16 `<Avatar>`: `{...spread}` (spread: spread props: the codemod cannot see what they set)
- components/ui/AccountAvatarGroup.tsx:34 `<AvatarGroup>`: `{...spread}` (spread: spread props: the codemod cannot see what they set); `items` (AvatarGroup:items: AvatarGroup's `items` (or its form here) has no mapping); `motion` (AvatarGroup:motion: AvatarGroup's `motion` (or its form here) has no mapping)
- components/ui/AccountAvatarGroup.tsx:41 `<AvatarGroup>`: `{...spread}` (spread: spread props: the codemod cannot see what they set)
- components/videos/VideoPreviewCard.tsx:48 `<Pressable>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition); `Pressable` (pressable-without-press: a Pressable with no onPress or onLongPress stays a focusable pressable)
- components/videos/VideoPreviewCard.tsx:53 `<View>`: `className` (dynamic-className: a className built at runtime other than one of two static strings by a plain condition)
- components/videos/VideoPreviewCard.tsx:57 `<RiVideoLine>`: `color` (prop:color: an icon `color` with no `fill="currentColor"` to paint it)
- components/videos/VideoPreviewCard.tsx:64 `<Text>`: `bottom-1.5` (unknown: not in the className table); `bg-black/80` (unknown: not in the className table)
- components/videos/VideoPreviewCard.tsx:107 `<View>`: `px-[3px]` (unknown: not in the className table)
- components/videos/VideoSuggestions.tsx:28 `<ScrollView>`: `className` (ScrollView:className: ScrollView's `className` (or its form here) has no mapping)
- components/videos/VideoSuggestions.tsx:82 `<Pressable>`: `p-[3px]` (unknown: not in the className table); `Pressable` (pressable-without-press: a Pressable with no onPress or onLongPress stays a focusable pressable)
- components/videos/VideoSuggestions.tsx:91 `<View>`: `aspect-video` (structure: AspectRatio(16 / 9, …)); `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override)); `aspect-video` (structure: AspectRatio(16 / 9, …)); `w-[124px]` (unknown: not in the className table); `rounded-lg` (app-theme: the app’s stylesheet draws this utility differently from Bloom’s (an app theme override))
- components/videos/VideoSuggestions.tsx:97 `<RiVideoLine>`: `color` (prop:color: an icon `color` with no `fill="currentColor"` to paint it)
- components/videos/VideoSuggestions.tsx:100 `<Text>`: `bg-black/80` (unknown: not in the className table)
- components/videos/WatchPlayerSurface.tsx:40 `<View>`: `aspect-video` (structure: AspectRatio(16 / 9, …))
- components/videos/WatchPlayerSurface.web.tsx:291 `<Screen>`: `style` (screen:style: screen's `style` (or its form here) has no mapping)
- lib/liveConfig.tsx:36 `<Avatar>`: `{...spread}` (spread: spread props: the codemod cannot see what they set); `shape` (Avatar:shape: Avatar's `shape` (or its form here) has no mapping)
