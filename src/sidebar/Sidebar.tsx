import { RiCloseLine as DismissActionIcon } from '../icons/remix/RiCloseLine';
import { resolveSidebarArrangement } from './arrangement';
import { resolvePaintMode } from '../theme/paint';
import {
  SurfaceLevelProvider,
  surfaceFillVars,
  useSurfaceFill,
  useSurfaceLevelValue,
} from '../styles/surface-levels';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { SurfacePaint } from '../surface/SurfacePaint';
import { parseRgba } from '../theme/color-utils';
import { surfaceStyle } from '../shapes/surface-style';
import { usePanelShape } from '../styles/panel-chrome';
import { useBloomAppearance } from '../appearance';
import React, {
  type ComponentRef,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
  type ScrollView,
  type TextStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Badge } from '../badge';
import { Button } from '../button';
import { BUTTON_GEOMETRY, BUTTON_TOUCH_TARGET } from '../button/shared';
import { useControllableState } from '../hooks/use-controllable-state';
import { useBrowserTitle } from '../hooks/use-browser-title';
import { useInteractionState } from '../hooks/use-interaction-state';
import { useDirectionProps, useIsRtl } from '../hooks/use-is-rtl';
import { RiCloseLine } from '../icons/remix/RiCloseLine';
import { RiSearchLine } from '../icons/remix/RiSearchLine';
import { RiSideBarFill } from '../icons/remix/RiSideBarFill';
import { Kbd } from '../kbd';
import { TopToolbar } from '../top-toolbar/TopToolbar';
import { EmbeddedTopToolbarLayout } from '../top-toolbar/context';
import { borderRadius } from '../styles/tokens';
import type { WebCssStyle } from '../styles/web-view-style';
import { ThemeToggle } from '../theme-toggle';
import { Text, TYPE_SCALE } from '../typography';
import { resolveSidebarGeometry, SidebarGeometryProvider } from './geometry';
import { SidebarSizeProvider, SIDEBAR_METRICS } from './metrics';
import { SidebarPaintContext, resolveSidebarPalette, type SidebarPalette } from './palette';
import { useThemeRecipe } from '../theme/use-theme-paint';
import { useSurfaceFillRecipe } from '../styles/surface-levels';
import {
  Collapsible,
  CollapseProvider,
  MORPH_MS,
  useMorphPresence,
  useSidebarWebCss,
} from './parts';
import { SidebarItem } from './SidebarItem';
import { SidebarModeSwitcher } from './SidebarModeSwitcher';
import { SidebarPlanCard } from './SidebarPlanCard';
import { SidebarOnboardingCard } from './SidebarOnboardingCard';
import { SidebarPrimaryAction } from './SidebarPrimaryAction';
import { SidebarRail } from './SidebarRail';
import { WindowDragRegion } from '../window/WindowDragRegion';
import { SidebarScrollArea } from './SidebarScrollArea';
import { TreeDragProvider } from './SidebarTreeDrag';
import { SidebarTreeSection } from './SidebarTreeSection';
import { anyExpandable, filterTreeItems } from './tree';
import { SidebarTeamMenu } from './SidebarTeamMenu';
import { SidebarLogoView } from './SidebarLogoView';
import { SidebarUserMenu } from './SidebarUserMenu';
import { sidebarItemAction, useSidebarShortcuts } from './use-sidebar-shortcuts';
import type { SidebarNavItem, SidebarProps, SidebarTree } from './types';
import { useCommonMessages } from '../locale/common-messages';
import { useMessages } from '../locale/messages';
import { SIDEBAR_MESSAGES } from './messages';
import { IS_WEB } from '../styles/platform';
import { useTouchInput } from '../styles/pointer';
import { UNSET } from '../styles/animated-style';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/**
 * `Sidebar` — the floating app rail, expanded or collapsed.
 *
 *   panel      `size` wide expanded (p12), its collapsed width at px7 py12 —
 *              with the 1px border that leaves exactly the size's item column
 *              (`metrics.ts`; `md` is the historical 260 / 52 / 36)
 *   surface    `card` shared panel radius, 1px border-button-white, shadow-sidebar,
 *              background-secondary; `plain` drops the chrome onto
 *              background-full; `docked` keeps the fill, squares the corners
 *              and leaves one hairline on the inner edge, full height
 *   top        fixed account/logo + collapse control, modes and quick search,
 *              gap 12; destinations alone scroll below (px2 expanded, gap 4).
 *              The viewport overlaps half the last control, at most 20px,
 *              with matching content padding and 8px side room for rings.
 *   bottom     gap 12: theme toggle (segmented expanded, icon collapsed),
 *              secondary rows, team card
 *   search     pill button p8 gap8 on background-tertiary (hover tertiary-hover
 *              at 55%) with a ⌘L hint; active it becomes a field with a 2px
 *              inset border-button-active ring, filters every row, and closes
 *              on Escape, the clear button or a press outside
 *
 * `variant="rail"` renders `SidebarRail` instead (navigation only).
 *
 * The two widths morph (300ms ease-in-out) while labels, badges and the hint
 * collapse through `Collapsible` — the icons never move. Reduced motion snaps.
 */

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const AnimatedPanelView = Animated.createAnimatedComponent(View);

const EASE_IN_OUT = Easing.bezier(0.4, 0, 0.2, 1);
const TOP_TOOLBAR_BUTTON_SIZE = BUTTON_GEOMETRY.sm.height;
const INLINE_SEARCH_HEIGHT = 36;

/** `tree` as its sections: one section or several, in order. */
function treeSections(tree: SidebarProps['tree']): ReadonlyArray<SidebarTree> {
  if (tree == null) return [];
  return 'label' in tree ? [tree] : tree;
}

function matchesQuery(label: string, query: string): boolean {
  return label.toLocaleLowerCase().includes(query);
}

