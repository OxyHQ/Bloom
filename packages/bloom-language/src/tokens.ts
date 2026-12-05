import { Platform, StyleSheet } from 'react-native';
import type { CardRadius as BloomCardRadius } from '@oxy.so/bloom/card';
import type { MotionSpec } from '@oxy.so/bloom/motion';

import {
  ALIGNMENT,
  AVATAR_SIZE,
  BORDER_WIDTH,
  COLORS,
  CORNER,
  DURATION,
  ENVIRONMENT_DEFAULTS,
  type ENUMS,
  RUNTIME_ENUMS,
  FONT_SIZE,
  GLASS_OPACITY,
  HIT_SLOP,
  ICON_SIZE,
  LENGTH,
  LEADING,
  LEADING_PX,
  type NODE_DENSITIES,
  OPACITY,
  SCALE,
  SHADOW,
  SHRINK,
  FLEX,
  SPACE,
  TEXT_SHADOW,
  TRACKING,
  TRACKING_PX,
  type TYPE_FAMILIES,
  TYPE_RAMP,
  WEIGHT,
  Z_INDEX,
} from './generated/spec.generated';
import { SEE } from './docs';

/**
 * The token vocabulary of the language. Every modifier value is one of these
 * names. The tables are generated from `spec/language.json`, the one spec the
 * compiler's tables come from too, and `spec.test.ts` holds every rung equal
 * to Bloom's own.
 */

export type SpaceName = keyof typeof SPACE;
/** A space rung pulled outward. On padding it is SwiftUI's negative padding: the frame grows past its box. */
export type NegativeSpaceName = `-${SpaceName}`;
/** A corner rung, or `concentric`: the radius of the shape it sits in, less the inset between them (Bloom `ConcentricView`). */
export type CornerName = keyof typeof CORNER | (typeof ENUMS.cornerExtra)[number];
/** A corner's curve, as Bloom's shapes draw it: `smooth` is the platform's continuous corner. */
export type CornerCurve = (typeof ENUMS.cornerCurve)[number];
/** A control's size: Bloom's control rungs. */
export type ControlSize = (typeof ENUMS.controlSize)[number];
/** The edge of a scroll a `safeAreaInset` or `safeAreaBar` is pinned at. */
export type InsetEdge = (typeof ENUMS.insetEdge)[number];
/** A Button's style: Bloom's appearances, and the glass styles (`glass`, `glassProminent`). */
export type ButtonStyle = (typeof ENUMS.buttonStyle)[number];
/** Bloom `Divider`'s treatments: one hairline, two framing hairlines, a soft strip. */
export type DividerStyle = (typeof ENUMS.dividerStyle)[number];
/** How a grid places its cells once it has more than one column (Bloom `ResponsiveGrid`'s `flow`). */
export type GridFlow = (typeof ENUMS.gridFlow)[number];
/** Bloom's `fontSize` rungs: a size alone, the platform's own line height. */
export type FontSizeName = keyof typeof FONT_SIZE;
export type TypeFamily = (typeof TYPE_FAMILIES)[number];
/**
 * A font is either a step of Bloom's type ramp (`body`, `headline`,
 * `caption-1`…: size, line height and tracking together, exactly as Bloom
 * `Text variant` sets them) or a bare size rung (`sm`, `md`…).
 */
export type FontName = TypeFamily | FontSizeName | FontFamilyName;
/**
 * A family beside the size: `mono` is Bloom's monospaced face. It keeps the
 * size and weight the text has, as a size keeps the family.
 */
export type FontFamilyName = (typeof ENUMS.fontFamily)[number];
/** Letter spacing in em of the font size: Tailwind's `tracking-*`. */
export type TrackingName = keyof typeof TRACKING | keyof typeof TRACKING_PX;
export type WeightName = keyof typeof WEIGHT;
/** A line height: a named ratio of the size (Bloom's), or an exact one in px carried over from apps (`'28px'`). */
export type LeadingName = keyof typeof LEADING | keyof typeof LEADING_PX;
/** An icon side: Bloom's rungs, or an exact side in points carried over from apps (`'18'`). */
export type IconSizeName = keyof typeof ICON_SIZE;
/** An `IconCircle`'s glyph: one of Bloom's named icon rungs, as its `size` takes them. */
export type IconCircleSize = (typeof ENUMS.iconCircleSize)[number];
export type AvatarSizeName = keyof typeof AVATAR_SIZE;
/**
 * Colour roles, by their class-name spelling (`text-muted-foreground` is
 * `muted`). Never a hex: native paints a role from the theme, the web from
 * the role's CSS variable, so the colour engine owns every value.
 */
export type ColorName = keyof typeof COLORS;
export type OpacityName = keyof typeof OPACITY;
/**
 * What a colour modifier takes: a role, or a role at an opacity token
 * (`'muted/70'` is `muted` at 70%): Tailwind's `/70`, from the spec's closed
 * set, never an arbitrary number.
 */
export type ColorToken = ColorName | `${ColorName}/${OpacityName}`;
/** What a view's background, foreground, border and ring paint with: a role (at an opacity), or an app's own colour. */
export type InkToken = ColorToken | AppToken<'color'>;
export type BorderWidthName = keyof typeof BORDER_WIDTH;
export type HitSlopName = keyof typeof HIT_SLOP;
export type ShrinkPriority = keyof typeof SHRINK;
/** Tailwind's flex utilities by name: `1` is `flex-1` (grow 1, shrink 1, basis 0%), `grow` is `grow`. */
export type FlexName = keyof typeof FLEX;
export type Alignment = keyof typeof ALIGNMENT;
/** A frame's length relative to its parent: `full`, or a fraction (`1/2`, `1/3`…). */
export type LengthName = keyof typeof LENGTH;
/**
 * Bloom's stacking levels (`Z_INDEX`): `base`, `raised`, `floating`, `dropdown`;
 * or Tailwind's own `'20'`, `'30'`, `'50'`, each its value.
 */
