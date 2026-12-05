import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle, TextInputProps } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';
import type { TypeScaleVariant } from '../typography/scale';

/** Where the title sits: after the back button, or centred on the bar. */
export type TopToolbarTitleAlign = 'start' | 'center';

/**
 * How the top toolbar presents itself.
 *
 * `floating` is the default: no bar at all. The back button sits in its own
 * translucent capsule, related actions share one island, the title floats
 * between them, and the whole thing ends in a soft vertical gradient instead of
 * a horizontal edge. Content passes UNDER it.
 *
 * `bar` is Bloom's original flat top toolbar — an opaque full-width strip with a
 * hairline separator and a scroll-linked shadow. It is still the right shape
 * for a dense tool screen, a split-pane sidebar top toolbar or anywhere the chrome
 * must not be mistaken for content; it is no longer the default.
 *
 * `navigation` is a 44pt minimum row with 12pt insets and 2pt action gaps.
 * It supplies compact Button density without changing inherited app size.
 */
export type TopToolbarPresentation = 'floating' | 'bar' | 'navigation';

/**
 * Who reserves the space the top toolbar occupies.
 *
 * `inline` (default): the top toolbar is a sibling ABOVE the content, in a column.
 * It occupies layout, so nothing passes under it and nothing needs padding.
 *
 * `overlay`: the top toolbar is absolutely positioned over the content, which starts
 * at the top of the container and scrolls under the islands. The top toolbar then
 * CLAIMS its measured height on `layout/top-edge`, and the content reads it
 * with `useTopEdgeInset()` so its first item is not born underneath. This is
 * placement the floating presentation was designed for.
 *
 * `overlap` keeps document stickiness while allowing the following hero to
 * start behind the measured top toolbar; native places it before the list.
 * Placement and presentation remain independent: a floating top toolbar above a
 * fixed panel is also a supported arrangement.
 */
export type TopToolbarPlacement = 'inline' | 'overlay' | 'overlap';

/**
 * The bottom separator: `auto` fades it in once the page has scrolled past
 * `scrollThreshold`, `always` draws it at rest, `none` never draws it.
 *
 * `presentation="bar"` only. A floating top toolbar has no edge to separate.
 */
export type TopToolbarBorder = 'auto' | 'always' | 'none';

/**
 * The floating top toolbar's edge effect: a vertical gradient from the page colour
 * to full transparency, behind the title and the islands.
 *
 * `auto` (default) progressively blurs the live content behind the islands.
 * A photo, explicit colour or linear ramp uses a scroll-linked tint. `always`
 * paints it at rest — for a top toolbar that is born over a photograph. `none`
 * removes it, which leaves the islands to carry legibility on their own.
 * `soft` and `softToolbar` are the native renderers' soft scroll edge (the content itself fades under the
 * toolbar, no veil): React draws no veil for them, as `none`.
 */
export type TopToolbarScrim = 'auto' | 'always' | 'none' | 'soft' | 'softToolbar';

/**
 * When the title is visible.
 *
 * `auto` (default) follows a supplied heading offset or registered docking
 * section; without either relationship the title stays visible.
 * `always` is the ordinary screen top toolbar. `onScroll` holds the title
 * back and fades it in with the scrim — the shape a top toolbar over a hero photo
 * wants, where the photo already names the screen. `onDock` uses the paired
 * StickySection arrival instead, inside ToolbarDockProvider.
 *
 * It is a prop of its own rather than a side effect of the background, because
 * the two are different questions and conflating them is how every top toolbar that
 * turned transparent also lost its title.
 */
export type TopToolbarTitleReveal = 'auto' | 'always' | 'onScroll' | 'onDock';

/** Presentation of actions inside the top toolbar's own container; unrelated to control size. */
export interface TopToolbarActionsState {
  /** Top toolbar container is at least the xl breakpoint (1280pt); room for secondary metadata. */
  spacious: boolean;
  /** True below Bloom's sm container breakpoint (640px), including initial web layout. */
  compact: boolean;
}