function SearchField({
  palette,
  inputRef,
  value,
  onChangeText,
  onDismiss,
  placeholder,
  label,
  clearLabel,
  compact = false,
}: {
  palette: SidebarPalette;
  inputRef: React.RefObject<ComponentRef<typeof TextInput> | null>;
  value: string;
  onChangeText: (text: string) => void;
  onDismiss: (restoreFocus: boolean) => void;
  placeholder: string;
  label: string;
  clearLabel: string;
  compact?: boolean;
}) {
  const inputStyle: TextStyle & WebCssStyle = {
    ...TYPE_SCALE['body-medium'],
    // The mobile field carries `tracking-[-0.015em]`.
    letterSpacing: compact ? -0.21 : 0,
    flex: 1,
    minWidth: 0,
    padding: 0,
    color: palette.text,
    fontFamily: IS_WEB ? 'var(--bloom-font-sans)' : 'Inter',
    ...(IS_WEB ? { outlineStyle: 'none' as never } : null),
  };
  return (
    <>
      <TextInput
        ref={inputRef}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={palette.textTertiary}
        autoFocus
        onKeyPress={(event) => {
          if (event.nativeEvent.key === 'Escape') {
            (event as unknown as { preventDefault?: () => void }).preventDefault?.();
            onDismiss(true);
          }
        }}
        style={inputStyle}
        testID="sidebar-search-input"
      />
      <Button
        appearance={compact ? 'subtle' : 'outline'}
        tone="neutral"
        iconOnly
        icon={DismissActionIcon}
        size={compact ? 'sm' : 20}
        density="default"
        accessibilityLabel={clearLabel}
        onPress={() => onDismiss(true)}
        style={compact ? undefined : { backgroundColor: palette.tertiaryHover }}
      />
    </>
  );
}