/** A stacking level: Bloom's, or `auto` (Tailwind's `z-auto`, as NativeWind writes it: the web's `z-index: auto`, nothing on native). */
export type ZIndexName = keyof typeof Z_INDEX | (typeof ENUMS.zIndexExtra)[number];
/**
 * Bloom's elevation roles: `s` (cards, chips), `m` (menus, dialogs), `floating`
 * (a translucent pane); or one of Tailwind's own shadows, named by its exact
 * box-shadow (`'0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)'` is `shadow-sm`).
 */
export type ShadowName = keyof typeof SHADOW;
/** A text's shadow, named by its exact CSS `text-shadow`. */
export type TextShadowName = keyof typeof TEXT_SHADOW;
/**
 * How much a view is scaled: Bloom's `dip` 0.7, `pressed` 0.98, `full` 1,
 * `swell` 1.2; or an exact factor from apps, in percent (`'105'` is 1.05).
 */
export type ScaleName = keyof typeof SCALE;
/** The corners a `corner()` rounds: all, a side's two, or one (`top-leading`…); leading and trailing follow the reading direction. */
export type CornerSide = (typeof ENUMS.cornerSide)[number];
/** Where a web line may break inside a word: `all` anywhere (`word-break: break-all`), `words` only a word too long for its line (`overflow-wrap: break-word`). */
export type WordBreak = (typeof ENUMS.wordBreak)[number];
/** The scroll container's edge a sticky view is held at. */
export type StickyEdge = (typeof ENUMS.stickyEdge)[number];
/** How a region keeps above the keyboard: React Native's `KeyboardAvoidingView` `behavior` (a bottom padding, its height, or its content moved up). */
export type KeyboardBehavior = (typeof ENUMS.keyboardBehavior)[number];
/** Whether an avatar's character moves: Bloom's `AvatarMotion`. */
export type AvatarMotion = (typeof ENUMS.avatarMotion)[number];
/**
 * Whose safe area `.safeAreaPadding()` pads by: the device's insets, or the
 * content's, what is left of them inside the frame around the view (Bloom's
 * `useContentSafeAreaInsets()`: a screen's top toolbar or bar consumed the rest).
 */
export type SafeArea = (typeof ENUMS.safeArea)[number];
/** The pointer's shape over a view, on the web (CSS's `cursor`). */
export type Cursor = (typeof ENUMS.cursor)[number];
/** iOS's kind of a text input's content (React Native's `textContentType`), which its autofill offers. */
export type TextContentType = (typeof ENUMS.textContentType)[number];
/** The marker a web list draws before each of its rows: `disc` (Tailwind's `list-disc`) or `decimal`. */
export type ListMarker = (typeof ENUMS.listMarker)[number];
/** How a stack spreads its children along its axis. */
export type Justify = (typeof ENUMS.justify)[number];
export type Axis = (typeof ENUMS.axis)[number];
/**
 * When a variant (`when()`) holds: a breakpoint tier and up (`sm`…`2xl`), the
 * dark scheme, a state of the view (`hovered`, `focused`, `pressed`,
 * `disabled`) or a platform (`web`, `native`, `ios`, `android`).
 */
export type Condition = (typeof ENUMS.condition)[number];
/** Where an overlay or a view background sits in its view: SwiftUI's `Alignment`. */
export type OverlayAlignment = (typeof ENUMS.overlayAlignment)[number];
/** How much of a glass tint shows: a named transparency, never a number. */
export type GlassOpacityName = keyof typeof GLASS_OPACITY;
/** Bloom's motion durations (`animation.duration`): an image's cross-fade, by name. */
export type DurationName = keyof typeof DURATION;
export type Edge = (typeof ENUMS.edge)[number];
/** Which menu a `Menu` is: the platform's, or Bloom's dropdown on every platform. */
export type MenuStyle = (typeof ENUMS.menuStyle)[number];
/** What pressing a `Tabs` strip's open tab does (Bloom's `pressOpenTab`). */
export type PressOpenTab = (typeof ENUMS.pressOpenTab)[number];
/** A physical side or set of sides (left and right, never leading or trailing): what `.safeAreaPadding()` pads and `.hitSlop()` reaches, both the device's. */
export type PhysicalEdge = (typeof ENUMS.physicalEdge)[number];
export type BorderEdge = (typeof ENUMS.borderEdge)[number];
/** A border's line: `solid`, `dashed` or `dotted` (React Native's `borderStyle`). */
export type BorderStyleName = (typeof ENUMS.borderStyle)[number];
/** How assistive technology announces a change inside a view (React Native's `accessibilityLiveRegion`). */
export type LiveRegion = (typeof ENUMS.liveRegion)[number];
export type Role = (typeof ENUMS.role)[number];
export type ButtonShape = (typeof ENUMS.buttonShape)[number];
/** A FAB's silhouette (Bloom `Fab`'s `shape`): a circle, a rounded square or a squircle. */
export type FabShape = (typeof ENUMS.fabShape)[number];
/** A plain link button's ink (Bloom `Button`'s `linkTone`). */
export type ButtonLinkTone = (typeof ENUMS.linkTone)[number];
/** A node kind that takes `.density()`. */
export type DensityNode = keyof typeof NODE_DENSITIES;
/**
 * A node's own densities (`.density()`): its Bloom component's names for them,
 * as the spec lists them per node (a button's `default`/`compact`, a row's
 * `comfortable`/`compact`, a listing grid's `results`/`compact`).
 */
