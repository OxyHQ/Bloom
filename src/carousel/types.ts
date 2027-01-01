import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { ButtonProps } from '../button/types';
import type { BloomIconComponent } from '../icons/icon-component';

/** Visual options only; the carousel retains navigation, names and disabled state. */
export type CarouselArrowButtonProps = Pick<
  ButtonProps,
  'style' | 'colors' | 'material' | 'appearance' | 'tone' | 'size' | 'iconSize'
>;

/** Spread onto a Bloom Button; carousel owns logical direction and edge state. */
export type CarouselControlProps = Required<
  Pick<ButtonProps, 'onPress' | 'disabled' | 'accessibilityLabel'>
> & { icon: BloomIconComponent };

export interface CarouselControls {
  previous: CarouselControlProps;
  next: CarouselControlProps;
}

export interface CarouselProps {
  /** `CarouselItem`s. Each is labelled "N of M" for assistive technology. */
  children: ReactNode;
  /**
   * Names the carousel for assistive technology (a required
   * `aria-label`). The region announces itself as a "carousel".
   */
  accessibilityLabel: string;
  /**
   * Leading content of the row above the track — typically the section title
   * and a "See all" link. It shares the row with the arrows (header at the
   * start, arrows at the end). With overlay arrows this row contains only the header.
   */
  header?: ReactNode;
  /** Leading content in an optional row below the track and dots. */
  footer?: ReactNode;
  /** Controls and track arrow keys wrap to the other end; no cloned slides. Default false. */
  loop?: boolean;
  /**
   * Arrow/track-key destinations are anchored at children 0, N, 2N, plus the
   * reachable end. Dots, direct index selection and swipe keep individual stops.
   * Default 1. Finite values truncate to integers and clamp to at least 1;
   * non-finite values use 1. May change responsively without moving selection.
   */
  slidesPerGroup?: number;
  /** Previous / next buttons. Defaults to `true`; callers may hide them at their mobile breakpoint. */
  showArrows?: boolean;
  /** Overlay control offsets from logical track edges. Negative values extend outside. Default 8. */
  arrowsInset?: number | { start?: number; end?: number };
  /** Controls share a header/footer row or overlay the track. Default header. */
  arrowsPlacement?: 'header' | 'overlay' | 'footer';
  /**
   * Defaults to 'always'. 'hover' reveals arrows on hover or focus within the
   * carousel on web with a fine, hover-capable pointer. Touch and native keep
   * them visible. showArrows still controls whether they are rendered.
   */
  arrowsVisibility?: 'always' | 'hover';
  /** Optional visual recipe for both arrow buttons. Navigation remains carousel-owned. */
  arrowButtonProps?: CarouselArrowButtonProps;
  /**
   * Replace the default arrows with composed controls (for example a Button.Group
   * containing previous, See more, and next). Called only when showArrows is true
   * and slides exist, in the arrowsPlacement slot. Supplied Button props retain
   * carousel navigation, disabled state, localised names and RTL-aware icons.
   * The renderer owns styling and visibility; arrowButtonProps,
   * hideUnavailableArrows and arrowsVisibility style only the default buttons.
   */
  renderControls?: (controls: CarouselControls) => ReactNode;
  /** Hide unavailable arrows without moving their slots; hidden controls are not focusable. Defaults to false. */
  hideUnavailableArrows?: boolean;
  /** Position indicator below the track. Defaults to `true`. */
  showDots?: boolean;
  /** Where a slide comes to rest when it snaps. Defaults to `'start'`. */
  align?: 'start' | 'center';
  /** Gap between slides, in px. Defaults to `16`. */
  gap?: number;
  /**
   * Horizontal inset, in px, of the header row, the dots and the first and
   * last slide. Slides still scroll under it to the carousel's edges (it is
   * padding INSIDE the track, not a margin around it), and a snapped slide
   * rests at the inset, not flush. Defaults to `0`.
   */
  inset?: number;
  /**
   * Controlled zero-based child index. Out-of-range values clamp to the list;
   * omitted keeps the carousel uncontrolled. Pair with `onIndexChange`.
   */
  index?: number;
  /**
   * Uncontrolled: the slide in view changed. Controlled: arrows/dots or a
   * settled swipe request a child index. Prop-driven scrolls do not echo here.
   */
  onIndexChange?: (index: number) => void;
  /** Accessible name of the previous button. Defaults to the localised `'Previous slide'` (in English). */
  previousLabel?: string;
  /** Accessible name of the next button. Defaults to the localised `'Next slide'` (in English). */
  nextLabel?: string;
  /** Accessible name of a dot. Defaults to the localised `` n => `Go to slide ${n}` `` (in English). */
  dotLabel?: (slide: number) => string;
  /** Style of the outer column (arrows, track, dots). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface CarouselItemProps {
  children: ReactNode;
  /**
   * Slide width. Defaults to the width between the track's insets, so one slide is
   * in view; pass a smaller number for a gallery that peeks the next slide.
   */
  width?: number;
  /** Overrides the default "N of M" accessible name. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface CarouselDotsProps {
  /** How many slides (or stops) the dots stand for. No dots are drawn for fewer than two. */
  count: number;
  /** The zero-based active slide. */
  index: number;
  /**
   * Makes each dot a button that requests its slide. Without it the dots are a
   * decorative position indicator: hidden from assistive technology and inert
   * to pointers, for a gallery whose own controls already name the position.
   */
  onIndexChange?: (index: number) => void;
  /** Accessible name of a dot. Defaults to the localised `` n => `Go to slide ${n}` `` (in English). */
  dotLabel?: (slide: number) => string;
  /**
   * `'pill'` stretches the active dot to `activeWidth`; `'dot'` keeps every dot
   * round and tells the active one by opacity. Defaults to `'pill'`.
   */
  shape?: 'pill' | 'dot';
  /**
   * `'default'` paints the text colour over the tertiary surface; `'onMedia'`
   * paints every dot in the light drawn over a photo, the inactive ones at
   * `inactiveOpacity`. Defaults to `'default'`.
   */
  appearance?: 'default' | 'onMedia';
  /**
   * The most dots drawn; a longer run slides a window that follows the active
   * slide, its edge dots shrinking to 4px while more slides lie beyond.
   * Defaults to every slide.
   */
  maxDots?: number;
  /** The active pill's width, px. Defaults to `16`. */
  activeWidth?: number;
  /** Opacity of the active dot. Defaults to `1`. */
  activeOpacity?: number;
  /** Opacity of the other dots. Defaults to `0.6` on media, `1` otherwise. */
  inactiveOpacity?: number;
  /** How long a dot eases between states, ms; skipped under reduced motion. Defaults to `200`. */
  duration?: number;
  /** Style of the row — position it here (an overlay's `position: 'absolute'`, an inset). */
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