const SidebarPanel: React.FC<SidebarProps> = ({
  topToolbar,
  contextualTopToolbar,
  toolbar,
  contentPadding,
  items = [],
  primaryAction,
  primaryActionPlacement = 'bottom',
  contentAlignment = 'start',
  arrangement,
  content,
  onScroll,
  bottomToolbar,
  secondaryItems = [],
  modes,
  modesPresentation,
  mode,
  onModeChange,
  modesLabel: modesLabelProp,
  selected,
  onNavigate,
  collapsed: collapsedProp,
  defaultCollapsed = false,
  onCollapsedChange,
  collapseDisabled = false,
  mobile = false,
  onClose,
  windowControlsRoom = 0,
  accessibilityLabel: accessibilityLabelProp,
  collapseLabel: collapseLabelProp,
  expandLabel: expandLabelProp,
  closeLabel: closeLabelProp,
  fluid = false,
  surface = 'card',
  scrollbarSide,
  size: sizeProp,
  showThemeToggle = true,
  showSearch = true,
  searchShortcutLabel = '⌘L',
  searchShortcut = true,
  searchQuery,
  onSearchQueryChange,
  searchLabel: searchLabelProp,
  searchButtonLabel: searchButtonLabelProp,
  searchPlaceholder,
  filterLabel: filterLabelProp,
  clearSearchLabel: clearSearchLabelProp,
  noResultsLabel: noResultsLabelProp,
  logo,
  account,
  team,
  teamPlacement = 'bottomToolbar',
  tree,
  selectedTreeItem,
  beforeTree,
  onTreeItemPress,
  onTreeItemDrop,
  plan,
  onboarding,
  style,
  testID,
}) => {
  const sections = useMemo(() => treeSections(tree), [tree]);
  const hasSections = sections.length > 0;
  const common = useCommonMessages();
  const { messages } = useMessages(SIDEBAR_MESSAGES);
  const searchButtonLabel = searchButtonLabelProp ?? common.search;
  const accessibilityLabel = accessibilityLabelProp ?? messages.sidebar;
  const collapseLabel = collapseLabelProp ?? messages.collapse;
  const expandLabel = expandLabelProp ?? messages.expand;
  const closeLabel = closeLabelProp ?? messages.close;
  const searchLabel = searchLabelProp ?? messages.quickSearch;
  const filterLabel = filterLabelProp ?? messages.filter;
  const clearSearchLabel = clearSearchLabelProp ?? messages.clearSearch;
  const noResultsLabel = noResultsLabelProp ?? messages.noResults;
  const modesLabel = modesLabelProp ?? messages.mode;
  const paletteRecipe = useThemeRecipe(resolveSidebarPalette, []);
  const palette = paletteRecipe.paint;
  const parentRecipe = useSurfaceFillRecipe();
  const parentFill = useSurfaceFill();
  const parentLevel = useSurfaceLevelValue();
  const panelShape = usePanelShape();
  const customSurface = StyleSheet.flatten(style);
  const surfaceFill =
    customSurface?.backgroundColor ??
    (surface === 'plain' ? undefined : paletteRecipe.current.panel);
  const hasFill =
    typeof surfaceFill === 'string' &&
    surfaceFill !== 'transparent' &&
    parseRgba(surfaceFill)?.a !== 0;
  const paintsSurface = surface !== 'plain' && hasFill;
  const publishedFill = hasFill
    ? resolveSurfaceMaterial({ fill: surfaceFill, parentFill, paint: paintsSurface }).publishedFill
    : undefined;
  const materialRecipe = useThemeRecipe(
    (_theme, documentMode, documentPreset) =>
      resolveSurfaceMaterial({
        fill:
          typeof customSurface?.backgroundColor === 'string'
            ? customSurface.backgroundColor
            : surface === 'plain'
              ? 'transparent'
              : resolvePaintMode(paletteRecipe, documentMode, documentPreset).panel,
        parentFill: resolvePaintMode(parentRecipe, documentMode, documentPreset),
        paint: paintsSurface,
      }),
    [customSurface?.backgroundColor, surface, parentRecipe, paletteRecipe, paintsSurface],
  )!;
  const publishedPaint = materialRecipe.paint.publishedFill;
  const { size: scopedSize } = useBloomAppearance(
    { size: sizeProp },
    { size: 'md', tone: 'neutral' },
  );
  const size = scopedSize === 'xs' ? 'sm' : scopedSize;
  const metrics = SIDEBAR_METRICS[size];
  useSidebarWebCss();
  const reducedMotion = usePrefersReducedMotion();
  const touch = useTouchInput();
  const topToolbarButtonSize =
    touch && (IS_WEB || mobile) ? BUTTON_TOUCH_TARGET : TOP_TOOLBAR_BUTTON_SIZE;
  const inlineSearchHeight = Math.max(INLINE_SEARCH_HEIGHT, topToolbarButtonSize);
  // Insets below are logical and mirror by themselves; the top toolbar control's
  // `translateX` and the collapse glyph's `scaleX` are signs, and flip here.
  const dir = useIsRtl() ? -1 : 1;
  // A standalone sidebar has no shell above it to hand react-native-web the
  // document's direction, so it hands it on itself (see `useDirectionProps`).
  const dirProps = useDirectionProps();

  const [collapsedState, setCollapsed] = useControllableState<boolean>({
    value: collapsedProp,
    defaultValue: defaultCollapsed,
    onChange: onCollapsedChange,
  });
  const collapsed = mobile ? false : collapsedState;

  const [searchActive, setSearchActive] = useState(false);
  const [query, setQuery] = useControllableState<string>({
    value: searchQuery,
    defaultValue: '',
    onChange: onSearchQueryChange,
  });
  const [suppressUserHover, setSuppressUserHover] = useState(false);
  const searchFieldRef = useRef<ComponentRef<typeof View>>(null);
  const searchTriggerRef = useRef<ComponentRef<typeof View>>(null);
  const searchTooltipRef = useBrowserTitle<ComponentRef<typeof View>>(
    collapsed ? searchLabel : undefined,
    searchTriggerRef,
  );
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const normalized = query.trim().toLocaleLowerCase();
  const searchHover = useInteractionState();

  // ---- morph -------------------------------------------------------------
  const progress = useSharedValue(collapsed ? 1 : 0);
  useEffect(() => {
    const target = collapsed ? 1 : 0;
    progress.value = reducedMotion
      ? target
      : withTiming(target, { duration: MORPH_MS, easing: EASE_IN_OUT });
  }, [collapsed, reducedMotion, progress]);

  const searchGapStyle = useAnimatedStyle(() => ({ gap: 8 * (1 - progress.value) }), [progress]);

  // `fluid` fills its container while expanded; the morph needs a number, so
  // the last expanded width is measured. The collapsed end is the size's own.
  const geometry = useMemo(
    () =>
      resolveSidebarGeometry(
        metrics,
        surface,
        Boolean(primaryAction),
        hasSections || content != null,
        topToolbarButtonSize === BUTTON_TOUCH_TARGET ? BUTTON_TOUCH_TARGET : 0,
      ),
    [metrics, surface, primaryAction, hasSections, content, topToolbarButtonSize],
  );
  const { collapsedWidth, collapsedLane, expandedInset } = geometry;
  const expandedWidth = useSharedValue(metrics.expanded);
  useEffect(() => {
    if (!fluid) expandedWidth.value = metrics.expanded;
  }, [fluid, metrics.expanded, expandedWidth]);
  const onPanelLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (fluid && !collapsed && progress.value === 0)
        expandedWidth.value = event.nativeEvent.layout.width;
    },
    [fluid, collapsed, expandedWidth, progress],
  );
  const expandedPadding = contentPadding ?? metrics.padding;
  const collapsedPadding = metrics.collapsedPaddingX;
  const panelStyle = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      width:
        fluid && p === 0
          ? '100%'
          : expandedWidth.value + (collapsedWidth - expandedWidth.value) * p,
    };
  }, [progress, expandedWidth, fluid, collapsedWidth, expandedPadding, collapsedPadding]);
  const scrollInsets = useAnimatedStyle(() => {
    const padding = expandedPadding + (collapsedPadding - expandedPadding) * progress.value;
    return { paddingLeft: padding, paddingRight: padding };
  }, [progress, expandedPadding, collapsedPadding]);
  // The content's measured height, read only by the morph's worklet: a shared
  // value, so a measure updates the style on the UI thread without re-rendering
  // the sidebar or rebuilding the worklet. 0 until the first layout.
  const contentHeight = useSharedValue(0);
  const onContentLayout = useCallback(
    (event: LayoutChangeEvent) => {
      contentHeight.value = event.nativeEvent.layout.height;
    },
    [contentHeight],
  );
  // A worklet copies what it reads to the UI runtime, and `tree` carries the
  // app's rows, elements and data — a `Date` among them crashes native on the
  // copy. The mapper reads only whether there is one (`worklet-captures.test.ts`).
  const treeShown = hasSections;
  const hasTopToolbar = topToolbar != null || toolbar != null;
  const contentMorph = useAnimatedStyle(() => {
    const measured = contentHeight.value;
    return {
      height: measured > 0 ? measured * (1 - progress.value) : collapsed ? 0 : UNSET,
      ...(IS_WEB ? null : { opacity: 1 - progress.value }),
      marginTop: treeShown || hasTopToolbar ? 0 : 24 * (1 - progress.value),
    };
  }, [contentHeight, collapsed, progress, treeShown, hasTopToolbar]);
  const contentBorder =
    contentPadding == null ? 0 : surface === 'card' ? 2 : surface === 'docked' ? 1 : 0;
  const contentWidth = useAnimatedStyle(
    () => ({ width: expandedWidth.value - expandedPadding * 2 - contentBorder }),
    [expandedWidth, expandedPadding, contentBorder],
  );
  const navInset = useAnimatedStyle(() => {
    const inset = expandedInset * (1 - progress.value);
    return { paddingLeft: inset, paddingRight: inset };
  }, [progress, expandedInset]);
  const searchInset = useAnimatedStyle(() => {
    const start = metrics.row.padding + expandedInset;
    const end = metrics.row.padding;
    const padding = start + (end - start) * progress.value;
    return {
      paddingLeft: padding,
      paddingRight: padding,
      marginLeft: ((collapsedLane - metrics.row.square) / 2) * progress.value,
      marginRight: ((collapsedLane - metrics.row.square) / 2) * progress.value,
    };
  }, [
    progress,
    metrics.row.square,
    metrics.row.padding,
    metrics.row.icon,
    expandedInset,
    collapsedLane,
  ]);
  const sideBarIconStyle = useAnimatedStyle(
    () => ({ transform: [{ scaleX: dir * (2 * progress.value - 1) }] }),
    [progress, dir],
  );

  // The identity at the top: the account by default, the team when it leads
  // (`teamPlacement="topToolbar"`) — the other one is the card at the foot.
  const teamLeads = teamPlacement === 'topToolbar' && team != null;
  const compactModes = modesPresentation === 'toggle' && modes?.length === 2;
  const inlineModes = compactModes && !collapsed;
  const topToolbarContext = collapsed ? undefined : contextualTopToolbar;
  const plain = surface === 'plain';
  const flatMobile = mobile && plain;
  const hasInlineSearch = flatMobile && showSearch && !topToolbarContext;
  const mobileSearch = hasInlineSearch && searchActive;
  const topToolbarControlWidth = mobileSearch
    ? 0
    : hasInlineSearch
      ? inlineSearchHeight
      : topToolbarButtonSize;
  // Only the resting desktop top toolbar morphs into the collapsed column. Clear
  // each offset when returning the controls to the TopToolbar row: removing
  // an animated style leaves its last inline values on the view.
  const morphingTopToolbar = !mobile && !topToolbarContext;
  const hasLogo = !!logo;
  const hasAccount = teamLeads || !!account;
  const expandedTopToolbarHeight = hasLogo ? inlineSearchHeight : topToolbarButtonSize;
  const collapsedTopToolbarHeight = hasLogo
    ? expandedTopToolbarHeight + topToolbarButtonSize + 2
    : expandedTopToolbarHeight + (hasAccount ? topToolbarButtonSize : 0);
  const expandedControlTop = (expandedTopToolbarHeight - topToolbarButtonSize) / 2;
  const topToolbarGeometry = useAnimatedStyle(
    () => ({
      height:
        expandedTopToolbarHeight +
        (collapsedTopToolbarHeight - expandedTopToolbarHeight) * progress.value,
    }),
    [progress, expandedTopToolbarHeight, collapsedTopToolbarHeight],
  );
  const topToolbarIdentityGeometry = useAnimatedStyle(
    () => ({
      top: morphingTopToolbar && !hasLogo ? topToolbarButtonSize * progress.value : 0,
      insetInlineEnd: morphingTopToolbar
        ? (topToolbarButtonSize + (hasLogo ? 8 : 0) + (compactModes ? 36 : 0)) *
          (1 - progress.value)
        : 0,
    }),
    [progress, morphingTopToolbar, hasLogo, topToolbarButtonSize, compactModes],
  );
  const topToolbarControlGeometry = useAnimatedStyle(() => {
    if (!morphingTopToolbar) {
      return {
        insetInlineStart: 0,
        width: topToolbarControlWidth,
        top: 0,
        transform: [{ translateX: 0 }],
      };
    }
    const p = progress.value;
    return {
      insetInlineStart: `${100 * (1 - p)}%` as `${number}%`,
      width: topToolbarButtonSize + (collapsedLane - topToolbarButtonSize) * p,
      top: hasLogo
        ? expandedControlTop +
          (collapsedTopToolbarHeight - topToolbarButtonSize - expandedControlTop) * p
        : 0,
      transform: [{ translateX: dir * -topToolbarButtonSize * (1 - p) }],
    };
  }, [
    progress,
    morphingTopToolbar,
    topToolbarControlWidth,
    topToolbarButtonSize,
    hasLogo,
    expandedControlTop,
    collapsedTopToolbarHeight,
    collapsedLane,
    dir,
  ]);
  const themeGeometry = useAnimatedStyle(() => ({ height: 40 - 4 * progress.value }), [progress]);
  const themeExpandedStyle = useAnimatedStyle(
    () => (IS_WEB ? {} : { opacity: 1 - progress.value }),
    [progress],
  );
  const themeCollapsedStyle = useAnimatedStyle(
    () => (IS_WEB ? {} : { opacity: progress.value }),
    [progress],
  );
  const contentFade = useMorphPresence(!collapsed);
  const themeExpandedFade = useMorphPresence(!collapsed);
  const themeCollapsedFade = useMorphPresence(collapsed);

  // ---- search ------------------------------------------------------------
  const activateSearch = useCallback(() => {
    if (!mobile) setCollapsed(false);
    setSearchActive(true);
  }, [mobile, setCollapsed]);

  // Dismissing the field from the keyboard or its clear button hands focus back
  // to the search trigger, which mounts in the commit that closes the field.
  const restoreSearchFocus = useRef(false);
  const deactivateSearch = useCallback((restoreFocus: boolean) => {
    setQuery('');
    setSearchActive(false);
    restoreSearchFocus.current = restoreFocus && IS_WEB;
  }, []);
  useEffect(() => {
    if (searchActive || !restoreSearchFocus.current) return;
    restoreSearchFocus.current = false;
    (searchTriggerRef.current as unknown as HTMLElement | null)?.focus?.();
  }, [searchActive]);

  // A press anywhere outside the field closes it (web).
  useEffect(() => {
    if (!IS_WEB || !searchActive || typeof document === 'undefined') return;
    const onOutside = (event: MouseEvent) => {
      const node = searchFieldRef.current as unknown as HTMLElement | null;
      if (event.target instanceof Node && node?.contains(event.target)) return;
      deactivateSearch(false);
    };
    // Registered after the click that opened the field has finished bubbling.
    const timer = setTimeout(() => document.addEventListener('click', onOutside), 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('click', onOutside);
    };
  }, [searchActive, deactivateSearch]);

  // ⌘L / Ctrl+L opens the search (web).
  useEffect(() => {
    if (!IS_WEB || !showSearch || !searchShortcut || typeof window === 'undefined') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLocaleLowerCase() === 'l' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        activateSearch();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activateSearch, searchShortcut, showSearch]);

  // ---- rows --------------------------------------------------------------
  const pressFor = useCallback(
    (item: SidebarNavItem) => sidebarItemAction(item, onNavigate),
    [onNavigate],
  );

  const shownItems = useMemo(
    () => items.filter((item) => matchesQuery(item.label, normalized)),
    [items, normalized],
  );
  const shownSecondary = useMemo(
    () => secondaryItems.filter((item) => matchesQuery(item.label, normalized)),
    [secondaryItems, normalized],
  );

  const renderRow = (item: SidebarNavItem) => {
    const isSelected = selected === item.key;
    const badgeStyle = {
      backgroundColor: isSelected ? palette.badgePrimary : palette.badgeNeutral,
    };
    const badgeTextStyle = {
      color: isSelected ? palette.badgePrimaryForeground : palette.textSecondary,
    };
    return (
      <SidebarItem
        key={item.key}
        icon={item.icon}
        label={item.label}
        style={collapsed ? undefined : item.style}
        href={item.href}
        selected={isSelected}
        collapsed={collapsed}
        onPress={pressFor(item)}
        onLongPress={item.onLongPress}
        shortcut={item.shortcut}
        testID={`sidebar-item-${item.key}`}
        badge={
          item.badge !== undefined ? (
            <Badge content={item.badge} style={badgeStyle} textStyle={badgeTextStyle} />
          ) : undefined
        }
        collapsedBadge={
          // The collapsed square has no room for "152": cap it at "99+".
          item.badge !== undefined ? (
            <Badge
              content={item.badge}
              max={99}
              size="sm"
              style={badgeStyle}
              textStyle={badgeTextStyle}
            />
          ) : undefined
        }
      />
    );
  };

  // ---- chrome ------------------------------------------------------------
  // Three surfaces, one place. `docked` keeps the panel fill and spends its
  // edge on ONE hairline — the side facing the content, its END edge (the
  // nav is the row's first child, so the right in LTR, the left in RTL) — because a column
  // flush to the window has no other edge to draw: a border all the way round
  // would draw two lines nobody can see and one they can.
  const chrome: WebCssStyle =
    surface === 'plain'
      ? { backgroundColor: 'transparent' }
      : surface === 'docked'
        ? {
            backgroundColor: 'transparent',
            borderEndWidth: 1,
            borderEndColor: palette.dockedEdge,
          }
        : {
            ...surfaceStyle(panelShape),
            borderWidth: 1,
            borderColor: palette.panelBorder,
            backgroundColor: 'transparent',
            boxShadow: palette.panelShadow,
          };

  const searchRing = `inset 0 0 0 2px ${palette.searchRing}`;
  const placeholder =
    searchPlaceholder ??
    (flatMobile ? messages.searchPlaceholderCompact : messages.searchPlaceholder);

  const toggleCollapse = () => {
    const expanding = collapsedState;
    if (!expanding) deactivateSearch(false);
    setCollapsed(!collapsedState);
    setSuppressUserHover(expanding);
  };

  const topToolbarControl = hasInlineSearch ? (
    <View
      ref={searchFieldRef}
      style={{
        height: inlineSearchHeight,
        flexDirection: 'row',
        alignItems: 'center',
        overflow: 'hidden',
        borderRadius: borderRadius.full,
        backgroundColor: palette.tertiary,
        ...(searchActive
          ? {
              flex: 1,
              gap: 6,
              paddingInlineStart: (inlineSearchHeight - topToolbarButtonSize) / 2,
              paddingInlineEnd: (inlineSearchHeight - topToolbarButtonSize) / 2,
              boxShadow: searchRing,
            }
          : { width: inlineSearchHeight, justifyContent: 'center' }),
      }}
    >
      <Button
        ref={searchTooltipRef}
        appearance="subtle"
        tone="neutral"
        size="sm"
        density="default"
        iconOnly
        icon={RiSearchLine}
        accessibilityLabel={searchButtonLabel}
        onPress={activateSearch}
        style={{ flexShrink: 0 }}
      />
      {searchActive ? (
        <SearchField
          compact
          palette={palette}
          inputRef={searchInputRef}
          value={query}
          onChangeText={setQuery}
          onDismiss={deactivateSearch}
          placeholder={placeholder}
          label={filterLabel}
          clearLabel={clearSearchLabel}
        />
      ) : null}
    </View>
  ) : mobile ? (
    <Button
      appearance="subtle"
      tone="neutral"
      size="sm"
      density="default"
      iconOnly
      icon={RiCloseLine}
      accessibilityLabel={closeLabel}
      onPress={onClose}
      testID="sidebar-close"
    />
  ) : (
    <Button
      appearance="subtle"
      tone="neutral"
      size="sm"
      density="default"
      iconOnly
      renderLeadingIcon={({ size, color }) => (
        <Animated.View style={sideBarIconStyle}>
          <RiSideBarFill width={size} height={size} fill={color} />
        </Animated.View>
      )}
      accessibilityLabel={collapsed ? expandLabel : collapseLabel}
      aria-expanded={!collapsed}
      disabled={collapseDisabled}
      onPress={toggleCollapse}
      style={{ maxWidth: '100%' }}
      testID="sidebar-collapse"
    />
  );

  const searchButton =
    searchActive && !collapsed ? (
      <View
        ref={searchFieldRef}
        style={{
          width: '100%',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          borderRadius: borderRadius.full,
          backgroundColor: palette.tertiary,
          paddingTop: 8,
          paddingBottom: 8,
          paddingInlineStart: 8,
          paddingInlineEnd: 10,
          boxShadow: searchRing,
        }}
        testID="sidebar-search-field"
      >
        <RiSearchLine width={20} height={20} fill={palette.textSecondary} />
        <SearchField
          palette={palette}
          inputRef={searchInputRef}
          value={query}
          onChangeText={setQuery}
          onDismiss={deactivateSearch}
          placeholder={placeholder}
          label={filterLabel}
          clearLabel={clearSearchLabel}
        />
      </View>
    ) : (
      <AnimatedPressable
        ref={searchTooltipRef}
        {...(IS_WEB ? { dataSet: { bloomSidebar: 'ring' } } : {})}
        role="button"
        accessibilityLabel={searchLabel}
        onPress={activateSearch}
        onHoverIn={searchHover.onIn}
        onHoverOut={searchHover.onOut}
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            height: metrics.row.square,
            paddingTop: metrics.row.paddingVertical,
            paddingBottom: metrics.row.paddingVertical,
            overflow: 'hidden',
            borderRadius: borderRadius.full,
            backgroundColor: searchHover.state ? palette.searchHover : palette.tertiary,
            '--bloom-sidebar-ring': palette.ring,
          } as WebCssStyle,
          searchGapStyle,
          searchInset,
        ]}
        testID="sidebar-search"
      >
        <Animated.View
          style={[
            { flexDirection: 'row', alignItems: 'center', minWidth: 0, flex: 1 },
            searchGapStyle,
          ]}
        >
          <View style={{ flexShrink: 0 }}>
            <RiSearchLine
              width={metrics.row.icon}
              height={metrics.row.icon}
              fill={palette.textSecondary}
            />
          </View>
          <Collapsible collapsed={collapsed}>
            <Text variant="body-medium" numberOfLines={1} style={{ color: palette.textSecondary }}>
              {searchLabel}
            </Text>
          </Collapsible>
        </Animated.View>
        {searchShortcutLabel ? (
          <Collapsible collapsed={collapsed}>
            <Kbd>{searchShortcutLabel}</Kbd>
          </Collapsible>
        ) : null}
      </AnimatedPressable>
    );

  // Per section: its rows that match (a row with matches below it stays, with
  // them), and its folders — a folder matching the query keeps every row,
  // otherwise only its matching rows. A section with nothing left is not drawn,
  // unless it has a status to show and no query is set.
  const shownSections = useMemo(
    () =>
      sections.flatMap((section) => {
        const items = filterTreeItems(section.items ?? [], normalized);
        const folders = (section.folders ?? []).flatMap((folder) => {
          if (!normalized || matchesQuery(folder.label, normalized)) return [folder];
          const matching = folder.items.filter((item) => matchesQuery(item.label, normalized));
          return matching.length ? [{ ...folder, items: matching }] : [];
        });
        const status =
          !normalized && (section.loading || section.error != null || section.emptyLabel != null);
        return items.length || folders.length || status
          ? [{ section, items, folders, nests: anyExpandable(section.items ?? []) }]
          : [];
      }),
    [sections, normalized],
  );
  // Touch drags scroll the viewport near its edges, and read how far it went.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const nothingMatches =
    shownItems.length === 0 &&
    shownSecondary.length === 0 &&
    shownSections.length === 0 &&
    content == null &&
    !collapsed;
  const hasTree = hasSections || content != null;

  // A fresh closure here would re-render the memoised switcher on every
  // keystroke in the quick-search field.
  const handleModeChange = useCallback((key: string) => onModeChange?.(key), [onModeChange]);

  const modeSwitcher =
    modes && modes.length > 0 ? (
      <SidebarModeSwitcher
        modes={modes}
        presentation={modesPresentation}
        value={mode ?? modes[0]!.key}
        onValueChange={handleModeChange}
        collapsed={collapsed}
        accessibilityLabel={modesLabel}
        testID={testID ? `${testID}-modes` : 'sidebar-modes'}
      />
    ) : null;

  const accountMenu =
    teamLeads || account ? (
      <View
        style={{
          minWidth: 0,
          flexShrink: 1,
          display: flatMobile && searchActive ? 'none' : 'flex',
          maxWidth: 190,
        }}
      >
        {teamLeads ? (
          <SidebarTeamMenu
            team={team}
            form="switcher"
            collapsed={collapsed}
            suppressHover={suppressUserHover}
            onHoverSuppressionEnd={() => setSuppressUserHover(false)}
            avatarBackground={plain ? palette.avatarFlat : undefined}
            testID="sidebar-team"
          />
        ) : account ? (
          <SidebarUserMenu
            account={account}
            collapsed={collapsed}
            suppressHover={suppressUserHover}
            onHoverSuppressionEnd={() => setSuppressUserHover(false)}
            avatarBackground={plain ? palette.avatarFlat : undefined}
            testID="sidebar-account"
          />
        ) : null}
      </View>
    ) : null;

  // Keep the same children mounted while the top toolbar changes from a row to a
  // column. Numeric positions share the panel clock, including reversals.
  const placed = resolveSidebarArrangement(contentAlignment, arrangement);
  // The logo and its account menu move into the centred group only where the panel draws its own
  // top toolbar row: a consumer's `topToolbar` replaces the row, and the mobile drawer keeps its own.
  const identityGrouped =
    !mobile && topToolbar == null && Boolean(logo || accountMenu) && placed.logo === 'group';
  const topToolbarRowStyle = mobile ? { minHeight: 44 } : [topToolbarGeometry, { minHeight: 0 }];
  const topToolbarLayout = {
    root: topToolbarRowStyle,
    row: topToolbarRowStyle,
    start: [
      morphingTopToolbar && { position: 'absolute' as const, insetInlineStart: 0 },
      mobileSearch && hasLogo && { display: 'none' as const },
      topToolbarIdentityGeometry,
    ],
    actions: morphingTopToolbar
      ? { position: 'absolute' as const, inset: 0 }
      : mobileSearch
        ? { flex: 1, minWidth: 0 }
        : undefined,
  };
  const defaultTopToolbarTitle =
    identityGrouped || (mobileSearch && logo) ? undefined : logo ? (
      <SidebarLogoView logo={logo} collapsed={collapsed} testID="sidebar-logo" />
    ) : (
      accountMenu
    );
  const topToolbarRow = (
    <>
      <EmbeddedTopToolbarLayout.Provider value={topToolbarLayout}>
        <TopToolbar
          presentation="bar"
          density="compact"
          title={topToolbarContext ? topToolbarContext.title : defaultTopToolbarTitle}
          leading={topToolbarContext?.leading}
          actions={
            <>
              {topToolbarContext?.actions}
              {!topToolbarContext && inlineModes ? (
                <View
                  style={
                    morphingTopToolbar
                      ? {
                          position: 'absolute',
                          insetInlineEnd: topToolbarButtonSize + 8,
                          top: hasLogo ? 4 : 0,
                        }
                      : undefined
                  }
                >
                  {modeSwitcher}
                </View>
              ) : null}
              <Animated.View
                testID="sidebar-top-toolbar-control"
                style={[
                  morphingTopToolbar && {
                    position: 'absolute',
                    alignItems: 'center',
                    height: topToolbarButtonSize,
                  },
                  mobileSearch && { flex: 1, minWidth: 0 },
                  topToolbarControlGeometry,
                ]}
              >
                {topToolbarControl}
              </Animated.View>
            </>
          }
          onBack={null}
          titleReveal="always"
          sticky={false}
          safeArea={false}
          testID="sidebar-top-toolbar"
        />
      </EmbeddedTopToolbarLayout.Provider>
      {!identityGrouped && logo ? accountMenu : null}
    </>
  );

  const treeView = shownSections.map(({ section, items: sectionItems, folders, nests }) => (
    <SidebarTreeSection
      key={section.key ?? section.label}
      section={section}
      items={sectionItems}
      folders={folders}
      searching={normalized.length > 0}
      nests={nests}
      selectedTreeItem={selectedTreeItem}
      onTreeItemPress={onTreeItemPress}
      palette={palette}
    />
  ));

  // Anything grouped is centred with the destinations in the room above the persistent bottom toolbar;
  // what is not stays pinned (the controls at the top, the bottom toolbar at the bottom).
  const { centred } = placed;
  const actionPlacement =
    arrangement?.primaryAction ?? (primaryActionPlacement === 'top' ? 'top' : placed.primaryAction);
  const primaryActionNode = primaryAction ? (
    <SidebarPrimaryAction
      action={primaryAction}
      collapsed={collapsed}
      placement={actionPlacement === 'top' ? 'top' : undefined}
      testID={testID ? `${testID}-primary-action` : undefined}
    />
  ) : null;
  const identityNode = identityGrouped ? (
    <Animated.View style={[{ width: '100%', gap: 12, paddingBottom: 12 }, scrollInsets]}>
      {logo ? (
        <SidebarLogoView logo={logo} collapsed={collapsed} testID="sidebar-logo" />
      ) : (
        accountMenu
      )}
      {logo ? accountMenu : null}
    </Animated.View>
  ) : null;
  const topToolbarNode = (
    <Animated.View
      testID={`${testID ?? 'sidebar'}-fixed-top-toolbar`}
      style={[
        {
          width: '100%',
          gap: 12,
          paddingTop: Math.max(expandedPadding, windowControlsRoom),
          paddingBottom: 12,
        },
        scrollInsets,
      ]}
    >
      {topToolbar != null
        ? typeof topToolbar === 'function'
          ? topToolbar({ collapsed })
          : topToolbar
        : topToolbarRow}
      {typeof toolbar === 'function' ? toolbar({ collapsed }) : toolbar}
      {actionPlacement === 'top' ? primaryActionNode : null}
      {inlineModes ? null : modeSwitcher}
      {showSearch && !flatMobile ? searchButton : null}
    </Animated.View>
  );
  const mainRegion = (
    <Animated.View
      testID={`${testID ?? 'sidebar'}-main-region`}
      style={[
        {
          width: '100%',
          flexGrow: centred ? 0 : 1,
          paddingBottom: 8,
          gap: hasSections ? 24 : 0,
        },
        scrollInsets,
      ]}
    >
      {shownItems.length > 0 || !hasTree ? (
        <Animated.View
          collapsable={false}
          role="navigation"
          style={[{ width: '100%', gap: 4 }, !hasTree && navInset]}
        >
          {nothingMatches && !hasTree ? (
            <Text
              variant="body-regular"
              style={{
                paddingLeft: 8,
                paddingRight: 8,
                paddingTop: 12,
                paddingBottom: 12,
                color: palette.textTertiary,
              }}
            >
              {noResultsLabel}
            </Text>
          ) : (
            shownItems.map(renderRow)
          )}
        </Animated.View>
      ) : null}
      {onboarding && !collapsed ? (
        <SidebarOnboardingCard
          {...onboarding}
          testID={onboarding.testID ?? `${testID ?? 'sidebar'}-onboarding`}
        />
      ) : null}
      {!collapsed ? beforeTree : null}
      {collapsed || shownSections.length === 0 ? null : onTreeItemDrop ? (
        <TreeDragProvider
          sections={sections}
          onDrop={onTreeItemDrop}
          movedLabel={messages.moved}
          scrollRef={scrollRef}
        >
          {treeView}
        </TreeDragProvider>
      ) : (
        treeView
      )}
      {content != null ? (
        <Animated.View
          testID={`${testID ?? 'sidebar'}-content`}
          pointerEvents={collapsed ? 'none' : 'auto'}
          aria-hidden={collapsed}
          accessibilityElementsHidden={collapsed}
          importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
          {...(IS_WEB && collapsed ? { inert: true } : {})}
          ref={contentFade.ref}
          style={[{ overflow: 'hidden', flexShrink: 0 }, contentMorph, contentFade.style]}
        >
          <Animated.View onLayout={onContentLayout} style={contentWidth}>
            {content}
          </Animated.View>
        </Animated.View>
      ) : null}
      {nothingMatches && hasTree ? (
        <Text
          variant="body-regular"
          style={{ paddingLeft: 8, paddingRight: 8, color: palette.textTertiary }}
        >
          {noResultsLabel}
        </Text>
      ) : null}
    </Animated.View>
  );

  const sidebar = (
    <SidebarSizeProvider value={size}>
      <SidebarGeometryProvider value={geometry}>
        <CollapseProvider value={progress}>
          <AnimatedPanelView
            collapsable={false}
            {...dirProps}
            role="complementary"
            accessibilityLabel={accessibilityLabel}
            onLayout={onPanelLayout}
            testID={testID}
            style={[
              {
                height: '100%',
                flexShrink: 0,
                flexDirection: 'column',
                overflow: surface === 'plain' ? 'hidden' : 'visible',
              },
              chrome,
              panelStyle,
              style,
              paintsSurface ? { backgroundColor: 'transparent' } : undefined,
              surfaceFillVars(publishedPaint),
            ]}
          >
            {paintsSurface ? (
              <SurfacePaint
                testID={testID ? `${testID}-paint` : undefined}
                fill={surfaceFill}
                paintFill={materialRecipe.paint.paintFill}
                shape={{ curve: panelShape.curve }}
                radius={customSurface?.borderRadius ?? (surface === 'card' ? panelShape.radius : 0)}
              />
            ) : null}
            {windowControlsRoom > 0 ? (
              <WindowDragRegion
                testID={`${testID ?? 'sidebar'}-window-band`}
                style={{
                  position: 'absolute',
                  top: 0,
                  height: windowControlsRoom,
                  insetInlineStart: 0,
                  insetInlineEnd: 0,
                }}
              />
            ) : null}
            <SidebarScrollArea
              ref={scrollRef}
              scrollbarSide={scrollbarSide}
              onScroll={onScroll}
              testID={`${testID ?? 'sidebar'}-scroll`}
              fadeColor={publishedFill ? publishedPaint : parentRecipe.paint}
              style={{
                flex: 1,
                minHeight: 0,
                borderRadius:
                  customSurface?.borderRadius ?? (surface === 'card' ? panelShape.radius : 0),
                overflow: 'hidden',
              }}
              contentContainerStyle={{ flexGrow: 1 }}
              stickyHeader={topToolbarNode}
              stickyFooter={
                <Animated.View
                  testID={`${testID ?? 'sidebar'}-sticky-bottom-toolbar`}
                  style={[
                    {
                      width: '100%',
                      gap: 12,
                      paddingTop: hasTree ? 12 : 0,
                      paddingBottom: expandedPadding,
                    },
                    scrollInsets,
                  ]}
                >
                  {actionPlacement === 'bottom' ? primaryActionNode : null}
                  {showThemeToggle ? (
                    <Animated.View
                      testID="sidebar-theme-morph"
                      style={[{ position: 'relative', overflow: 'hidden' }, themeGeometry]}
                    >
                      <Animated.View
                        pointerEvents={collapsed ? 'none' : 'auto'}
                        aria-hidden={collapsed}
                        accessibilityElementsHidden={collapsed}
                        importantForAccessibility={collapsed ? 'no-hide-descendants' : 'auto'}
                        {...(IS_WEB && collapsed ? { inert: true } : {})}
                        ref={themeExpandedFade.ref}
                        style={[
                          { position: 'absolute', insetInlineStart: 0, top: 0 },
                          themeExpandedStyle,
                          themeExpandedFade.style,
                        ]}
                      >
                        <ThemeToggle
                          variant="sidebar-segmented"
                          style={plain ? { backgroundColor: palette.panel } : undefined}
                        />
                      </Animated.View>
                      <Animated.View
                        pointerEvents={collapsed ? 'auto' : 'none'}
                        aria-hidden={!collapsed}
                        accessibilityElementsHidden={!collapsed}
                        importantForAccessibility={collapsed ? 'auto' : 'no-hide-descendants'}
                        {...(IS_WEB && !collapsed ? { inert: true } : {})}
                        ref={themeCollapsedFade.ref}
                        style={[
                          { position: 'absolute', left: 0, right: 0, top: 0 },
                          themeCollapsedStyle,
                          themeCollapsedFade.style,
                        ]}
                      >
                        <ThemeToggle collapsed style={{ alignSelf: 'center' }} />
                      </Animated.View>
                    </Animated.View>
                  ) : null}
                  {shownSecondary.length > 0 ? (
                    <Animated.View
                      collapsable={false}
                      role="navigation"
                      style={[{ width: '100%', gap: 4 }, navInset]}
                    >
                      {shownSecondary.map(renderRow)}
                    </Animated.View>
                  ) : null}
                  {plan ? (
                    <SidebarPlanCard
                      plan={plan}
                      collapsed={collapsed}
                      style={plain ? { backgroundColor: palette.panel } : undefined}
                      testID="sidebar-plan"
                    />
                  ) : team && !teamLeads ? (
                    <SidebarTeamMenu
                      team={team}
                      collapsed={collapsed}
                      style={plain ? { backgroundColor: palette.panel } : undefined}
                      testID="sidebar-team"
                    />
                  ) : null}
                  {teamLeads && account ? (
                    <SidebarUserMenu
                      account={account}
                      form="card"
                      collapsed={collapsed}
                      style={plain ? { backgroundColor: palette.panel } : undefined}
                      testID="sidebar-account"
                    />
                  ) : null}
                  {bottomToolbar != null ? (
                    <View
                      testID={testID ? `${testID}-bottom-toolbar` : 'sidebar-bottom-toolbar'}
                      style={{ width: '100%', flexShrink: 0 }}
                    >
                      {typeof bottomToolbar === 'function'
                        ? bottomToolbar({ collapsed })
                        : bottomToolbar}
                    </View>
                  ) : null}
                </Animated.View>
              }
            >
              <View style={{ flexGrow: 1, justifyContent: centred ? 'center' : undefined }}>
                {identityNode}
                {mainRegion}
                {actionPlacement === 'group' ? (
                  <Animated.View style={[{ width: '100%' }, scrollInsets]}>
                    {primaryActionNode}
                  </Animated.View>
                ) : null}
              </View>
            </SidebarScrollArea>
          </AnimatedPanelView>
        </CollapseProvider>
      </SidebarGeometryProvider>
    </SidebarSizeProvider>
  );
  return (
    <SidebarPaintContext.Provider value={palette}>
      {paletteRecipe.sheet}
      {materialRecipe.sheet}
      {parentRecipe.sheet}
      {publishedFill ? (
        <SurfaceLevelProvider
          level={plain ? parentLevel : 1}
          fill={publishedFill}
          fillModes={{
            light: materialRecipe.light.publishedFill,
            dark: materialRecipe.dark.publishedFill,
            resolvePreset: (preset, mode) =>
              materialRecipe.resolvePreset(preset, mode).publishedFill,
          }}
        >
          {sidebar}
        </SurfaceLevelProvider>
      ) : (
        sidebar
      )}
    </SidebarPaintContext.Provider>
  );
};

// Two component types, so switching `variant` remounts instead of changing the hook order.
const SidebarComponent: React.FC<SidebarProps> = ({ variant = 'panel', ...props }) => {
  // Above the variant split: one binding whichever form the navigation takes.
  useSidebarShortcuts(props);
  return variant === 'rail' ? <SidebarRail {...props} /> : <SidebarPanel {...props} />;
};

export const Sidebar = memo(SidebarComponent);
Sidebar.displayName = 'Sidebar';