export type Density<K extends DensityNode> = (typeof NODE_DENSITIES)[K][number];
/** Any node's density: what `.density()` holds before its node reads it. */
export type AnyDensity = Density<DensityNode>;
/** How an image fills its box: `BloomImage`'s `contentFit` vocabulary. */
export type ContentFit = (typeof ENUMS.contentFit)[number];
export type TitleDisplay = (typeof ENUMS.titleDisplay)[number];
export type ScrollEdge = (typeof ENUMS.scrollEdge)[number];
/** The edge an `EdgeScrim`'s colour is solid at. */
export type ScrimEdge = (typeof ENUMS.scrimEdge)[number];
export type TopToolbarPresentation = (typeof ENUMS.topToolbarPresentation)[number];
/** A top toolbar's text over media (`onImage`: light), or the page's (`default`). */
export type TopToolbarTone = (typeof ENUMS.topToolbarTone)[number];
/** How a top toolbar's scrim fades: `smooth` holds behind its chrome, `linear` fades across it. */
export type ScrimFalloff = (typeof ENUMS.scrimFalloff)[number];
/** When a top toolbar's title shows: Bloom's `titleReveal`. */
export type TitleReveal = (typeof ENUMS.titleReveal)[number];
export type ScreenKind = (typeof ENUMS.screenKind)[number];
export type ScreenScroll = (typeof ENUMS.screenScroll)[number];
export type ChromePlacement = (typeof ENUMS.chromePlacement)[number];
export type NavigationScope = (typeof ENUMS.navigationScope)[number];
/** One of Bloom's colour presets (`AppColorName`), a screen's own recipe. */
export type ColorPreset = (typeof ENUMS.colorPreset)[number];
/** A colour scope's scheme (Bloom `BloomColorScope`'s `mode`): its own light or dark, whatever the app's. */
export type ColorScopeMode = (typeof ENUMS.colorScopeMode)[number];
export type ActionPlacement = (typeof ENUMS.actionPlacement)[number];
export type ScrollIndicators = (typeof ENUMS.scrollIndicators)[number];
export type KeyboardDismiss = (typeof ENUMS.keyboardDismiss)[number];
/**
 * What takes touches in a view: `true` the view and its content, `false`
 * neither, `'children'` only what is inside it (React Native's `box-none`),
 * `'self'` only the view itself (`box-only`).
 */
