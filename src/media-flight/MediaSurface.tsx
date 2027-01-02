/**
 * ONE renderer for "an image or a video, painted into a box".
 *
 * Both the flight layer and the media gallery need exactly this, and they need
 * it to be the same code: a flight that lands inside the gallery hands its
 * surface over frame-for-frame, so two renderers that disagree by a pixel of
 * `contentFit` or a corner radius show the swap.
 *
 * BOTH ARMS RENDER THE SAME BOX — an `Animated.View` with the media filling it —
 * rather than the image arm rendering an animated `Image` directly. That is the
 * property that makes an image and a video interchangeable at a call site: the
 * caller's style means the same thing either way, the corner radius clips a
 * platform video surface the way it rounds an image, and the transform lands on
 * a node reanimated is allowed to drive (expo-video's own host is not one).
 */
import { memo, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import Animated from 'react-native-reanimated';

import type { BloomImageLoadInfo } from '../image/types';
import { SLOT_IDENTITY_CHURN_LIMIT, SLOT_IDENTITY_CHURN_WINDOW_MS } from './constants';
import { handOffFlight } from './store';
import type { MediaSurfaceContent, MediaVideoSlot } from './types';
import type { VideoSurfaceType } from './expo-video-module';
import { VideoView } from '../video-view/VideoView';

/**
 * Exactly what `Animated.View` accepts, taken from the component rather than
 * restated: a caller hands this component the output of `useAnimatedStyle` and a
 * hand-written `StyleProp<ViewStyle>` would reject it.
 */
export type MediaSurfaceStyle = ComponentProps<typeof Animated.View>['style'];

/**
 * The style a STILL accepts. The intersection is what lets one value reach both
 * an `Image` and a `View`: `ViewStyle` and `ImageStyle` disagree on exactly one
 * key (`overflow`, which `ViewStyle` also allows to be `'scroll'`), and the
 * intersection narrows it to the two values both accept.
 */
export type MediaPosterStyle = StyleProp<ViewStyle & ImageStyle>;

// Web-only: a media surface is never a drag source. Written as an inline
// conditional SPREAD rather than a `Platform.select` returning `undefined` —
// spreading a `T | undefined` into JSX crashes tsc 5.9 outright
// (`getIntersectionTypeFacts: type.types is not iterable`), and the gallery
// already wrote it this way for the same reason.
const webDraggableProps = Platform.OS === 'web' ? { draggable: false } : {};

function imagePolicy(content: MediaSurfaceContent) {
  return content.kind === 'video' ? 'memory-disk' : (content.cachePolicy ?? 'memory-disk');
}

export interface MediaSurfaceProps {
  /** What to paint: a still image, or a consumer-owned expo-video player. */
  content: MediaSurfaceContent;
  /** Size, radius and transform of the box. May carry an animated style. */
  style?: MediaSurfaceStyle;
  /** How the media fills the box. Defaults to `'contain'`. */
  contentFit?: 'contain' | 'cover';
  /**
   * Android's rendering surface for the video arm. Defaults to `'textureView'`
   * and is CAPTURED ON FIRST RENDER: expo-video documents that this prop must
   * not change at runtime, and a `surfaceView` is composited outside the app's
   * view hierarchy — it ignores its parent's clip, radius and transform, which
   * is every property a flying box relies on.
   */
  surfaceType?: VideoSurfaceType;
  /**
   * Paint the video yourself, keeping your own `ref` and expo-video props.
   *
   * When this is given, Bloom builds no `VideoView` at all and the optional
   * peer is never loaded on this path — the consumer already imported
   * expo-video to write the slot. See {@link MediaVideoSlot}.
   */
  renderVideo?: MediaVideoSlot;
  /** Whether the video arm shows expo-video's own controls. Defaults to `false`. */
  nativeControls?: boolean;
  accessibilityLabel?: string;
  /**
   * Passed through as a PROP, never as a style key: react-native-web resolves
   * the RN-only `box-none`/`box-only` values from the prop path only.
   */
  pointerEvents?: 'auto' | 'none' | 'box-none' | 'box-only';
  /**
   * Set this on the DESTINATION surface of a media flight, to the same id the
   * flight was started with. When this surface presents its first frame it tells
   * the layer to let the flying copy go.
   *
   * It exists so the ordering knowledge stays in Bloom. The alternative is a
   * consumer releasing the flight on a timer — and the timer is always wrong,
   * because a fullscreen video route measured ~1 s from tap to first frame
   * against production while a flight animation lasts ~300 ms. Whoever guessed
   * would be choosing between a hole and a surface that overstays.
   *
   * Leave it unset on an origin surface, and on the flight layer's own: a
   * surface that handed off to itself would release on its own first frame.
   */
  flightId?: string;
  /**
   * Render the video arm with NO player, unbinding this element from it while
   * the element is still in the DOM.
   *
   * expo-video's web player mirrors pause across every element bound to it, and
   * a `<video>` removed from the DOM is auto-paused by the browser, so a dying
   * element pauses the one the viewer is watching.
   *
   * Setting this for one commit runs expo-video's own `[props.player]` effect
   * early — and the half that matters is `removeAttribute('src'); load()`
   * (`VideoView.web.js:206`), not the unbind beside it. The media element load
   * algorithm pauses WITHOUT firing `pause` (measured in real Chrome, with
   * controls), so the element goes quiet and its later removal fires nothing.
   * Unbinding alone does not help: `unmountVideoView` never clears the handler
   * it installed. See `releaseFlight`, and
   * `scripts/probe-expo-video-listener-leak.mjs`, which measures that in real
   * Chrome against expo-video's real class — including that grafting the
   * missing `_removeListeners` into it makes the leak go away.
   */
  detached?: boolean;
  /**
   * Called when the box shows a picture: the image's preview layer or the
   * image itself (whichever paints first; it may be called again for the
   * other), or a failed preview, so a caller waiting on it never waits for
   * ever. A viewer that flies out of an on-screen thumbnail waits for this
   * before it hides the thumbnail and starts to move, so the photo is never
   * missing from the screen for a frame.
   */
  onPicture?: () => void;
  /** Dimensions from the full image's own decode, never its preview or a video poster. */
  onImageSize?: (size: BloomImageLoadInfo) => void;
}

/**
 * A still image, or a video fed by a player the CONSUMER owns.
 *
 * The video arm mounts a `VideoView` around the caller's `player`. Bloom never
 * creates, replaces or releases that player — handing one player to a new view
 * is what moves a playing video between surfaces without restarting it, and it
 * is the reason this component takes a player object rather than a source URL.
 */
export const MediaSurface = memo(function MediaSurface({
  content,
  style,
  contentFit = 'contain',
  surfaceType = 'textureView',
  renderVideo,
  nativeControls = false,
  accessibilityLabel,
  pointerEvents,
  flightId,
  detached = false,
  onPicture,
  onImageSize,
}: MediaSurfaceProps) {
  // Captured once — see `surfaceType` above. A consumer changing it later gets
  // the value the view was mounted with, which is the only value expo-video
  // supports.
  const [mountedSurfaceType] = useState(surfaceType);

  // A slot rebuilt on every render re-renders this surface — and on web
  // republishes the shared node — every time the row it lives in renders, which
  // nothing at runtime reports: the picture is correct and the app is just
  // doing work in proportion to its render count.
  //
  // What is counted is a RUN of consecutive commits that each carried a new
  // slot, NOT how many times the slot has ever changed. The lifetime count
  // cannot tell the defect from a correctly memoised slot: Bloom's own
  // documented example lists `isWatched` in its deps, so its identity changes
  // once per activation of a long-lived surface, and any such consumer reaches
  // any fixed lifetime total eventually. It would then be told to do the thing
  // it is already doing, with no way to make the warning stop — which is worse
  // than not warning, because the advice is unsatisfiable. A slot rebuilt per
  // render is different in kind: it is new on EVERY commit, including the ones
  // where nothing it reads changed.
  //
  // The run must also be FAST, and that second condition is what covers the
  // consumer who memoised everything else too. With `content` and the rest
  // stable, `memo` skips the renders where only the parent changed, so this
  // component commits ONLY when the slot changes — every commit carries a new
  // slot and the run never breaks, even though there is nothing to fix and no
  // cost to pay. Rate is what tells them apart, and it is what the warning was
  // ever about: a slot rebuilt per render churns as fast as its row renders,
  // while one rebuilt when its state changes moves at the speed of a finger.
  //
  // All three refs are written from effects rather than in render: a
  // render-phase ref write makes the React Compiler bail on the whole
  // component. The first effect fires only when the identity changed, and the
  // second — declared after it, and with no dependency array, so it runs on
  // every commit — is what reads that mark and either extends the run or
  // clears it.
  const slotChangedInCommit = useRef(false);
  const slotChurnRun = useRef(0);
  const slotChurnRunStartedAt = useRef(0);
  useEffect(() => {
    slotChangedInCommit.current = true;
  }, [renderVideo]);
  useEffect(() => {
    if (renderVideo === undefined || !slotChangedInCommit.current) {
      slotChurnRun.current = 0;
      return;
    }
    slotChangedInCommit.current = false;
    const now = Date.now();
    if (
      slotChurnRun.current === 0 ||
      now - slotChurnRunStartedAt.current > SLOT_IDENTITY_CHURN_WINDOW_MS
    ) {
      slotChurnRun.current = 1;
      slotChurnRunStartedAt.current = now;
      return;
    }
    slotChurnRun.current += 1;
    if (slotChurnRun.current === SLOT_IDENTITY_CHURN_LIMIT) warnSlotNotMemoised();
  });

  // Both arms report the same fact — "there is a picture here now" — because the
  // destination of a flight can be either, and a caller should not have to know
  // which one it wired. expo-video raises `onFirstFrameRender` from `loadeddata`
  // on web; expo-image's `onDisplay` means the image has actually been painted
  // (native `onLoad` can run before that first frame).
  const reportLive = useCallback(() => {
    if (flightId !== undefined) handOffFlight(flightId);
  }, [flightId]);
  const reportImage = useCallback(() => {
    onPicture?.();
    reportLive();
  }, [onPicture, reportLive]);

  const still = content.kind === 'video' ? content.poster : content.uri;
  const cachePolicy = imagePolicy(content);
  const previewUri = content.kind === 'video' ? undefined : content.previewUri;
  // The already-visible thumbnail, as its OWN layer under the full image rather
  // than expo-image's `placeholder`: a placeholder reports nothing when it
  // paints, and "the preview is on screen" is the moment a viewer flying out of
  // that thumbnail can take its place. It stays under the full image, which
  // fades in over it, and stays the picture if the full image fails.
  const preview =
    still !== undefined && previewUri !== undefined && previewUri !== still
      ? previewUri
      : undefined;

  return (
    <Animated.View style={[styles.box, style]} pointerEvents={pointerEvents}>
      {preview === undefined ? null : (
        <Image
          key={`preview:${cachePolicy}:${preview}`}
          source={{ uri: preview }}
          recyclingKey={preview}
          contentFit={contentFit}
          style={StyleSheet.absoluteFill}
          cachePolicy={cachePolicy}
          priority="high"
          loading="eager"
          transition={0}
          onDisplay={onPicture}
          onError={onPicture}
          {...webDraggableProps}
        />
      )}
      {still === undefined ? null : (
        // Behind the video (and the whole picture on the image arm), so the box
        // is never empty while a first frame decodes and a flight that starts
        // before playback still carries a picture. This is also why a flight
        // never has to wait for a decode: an unpainted `<video>` sets no
        // `poster` attribute and an Android TextureView runs with the ExoPlayer
        // shutter off, so neither draws anything opaque over this.
        <Image
          key={`${cachePolicy}:${still}`}
          source={{ uri: still }}
          recyclingKey={still}
          contentFit={contentFit}
          style={StyleSheet.absoluteFill}
          cachePolicy={cachePolicy}
          priority="high"
          loading="eager"
          transition={preview === undefined ? 0 : 120}
          accessibilityLabel={accessibilityLabel}
          onLoad={
            content.kind !== 'video' && onImageSize
              ? ({ source }) => onImageSize({ width: source.width, height: source.height })
              : undefined
          }
          // Both arms report a picture, but only the arm that IS the picture
          // reports being live. On the video arm the poster is scenery: handing
          // off on it would release the flying surface while the destination
          // still had no video.
          onDisplay={content.kind === 'video' ? onPicture : reportImage}
          {...webDraggableProps}
        />
      )}
      {content.kind === 'video' && renderVideo !== undefined
        ? renderVideo({
            player: detached ? null : content.player,
            // The same style Bloom's own view gets, for the same reason: a
            // replaced element that is not told its size paints at 300x150.
            style: [StyleSheet.absoluteFill, styles.fillReplaced],
            contentFit,
          })
        : null}
      {content.kind === 'video' && renderVideo === undefined ? (
        // Mounted for the video arm only, and only when Bloom is the one
        // building the element: the view is what loads the optional native peer,
        // and neither an image surface nor a consumer that brought its own view
        // may make an app resolve it. When the peer is missing it renders
        // nothing, so the poster above stays the picture — a still frame reads
        // as a video that has not started, a black hole as a broken app — and
        // it warns once, in dev. It is also what makes the `<video>` inline on
        // web: without `playsinline` iPhone Safari never starts it.
        <VideoView
          player={detached ? null : content.player}
          contentFit={contentFit}
          surfaceType={mountedSurfaceType}
          nativeControls={nativeControls}
          // `absoluteFill` ALONE does not size this, and the reason is a CSS
          // rule rather than a bug: expo-video renders a DOM `<video>`, which is
          // a REPLACED element, and `position:absolute; inset:0` with
          // `width/height:auto` resolves a replaced element to its INTRINSIC
          // size — 300x150, the `<video>` default — instead of stretching it.
          // Measured: inside a 320x200 box the element computed
          // `left/right/top/bottom: 0px` and `width: 300px; height: 150px`, so
          // it sat at the default while the box animated around it and then
          // jumped when metadata arrived. The poster escapes this only because
          // expo-image sizes its own element.
          style={[StyleSheet.absoluteFill, styles.fillReplaced]}
          accessibilityLabel={accessibilityLabel}
          onFirstFrameRender={reportLive}
        />
      ) : null}
    </Animated.View>
  );
});

MediaSurface.displayName = 'MediaSurface';

let hasWarnedAboutSlotChurn = false;

/**
 * One warning per module lifetime, and none in production — same mechanism as
 * `warnExpoVideoUnavailable`.
 */
function warnSlotNotMemoised(): void {
  if (process.env.NODE_ENV === 'production' || hasWarnedAboutSlotChurn) return;
  hasWarnedAboutSlotChurn = true;
  console.warn(
    `[Bloom] A \`renderVideo\` slot was a NEW function on ${SLOT_IDENTITY_CHURN_LIMIT} ` +
      'consecutive renders, including ones where nothing it reads changed. The slot is ' +
      'compared by identity — on web it is part of what a media host publishes to the ' +
      'flight layer — so one rebuilt per render re-renders the surface per render. Wrap ' +
      'it in `useCallback` with the props it actually reads. A slot that changes when ' +
      'those props change is fine and does not reach this.',
  );
}

/**
 * The STILL of a media item — a video's poster, or the image itself — and never
 * a video view.
 *
 * This is what every surface that is not the live one renders: an off-screen
 * gallery page, a thumbnail-strip tile, an origin placeholder while its media is
 * in flight. Mounting a `MediaSurface` there instead would put a second
 * `VideoView` on the same player, which is precisely what the "one live surface
 * per id" contract forbids — and on a thumbnail strip it would mean one decoder
 * per tile.
 */
export function MediaPoster({
  content,
  style,
  contentFit = 'cover',
  accessibilityLabel,
}: {
  content: MediaSurfaceContent;
  style?: MediaPosterStyle;
  contentFit?: 'contain' | 'cover';
  accessibilityLabel?: string;
}) {
  const uri = content.kind === 'video' ? content.poster : content.previewUri || content.uri;
  if (uri === undefined) return <EmptyMediaSurface style={style} />;
  const cachePolicy = imagePolicy(content);
  return (
    <Image
      key={`${cachePolicy}:${uri}`}
      source={{ uri }}
      recyclingKey={uri}
      contentFit={contentFit}
      style={style}
      cachePolicy={cachePolicy}
      transition={0}
      accessibilityLabel={accessibilityLabel}
      {...webDraggableProps}
    />
  );
}

/**
 * A box with no media at all — what a gallery page renders for a video item
 * whose poster is unknown, so the layout never collapses.
 */
export function EmptyMediaSurface({ style }: { style?: MediaPosterStyle }) {
  return <View style={[styles.empty, style]} pointerEvents="none" />;
}

const styles = StyleSheet.create({
  /**
   * Explicit size for a REPLACED element. Redundant for a `<div>` and
   * load-bearing for a `<video>` — see the note at the call site.
   */
  fillReplaced: {
    width: '100%',
    height: '100%',
  },
  box: {
    // What makes the box's corner radius actually clip a video, and the other
    // half of why the Android surface has to be a `textureView`.
    overflow: 'hidden',
  },
  empty: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
});
