import { GlyphAttention } from './GlyphAttention';
import { resolveButtonOverrides } from './shared';
import { Group } from './Group';
import { useGroupedButton } from './use-grouped-button';
import { ButtonGroupContext } from './context';
import { useFontScale } from '../hooks/use-font-scale';
import { useLensFrame, withLens } from '../floating/lens/lens-frame';
import { useLensOriginReporter } from '../floating/lens/use-lens-menu';
import { compositeOnto } from '../surface/shared';
import { useControlMaterial, useFloatingControl } from '../floating/lens/lens-material';
import { useInLensBase } from '../floating/lens/native-lens';
import { useSurfaceLayer } from '../surface/use-surface-layer';
import React, {
  type ComponentRef,
  forwardRef,
  useMemo,
  useRef,
  useEffect,
  memo,
  createContext,
  useContext,
} from 'react';
import { resolveIconSlot } from '../icons/render-icon';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { openExternal, openHref } from '../hooks/link-activation';
import { SurfacePaint } from '../surface/SurfacePaint';

import { useBloomAppearance, useBloomControlDensity } from '../appearance/context';
import { useTouchInput } from '../styles/pointer';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography/Typography';
import { textOf } from '../typography/DescriptionSource';
import { useDescribedByHint } from '../hooks/use-described-by-hint';
import { useInteractionState } from '../hooks/use-interaction-state';
import {
  BUTTON_RADIUS,
  BUTTON_SHADOW,
  floatingControlSize,
  ICON_BUTTON_ICON_SIZE,
  LINK_BUTTON_GAP,
  isIconComponent,
  resolveLinkButtonPalette,
  resolveButtonGeometry,
  resolveButtonPalette,
  resolveButtonUnderline,
  type ButtonResolvedSize,
} from './shared';
import type { ButtonProps } from './types';

/** Raw text descendants need a native Text host; layout content stays unwrapped. */
function isTextContent(node: React.ReactNode): boolean {
  if (
    node == null ||
    typeof node === 'boolean' ||
    typeof node === 'string' ||
    typeof node === 'number'
  )
    return true;
  if (Array.isArray(node)) return node.every(isTextContent);
  return (
    React.isValidElement<{ children?: React.ReactNode }>(node) &&
    node.type === React.Fragment &&
    isTextContent(node.props.children)
  );
}

/** Keep contiguous labels together so the button's gap only separates layout nodes. */
function renderTextContent(
  node: React.ReactNode,
  wrap: (text: React.ReactNode) => React.ReactNode,
): React.ReactNode {
  if (isTextContent(node)) return wrap(node);
  const result: React.ReactNode[] = [];
  let run: React.ReactNode[] = [];
  let runKey = '';
  const flush = () => {
    if (run.length) result.push(<React.Fragment key={runKey}>{wrap(run)}</React.Fragment>);
    run = [];
  };
  const visit = (children: React.ReactNode, path: string) => {
    React.Children.toArray(children).forEach((child, index) => {
      const key = `${path}/${React.isValidElement(child) ? (child.key ?? index) : index}`;
      if (
        React.isValidElement<{ children?: React.ReactNode }>(child) &&
        child.type === React.Fragment
      ) {
        visit(child.props.children, key);
      } else if (typeof child === 'string' || typeof child === 'number') {
        if (!run.length) runKey = key;
        run.push(child);
      } else {
        flush();
        result.push(<React.Fragment key={key}>{child}</React.Fragment>);
      }
    });
  };
  visit(node, 'content');
  flush();
  return result;
}

export type {
  ButtonProps,
  ButtonSize,
  ButtonFocusEvent,
  ButtonHoverEvent,
  ButtonIconComponent,
} from './types';
import type { MemoRefComponent } from '../styles/native-refs';

/**
 * Native fork of the button. Geometry and every state's colours come
 * from `./shared`, the same table `Button.web.tsx` reads.
 *
 */