export type HitTesting = boolean | (typeof ENUMS.hitTesting)[number];
export type KeyboardTaps = (typeof ENUMS.keyboardTaps)[number];
export type ScrollbarVisibility = (typeof ENUMS.scrollbarVisibility)[number];
/** How a scroll comes to rest: `paging`, one viewport (a page) at a time, as SwiftUI's `.paging`. */
export type ScrollTargetBehavior = (typeof ENUMS.scrollTargetBehavior)[number];
/** The side a scroll area's bar is drawn on, in the reading direction. */
export type ScrollbarSide = (typeof ENUMS.scrollbarSide)[number];
export type ScrollbarSize = (typeof ENUMS.scrollbarSize)[number];
export type ScrollSurfaceStyle = (typeof ENUMS.scrollSurfaceStyle)[number];
export type ResizeHandleStyle = (typeof ENUMS.resizeHandleStyle)[number];
export type ModePresentation = (typeof ENUMS.modePresentation)[number];
export type TeamPlacement = (typeof ENUMS.teamPlacement)[number];
export type DragIndicator = (typeof ENUMS.dragIndicator)[number];
export type SheetMaterial = (typeof ENUMS.sheetMaterial)[number];
export type SheetSizing = (typeof ENUMS.sheetSizing)[number];
/** A sidebar's form: a `panel`, or a `rail` of icons. */
export type SidebarVariant = (typeof ENUMS.sidebarVariant)[number];
/** A sidebar's edge: a `card`, `plain` (flush) or `docked`. */
export type SidebarSurface = (typeof ENUMS.sidebarSurface)[number];
export type SidebarSize = (typeof ENUMS.sidebarSize)[number];
export type BottomToolbarPinning = (typeof ENUMS.bottomToolbarPinning)[number];
export type SettingsView = (typeof ENUMS.settingsView)[number];
export type ShellLayout = (typeof ENUMS.shellLayout)[number];
export type ShellPresentation = (typeof ENUMS.shellPresentation)[number];
export type PanelAppearance = (typeof ENUMS.panelAppearance)[number];
export type ShellBreakpoint = (typeof ENUMS.shellBreakpoint)[number];
export type PanelRole = (typeof ENUMS.panelRole)[number];
/** A panel of the shell, by its id: what `.expandedPanel` names. */
export type PanelId = (typeof ENUMS.panelId)[number];
/** How the sidebar arrives below the navigation's breakpoint: `overlay` or `reveal` (the page slides). */
export type ShellDrawer = (typeof ENUMS.shellDrawer)[number];
/** A width of Bloom's breakpoints (`sm` 640 … `2xl` 1536). */
export type BreakpointToken = (typeof ENUMS.breakpoint)[number];
/** A panel's surface: `solid` paints Bloom's panel, `plain` paints none. */
export type PanelSurface = (typeof ENUMS.panelSurface)[number];
/** A framed panel's edge: `elevated`, `border` or `none`. */
export type PanelChromeStyle = (typeof ENUMS.panelChrome)[number];
/** Bloom's typography components, as a text's style: `h1` is Bloom `H1`, `lead` is `Lead`… */
export type TextStyleName = (typeof ENUMS.textStyle)[number];
/** Where a text that does not fit its lines is cut (React Native's `ellipsizeMode`). */
export type Truncation = (typeof ENUMS.truncation)[number];
/** How a text's lines align: `start` and `end` follow the reading direction. */
export type TextAlignment = (typeof ENUMS.textAlign)[number];
export type TextCase = (typeof ENUMS.textCase)[number];
/** Bloom's silhouettes (`shapes`): `circle`, `squircle` and the named shapes. */
export type ShapeName = (typeof ENUMS.shapeName)[number];
/** The initials disc's tint (Bloom `Avatar`'s `color`). */
export type AvatarColor = (typeof ENUMS.avatarColor)[number];
/** A presence dot's state (Bloom `PresenceDot`). */
export type Presence = (typeof ENUMS.presence)[number];
export type AvatarLayout = (typeof ENUMS.avatarLayout)[number];
export type AvatarOverflow = (typeof ENUMS.avatarOverflow)[number];
/** How loudly a badge paints (Bloom `Badge`'s `variant`); `onMedia` reads over a photograph. */
export type BadgeStyle = (typeof ENUMS.badgeStyle)[number];
/** Bloom's badge rungs: the counters (`xs`…`lg`) and the labels (`label-small`, `label-medium`). */
export type BadgeSize = (typeof ENUMS.badgeSize)[number];
export type BadgePlacement = (typeof ENUMS.badgePlacement)[number];
/** Bloom `Loading`'s presentations: a spinner, the bar at the top, a line beside its text. */
export type LoadingStyle = (typeof ENUMS.loadingStyle)[number];
export type RatingSize = (typeof ENUMS.ratingSize)[number];
export type RatingStyle = (typeof ENUMS.ratingStyle)[number];
export type RatingCountStyle = (typeof ENUMS.ratingCountStyle)[number];
export type RatingInputSize = (typeof ENUMS.ratingInputSize)[number];
export type MeterCap = (typeof ENUMS.meterCap)[number];
export type TableSize = (typeof ENUMS.tableSize)[number];
export type TableAlign = (typeof ENUMS.tableAlign)[number];
export type TableSort = (typeof ENUMS.tableSort)[number];
export type ListSeparator = (typeof ENUMS.listSeparator)[number];
export type ArrowsPlacement = (typeof ENUMS.arrowsPlacement)[number];
export type ArrowsVisibility = (typeof ENUMS.arrowsVisibility)[number];
export type CarouselAlign = (typeof ENUMS.carouselAlign)[number];
export type DotsShape = (typeof ENUMS.dotsShape)[number];
export type DotsStyle = (typeof ENUMS.dotsStyle)[number];
export type MarkdownSize = (typeof ENUMS.markdownSize)[number];
export type CodeLinesSize = (typeof ENUMS.codeLinesSize)[number];
export type StepperSize = (typeof ENUMS.stepperSize)[number];
export type StepperStyle = (typeof ENUMS.stepperStyle)[number];
export type TooltipSide = (typeof ENUMS.tooltipSide)[number];
export type TooltipSize = (typeof ENUMS.tooltipSize)[number];
export type OtpCharacters = (typeof ENUMS.otpCharacters)[number];
/** A table column's width: a space rung, or `fit` to hug its content. */
export type ColumnWidthToken = SpaceToken | (typeof ENUMS.columnWidthExtra)[number];
/** How an agent's character feels: Bloom `AgentAvatar`'s moods. */
export type AgentMood = (typeof ENUMS.agentMood)[number];
export type OfferingBadgeSize = (typeof ENUMS.offeringBadgeSize)[number];
export type OfferingBadgeStyle = (typeof ENUMS.offeringBadgeStyle)[number];
export type ListingCardLayout = (typeof ENUMS.listingCardLayout)[number];
export type MortgageLayout = (typeof ENUMS.mortgageLayout)[number];
export type FollowButtonSize = (typeof ENUMS.followButtonSize)[number];
export type ShelfLayout = (typeof ENUMS.shelfLayout)[number];
/** A call's medium: `voice` or `video`. */
export type CallMode = (typeof ENUMS.callMode)[number];
export type CallControlSize = (typeof ENUMS.callControlSize)[number];
export type GroupCallLayout = (typeof ENUMS.groupCallLayout)[number];
/** How an incoming call is answered: two round `buttons`, or a `slide` track. */
export type IncomingCallAnswer = (typeof ENUMS.incomingCallAnswer)[number];
/** Picked people's chips: one row that `scroll`s sideways, or as many rows as they `wrap` to. */
export type SelectedChipsLayout = (typeof ENUMS.selectedChipsLayout)[number];
/** Where a message sits in its sender's run. */
export type MessagePosition = (typeof ENUMS.messagePosition)[number];
/** How a message's media sits in its bubble. */
export type MessageMediaFit = (typeof ENUMS.messageMediaFit)[number];
export type MapAttributionStyle = (typeof ENUMS.mapAttributionStyle)[number];
export type LocationPuckMode = (typeof ENUMS.locationPuckMode)[number];
export type PlaceCardStyle = (typeof ENUMS.placeCardStyle)[number];
export type DirectionsDensity = (typeof ENUMS.directionsDensity)[number];
export type MailComposeStyle = (typeof ENUMS.mailComposeStyle)[number];
export type NoteToolbarSize = (typeof ENUMS.noteToolbarSize)[number];
export type SearchModeTabsStyle = (typeof ENUMS.searchModeTabsStyle)[number];
export type TripCardOrientation = (typeof ENUMS.tripCardOrientation)[number];
/** How an activity feed groups its entries: under day headings, or none. */
export type ActivityFeedGrouping = (typeof ENUMS.activityFeedGrouping)[number];
/** An order status bar's look: a strip of its own, or its content alone. */
export type OrderStatusBarStyle = (typeof ENUMS.orderStatusBarStyle)[number];
/** Bloom's accent tones (`AccentTone`): what a status tile, a bar or a marker is painted in. */
export type AccentTone = (typeof ENUMS.accentTone)[number];
export type LockupSize = (typeof ENUMS.lockupSize)[number];
/** An action bar's tone: `onImage` keeps it legible over artwork (a video). */
export type EngagementBarTone = (typeof ENUMS.engagementBarTone)[number];
/** Where a top toolbar's title sits: `start` or `center`. */
export type TitleAlign = (typeof ENUMS.titleAlign)[number];
/** A top toolbar's title and status on one line (`inline`) or two (`stacked`). */
export type TitleLayout = (typeof ENUMS.titleLayout)[number];
/** A top toolbar's title as text (`plain`) or in a `capsule`. */
export type TitleAppearance = (typeof ENUMS.titleAppearance)[number];
/** What a pinned bar's dismiss button does: `close` the bar or `unpin`. */
export type DismissIcon = (typeof ENUMS.dismissIcon)[number];
export type ContentAlignment = (typeof ENUMS.contentAlignment)[number];
export type PrimaryActionPlacement = (typeof ENUMS.primaryActionPlacement)[number];
export type RailLabels = (typeof ENUMS.railLabels)[number];
export type RailSelection = (typeof ENUMS.railSelection)[number];
export type ModesPresentation = (typeof ENUMS.modesPresentation)[number];
/** How a light composites over what is beneath it: CSS's blend modes. */
export type Blend = (typeof ENUMS.blend)[number];
/** A Bloom Button's material: its `surface` (default), `flat`, the `shared` island's, or the `lens`. */
export type ButtonMaterial = (typeof ENUMS.buttonMaterial)[number];
/** Where a radar card's legend goes: `bottom` (default), `top` or `overlay`. */
export type RadarLegend = (typeof ENUMS.radarLegend)[number];
/** A checkout sheet's method title: `left` or `center`. */
export type MethodTitleAlign = (typeof ENUMS.methodTitleAlign)[number];
/** A step of Bloom's type ramp (`body-regular`, `title-2-semibold`…). */
export type TypeRampStep = keyof typeof TYPE_RAMP;
/** Bloom's voice parts' sizes (`VoiceSize`). */
export type VoiceSize = (typeof ENUMS.voiceSize)[number];
export type ListingHeaderSize = (typeof ENUMS.listingHeaderSize)[number];
export type ListingPhotoLayout = (typeof ENUMS.listingPhotoLayout)[number];
export type MapMarkerState = (typeof ENUMS.mapMarkerState)[number];
export type MapPriceMarkerSize = (typeof ENUMS.mapPriceMarkerSize)[number];
/** Bloom `OutlineNav`'s forms: every heading, or the compact one that drops the deep levels. */
export type OutlineNavStyle = (typeof ENUMS.outlineNavStyle)[number];
export type RowActionStyle = (typeof ENUMS.rowActionStyle)[number];
export type ThemeToggleStyle = (typeof ENUMS.themeToggleStyle)[number];
export type ChatBackgroundStyle = (typeof ENUMS.chatBackgroundStyle)[number];
export type ChatDateHeaderStyle = (typeof ENUMS.chatDateHeaderStyle)[number];
export type ChatInfoPanelStyle = (typeof ENUMS.chatInfoPanelStyle)[number];
export type ChatStatusTone = (typeof ENUMS.chatStatusTone)[number];
export type MessageTone = (typeof ENUMS.messageTone)[number];
export type FileMessageStyle = (typeof ENUMS.fileMessageStyle)[number];
export type VideoMessageStyle = (typeof ENUMS.videoMessageStyle)[number];
export type AgentThinkingStyle = (typeof ENUMS.agentThinkingStyle)[number];
export type AgentThinkingTone = (typeof ENUMS.agentThinkingTone)[number];
export type PlayButtonSize = (typeof ENUMS.playButtonSize)[number];
export type PlayButtonStyle = (typeof ENUMS.playButtonStyle)[number];
export type PlaybackTimes = (typeof ENUMS.playbackTimes)[number];
export type StatCardsVariant = (typeof ENUMS.statCardsVariant)[number];
export type PriceScale = (typeof ENUMS.priceScale)[number];
export type FeatureFilterStyle = (typeof ENUMS.featureFilterStyle)[number];
export type FilterTriggerSize = (typeof ENUMS.filterTriggerSize)[number];
export type GuestPickerSize = (typeof ENUMS.guestPickerSize)[number];
export type TenancyLayout = (typeof ENUMS.tenancyLayout)[number];
export type RentOutstandingTone = (typeof ENUMS.rentOutstandingTone)[number];
export type AiChatLineTone = (typeof ENUMS.aiChatLineTone)[number];
export type AreaVariant = (typeof ENUMS.areaVariant)[number];
export type ChartShape = (typeof ENUMS.chartShape)[number];
export type RadarVariant = (typeof ENUMS.radarVariant)[number];
export type SparklineTone = (typeof ENUMS.sparklineTone)[number];
export type ComposerButtonTone = (typeof ENUMS.composerButtonTone)[number];
export type AttachmentLayout = (typeof ENUMS.attachmentLayout)[number];
export type ReactionPickerSize = (typeof ENUMS.reactionPickerSize)[number];
// Commerce (controls/address.tsx, payment-method.tsx…)
/** A list read (`list`) or one entry chosen from it (`picker`). */
export type ChoiceListStyle = (typeof ENUMS.choiceListStyle)[number];
/** A price line: `default`, `discount` (money back) or `muted` (read past). */
export type PriceLineTone = (typeof ENUMS.priceLineTone)[number];
/** A payment status: `surface`, a strip or block of its own; or `plain`, only its content. */
export type PaymentStatusStyle = (typeof ENUMS.paymentStatusStyle)[number];

