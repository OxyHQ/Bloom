// Bloom's DOM runtime (ADR 0004), `@oxy.so/bloom-language/dom`: what `bloomc --renderer dom` output
// imports, the web without React. Each node and modifier is its own export, so an app pays only
// for what it draws; Bloom's glyphs are `/dom/glyphs`. `bloom build web` bundles the copy embedded in the compiler that emitted the
// page, so the two are always the same release.

export {
  $choose,
  $each,
  $nodes,
  $switch,
  type Child,
  insert,
  mount,
  type Node,
} from './core';
export {
  $colorScheme,
  $env,
  $provide,
  $reduceMotion,
  type ColorScheme,
  defineEnvironment,
  type EnvironmentKey,
  environmentValues,
} from './environment';
export { contentInsets, type EdgeInsets, safeAreaInsets, screenInsets } from './insets';
export { $navigate, routeHref } from './navigate';
export { $toast, m$toastHost, type ToastOptions, type Toaster } from './toast';
export { TopToolbar } from './top-toolbar';
// The colour presets by name (`ColorPresets.bloom`'s lists, through the standard library's `colors.ts`): the engine's own registry.
export {
  colorPresetNamed,
  colorPresetNames,
  handleColorPresetNames,
  premiumColorPresetNames,
} from './theme';
export {
  AiChatAssistantMessage,
  AiChatMessageLine,
  AiChatUserMessage,
  AmbientField,
  ChipRow,
  ContextMenu,
  EmptyView,
  LinearGradient,
  RadialGradient,
  ScrollArea,
  SuggestionStack,
  TabItem,
  Tabs,
} from './app-nodes';
export { barTab, barTabs, BottomBar, FAB, m$glyphBadge } from './bottom-bar';
export { bottomToolbarControlEnvironment, BottomToolbar, ToolbarGroup } from './bottom-toolbar';
export {
  coverBottomToolbar,
  frontToolbarMode,
  m$bottomToolbarMode,
  m$stepsAsideForFullScreen,
  type BottomToolbarModeValue,
} from './bottom-toolbar-mode';
export { ChatComposer, Composer, ComposerFocusLayout } from './composer';
export { HoldPicker, HoldOption } from './hold-picker';
export {
  MessageContextMenu,
  type MessageMenuItem,
  type MessageContextMenuOptions,
} from './message-context-menu';
export { Search, SecureField, TextEditor, TextField, type TextBinding } from './text-field';
export { openURLAction, REFUSED_LINK_SCHEMES, refusedLink } from './open-url';
export { Navigation, type Navigate, setNavigator } from './navigation';
export { pageStylesheet } from './page-boot';
export { $deferred, $lazy, $preload, type LazyComponent } from './route-views';
export { $state } from './row-state';
export {
  $pathname,
  $redirect,
  installRoutes,
  navigationAddress,
  type RouteTable,
  scrollToAction,
  scrollToTopAction,
} from './navigator';
export {
  notificationOpened,
  observeWebPushOpens,
  observeWebPushSubscriptions,
  serviceWorkerRegistration,
  startServiceWorker,
  type WebPushSubscriptionJSON,
  webPushKey,
} from './service-worker';
export { Command, CommandGroup, CommandItem, type CommandRecord } from './command';
export { Item, Menu, Section, Submenu } from './menu';
export * from './modifiers';
export { m$cutout, m$mask } from './mask';
export { type LayoutChangeEvent, m$onLayout, m$onToolbarRoom, m$onVisible } from './geometry';
export { HELP_DELAY, m$help, TOOLTIP_DELAY, Tooltip } from './help';
export { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './accordion';
export { Collapsible, GroupedSectionCollapse } from './collapsible';
export { keyframesOf, m$keyframes, type KeyframeTrackValue } from './keyframes';
export { aquaSignal, crestGeometry, lipPath, m$aliaVoice } from './alia-voice';
// LiveAudio.bloom's room (`stdlib/Bloom/live-audio-room.ts` hands its externs here): livekit-client, loaded when a room is joined.
export {
  liveAudioLeave,
  liveAudioMicrophone,
  liveAudioOpen,
  liveAudioState,
  type LiveAudioSession,
  setLiveKitLoader,
} from './live-audio';
export {
  groupAllow,
  groupAvailable,
  groupCamera,
  groupCapture,
  groupClose,
  groupConnect,
  groupDeny,
  groupMuted,
  groupOpen,
  groupOutputMuted,
  groupSpeaker,
} from './group-media';
// Map.bloom's `MapView` (`stdlib/Bloom/map-view.ts` hands its externs here): maplibre-gl, loaded when a map is drawn.
export {
  mapAnchor,
  mapCamera,
  mapOpen,
  type MapSession,
  mapSession,
  mapStyle,
  mapSurface,
  setMapLoader,
} from './map';
// BottomAccessory.bloom: a view the app's bottom toolbar keeps above its island on every screen (`stdlib/Bloom/bottom-accessory.ts`).
export { bottomAccessoryHide, bottomAccessoryShow } from './bottom-accessory';
// Sound.bloom: a short sound or a ringtone by an `<audio>` element (`stdlib/Bloom/sound-player.ts`).
export { soundFailed, soundPause, soundPlay, soundResume, soundStop } from './sound-player';
// AudioStream.bloom's microphone and speaker as live PCM16 streams (`stdlib/Bloom/audio-stream.ts` hands its externs here).
export {
  AUDIO_STREAM_WORKLET,
  type AudioStreamHandle,
  audioStreamFlush,
  audioStreamMuteInput,
  audioStreamMuteOutput,
  audioStreamOpen,
  audioStreamPlay,
  audioStreamSetRoute,
  audioStreamStart,
  audioStreamStop,
} from './audio-stream';
export { timingOf, type AnimationValue } from './timing';
export { m$when } from './variants';
export { ButtonGroup, GroupedSectionIcon, IconCircle, ListItem } from './rows';
export { Action, ActionBar } from './actions';
export { ErrorBoundary, type ErrorBoundaryContext } from './error-boundary';
export { Kbd } from './kbd';
export { Rating } from './rating';
export { ResizeHandle } from './resize-handle';
export { SocialButton } from './social-button';
export { FollowButton, type FollowButtonOptions } from './follow-button';
export { SVGIcon } from './svg-icon';
export { Video } from './video';
export {
  peerAccept,
  peerAnswer,
  peerAvailable,
  peerCamera,
  peerCapture,
  peerClose,
  peerConnect,
  peerMuted,
  peerOffer,
  peerOpen,
  peerOutputMuted,
  peerSpeaker,
  PeerVideo,
} from './peer-media';
export { Lottie } from './lottie';
// Bloom's map markers: a price pill and a cluster's count (`map-markers.ts`), what `MapView` draws for its markers.
export { MapClusterMarker, MapPriceMarker } from './map-markers';
export {
  DeckAdd,
  DeckHandle,
  DeckPanel,
  DeckPart,
  DeckPartSeparator,
  DeckRow,
  DeckSeparator,
} from './deck';
export { BottomSheet, m$sheet } from './sheet';
export { m$alignOffset, m$popover, m$sideOffset, Popover } from './popover';
export {
  m$activeIndex,
  SuggestionList,
  type SuggestionListOptions,
  type SuggestionRow,
} from './suggestion-list';
export { Gallery, type GalleryLabels, type GalleryMedia, m$fullScreenCover } from './gallery';
export { Option, Segmented } from './segmented';
export { Field, Label, Picker, RadioGroup } from './forms';
export { Table, TableBody, TableCell, TableColumn, TableHeader, TableRow } from './table';
export { Breadcrumb, BreadcrumbItem } from './breadcrumb';
export { Fill } from './fill';
export { Slider } from './slider';
export { Pager, PagerPages } from './pager';
export {
  type DragValue,
  m$drag,
  m$layerAlignment,
  m$mouseDrags,
  m$dragFromScrollTop,
  m$onDragEnded,
  m$onPinchBegan,
  m$onPinchEnded,
  m$onPressingChanged,
  m$onShake,
  m$pinch,
  type PinchValue,
} from './gestures';
export {
  m$defaultFocus,
  m$focusable,
  m$focusScrollAnchor,
  m$focusSection,
  m$onExitCommand,
  m$onFocusChange,
  m$onMoveCommand,
  m$onPlayPauseCommand,
} from './focus';
export {
  keepAwakeHold,
  keptAwake,
  m$burnInDrift,
  m$keepAwake,
  onScreensaverEnabledChange,
  type ScreensaverOptions,
  type ScreensaverView,
  screensaverEnabled,
  setScreensaverEnabled,
  startScreensaver,
} from './screensaver';
export { SortableChip, SortableChipRow } from './sortable-chip-row';
export { CountryFlag, PhoneInput } from './phone-input';
export { InputGroup, InputGroupAddon } from './input-group';
export { DatePicker, TimeField } from './date-picker';
export {
  Admonition,
  Button,
  Checkbox,
  Dialog,
  Divider,
  DetentTrack,
  EdgeScrim,
  Grid,
  Group,
  GroupedSection,
  GroupedSectionItem,
  HStack,
  Icon,
  LinkButton,
  Loading,
  RadioIndicator,
  RawText,
  ScrollView,
  SettingsSection,
  SettingsSelect,
  SettingsValue,
  Spacer,
  SpinnerIcon,
  Text,
  Toggle,
  VStack,
  ZStack,
} from './nodes';
export {
  AgentAvatar,
  Avatar,
  Badge,
  CappedChipRow,
  Card,
  CardBody,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Chip,
  EmptyState,
  Image,
  Meter,
  MeterRing,
  ProgressBar,
  ProgressOutline,
  ProgressRing,
  Shape,
  Skeleton,
  SkeletonGroup,
  Sparkline,
  SplitBar,
  StatBar,
} from './display';
export { ChartPlot } from './chart-plot';
export { AvatarGroup } from './avatar-group';
export { ActivityHeatmap } from './activity-heatmap';
export { HoverCard } from './hover-card';
export { UserHoverCard } from './user-hover-card';
export { SubscriptionPlans } from './subscription-plans';
export { AgentAvatarSelection } from './agent-avatar-selection';
// The paint an agent avatar is drawn in (`AvatarPaint.bloom`'s, through the standard library's `avatar-paint.ts`).
export { avatarAccountPaint, avatarSkinColor } from './agent-avatar-bav';
export { ImageMessage, MessageBubble, TypingBubble } from './chat';
export { InlineMarkdown, Markdown } from './markdown';
export { m$floatingContentAnchor, VirtualList } from './list';
export { Observable } from './observable';
export {
  $derive,
  $effect,
  $observe,
  $observed,
  $onChange,
  $r,
  $screenFocus,
  $signal,
  $task,
  $uniqueId,
  $unwrapped,
  $v,
  type Getter,
  type Observation,
  root,
  untrack,
  type Value,
  watchScreenFocus,
} from './reactive';
// The page's language: what the standard library's strings and formats read (`stdlib/Bloom/locale-signal.web.ts`).
export { localeChanged, localeDirection, localeRead } from './locale';
// Bloom's own words in the runtime's controls, read through the standard library's catalogs (`bloom-words.ts`).
export { provideCatalogLookup } from './bloom-words';

export { KeyboardOverlay } from './keyboard-overlay';
export { PowerSelector } from './power-selector';
export { AiChatShell } from './chat-shell';
// `SecretVault`'s web store, for the standard library's `secret-vault.ts`; a module in a worker imports `/dom/secret-vault` itself.
export {
  secretVaultDelete,
  secretVaultGet,
  secretVaultKeys,
  secretVaultPut,
  secretVaultWipe,
} from './secret-vault';
// `IsolatedKey`'s web store, for the standard library's `isolated-key.ts`; a module in a worker imports `/dom/isolated-key` itself.
export {
  isolatedKeyCreate,
  isolatedKeyDelete,
  isolatedKeyImport,
  isolatedKeyOpen,
  isolatedKeySeal,
  isolatedKeyState,
} from './isolated-key';