/**
 * Vertical slack that brings each size's native touch target up to 44dp — the
 * floor `Checkbox` derives its own slack from, and the one Apple's HIG asks for.
 * Pinned as literals rather than derived from the height, because a value
 * computed from the thing it is checked against is checked by nothing:
 * `Button.test.tsx` asserts `height + 2 × top >= 44` for every size.
 *
 * Horizontal slack is deliberately ZERO — side slack is what makes two buttons
 * in a row steal each other's presses. Square buttons keep all-round slop.
 *
 * Native only: react-native-web drops `hitSlop`.
 */
const SIZE_HIT_SLOP = {
  xs: { top: 10, bottom: 10, left: 0, right: 0 },
  sm: { top: 6, bottom: 6, left: 0, right: 0 },
  md: { top: 4, bottom: 4, left: 0, right: 0 },
  lg: { top: 0, bottom: 0, left: 0, right: 0 },
} as const satisfies Record<ButtonResolvedSize, NonNullable<ButtonProps['hitSlop']>>;

/** The least room a label keeps above and below its line box inside a button, together (4 + 4). */
const LABEL_MIN_ROOM = 8;

/**
 * A content button's height at a system font scale: its size's height, or its label's scaled line box plus
 * `LABEL_MIN_ROOM` once that is taller. A fixed height, not a minimum, so a row parent's default
 * `alignItems: 'stretch'` never stretches a button to its neighbour's height.
 */
export function scaledButtonHeight(height: number, lineHeight: number, fontScale: number): number {
  const scale = Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1;
  return Math.max(height, Math.ceil(lineHeight * scale) + LABEL_MIN_ROOM);
}

/** The largest font scale whose line box still fits a fixed-height button's label. */
export function maxLabelScale(height: number, lineHeight: number): number {
  return Math.max(1, (height - LABEL_MIN_ROOM) / lineHeight);
}

/** A link hugs its 16–20px line box, so it needs the most vertical slack. */
const LINK_HIT_SLOP = { top: 12, bottom: 12, left: 0, right: 0 } as const;

const SQUARE_HIT_SLOP = {
  xs: { top: 10, bottom: 10, left: 10, right: 10 },
  sm: { top: 6, bottom: 6, left: 6, right: 6 },
  md: { top: 4, bottom: 4, left: 4, right: 4 },
  lg: { top: 0, bottom: 0, left: 0, right: 0 },
} as const satisfies Record<ButtonResolvedSize, NonNullable<ButtonProps['hitSlop']>>;

type HitSlop = { top: number; bottom: number; left: number; right: number };

/**
 * Android's floor is 48dp (Material), 4dp above the 44 the tables above reach —
 * so on Android every target grows 2dp at its top and bottom: `lg` (44dp tall,
 * no slack) reaches 48, and every smaller size clears 48 the same way. Squares
 * also grow 2dp at the sides, since they already take all-round slack; row
 * buttons and links do not, because side slack steals presses from a
 * neighbour. Two stacked buttons keep 4dp of every 8dp gap between them.
 */
const ANDROID_TARGET_EXTRA = 2;

function growVertical(slop: HitSlop): HitSlop {
  return {
    ...slop,
    top: slop.top + ANDROID_TARGET_EXTRA,
    bottom: slop.bottom + ANDROID_TARGET_EXTRA,
  };
}

function growAllRound(slop: HitSlop): HitSlop {
  return {
    top: slop.top + ANDROID_TARGET_EXTRA,
    bottom: slop.bottom + ANDROID_TARGET_EXTRA,
    left: slop.left + ANDROID_TARGET_EXTRA,
    right: slop.right + ANDROID_TARGET_EXTRA,
  };
}

function mapSizes(
  table: Record<ButtonResolvedSize, HitSlop>,
  grow: (slop: HitSlop) => HitSlop,
): Record<ButtonResolvedSize, HitSlop> {
  return { xs: grow(table.xs), sm: grow(table.sm), md: grow(table.md), lg: grow(table.lg) };
}

const ANDROID_SIZE_HIT_SLOP = mapSizes(SIZE_HIT_SLOP, growVertical);
const ANDROID_SQUARE_HIT_SLOP = mapSizes(SQUARE_HIT_SLOP, growAllRound);
const ANDROID_LINK_HIT_SLOP = growVertical(LINK_HIT_SLOP);