export {
  COLORS,
  DURATION,
  GLASS_OPACITY,
  HIT_SLOP,
  LENGTH,
  OPACITY,
  SCALE,
  SHADOW,
  TEXT_SHADOW,
  SHRINK,
  FLEX,
  ALIGNMENT,
  Z_INDEX,
};

/** A duration token's milliseconds, what Bloom's timing props take; none when the chain names none. */
export function resolveDuration(token: DurationName | undefined): number | undefined {
  return token === undefined ? undefined : DURATION[token];
}

/** `hairline` is the platform's hairline (`StyleSheet.hairlineWidth`), the width a row separator uses. */
export function resolveBorderWidth(width: BorderWidthName): number {
  const value = BORDER_WIDTH[width];
  return value === 'hairline' ? StyleSheet.hairlineWidth : value;
}

// ── App tokens ───────────────────────────────────────────────────

/** The scales an app may extend with named values of its own. */
export type AppTokenScale =
  | 'space'
  | 'iconSize'
  | 'avatarSize'
  | 'leading'
  | 'motion'
  | 'color'
  | 'length'
  | 'corner';

/**
 * An app length (`defineTokens({ length })`): points, or a percentage of the
 * parent (`'48%'`), as a frame's width or height takes it on every platform.
 */
export type AppLengthValue = number | `${number}%`;

