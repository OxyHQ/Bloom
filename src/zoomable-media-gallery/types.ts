import type { ReactNode } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import type { MeasuredRect, MediaSurfaceImage, MediaSurfaceVideo } from '../media-flight/types';

/**
 * A still image page.
 *
 * `kind` is optional on this arm so an image literal stays `{ uri }` — the shape
 * every caller already writes, and the reason adding video to this gallery is
 * not a breaking change for image consumers.
 */
export interface GalleryImage extends MediaSurfaceImage {
  /**
   * Author-authored accessibility description (Bluesky-style "ALT"). When present,
   * shown as a caption at the bottom of the fullscreen viewer for the active item.
   */
  alt?: string;
  /**
   * Optional intrinsic aspect ratio (width / height) supplied by the consumer.
   * When known ahead of time it avoids a first-frame `Image.getSize` round-trip.
   */
  aspectRatio?: number;
  /**
   * URL to share instead of the displayed image URI. Set to `null` to disable
   * the share action. When omitted, sharing uses `uri` for compatibility.
   * Supply a canonical URL or `null` when `uri` contains private credentials.
   */
  shareUrl?: string | null;
}

/**
 * A video page, fed by a `VideoPlayer` the CONSUMER created and owns.
 *
 * Bloom neither creates nor destroys players — see `MediaSurfaceVideo`. That is
 * what lets the same video keep playing as it moves from a feed thumbnail into
 * this gallery and back out again: one player, a different view.
 */
export interface GalleryVideo extends MediaSurfaceVideo {
  /**
   * Stable identity for this video. Used as the React key (a video has no `uri`
   * to key on) and as the media-flight id when the consumer flies it in.
   */
  id: string;
  /** See {@link GalleryImage.alt}. */
  alt?: string;
  /**
   * Intrinsic aspect ratio. Strongly recommended for video: unlike an image
   * there is nothing to probe for it, so without one the page opens at the
   * gallery's default ratio and resizes when the first frame arrives.
   */
  aspectRatio?: number;
  /**
   * URL handed to the share sheet. The poster is not what a user means by
   * "share this video". Without a link the share action is disabled for that page.
   */
  shareUrl?: string;
}

/** One page of the gallery: a still image, or a consumer-owned video. */
export type GalleryMedia = GalleryImage | GalleryVideo;

export type { MeasuredRect };

/**
 * Resolve the on-screen rect of the thumbnail at `index` within the SAME
 * media subset the gallery opens/pages in, so the close animation can fly
 * back to the item currently being viewed. Resolves `null` when the thumbnail
 * ref is missing (unmounted/virtualized), in which case the gallery falls back
 * to a plain center fade-out.
 */
export type MeasureThumb = (index: number) => Promise<MeasuredRect | null>;

export interface ZoomableMediaGalleryHandle {
  /**
   * Open the gallery at `index` within `items`, animating the zoom from the
   * tapped thumbnail's measured screen rect (when provided).
   */
  open: (items: GalleryMedia[], index: number, rect?: MeasuredRect) => void;
  /**
   * Close the open gallery as a press on its backdrop does: flying back to the
   * current item's thumbnail when `measureThumb` finds it, fading out otherwise.
   * Does nothing while closed. Optional so a wrapper that forwards only `open`
   * (a lazily loaded gallery) is still a handle.
   */
  close?: () => void;
}

/** Every name the viewer announces. Localised via `BloomProvider locale`; pass any to override. */
export interface ZoomableMediaGalleryLabels {
  /** The backdrop and the media's tap-to-close target (`"Close media viewer"` in English). */
  close: string;
  /** The web paging arrows (`"Previous item"` / `"Next item"` in English). */
  previous: string;
  next: string;
  /** A thumbnail in the strip: `(index, total) => "Go to item 2 of 5"`, `index` 1-based. */
  goTo: (index: number, total: number) => string;
  /** The share button (`"Share media"` in English). */
  share: string;
  /** Adaptive viewer and the action that toggles its controls. */
  viewer?: string;
  showControls?: string;
  hideControls?: string;
}

export interface ZoomableMediaGalleryProps {
  /**
   * A dimmed overlay (default), an opaque themed page, or an adaptive viewer.
   * The adaptive toolbar omits sharing when no item can be shared.
   * Adaptive photos toggle the controls on tap. Close remains a dedicated
   * action and the backdrop becomes opaque when transparency is reduced.
   */
  appearance?: 'overlay' | 'page' | 'adaptive';
  /** Zero-based media index, emitted on opening and once per actual page change. */
  onIndexChange?: (index: number) => void;
  /**
   * Reports an accepted opening and completion of the closing transition.
   * Also reports false if an open viewer unmounts. No initial false event.
   * Use this to coordinate consumer-owned video players with inline views.
   */
  onOpenChange?: (open: boolean) => void;
  /**
   * Consumer-owned status/actions over the active video, within its fitted box.
   * Rendered outside the viewer's dismiss gestures so interactive children work
   * normally. Called with current props; never called for images or while closed.
   * Return null when no status UI is needed. Bloom retains no player ownership.
   */
  renderVideoOverlay?: (media: GalleryVideo) => ReactNode;
  /** Overrides any of the viewer's names. */
  labels?: Partial<ZoomableMediaGalleryLabels>;
  /** Measures any thumbnail by its media subset index, used on dismiss. */
  measureThumb?: MeasureThumb;
  /**
   * Corner radius applied to the zoomed media. `'circle'` rounds each item to
   * a full circle at whatever size it is fitted to — what an avatar needs, and
   * the reason avatars don't need their own viewer.
   */
  cornerRadius?: number | 'circle';
  /**
   * Bottom page indicator for multi-item galleries. `'dots'` (default) renders the
   * compact dot row; `'thumbnails'` renders a horizontal strip of tappable media
   * tiles. The counter pill shows in both. Ignored for single-item galleries.
   */
  indicatorVariant?: 'dots' | 'thumbnails';
  /**
   * Whether video pages show expo-video's own transport controls. Off by
   * default, so a video opens as a picture that happens to move — the same
   * gesture vocabulary (tap to dismiss, drag to dismiss) as an image. Turn it
   * on for a viewer whose job is watching rather than glancing.
   */
  videoControls?: boolean;
  /**
   * The thumbnail the open viewer stands in for, as an index into the opened
   * items, or `-1` when none — written by the viewer on the UI thread. Hide the
   * thumbnail whose index it holds (`opacity: 0` in an animated style) and the
   * photo is never on screen twice: it is set when the open flight starts,
   * follows the page while swiping, and goes back to `-1` on the very frame the
   * fly-back lands, the frame the viewer's own copy disappears. Keep the
   * thumbnail mounted while hidden, so nothing reloads when it comes back.
   */
  hiddenThumbIndex?: SharedValue<number>;
}