// ---------------------------------------------------------------------------
//  The button renders ONE node — the same shape the web fork renders (one
//  `<button>`), so a caller's layout `style` lands on the box its parent lays
//  out.
// ---------------------------------------------------------------------------

/** Exactly the prop surface `Button` hands to the pressable. */
type ButtonPressableProps = Pick<
  PressableProps,
  | 'accessibilityActions'
  | 'accessibilityHint'
  | 'accessibilityLabel'
  | 'accessibilityRole'
  | 'role'
  | 'accessibilityState'
  | 'aria-valuemax'
  | 'aria-valuemin'
  | 'aria-valuenow'
  | 'aria-valuetext'
  | 'onAccessibilityAction'
  | 'disabled'
  | 'hitSlop'
  | 'onFocus'
  | 'onBlur'
  | 'onHoverIn'
  | 'onHoverOut'
  | 'onPress'
  | 'onLongPress'
  | 'onLayout'
  | 'accessibilityElementsHidden'
  | 'importantForAccessibility'
  | 'onPressIn'
  | 'onPressOut'
  | 'testID'
> & {
  children?: React.ReactNode;
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
  baseStyle?: StyleProp<ViewStyle>;
  'aria-hidden'?: boolean;
  'aria-expanded'?: boolean;
  'aria-pressed'?: boolean;
  'aria-current'?: ButtonProps['aria-current'];
};

const CONTENT_TEXT_KEYS = [
  'color',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'textDecorationLine',
] as const;

const ContentStyleContext = createContext<{ text?: TextStyle; layout?: ViewStyle }>({});