export interface TopToolbarProps {
  /** A string renders as the heading; a node renders as-is and determines the top toolbar's height, including when centered. Nodes own their accessible semantics. */
  title?: ReactNode;
  /** Typography for a string title, retaining heading semantics and the top toolbar's tone. */
  titleVariant?: TypeScaleVariant;
  /** Full-width context above the main row, such as a breadcrumb trail. */
  overline?: ReactNode;
  /** A string renders as a secondary line under the title; a node renders as-is. */
  subtitle?: ReactNode;
  /** Identity visual beside the label or above it, such as an Avatar or AvatarGroup. */
  titleVisual?: ReactNode;
  /** Placement of titleVisual relative to the label. Stacked also aligns side controls at the top. Default inline. */
  titleLayout?: 'inline' | 'stacked';
  /** Shared material capsule around the title and subtitle. Default plain. */
  titleAppearance?: 'plain' | 'capsule';
  /** Makes the complete identity one button. A centered portrait paints feedback on its name capsule. */
  onPressTitle?: () => void;
  /** Accessible identity button name. Defaults to a string title. Required for a custom title node. */
  titleAccessibilityLabel?: string;
  /** Default `start`. */
  titleAlign?: TopToolbarTitleAlign;
  /** The title's heading level. Default 1. */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Default `auto`: reveal after a paired content heading; otherwise stay visible. */
  titleReveal?: TopToolbarTitleReveal;
  /** Scroll distance before title and subtitle begin revealing. Supplying an offset pairs a content heading with this top toolbar; auto mode fades after it. */
  titleRevealOffset?: number | SharedValue<number>;
  /** Fade distance for the title, independently of the scrim. Defaults to scrollThreshold. */
  titleRevealDistance?: number | SharedValue<number>;
  /** Light title and supporting text over media; controls keep their own island material. */
  tone?: 'default' | 'onImage';

  /** Default `floating`. */
  presentation?: TopToolbarPresentation;
  /** Default `inline`. */
  placement?: TopToolbarPlacement;
  /** Compact panel chrome: a 32pt minimum row with 12pt side insets. Controls and content may grow it. */
  density?: 'default' | 'compact';

  /**
   * Renders the back button and is called when it is pressed. Omitted, a
   * screen's top toolbar offers the screen's own Back: its panel history's while it
   * can go back, else the app's route Back (`BloomProvider back`). `null` shows
   * no back button at all (a top-level destination).
   */
  onBack?: (() => void) | null;
  /** Complete accessible name for Back. Default localized "Back", followed by backCount when present. */
  backLabel?: string;
  /** A preformatted count beside the back arrow, in the same Button. */
  backCount?: number | string;

  /** Rendered after the back button, before the title (an avatar, a logo). */
  leading?: ReactNode;
  /**
   * Rendered at the end of the bar. In the floating presentation this slot is
   * wrapped in a `BloomScope` with shared control defaults, so a `Button.Group`
   * inside it becomes one island with no prop written on it. Declare the
   * grouping yourself — the top toolbar never infers it by reading children.
   * A render function can adapt action labels/visibility to the top toolbar's own
   * compact width. Keep component types and keys stable to preserve open dialogs.
   */
  actions?: ReactNode | ((state: TopToolbarActionsState) => ReactNode);
  /** Full-width chrome below the title/actions row, for tabs or a toolbar.
   * Its measured height joins Screen's top toolbar clearance and scroll effects.
   */
  accessory?: ReactNode;
  /** Search slot after the actions. Use `<Search presentation="auto" />` to adapt to its space. */
  search?: ReactNode;
  /** Persistent controls after search, such as Cancel. Remain visible when compact search takes the row. */
  searchActions?: ReactNode;

