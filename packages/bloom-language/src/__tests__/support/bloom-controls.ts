// Bloom's generic components the language draws as they are (`src/controls`),
// as named stand-ins: their parity with Bloom is the parity suite's.
import { createElement, type Ref, useImperativeHandle } from 'react';

export const Calendar = 'Calendar';
export const DatePicker = 'DatePicker';
export const DateRangePicker = 'DateRangePicker';
export const RangeCalendar = 'RangeCalendar';
export const TimeField = 'TimeField';
export const MeetingScheduler = 'MeetingScheduler';
export const Rating = 'Rating';
export const RatingBar = 'RatingBar';
export const RatingInput = 'RatingInput';
export const RatingSummary = 'RatingSummary';
export const Meter = 'Meter';
export const MeterRing = 'MeterRing';
export const StatBar = 'StatBar';
export const Table = 'Table';
export const TableHeader = 'TableHeader';
export const TableColumn = 'TableColumn';
export const TableBody = 'TableBody';
export const TableRow = 'TableRow';
export const TableCell = 'TableCell';
export const List = 'List';
export const ListItem = 'ListItem';
export const ListSelectionBar = 'ListSelectionBar';
/** The rows each `VirtualList` was asked to scroll to (`scrollToIndex`), through its handle, in order. */
export const listScrolls: number[] = [];
/** Set `scrollToIndex` false to draw the handle of a Bloom older than 24.3.0, which has none. */
export const listHandle = { scrollToIndex: true };
export function VirtualList({ ref, ...props }: { ref?: Ref<unknown> } & Record<string, unknown>) {
  useImperativeHandle(ref, () => ({
    ...(listHandle.scrollToIndex
      ? { scrollToIndex: ({ index }: { index: number }) => listScrolls.push(index) }
      : {}),
    scrollToOffset: () => {},
    scrollTo: () => {},
  }));
  return createElement('VirtualList', props);
}
export const Carousel = 'Carousel';
export const CarouselDots = 'CarouselDots';
export const CarouselItem = 'CarouselItem';
export const Markdown = 'Markdown';
export const InlineMarkdown = 'InlineMarkdown';
export const Slider = 'Slider';
export const RangeSlider = 'RangeSlider';
export const Accordion = 'Accordion';
export const AccordionItem = 'AccordionItem';
export const AccordionTrigger = 'AccordionTrigger';
export const AccordionContent = 'AccordionContent';
export const Code = 'Code';
export const CodeBlock = 'CodeBlock';
export const CodeLines = 'CodeLines';
export const Pre = 'Pre';
export const Stepper = 'Stepper';
export const StepperRow = 'StepperRow';
export const Tooltip = 'Tooltip';
export const TooltipTrigger = 'TooltipTrigger';
export const TooltipContent = 'TooltipContent';
export const Breadcrumb = 'Breadcrumb';
export const BreadcrumbItem = 'BreadcrumbItem';
export const ActivityHeatmap = 'ActivityHeatmap';
export const TagField = 'TagField';
export const FileUpload = 'FileUpload';
export const VideoView = 'VideoView';
export const InputOtp = 'InputOtp';
export const ColorSwatchPicker = 'ColorSwatchPicker';
export const AnimatedCheck = 'AnimatedCheck';
export const ContextMenu = 'ContextMenu';
export const ContextMenuTrigger = 'ContextMenuTrigger';
export const ContextMenuContent = 'ContextMenuContent';
export const ContextMenuItem = 'ContextMenuItem';
export const ContextMenuCheckboxItem = 'ContextMenuCheckboxItem';
export const ContextMenuGroup = 'ContextMenuGroup';
export const ContextMenuLabel = 'ContextMenuLabel';
export const ContextMenuSeparator = 'ContextMenuSeparator';
export const ContextMenuSub = 'ContextMenuSub';
export const ContextMenuSubTrigger = 'ContextMenuSubTrigger';
export const ContextMenuSubContent = 'ContextMenuSubContent';
export const Collapsible = 'Collapsible';
export const DropZone = 'DropZone';
export const MediaInsetBorder = 'MediaInsetBorder';
export const FactStrip = 'FactStrip';
export const SortablePhotoGrid = 'SortablePhotoGrid';
export const ChoiceList = 'ChoiceList';
export const VideoPlaybackProvider = 'VideoPlaybackProvider';
export const VideoViewabilityProvider = 'VideoViewabilityProvider';
export const VideoViewabilityScope = 'VideoViewabilityScope';
/** `useVideoPlayback`: nothing elected in a test (no provider, no viewport). */
export const useVideoPlayback = () => ({
  shouldPlay: false,
  canLoad: true,
  claimActive: () => {},
  reportVisibility: () => {},
});
/** expo-video's module: none in a test (the video pool takes `provideVideoPlayers`). */
export const loadExpoVideo = () => null;
export const HoverCard = 'HoverCard';
export const HoverCardTrigger = 'HoverCardTrigger';
export const HoverCardContent = 'HoverCardContent';
export const ExpandableText = 'ExpandableText';
export const CategoryBar = 'CategoryBar';
export const Menubar = 'Menubar';
export const MenubarMenu = 'MenubarMenu';
export const MenubarTrigger = 'MenubarTrigger';
export const MenubarContent = 'MenubarContent';
export const MenubarItem = 'MenubarItem';
export const MenubarCheckboxItem = 'MenubarCheckboxItem';
export const MenubarGroup = 'MenubarGroup';
export const MenubarLabel = 'MenubarLabel';
export const MenubarSeparator = 'MenubarSeparator';
export const MenubarSub = 'MenubarSub';
export const MenubarSubTrigger = 'MenubarSubTrigger';
export const MenubarSubContent = 'MenubarSubContent';
export const CompositionBar = 'CompositionBar';
export const PhoneInput = 'PhoneInput';
export const MediaFlightLayer = 'MediaFlightLayer';
export const MediaFlightHost = 'MediaFlightHost';
export const MediaSurface = 'MediaSurface';
export const MediaPoster = 'MediaPoster';
export const EmptyMediaSurface = 'EmptyMediaSurface';
export const AvatarAnchor = 'AvatarAnchor';
export const AvatarFlightLayer = 'AvatarFlightLayer';
export const InputGroup = 'InputGroup';
export const InputGroupAddon = 'InputGroupAddon';
export const Notification = 'Notification';
export const LinkPreviewCard = 'LinkPreviewCard';
export const SocialButton = 'SocialButton';
export const ZoomableMediaGallery = 'ZoomableMediaGallery';
export const DataTable = 'DataTable';
export const DataTableFilter = 'DataTableFilter';
export const DataTableSearch = 'DataTableSearch';
export const DataTableSelect = 'DataTableSelect';
export const SortableChipRow = 'SortableChipRow';
export const ViewportProvider = 'ViewportProvider';