// Resolve utilities without mixing Bloom's defaults into their input. The
// defaults are merged only after interop, so caller classes have final say.
const ButtonPressable = forwardRef<ComponentRef<typeof View>, ButtonPressableProps>(
  function ButtonPressable({ baseStyle, style, children, interactive = true, ...props }, ref) {
    const resolved = StyleSheet.flatten(style) as TextStyle | undefined;
    const layout: TextStyle = { ...resolved };
    const text: TextStyle = {};
    // Read a copy: the CSS resolver can share its cached style objects with
    // other controls. Moving properties out of that cache changes their styles.
    for (const key of CONTENT_TEXT_KEYS) {
      if (resolved?.[key] !== undefined) Object.assign(text, { [key]: resolved[key] });
      delete layout[key];
    }
    // Keep the persistent content wrapper in a column host. Stretch owns its
    // width and vertical growth fills a definite button height. Growing the
    // wrapper horizontally makes RN's compatibility Yoga mode measure a wrapped
    // row as one full-width button per line, despite correct final positions.
    // Caller direction/alignment belong to the content slots below.
    const hostStyle: StyleProp<ViewStyle> = [
      baseStyle,
      layout,
      { flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
    ];
    const content = (
      <ContentStyleContext.Provider value={{ text, layout }}>
        {children}
      </ContentStyleContext.Provider>
    );
    if (!interactive) {
      return (
        <View
          ref={ref}
          onLayout={props.onLayout}
          style={hostStyle}
          pointerEvents="none"
          focusable={false}
          accessible={!!props.accessibilityLabel}
          role={props.accessibilityLabel ? 'img' : undefined}
          accessibilityLabel={props.accessibilityLabel}
          aria-hidden={props['aria-hidden'] ?? !props.accessibilityLabel}
          accessibilityElementsHidden={props.accessibilityElementsHidden}
          importantForAccessibility={props.importantForAccessibility}
          testID={props.testID}
        >
          {content}
        </View>
      );
    }
    return (
      <Pressable {...props} ref={ref} style={hostStyle}>
        {content}
      </Pressable>
    );
  },
);

function ButtonContent({
  loading,
  gap,
  ownHeight,
  children,
}: {
  loading: boolean;
  gap: number;
  /** The button has a height of its own (its size's), which the content fills. */
  ownHeight: boolean;
  children: (style: TextStyle) => React.ReactNode;
}) {
  const { text, layout } = useContext(ContentStyleContext);
  // The content grows vertically only into a height the button has: its size's, or one the caller
  // gives it. A button that is its label's line box (LinkButton) has none, and growing there lets
  // React Native's classic Yoga stretch the content to whatever height is available to the button
  // (a LinkButton in a column became thousands of points tall on a native host).
  const fills =
    ownHeight ||
    layout?.height !== undefined ||
    layout?.minHeight !== undefined ||
    layout?.flex !== undefined ||
    layout?.flexGrow !== undefined;
  const contentLayout = layout && {
    ...(layout.flexDirection !== undefined && { flexDirection: layout.flexDirection }),
    ...(layout.flexWrap !== undefined && { flexWrap: layout.flexWrap }),
    ...(layout.alignItems !== undefined && { alignItems: layout.alignItems }),
    ...(layout.justifyContent !== undefined && { justifyContent: layout.justifyContent }),
    ...(layout.gap !== undefined && { gap: layout.gap }),
    ...(layout.rowGap !== undefined && { rowGap: layout.rowGap }),
    ...(layout.columnGap !== undefined && { columnGap: layout.columnGap }),
  };
  return (
    <View
      pointerEvents={loading ? 'none' : undefined}
      style={[
        styles.content,
        !fills && styles.contentHugs,
        { gap },
        contentLayout,
        loading && { opacity: 0 },
      ]}
    >
      {/* Preserve the original descendants as the accessible name while busy. */}
      {children(text ?? {})}
    </View>
  );
}

function ButtonLoading({
  color,
  fallback,
  children,
}: {
  color?: string;
  fallback: string;
  children?: React.ReactNode;
}) {
  const { text } = useContext(ContentStyleContext);
  return (
    <View
      pointerEvents="none"
      style={styles.loadingOverlay}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {children === undefined ? (
        <ActivityIndicator size="small" color={color ?? text?.color ?? fallback} />
      ) : (
        children
      )}
    </View>
  );
}

const ButtonComponent = forwardRef<ComponentRef<typeof View>, ButtonProps>(
  function ButtonComponent(props, ref) {
    const {
      onPress,
      onFocus,
      onBlur,
      onHoverIn,
      onHoverOut,
      onLayout,
      'aria-hidden': ariaHidden,
      'aria-busy': ariaBusy,
      interactive = true,
      accessibilityElementsHidden,
      importantForAccessibility,
      colors: colorsProp,
      inverted = false,
      color,
      hoverColor,
      activeColor,
      activeHoverColor,
      fill,
      hoverFill,
      ring,
      disabledOpacity,
      grow = false,
      paddingHorizontal,
      attention,
      decoration,
      loadingIndicator,
      material: materialProp,
      onLongPress,
      onPressIn,
      onPressOut,
      children: childrenProp,
      disabled = false,
      pressed: togglePressed,
      stopPropagation = false,
      appearance: appearanceProp,
      tone: toneProp,
      size: requestedSize,
      density: densityProp,
      style,
      textStyle,
      icon,
      iconSize: iconSizeProp,
      leading,
      trailing,
      leadingIcon: LeadingIcon,
      trailingIcon: TrailingIcon,
      renderLeadingIcon,
      renderTrailingIcon,
      iconOnly = false,
      wide = false,
      linkTone,
      underline,
      textVariant,
      numberOfLines,
      href,
      target,
      loading = false,
      loadingColor,
      accessibilityLabel,
      accessibilityHint,
      accessibilityRole,
      accessibilityValue,
      accessibilityActions,
      onAccessibilityAction,
      hitSlop,
      testID,
      'aria-current': ariaCurrent,
      'aria-expanded': ariaExpanded,
      'aria-haspopup': ariaHasPopup,
      tabIndex,
    } = useGroupedButton(props);
    const theme = useTheme();
    const colors =
      colorsProp ??
      (inverted
        ? { background: theme.colors.text, foreground: theme.colors.background }
        : undefined);
    // A tooltip around the button is its help on native, said after it as a Mac's
    // help tag is, unless it says the button's own name (a dock icon's tooltip).
    const hint = useDescribedByHint({
      hint: accessibilityHint,
      name: accessibilityLabel ?? textOf(typeof childrenProp === 'function' ? null : childrenProp),
    });
    const layer = useSurfaceLayer();
    const appearance = appearanceProp ?? 'solid';
    const regionMaterial = useControlMaterial();
    const material = materialProp ?? regionMaterial;
    const touch = useTouchInput();
    // A floating control (on the lens) is the floating size, whatever its caller says: 44 under a
    // finger, 36 in a window a pointer drives (`floatingControlSize`; its target comes back through
    // `hitSlop`).
    const floating = useFloatingControl(materialProp);
    const sizeProp = floating ? floatingControlSize(touch) : requestedSize;
    // A member of a floating group is chrome too: its group decides its size.
    const groupFloating = useContext(ButtonGroupContext)?.floating ?? false;
    const fontScale = useFontScale();
    const { size, tone } = useBloomAppearance(
      { size: typeof sizeProp === 'number' ? undefined : sizeProp, tone: toneProp },
      { size: 'md', tone: 'accent' },
    );
    const density = useBloomControlDensity(densityProp);
    const geometry = resolveButtonGeometry(
      typeof sizeProp === 'number' ? sizeProp : size,
      textVariant,
      density,
      touch,
    );
    const isSquare = !grow && (iconOnly || (icon != null && childrenProp == null));
    const isIconVariant = isSquare;
    const isLink = appearance === 'plain' && (href != null || linkTone != null);
    // Large text: a content button keeps its size's height as a floor and grows with its label's line
    // box, which the system font scale multiplies, so its label is never clipped (Apple's content grows
    // with Dynamic Type). Chrome (a floating control, a member of a floating group) and a square
    // icon button keep their height, and their label stops scaling where it would leave the box.
    const scalesWithText = !floating && !groupFloating && !isSquare && !isLink;
    const height = scalesWithText
      ? scaledButtonHeight(geometry.height, geometry.lineHeight, fontScale)
      : geometry.height;
    const labelMaxScale = scalesWithText
      ? undefined
      : maxLabelScale(geometry.height, geometry.lineHeight);
    const isInteractionBlocked = !interactive || disabled || loading;
    const iconSize =
      typeof iconSizeProp === 'number' && Number.isFinite(iconSizeProp) && iconSizeProp > 0
        ? iconSizeProp
        : isIconVariant
          ? density === 'compact' || typeof sizeProp === 'number'
            ? geometry.iconSize
            : ICON_BUTTON_ICON_SIZE[size]
          : geometry.iconSize;
    const inLensBase = useInLensBase();
    const palette = useMemo(
      () =>
        resolveButtonOverrides(
          isLink && linkTone != null && toneProp == null
            ? resolveLinkButtonPalette(theme, linkTone)
            : resolveButtonPalette(appearance, theme, tone, colors, layer.fill, material),
          {
            color,
            hoverColor,
            activeColor,
            activeHoverColor,
            fill,
            hoverFill,
            ring,
            disabledOpacity,
          },
        ),
      [
        appearance,
        theme,
        tone,
        toneProp,
        isLink,
        linkTone,
        colors,
        layer.fill,
        material,
        color,
        hoverColor,
        activeColor,
        activeHoverColor,
        fill,
        hoverFill,
        ring,
        disabledOpacity,
      ],
    );
    const underlineMode = resolveButtonUnderline(isLink, underline);
    // Where the device has the lens, every button with a material is drawn by it: one material for
    // every button. In a floating region (`material="lens"`) the window draws it over what moves
    // behind; anywhere else it is drawn in its place, against the surface it sits on, as a feed's ⋯.
    const frame = useLensFrame(
      material === 'lens' || (material === 'surface' && palette.rest.surface === true),
      style,
    );
    // On the lens (its own or an enclosing base's) the engine draws the shadow and rim.
    const onLens = inLensBase || frame.lens;

    // Pressed state drives the ACTIVE palette. Tracked through state rather than
    // Pressable's function-form `style`, which NativeWind's css-interop swallows
    // (dropping every base style with it).
    const { state: pressed, onIn: onPressedIn, onOut: onPressedOut } = useInteractionState();
    // Hover exists on this fork too: a react-native-web (Metro-web) consumer
    // renders THIS file, and `linkTone="text"` is the first tone whose hover
    // changes the foreground rather than only a background the web fork's
    // stylesheet owned. On a real device no hover event is ever dispatched, so
    // `hovered` stays false and nothing about native changes.
    const { state: hovered, onIn: onHoveredIn, onOut: onHoveredOut } = useInteractionState();

    // No press scale: a 0.98 scale-down was deliberately left out, so a press is
    // the active paint alone.
    const previewActive = useRef(false);
    const pressOutCallback = useRef(onPressOut);
    pressOutCallback.current = onPressOut;
    const handlePressIn = isInteractionBlocked
      ? undefined
      : () => {
          onPressedIn();
          if (!previewActive.current) {
            previewActive.current = true;
            onPressIn?.();
          }
        };
    const handlePressOut = () => {
      onPressedOut();
      if (previewActive.current) {
        previewActive.current = false;
        pressOutCallback.current?.();
      }
    };
    useEffect(() => {
      if (isInteractionBlocked && previewActive.current) {
        previewActive.current = false;
        onPressedOut();
        pressOutCallback.current?.();
      }
    }, [isInteractionBlocked, onPressedOut]);
    useEffect(
      () => () => {
        if (previewActive.current) {
          previewActive.current = false;
          pressOutCallback.current?.();
        }
      },
      [],
    );

    // A loading button keeps its rest paint under the spinner, like the web fork.
    const paint = loading
      ? palette.rest
      : disabled
        ? palette.disabled
        : togglePressed
          ? pressed || hovered
            ? palette.selectedHover
            : palette.selected
          : pressed
            ? palette.active
            : hovered
              ? palette.hover
              : palette.rest;

    // A button that is the trigger of a lens menu tells it its fill and radius: the menu morphs out
    // of the button's own shape. The resting paint, composited onto the page, is what it looks like.
    const reportOrigin = useLensOriginReporter();
    const restFill = palette.rest.background;
    const flatStyle = StyleSheet.flatten(style);
    const originRadius =
      typeof flatStyle?.borderRadius === 'number' ? flatStyle.borderRadius : BUTTON_RADIUS;
    const pageColor = theme.colors.background;
    useEffect(() => {
      if (!reportOrigin) return;
      reportOrigin(
        restFill === 'transparent'
          ? null
          : { tint: compositeOnto(restFill, pageColor), radius: originRadius },
      );
    }, [reportOrigin, restFill, originRadius, pageColor]);
    const children =
      typeof childrenProp === 'function' ? childrenProp(paint.foreground) : childrenProp;

    const baseStyles = useMemo((): ViewStyle => {
      // Composed by spreading, never by assigning: React Native's style types are
      // readonly, and each override below must still land after the base it
      // replaces.
      return {
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: geometry.gap,
        height,
        paddingHorizontal: paddingHorizontal ?? geometry.paddingHorizontal,
        ...(grow ? { minWidth: geometry.height } : {}),
        borderRadius: BUTTON_RADIUS,
        borderWidth: palette.borderWidth,
        borderColor: paint.border,
        // The gradient is a child layer, so the box itself stays clear of it.
        backgroundColor: paint.surface ? 'transparent' : paint.background,
        ...(palette.shadow && !onLens
          ? { boxShadow: BUTTON_SHADOW[theme.isDark ? 'dark' : 'light'] }
          : null),
        ...(disabled && palette.disabledOpacity != null
          ? { opacity: palette.disabledOpacity }
          : null),
        ...(isSquare
          ? {
              width: wide ? Math.round(geometry.height * 1.5) : geometry.height,
              paddingHorizontal: 0,
            }
          : null),
        // LinkButton: no container — the label's own line box and a 4px
        // gap. The touch target comes back through `hitSlop`.
        ...(isLink && !isSquare
          ? { height: undefined, paddingHorizontal: 0, gap: LINK_BUTTON_GAP, borderRadius: 4 }
          : null),
      };
    }, [
      geometry,
      height,
      palette,
      paint,
      theme.isDark,
      onLens,
      disabled,
      isSquare,
      isLink,
      wide,
      grow,
      paddingHorizontal,
    ]);

    // The type ramp step (size, line height, tracking, weight) comes from the
    // typography `Text` through `variant`; only the padding and colour are ours.
    const computedTextStyle = useMemo(
      (): TextStyle => ({
        paddingHorizontal: isLink ? 0 : geometry.labelPaddingHorizontal,
        color: paint.foreground,
        ...(underlineMode === 'rest' || (underlineMode === 'hover' && hovered && !disabled)
          ? { textDecorationLine: 'underline' as const }
          : null),
      }),
      [geometry, paint.foreground, isLink, underlineMode, hovered, disabled],
    );

    const android = Platform.OS === 'android';
    const numericSlack = Math.max(0, ((android ? 48 : 44) - geometry.height) / 2);
    const defaultHitSlop =
      typeof sizeProp === 'number' && !isLink
        ? {
            top: numericSlack,
            bottom: numericSlack,
            left: isSquare ? numericSlack : 0,
            right: isSquare ? numericSlack : 0,
          }
        : isSquare
          ? (android ? ANDROID_SQUARE_HIT_SLOP : SQUARE_HIT_SLOP)[size]
          : isLink
            ? android
              ? ANDROID_LINK_HIT_SLOP
              : LINK_HIT_SLOP
            : (android ? ANDROID_SIZE_HIT_SLOP : SIZE_HIT_SLOP)[size];

    const IconFromProp = icon != null && isIconComponent(icon) ? icon : null;
    const content = (classText: TextStyle) => {
      const foreground = typeof classText.color === 'string' ? classText.color : paint.foreground;
      const iconNode = IconFromProp ? (
        <IconFromProp width={iconSize} height={iconSize} fill={foreground} />
      ) : (
        ((icon as React.ReactNode) ?? null)
      );

      return (
        <>
          {resolveIconSlot(renderLeadingIcon, iconSize, foreground, () =>
            LeadingIcon ? (
              <LeadingIcon width={iconSize} height={iconSize} fill={foreground} />
            ) : null,
          )}
          {leading}
          {iconNode}
          {children != null && (!isSquare || (!renderLeadingIcon && !LeadingIcon && !iconNode))
            ? renderTextContent(children, (text) => (
                <Text
                  variant={textVariant ?? geometry.type}
                  numberOfLines={numberOfLines}
                  maxFontSizeMultiplier={labelMaxScale}
                  style={[computedTextStyle, classText, textStyle]}
                >
                  {text}
                </Text>
              ))
            : null}
          {trailing}
          {!isSquare
            ? resolveIconSlot(renderTrailingIcon, iconSize, foreground, () =>
                TrailingIcon ? (
                  <TrailingIcon width={iconSize} height={iconSize} fill={foreground} />
                ) : null,
              )
            : null}
        </>
      );
    };

    // Native has no current-destination trait; selected is its equivalent.
    const selected =
      togglePressed ??
      (ariaCurrent === undefined ? undefined : ariaCurrent !== false && ariaCurrent !== 'false');
    const handlePress = isInteractionBlocked
      ? undefined
      : (onPress ??
        (href != null
          ? () => (target === '_blank' ? openExternal(href) : openHref(href))
          : undefined));

    const pressable = (
      <ButtonPressable
        interactive={interactive}
        ref={ref}
        onLayout={onLayout}
        aria-hidden={ariaHidden}
        accessibilityElementsHidden={accessibilityElementsHidden}
        importantForAccessibility={importantForAccessibility}
        // React Native's own `tabIndex`: -1 leaves the button out of the
        // keyboard's Tab order (its `focusable`, which a native host's keyboard
        // focus reads), as the DOM's does on web; a pointer and an assistive
        // technology still press it.
        {...(tabIndex === undefined
          ? {}
          : { tabIndex: tabIndex < 0 ? (-1 as const) : (0 as const) })}
        baseStyle={baseStyles}
        style={frame.style}
        onLongPress={isInteractionBlocked ? undefined : onLongPress}
        onPress={
          handlePress
            ? (event) => {
                if (stopPropagation) event.stopPropagation();
                handlePress(event);
              }
            : undefined
        }
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onFocus={onFocus}
        onBlur={onBlur}
        onHoverIn={
          isInteractionBlocked
            ? undefined
            : (event) => {
                onHoveredIn();
                onHoverIn?.(event);
              }
        }
        onHoverOut={(event) => {
          onHoveredOut();
          onHoverOut?.(event);
        }}
        disabled={isInteractionBlocked}
        hitSlop={hitSlop ?? defaultHitSlop}
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={hint}
        // A column header has no `accessibilityRole` of React Native's: it is the ARIA
        // `role`, which React Native takes over `accessibilityRole`.
        accessibilityRole={
          accessibilityRole === 'columnheader'
            ? undefined
            : (accessibilityRole ?? (href != null ? 'link' : 'button'))
        }
        role={accessibilityRole === 'columnheader' ? 'columnheader' : undefined}
        // Spelled flat, as React Native folds them back into the value and as
        // the rest of Bloom spells a value (aria-state-source-census).
        aria-valuetext={accessibilityValue?.text}
        aria-valuenow={accessibilityValue?.now}
        aria-valuemin={accessibilityValue?.min}
        aria-valuemax={accessibilityValue?.max}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={onAccessibilityAction}
        // `aria-busy` matches what `Button.web.tsx` emits; react-native-web never
        // reads `accessibilityState`, React Native folds `aria-busy` back into it.
        aria-busy={loading ? true : ariaBusy}
        aria-disabled={isInteractionBlocked || undefined}
        aria-pressed={togglePressed}
        aria-current={Platform.OS === 'web' ? ariaCurrent : undefined}
        accessibilityState={{
          disabled: isInteractionBlocked,
          busy: loading || ariaBusy || false,
          ...(selected === undefined ? {} : { selected }),
        }}
        // Forwarded from an anchored family's `asChild` trigger — see
        // `ButtonProps['aria-expanded']`.
        aria-expanded={ariaExpanded}
        {...(ariaHasPopup == null ? {} : { 'aria-haspopup': ariaHasPopup })}
        testID={testID}
      >
        {paint.surface && !frame.lens ? (
          <SurfacePaint
            fill={paint.background}
            radius={flatStyle?.borderRadius ?? BUTTON_RADIUS}
            // A continuous corner (a squircle FAB) on the paint too.
            shape={flatStyle?.borderCurve === 'continuous' ? SMOOTH : undefined}
          />
        ) : null}
        <ButtonContent
          loading={loading && loadingIndicator !== null}
          gap={geometry.gap}
          ownHeight={!(isLink && !isSquare)}
        >
          {(classText) =>
            attention === undefined ? (
              content(classText)
            ) : (
              <GlyphAttention token={attention} blocked={isInteractionBlocked}>
                {content(classText)}
              </GlyphAttention>
            )
          }
        </ButtonContent>
        {loading && loadingIndicator !== null ? (
          <ButtonLoading color={loadingColor} fallback={paint.foreground}>
            {loadingIndicator}
          </ButtonLoading>
        ) : null}
        {decoration}
      </ButtonPressable>
    );
    // The lens takes the paint's fill (a solid control's) and radius.
    return withLens(frame, pressable, {
      tint: appearance === 'solid' ? paint.background : undefined,
      radius: originRadius,
    });
  },
);

const SMOOTH = { curve: 'smooth' } as const;

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // A button without a height of its own: the content is its height.
  contentHugs: {
    flexGrow: 0,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export const Button: MemoRefComponent<ButtonProps> & { Group: typeof Group } = Object.assign(
  memo(ButtonComponent),
  { Group },
);
Button.displayName = 'Button';