const PERCENT = /^\d+(\.\d+)?%$/;

/** Whether `value` is an app length every platform draws (`AppLengthValue`). */
export function isAppLengthValue(value: unknown): value is AppLengthValue {
  return (
    (typeof value === 'number' && Number.isFinite(value)) ||
    (typeof value === 'string' && PERCENT.test(value))
  );
}

/**
 * An app colour as React Native and the browser both paint it, the string
 * itself on every platform: a hex (`#1877f2`, `#1877f2cc`), an `rgb()` or
 * `rgba()` of numbers (`rgba(255,255,255,0.72)`), or a CSS colour name
 * (`white`).
 */
export type AppColorValue =
  | `#${string}`
  | `rgb(${string})`
  | `rgba(${string})`
  | (typeof ENUMS.appColorName)[number];

const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
/** `rgb(r, g, b)` or `rgba(r, g, b, a)` of numbers, as both platforms read it. */
const RGB_COLOR =
  /^rgb\(\s*\d{1,3}\s*(?:,\s*\d{1,3}\s*){2}\)$|^rgba\(\s*\d{1,3}\s*(?:,\s*\d{1,3}\s*){2},\s*(?:0|1|0?\.\d+)\s*\)$/;
const COLOR_NAMES: ReadonlySet<string> = new Set(RUNTIME_ENUMS.appColorName);

/** Whether `value` is an app colour both platforms paint alike (`AppColorValue`). */
export function isAppColorValue(value: string): value is AppColorValue {
  return HEX_COLOR.test(value) || RGB_COLOR.test(value) || COLOR_NAMES.has(value);
}

/**
 * What a token of each scale holds: a number; for `motion` a Bloom `MotionSpec`;
 * for `color` an app colour (`AppColorValue`), the same in both schemes: an
 * app's brand colour, which no Bloom role is.
 */
type AppTokenValue<S extends AppTokenScale> = S extends 'motion'
  ? MotionSpec
  : S extends 'color'
    ? AppColorValue
    : S extends 'length'
      ? AppLengthValue
      : number;

/**
 * A named value an app declares once, for a measurement Bloom's scales do not
 * have. It is still a name at every call site, never a number.
 */
export interface AppToken<S extends AppTokenScale = AppTokenScale> {
  readonly scale: S;
  readonly name: string;
  readonly value: AppTokenValue<S>;
  /** Unique per declared token; what the style caches key on. */
  readonly key: string;
}

/**
 * An app colour (`defineTokens({ color })`): a token that also gives itself at
 * an opacity, as a role does (`'primary/20'`), so a data-driven table keeps one
 * colour per entry: `severity.color[level].opacity('12.5')` is the colour with
 * an alpha of 32 (a hex's `20`), the same in both schemes.
 */
export interface AppColorToken extends AppToken<'color'> {
  /** The colour at `opacity`: a hex with its alpha in 8 bits (`#6b728020`), an `rgba()` of an `rgb()`. */
  opacity(value: OpacityName): AppColorToken;
}

let nextAppToken = 0;

/**
 * A scale's tokens as `defineTokens` returns them: a motion is the spec it
 * declares (a timed one stays timed, so a reveal takes it), anything else an
 * `AppToken`.
 */
type AppTokenTable<T> = {
  readonly [S in keyof T & AppTokenScale]: {
    readonly [N in keyof T[S]]: S extends 'motion'
      ? Readonly<T[S][N]>
      : S extends 'color'
        ? AppColorToken
        : AppToken<S>;
  };
};

/** Each app colour's own at an opacity, made once (`AppColorToken.opacity`). */
const atOpacity = new WeakMap<AppToken, Map<string, AppColorToken>>();

/** An app colour token, its `opacity()` beside its value. */
function appColorToken(name: string, value: AppColorValue, key: string): AppColorToken {
  const token: AppColorToken = Object.freeze({
    scale: 'color' as const,
    name,
    value,
    key,
    opacity(opacity: OpacityName): AppColorToken {
      let made = atOpacity.get(token);
      if (made === undefined) {
        made = new Map();
        atOpacity.set(token, made);
      }
      let derived = made.get(opacity);
      if (derived === undefined) {
        derived = appColorToken(
          `${name}/${opacity}`,
          colorAtOpacity(value, OPACITY[opacity], name),
          `${key}/${opacity}`,
        );
        made.set(opacity, derived);
      }
      return derived;
    },
  });
  return token;
}

/**
 * `color` at `opacity` as both platforms paint it: a hex with its alpha in 8
 * bits (the alpha it had times `opacity`, as `withAlpha` rounds it), an
 * `rgb()` or `rgba()` as an `rgba()`. A colour name has no channels to scale.
 */
function colorAtOpacity(color: AppColorValue, opacity: number, name: string): AppColorValue {
  const hex = HEX_COLOR.exec(color)?.[1];
  if (hex !== undefined) {
    const full = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const alpha = full.length === 8 ? Number.parseInt(full.slice(6), 16) / 255 : 1;
    const byte = Math.round(Math.fround(alpha * opacity) * 255)
      .toString(16)
      .padStart(2, '0');
    return `#${full.slice(0, 6)}${byte}` as AppColorValue;
  }
  const channels = /^rgba?\(([^)]*)\)$/
    .exec(color)?.[1]
    ?.split(',')
    .map((part) => part.trim());
  if (channels !== undefined && channels.length >= 3) {
    const [r, g, b, a = '1'] = channels;
    return `rgba(${r},${g},${b},${Number((Number(a) * opacity).toFixed(4))})` as AppColorValue;
  }
  throw new Error(
    `[Bloom language] color.${name}.opacity(): a colour name has no channels to scale; declare it as a hex or an rgb(). See ${SEE.tokens}`,
  );
}

/**
 * Declares an app's own tokens, for values Bloom's scales lack:
 *
 * ```ts
 * export const postTokens = defineTokens({ space: { gutter: 64 }, iconSize: { context: 13 } });
 * HStack(...).padding('leading', postTokens.space.gutter)
 * ```
 *
 * The table is frozen, so a chain that reads it is as static as one that
 * names a Bloom rung (the compiler hoists both).
 */