  /** `presentation="bar"` only. Default `auto`. */
  border?: TopToolbarBorder;
  /**
   * `presentation="bar"` only: the bar's background and shadow fade in with
   * scroll instead of showing at rest.
   *
   * It no longer hides the title — that is `titleReveal="onScroll"`, and the
   * two are set independently. A `bar` top toolbar that wants the old combined
   * behaviour asks for both.
   */
  transparent?: boolean;
  /** `presentation="floating"` only. By default, the content passing behind the islands blurs towards the top edge. */
  scrim?: TopToolbarScrim;
  /** Default smooth protects measured chrome and fades outside it; linear/onImage fade across the full box. */
  scrimFalloff?: 'smooth' | 'linear';
  /**
   * The colour the edge effect fades FROM. Defaults to `theme.colors.background`
   * — the page colour, which is what the content scrolling under the top toolbar is
   * disappearing into.
   *
   * Pass it when the screen paints a background the theme does not know about:
   * a tinted section, a brand panel, a dark surface inside a light app. The
   * top toolbar cannot read the colour behind it, and a scrim in the theme's
   * background over a page in some other colour is a wash of the wrong hue
   * rather than a fade.
   *
   * It must be OPAQUE. The alpha is the ramp's, and a colour that brings its
   * own would multiply with it — `rgba(0,0,0,0.5)` at the ramp's 0.86 paints
   * 0.43 and reads as a weak, dirty veil rather than the colour you asked for.
   */
  scrimColor?: string;

  /**
   * The scroll offset driving the scrim, the separator and the shadow.
   *
   * Resolution order: this prop, ToolbarDockProvider, ScrollMetricsProvider,
   * the enclosing Screen, then ScrollOffsetProvider. On web with no local
   * owner it follows window.scrollY; on native it stays at rest.
   */
  scrollY?: SharedValue<number>;
  /** The offset (px) over which the scrim, separator and shadow fade in. Default 20. */
  scrollThreshold?: number;

  /** Web only: pin the bar to the top of its scroll container. Default true. */
  sticky?: boolean;
  /** Pad the top by the safe-area inset. Default true on native, false on web. */
  safeArea?: boolean;

  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Plain editable heading for TopToolbar.title; persistence belongs to the caller. */
export interface TopToolbarTitleInputProps extends TextInputProps {
  /** Wrap and grow with the title (default true); false uses a single-line input. */
  multiline?: boolean;
  /** Minimum native line count / fallback web rows. Default 1. */
  numberOfLines?: number;
  label: string;
  'aria-describedby'?: string;
  disabled?: boolean;
}

/** A stable command shared by navigation top toolbars and dialog top toolbars. */
export interface ToolbarAction {
  /** Identity must survive translation, resizing and state changes. */
  id: string;
  /** Visible menu label and the control's accessible name. */
  label: string;
  icon?: import('../icons/icon-component').BloomIconComponent;
  onPress: () => void;
  /** Related actions retain their source order and group in overflow. */
  group?: string;
  /** Higher priorities keep their inline place first. Defaults to zero. */
  priority?: number;
  /** Essential commands never move into overflow, regardless of priority. */
  essential?: boolean;
  /** auto moves to overflow when needed; never/always are explicit policies. */
  overflow?: 'auto' | 'never' | 'always';
  visible?: boolean;
  disabled?: boolean;
  busy?: boolean;
  /** Undefined is a command; boolean values announce a toggle's state. */
  selected?: boolean;
  /** auto may remove a label only when the action also has an icon. */
  labelVisibility?: 'auto' | 'always' | 'hidden';
}

export interface ToolbarActionsProps {
  /** Stateful custom controls stay mounted and never enter overflow. The row measures and reserves them. */
  persistentActions?: ReactNode;
  /** Keep persistent controls before or after the command group, in visual and focus order. Default start. */
  persistentActionsPlacement?: 'start' | 'end';
  actions: readonly ToolbarAction[];
  /** Override the local top toolbar budget for an intentionally embedded command row. */
  availableWidth?: number;
  /** Accessible name of the grouped commands; defaults to the shared actions label. */
  accessibilityLabel?: string;
  overflowLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