export function defineTokens<T extends { [S in AppTokenScale]?: Record<string, AppTokenValue<S>> }>(
  table: T,
): AppTokenTable<T> {
  const out: Record<string, Record<string, AppToken>> = {};
  for (const scale of Object.keys(table) as AppTokenScale[]) {
    const entries = table[scale] ?? {};
    const named: Record<string, AppToken> = {};
    for (const name of Object.keys(entries)) {
      if (scale === 'motion') {
        // A motion token is the Bloom MotionSpec itself, so it plays wherever one does.
        named[name] = Object.freeze({ ...(entries[name] as MotionSpec) }) as unknown as AppToken;
        continue;
      }
      if (scale === 'length' && !isAppLengthValue(entries[name]))
        throw new Error(
          `[Bloom language] defineTokens: length.${name} is no length every platform draws (points, or a percentage of the parent such as '48%'; a CSS variable is the web's only). See ${SEE.tokens}`,
        );
      if (scale === 'color' && !isAppColorValue(String(entries[name])))
        throw new Error(
          `[Bloom language] defineTokens: color.${name} is no colour both platforms paint alike (a hex, an rgb() or rgba() of numbers, or a CSS colour name). See ${SEE.tokens}`,
        );
      nextAppToken += 1;
      named[name] =
        scale === 'color'
          ? appColorToken(name, entries[name] as AppColorValue, `@${nextAppToken}`)
          : Object.freeze({
              scale,
              name,
              value: entries[name] as AppTokenValue<AppTokenScale>,
              key: `@${nextAppToken}`,
            });
    }
    out[scale] = Object.freeze(named);
  }
  return Object.freeze(out) as unknown as AppTokenTable<T>;
}

/** The app colours `colorHex` made, by their hex: one token per colour, so a style keyed by it is cached once. */
const madeColors = new Map<string, AppColorToken>();

/**
 * `Color(hex: "#8b5cf6")` of a `.bloom` file: an app colour, the same in both schemes, as
 * `defineTokens({ color })` declares one. A hex of 3, 4, 6 or 8 digits (CSS's order: the
 * alpha last); anything else is transparent, since a colour read from data must not stop
 * the view from drawing (bloomc rejects a literal that is no hex).
 */
export function colorHex(hex: string): AppColorToken {
  const value = (HEX_COLOR.test(hex) ? hex.toLowerCase() : '#00000000') as AppColorValue;
  let token = madeColors.get(value);
  if (token === undefined) {
    // Colours computed from data are many; the table forgets them all past a bound.
    if (madeColors.size >= 512) madeColors.clear();
    token = appColorToken(value, value, `hex:${value}`);
    madeColors.set(value, token);
  }
  return token;
}

/**
 * `Color(red: 0.55, green: 0.36, blue: 0.96, opacity: 0.5)` of a `.bloom` file (SwiftUI's
 * sRGB initializer): each channel from 0 to 1, clamped, as an app colour (`colorHex`).
 */
export function colorRGB(red: number, green: number, blue: number, opacity = 1): AppColorToken {
  const byte = (channel: number) =>
    Math.round(Math.min(1, Math.max(0, Number.isNaN(channel) ? 0 : channel)) * 255)
      .toString(16)
      .padStart(2, '0');
  const alpha = opacity >= 1 ? '' : byte(opacity);
  return colorHex(`#${byte(red)}${byte(green)}${byte(blue)}${alpha}`);
}

export type SpaceToken = SpaceName | AppToken<'space'>;
/** A frame's length: a space rung or an app's own, or a length relative to the parent. */
export type LengthToken = SpaceToken | LengthName | AppToken<'length'>;
/** A corner: a rung of Bloom's radius scale, or an app's own radius (`defineTokens({ corner })`). */
export type CornerToken = CornerName | AppToken<'corner'>;
export type PaddingToken = SpaceName | NegativeSpaceName | AppToken<'space'>;
/**
 * A number of points computed as the view renders (a size from a prop, a
 * column's width from its container, an inset), as SwiftUI's `.frame` and
 * `.position` take any `CGFloat`. Only geometry takes one: a frame's lengths,
 * a pinned view's edges, its stacking order, its offset and a padding the
 * view computes. A number written out is a
 * token (`'44'`, not `44`: the compiler rejects the literal), and spacing,
 * type and colour stay tokens.
 */
export type Points = number;
/** A frame's length: a token, or points computed at render. */
export type FrameLength = LengthToken | Points;
/** A pinned view's distance from an edge: a token, a percentage of its parent (`'25%'`), or points computed at render. */
export type EdgeDistance = PaddingToken | (typeof ENUMS.insetPercent)[number] | Points;
/** A view's stacking order: a level of Bloom's, or one computed at render (a facepile's `count - index`). */
export type ZIndexValue = ZIndexName | Points;
/** A margin: a padding's tokens, or `auto`, the free space on that side (Tailwind's `ml-auto`). */
export type MarginToken = PaddingToken | (typeof ENUMS.marginExtra)[number];
export type IconSizeToken = IconSizeName | AppToken<'iconSize'>;
/** An avatar rung, or an app's own diameter (Bloom's avatar takes any; it is 40 with none). */
export type AvatarSizeToken = AvatarSizeName | AppToken<'avatarSize'>;
export type LeadingToken = LeadingName | AppToken<'leading'>;

// ── Resolution (pure; the renderer caches the results) ──────────

/** A value's part of its modifier's key; points as `#` and their number, apart from every token's name. */
export function tokenKey(token: string | AppToken | Points): string {
  if (typeof token === 'number') return `#${token}`;
  return typeof token === 'string' ? token : token.key;
}

/** A space token's points; points computed at render (a frame's, an edge's) are themselves. */
export function resolveSpace(token: PaddingToken | Points): number {
  if (typeof token === 'number') return token;
  if (typeof token !== 'string') return token.value;
  if (token.startsWith('-')) return -SPACE[token.slice(1) as SpaceName];
  return SPACE[token as SpaceName];
}

const INSET_PERCENT: ReadonlySet<string> = new Set(RUNTIME_ENUMS.insetPercent);
/** A pinned view's edge: a percentage of its parent as it is, anything else a space. */
export function resolveEdge(token: EdgeDistance): number | string {
  return typeof token === 'string' && INSET_PERCENT.has(token)
    ? token
    : resolveSpace(token as PaddingToken | Points);
}

/** A frame length: a relative length is its percentage; anything else a space. */
export function resolveLength(token: FrameLength): number | string {
  if (typeof token === 'string' && token in LENGTH) return LENGTH[token as LengthName];
  // An app's own (`defineTokens({ length: { '48%': '48%' } })`): its points or its percentage.
  if (typeof token === 'object') return token.value;
  return resolveSpace(token as SpaceToken | Points);
}

/**
 * A rung's radius in points; `concentric` has none of its own (its shape's
 * radius, drawn by Bloom). `infinite` is a view's (`INFINITE_RADIUS`); a radius
 * handed to a Bloom component is in points, so there it is Bloom's `full`.
 */
export function resolveCorner(token: Exclude<CornerToken, 'concentric'>): number {
  if (typeof token === 'object') return token.value;
  return token === 'infinite' ? CORNER.full : CORNER[token];
}

/**
 * The radius `infinite` gives a view: Tailwind's `rounded-full`
 * (`calc(infinity * 1px)`) as NativeWind writes it, 9007199254740000 on native
 * and that very value on the web.
 */
export const INFINITE_RADIUS: number | string =
  Platform.OS === 'web' ? 'calc(infinity * 1px)' : 9007199254740000;

/** A Card's corner: a corner rung of Bloom's radius scale, the panel's, or concentric with what holds it. */
export type CardRadius = (typeof ENUMS.cardRadius)[number];

/**
 * A Card's corner as Bloom's `Card` names it: a corner rung is Bloom's radius
 * of the same value (`lg` is `radius-16`, `full` `radius-max`); `panel` and
 * `concentric` are Bloom's own.
 */
export function resolveCardRadius(token: CardRadius): BloomCardRadius {
  if (token === 'panel' || token === 'concentric') return token;
  return token === 'full' ? 'radius-max' : (`radius-${CORNER[token]}` as const);
}

export function resolveIconSize(token: IconSizeToken): number {
  return typeof token === 'string' ? ICON_SIZE[token] : token.value;
}

export function resolveAvatarSize(token: AvatarSizeToken): number {
  return typeof token === 'string' ? AVATAR_SIZE[token] : token.value;
}

/** The ramp step of a family at a weight: that weight's step, else the regular one. */
export function rampStep(font: TypeFamily, weight: WeightName | undefined): keyof typeof TYPE_RAMP {
  const step = `${font}-${weight ?? ENVIRONMENT_DEFAULTS.rampWeight}`;
  return (step in TYPE_RAMP ? step : `${font}-regular`) as keyof typeof TYPE_RAMP;
}

export interface FontStyle {
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  fontWeight?: string;
}

function isFontSizeName(font: FontName): font is FontSizeName {
  return font in FONT_SIZE;
}

/** Whether a font names a family (`mono`), which sets the face and not the size. */
export function isFontFamily(font: FontName): font is FontFamilyName {
  return (RUNTIME_ENUMS.fontFamily as readonly string[]).includes(font);
}

/**
 * A text's type, from its font, weight and leading together. A ramp step
 * reads Bloom's ramp entry for that family and weight (the ramp's line height
 * can depend on the weight); a size rung sets the size, and the weight and
 * leading only when they are given.
 */
export function resolveFont(
  font: Exclude<FontName, FontFamilyName> | undefined,
  weight: WeightName | undefined,
  leading: LeadingToken | undefined,
  tracking?: TrackingName,
): FontStyle {
  const style: FontStyle = {};
  if (font !== undefined && !isFontSizeName(font)) {
    // A weight the ramp has no step for (`light`, `extrabold`) is the regular step at that weight.
    const stepped = rampStep(font, weight);
    const [fontSize, lineHeight, letterSpacing, fontWeight] = TYPE_RAMP[stepped];
    style.fontSize = fontSize;
    style.lineHeight = lineHeight;
    style.letterSpacing = letterSpacing;
    style.fontWeight =
      weight !== undefined && !stepped.endsWith(`-${weight}`) ? WEIGHT[weight] : fontWeight;
  } else {
    if (font !== undefined) style.fontSize = FONT_SIZE[font];
    if (weight !== undefined) style.fontWeight = WEIGHT[weight];
  }
  // Both measure from the size: the font's, else Bloom's `Text` with no variant (its size is not written).
  const size = style.fontSize ?? ENVIRONMENT_DEFAULTS.fontSize;
  if (leading !== undefined) {
    if (typeof leading !== 'string') style.lineHeight = ofSize(size, leading.value);
    else if (leading in LEADING_PX)
      style.lineHeight = LEADING_PX[leading as keyof typeof LEADING_PX];
    else style.lineHeight = ofSize(size, LEADING[leading as keyof typeof LEADING]);
  }
  if (tracking !== undefined)
    style.letterSpacing =
      tracking in TRACKING_PX
        ? TRACKING_PX[tracking as keyof typeof TRACKING_PX]
        : ofSize(size, TRACKING[tracking as keyof typeof TRACKING]);
  return style;
}

/**
 * A length that is a ratio of the text's size (a leading, a tracking in em).
 * On native it is rounded to two decimals, as NativeWind's compiler writes the
 * class (`leading-snug` at 13pt is 16.9, `tracking-wide` at 13pt 0.33); the
 * web keeps the exact product, as the browser computes it.
 */
function ofSize(size: number, ratio: number): number {
  const length = size * ratio;
  return Platform.OS === 'web' ? length : Math.round(length * 100) / 100;
}
