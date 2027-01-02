import type React from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PointerEvent,
} from 'react-native';
import { Button } from '../button';
import { BUTTON_GEOMETRY, floatingControlSize } from '../button/shared';
import { useDirectionProps } from '../hooks/use-is-rtl';
import { OxyPlayFill } from '../icons/oxy/OxyPlayFill';
import { OxyPauseFill } from '../icons/oxy/OxyPauseFill';
import { RiSkipForwardFill } from '../icons/remix/RiSkipForwardFill';
import { SpinnerIcon } from '../loading/SpinnerIcon';
import { useCommonMessages } from '../locale/common-messages';
import { useMessages } from '../locale/messages';
import { isTextEntry } from '../overlay/modal-keyboard';
import { EdgeScrim } from '../page-header/EdgeScrim';
import { FullscreenAnchor } from '../portal/fullscreen';
import { clamp } from '../styles/clamp';
import { IS_WEB } from '../styles/platform';
import { webDataSet } from '../styles/web-data';
import { useTouchInput } from '../styles/pointer';
import { pointerEventsStyles } from '../styles/pointer-events';
import { Surface } from '../surface';
import { surfaceFillVars, SurfaceLevelProvider } from '../styles/surface-levels';
import { BloomColorScope } from '../theme/color-scope';
import { Text } from '../typography';
import { MEDIA_CONTROLS_MESSAGES } from '../media-controls/messages';
import { formatDuration, mediaShortcut } from '../media-controls/shared';
import {
  chapterIndexAt,
  CHAPTER_PILL_WIDTH,
  COMPACT_WIDTH,
  placeChapters,
  skipRangeAt,
  skipTarget,
  type VideoLabels,
} from './video-model';
import type { VideoControlsProps } from './video-types';
import {
  VideoChapters,
  VideoFullscreenButton,
  VideoOptions,
  type SleepTimer,
} from './VideoOptions';
import { useVideoCountdown, VideoEnd } from './VideoEnd';
import { VideoTimeline } from './VideoTimeline';
import { VolumeControl, volumeIconFor, toggleMediaMute } from '../media-controls/VolumeControl';

const HIDE_MS = 3000;
const MOUSE_LEAVE_MS = 600;
const DOUBLE_TAP_MS = 300;
const LOADING_MS = 400;
const JUMP = 10;
type Feedback = 'play' | 'pause' | 'back' | 'forward';

function useVisibleControls(playing: boolean, held: boolean) {
  const [reader, setReader] = useState(false);
  const [visible, setVisible] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mouseAway = useRef(false);
  const locked = held || reader;
  useEffect(() => {
    if (IS_WEB) return;
    let active = true;
    const change = (value: boolean) => {
      if (active) setReader(value);
    };
    void AccessibilityInfo.isScreenReaderEnabled().then(change);
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', change);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    // A paused frame never hides the controls automatically, but a viewer
    // can still uncover the picture with a tap.
    if (playing && !locked) {
      timer.current = setTimeout(
        () => setVisible(false),
        mouseAway.current ? MOUSE_LEAVE_MS : HIDE_MS,
      );
    }
  }, [locked, playing]);
  const reveal = useCallback(() => {
    setVisible(true);
    schedule();
  }, [schedule]);
  useEffect(() => {
    reveal();
    return () => clearTimeout(timer.current);
  }, [reveal]);
  function mouseInside(inside: boolean) {
    mouseAway.current = !inside;
    if (inside) reveal();
    else schedule();
  }
  return { visible: visible || locked, reveal, hide: () => setVisible(false), mouseInside };
}

// Keep the decoder's id, since menus may change the selection or reorder renditions.
function useCaptionToggle(captions: VideoControlsProps['captions']) {
  const previous = useRef<string | null>(null);
  const selected = captions?.selected;
  const available = Boolean(captions?.options.length);
  useEffect(() => {
    if (!available) previous.current = null;
    else if (selected != null) previous.current = selected;
  }, [available, selected]);

  return useCallback(() => {
    if (!captions?.options.length) return;
    const { selected, options, onChange } = captions;
    if (selected !== null) return onChange(null);
    const remembered = options.find((option) => option.id === previous.current);
    onChange(remembered?.id ?? options[0]?.id ?? null);
  }, [captions]);
}

/** Overlay a single player instance. The host remains responsible for the decoder and its lifetime. */
export const VideoControls = memo(function VideoControls(props: VideoControlsProps) {
  const {
    playing,
    muted,
    onMutedChange,
    failed,
    waiting,
    labels,
    volume = 1,
    onVolumeChange,
    onSeek,
    onPlayingChange,
  } = props;
  // A decoder can report that playback resumed before it clears its end event.
  const ended = !!props.ended && !playing;
  const toggleCaptions = useCaptionToggle(props.captions);
  const root = useRef<React.ComponentRef<typeof View>>(null);
  const { messages: m, locale } = useMessages(MEDIA_CONTROLS_MESSAGES);
  const common = useCommonMessages();
  const words = useMemo<Required<VideoLabels>>(
    () => ({
      play: m.play,
      pause: m.pause,
      seek: m.seek,
      mute: m.mute,
      unmute: m.unmute,
      volume: m.volume,
      retry: common.retry,
      close: common.close,
      cancel: common.cancel,
      ...m.video,
      ...labels,
    }),
    [m, common, labels],
  );
  const touch = useTouchInput();
  const direction = useDirectionProps();
  const controlSize = BUTTON_GEOMETRY[floatingControlSize(touch)].height;
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  const [menu, setMenu] = useState(false);
  const [overToolbar, setOverToolbar] = useState(false);
  const [focusing, setFocusing] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);
  const [sleep, setSleep] = useState<SleepTimer>('off');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const loading = !!(waiting && !failed && !ended);
  const { visible, reveal, hide, mouseInside } = useVisibleControls(
    playing,
    !!(ended || failed || waiting || menu || focusing || overToolbar) || drag !== null,
  );
  const countdown = useVideoCountdown({
    ended: ended && !failed,
    autoplay: props.autoplay && sleep !== 'end' && !props.loop,
    suggestions: props.suggestions,
    onSuggestionPress: props.onSuggestionPress,
  });
  const duration = Number.isFinite(props.duration) && props.duration > 0 ? props.duration : 0;
  const time = Number.isFinite(props.currentTime) ? Math.max(0, props.currentTime) : 0;
  const shown = drag ?? time;
  const compact = width < COMPACT_WIDTH;
  // Four controls, one group divider, three 6pt gaps and two 12pt margins.
  // Shrink only the gaps in a small dock. A single h:mm:ss clock needs
  // another 69pt with its own padding and gap.
  const toolbarWidth = 4 * controlSize + 1 + 3 * 6 + 2 * 12;
  const snug = width > 0 && width < toolbarWidth;
  const hours = duration >= 3600 || shown >= 3600;
  const elapsedWidth = hours ? toolbarWidth + 69 : touch ? 282 : 236;
  const clockWidth = hours ? 384 : touch ? 312 : 288;
  // Count the space above the toolbar (button, timeline, gap and bottom inset).
  // A pair of 16:9 posters, two text lines and the replay action need 248pt.
  // Layout can round a 16:9 dock up by half a pixel. Leave the timeline
  // out at the boundary too, so the 44pt end action never clips.
  const endOnly = ended && drag === null && height > 0 && height <= controlSize + 42 + 44;
  const toolbar = controlSize + (endOnly ? 12 : 42);
  const short = height - toolbar < 248;
  const sideInset = short && !props.fullscreen ? controlSize + 24 : 12;
  // A cue hugs the bottom and can run under the toolbar once it fades. Only
  // reserve the back button's edge when a three-line cue could intersect it.
  const overlayBottom = visible ? toolbar + 6 : 12;
  const cueInset = !props.fullscreen && height - overlayBottom < 132 ? sideInset : 12;
  const iconSkip = Boolean(props.caption && width < 480);
  const chapters = useMemo(
    () => placeChapters(props.chapters, duration),
    [props.chapters, duration],
  );
  const index = chapterIndexAt(chapters, shown);
  const hasChapter = chapters.length > 0 && width >= CHAPTER_PILL_WIDTH;
  const skip = skipRangeAt(props.skipRanges, time, duration);
  const pausedLabel = playing ? words.pause : words.play;
  const muteLabel = muted ? words.unmute : words.mute;
  const toggleSound = () => toggleMediaMute(muted, volume, onMutedChange, onVolumeChange);
  const play = useRef(onPlayingChange);
  play.current = onPlayingChange;

  useEffect(() => {
    if (!loading) {
      setBusy(false);
      return;
    }
    const timer = setTimeout(() => setBusy(true), LOADING_MS);
    return () => clearTimeout(timer);
  }, [loading]);
  useEffect(() => {
    if (typeof sleep !== 'number') return;
    const timer = setTimeout(() => {
      play.current(false);
      setSleep('off');
    }, sleep * 60000);
    return () => clearTimeout(timer);
  }, [sleep]);
  const changeSleep = useCallback(
    (value: SleepTimer) => {
      if (value === 'end' && props.loop) props.onLoopChange?.(false);
      setSleep(value);
    },
    [props.loop, props.onLoopChange],
  );

  const pendingTap = useRef<{
    dir: number;
    at: number;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const cancelTap = useCallback(() => {
    clearTimeout(pendingTap.current?.timer);
    pendingTap.current = null;
  }, []);
  const opensPicture = !!props.onPicturePress;
  useEffect(() => {
    // A dock or a fullscreen portal keeps the same player. A side tap in
    // the old picture must not hide or seek the new presentation.
    if (props.fullscreen || opensPicture) reveal();
    return cancelTap;
  }, [props.fullscreen, opensPicture, reveal, cancelTap]);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(feedbackTimer.current), []);
  function flash(action: Feedback) {
    setFeedback(action);
    clearTimeout(feedbackTimer.current);
    const duration = action === 'back' || action === 'forward' ? 520 : 450;
    feedbackTimer.current = setTimeout(() => setFeedback(null), duration);
  }
  // Do not wait for the decoder to confirm a replay or a seek. It may
  // still be buffering when the next video's countdown finishes.
  const { cancel: cancelCountdown } = countdown;
  const seek = useCallback(
    (seconds: number) => {
      if (!duration || !Number.isFinite(seconds)) return;
      if (ended && seconds < duration) cancelCountdown();
      onSeek(clamp(seconds, 0, duration));
    },
    [duration, onSeek, ended, cancelCountdown],
  );
  const jumpBy = (dir: number) => {
    if (!duration) return;
    seek(time + dir * JUMP);
    flash(dir < 0 ? 'back' : 'forward');
    reveal();
  };
  const replay = () => {
    cancelCountdown();
    if (sleep === 'end') setSleep('off');
    onSeek(0);
    onPlayingChange(true);
  };
  const toggle = () => {
    if (ended) replay();
    else onPlayingChange(!playing);
    reveal();
  };
  function toggleWithFeedback() {
    flash(playing && !ended ? 'pause' : 'play');
    toggle();
  }
  const touchPress = useRef<boolean | null>(null);
  function focusPicture() {
    (root.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
    setFocusing(false);
  }
  // Both actions remove the focused button. Keep subsequent shortcuts in
  // the picture without stealing focus when the timer expires on its own.
  function endAction(action: () => void) {
    return () => {
      if (IS_WEB) focusPicture();
      action();
    };
  }
  // After a mouse action Space controls playback. A menu trigger keeps
  // focus so the menu can restore it. Tab still reaches every control.
  function restoreToolbarFocus({ nativeEvent, target }: PointerEvent) {
    if (nativeEvent.pointerType !== 'mouse' || nativeEvent.button !== 0) return;
    // Portalled menu rows also bubble through the toolbar. A toggle may
    // leave that menu open, with its focus and arrow keys still in use.
    if (!(target instanceof Element) || target.closest('[aria-haspopup], [role="menu"]')) return;
    if (target.closest('button, [role="button"], [role="slider"], [role="switch"]')) {
      focusPicture();
    }
  }
  function picturePress(event: GestureResponderEvent) {
    const first = pendingTap.current;
    cancelTap();
    if (props.onPicturePress) {
      props.onPicturePress();
      return;
    }
    // RNW Pressable forwards the click, whose coordinates are in the viewport.
    // A native press is already relative to the picture.
    const click = event.nativeEvent as unknown as MouseEvent;
    if (IS_WEB && !(touchPress.current ?? touch)) {
      focusPicture();
      toggleWithFeedback();
      if (click.detail === 2) props.onFullscreenChange?.(!props.fullscreen);
      return;
    }
    const rect = IS_WEB ? root.current?.getBoundingClientRect() : undefined;
    const x = rect ? click.clientX - rect.left : event.nativeEvent.locationX;
    const dir =
      width > 0 && Number.isFinite(x) ? (x < width / 3 ? -1 : x > (width * 2) / 3 ? 1 : 0) : 0;
    // A single side tap waits for the second one. A tap in the middle is immediate.
    const at = Number.isFinite(event.timeStamp) ? event.timeStamp : Date.now();
    if (first && first.dir === dir && at >= first.at && at - first.at < DOUBLE_TAP_MS) {
      jumpBy(dir);
      return;
    }
    const single = () => {
      pendingTap.current = null;
      if (visible) hide();
      else reveal();
    };
    if (dir && duration) pendingTap.current = { dir, at, timer: setTimeout(single, DOUBLE_TAP_MS) };
    else single();
  }
  const exitFullscreen = props.fullscreen ? props.onFullscreenChange : undefined;
  function shortcut(event: React.KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if (failed && !(key === 'f' && exitFullscreen)) return;
    if (menu && !failed) return;
    // Space activates a focused button. Sliders own their arrows, while a
    // focused playback button should still allow the viewer to seek.
    if (event.target !== event.currentTarget) {
      if (key === ' ' || !(event.target instanceof Element)) return;
      if (isTextEntry(event.target) || event.target.closest('input, [role~="textbox"]')) return;
      if (key.startsWith('arrow') && !event.target.closest('button, [role="button"]')) return;
    }
    if (key === ' ' || key === 'k') toggleWithFeedback();
    else if (key === 'm') toggleSound();
    else if (key === 'arrowleft' || key === 'j') jumpBy(-1);
    else if (key === 'arrowright' || key === 'l') jumpBy(1);
    else if (key === 'f' && props.onFullscreenChange) props.onFullscreenChange(!props.fullscreen);
    else if (key === 'i' && props.onPictureInPictureChange)
      props.onPictureInPictureChange(!props.pictureInPicture);
    else if (key === 'c' && props.captions?.options.length) toggleCaptions();
    else return;
    event.preventDefault();
    event.stopPropagation();
    reveal();
  }
  const webProps: Record<string, unknown> | undefined = IS_WEB
    ? {
        tabIndex: 0,
        role: 'group' as const,
        onKeyDown: shortcut,
        onPointerMove: (e: React.PointerEvent) => {
          if (e.pointerType === 'mouse') mouseInside(true);
        },
        onPointerLeave: (e: React.PointerEvent) => {
          if (e.pointerType === 'mouse') mouseInside(false);
        },
        onPointerDown: (e: React.PointerEvent) => {
          touchPress.current = e.pointerType === 'touch';
          setFocusing(false);
        },
        onFocus: (e: React.FocusEvent<HTMLElement>) => {
          if (e.target.matches(':focus-visible')) {
            setFocusing(true);
            reveal();
          }
        },
        onBlur: (e: React.FocusEvent<HTMLElement>) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusing(false);
        },
      }
    : undefined;
  const controls = (
    <FullscreenAnchor.Provider value={root}>
      <BloomColorScope mode="dark" colorPreset="mono" asChild>
        <View
          ref={root}
          {...webProps}
          accessibilityLabel={IS_WEB ? words.controls : undefined}
          aria-busy={loading && busy}
          testID={props.testID}
          style={[styles.root, IS_WEB && !focusing && styles.pointerFocus]}
          onLayout={(e) => {
            const layout = e.nativeEvent.layout;
            setSize({ width: layout.width, height: layout.height });
          }}
        >
          {failed ? (
            <View style={styles.center}>
              <Text style={styles.message}>{words.unavailable}</Text>
              {(props.onRetry || exitFullscreen) && (
                <Button.Group material="lens" style={styles.recovery}>
                  {props.onRetry && <Button onPress={props.onRetry}>{words.retry}</Button>}
                  {exitFullscreen && (
                    <VideoFullscreenButton words={words} fullscreen onChange={exitFullscreen} />
                  )}
                </Button.Group>
              )}
            </View>
          ) : (
            <>
              <Pressable
                testID={props.testID && `${props.testID}-picture`}
                {...(props.fullscreen && !visible ? webDataSet({ bloomVideoIdle: '' }) : null)}
                tabIndex={IS_WEB ? -1 : undefined}
                accessible={false}
                focusable={false}
                style={StyleSheet.absoluteFill}
                onPress={picturePress}
              />
              {visible && (
                <>
                  <View style={[styles.scrim, pointerEventsStyles.none]}>
                    <EdgeScrim color="#000000" edge="bottom" falloff="linear" />
                  </View>
                  {props.actions}
                  <View
                    style={[styles.foot, snug && styles.snugFoot, pointerEventsStyles['box-none']]}
                    onPointerEnter={(e) => {
                      if (e.nativeEvent.pointerType === 'mouse') setOverToolbar(true);
                    }}
                    onPointerLeave={() => setOverToolbar(false)}
                    onPointerUp={IS_WEB ? restoreToolbarFocus : undefined}
                  >
                    {!endOnly && (
                      <VideoTimeline
                        chapters={chapters}
                        duration={duration}
                        currentTime={time}
                        buffered={props.buffered ?? 0}
                        label={words.seek}
                        valueText={m.seekValue}
                        onSeek={seek}
                        onDragChange={setDrag}
                      />
                    )}
                    <View
                      style={[styles.row, snug && styles.snugRow, pointerEventsStyles['box-none']]}
                    >
                      <Button
                        material="lens"
                        tone="neutral"
                        iconOnly
                        icon={playing ? OxyPauseFill : OxyPlayFill}
                        style={styles.fixed}
                        {...mediaShortcut(pausedLabel, 'K')}
                        accessibilityLabel={pausedLabel}
                        onPress={toggle}
                      />
                      {compact || touch || !onVolumeChange ? (
                        <Button
                          material="lens"
                          tone="neutral"
                          iconOnly
                          icon={volumeIconFor(volume, muted)}
                          style={styles.fixed}
                          {...mediaShortcut(muteLabel, 'M')}
                          accessibilityLabel={muteLabel}
                          onPress={toggleSound}
                        />
                      ) : (
                        <Surface
                          material="lens"
                          radius={controlSize / 2}
                          style={{ height: controlSize, justifyContent: 'center' }}
                        >
                          <VolumeControl
                            volume={volume}
                            muted={muted}
                            onVolumeChange={onVolumeChange}
                            onMutedChange={onMutedChange}
                            muteLabel={words.mute}
                            muteShortcut="M"
                            unmuteLabel={words.unmute}
                            accessibilityLabel={words.volume}
                            sliderWidth={64}
                            sliderVisibility="expand"
                          />
                        </Surface>
                      )}
                      {width >= elapsedWidth && (
                        <Surface
                          material="lens"
                          radius={controlSize / 2}
                          style={[styles.time, { height: controlSize }]}
                        >
                          <Text numberOfLines={1} style={styles.clock}>
                            {duration && width >= clockWidth
                              ? `${formatDuration(shown)} / ${formatDuration(duration)}`
                              : formatDuration(shown)}
                          </Text>
                        </Surface>
                      )}
                      {hasChapter && (
                        <VideoChapters
                          words={words}
                          chapters={chapters}
                          index={index}
                          onSeek={seek}
                          onOpenChange={setMenu}
                        />
                      )}
                      <View style={styles.space} />
                      <VideoOptions
                        words={words}
                        locale={locale}
                        chapters={chapters}
                        index={index}
                        onSeek={seek}
                        onOpenChange={setMenu}
                        compact={compact}
                        chapterInMenu={chapters.length > 0 && !hasChapter}
                        videoHeight={props.videoHeight}
                        sleep={sleep}
                        setSleep={changeSleep}
                        captions={props.captions}
                        onToggleCaptions={toggleCaptions}
                        quality={props.quality}
                        audio={props.audio}
                        playbackRate={props.playbackRate}
                        onPlaybackRateChange={props.onPlaybackRateChange}
                        loop={props.loop}
                        onLoopChange={props.onLoopChange}
                        autoplay={props.autoplay}
                        onAutoplayChange={props.onAutoplayChange}
                        fullscreen={props.fullscreen}
                        onFullscreenChange={props.onFullscreenChange}
                        pictureInPicture={props.pictureInPicture}
                        onPictureInPictureChange={props.onPictureInPictureChange}
                      />
                    </View>
                  </View>
                </>
              )}
              {busy && loading && (
                <View style={[styles.center, pointerEventsStyles.none]}>
                  <SpinnerIcon size={36} color="white" />
                </View>
              )}
              {!busy && !ended && (feedback === 'play' || feedback === 'pause') && (
                <View style={[styles.center, pointerEventsStyles.none]}>
                  <View
                    key={feedback}
                    aria-hidden
                    {...webDataSet({ bloomVideoPulse: feedback })}
                    style={styles.pulse}
                  >
                    {feedback === 'play' ? (
                      <OxyPlayFill width={32} height={32} fill="white" />
                    ) : (
                      <OxyPauseFill width={32} height={32} fill="white" />
                    )}
                  </View>
                </View>
              )}
              {(feedback === 'back' || feedback === 'forward') && (
                <View
                  style={[
                    styles.center,
                    pointerEventsStyles.none,
                    { left: feedback === 'back' ? '0%' : '50%', width: '50%' },
                  ]}
                >
                  <Text
                    style={styles.message}
                    accessibilityLiveRegion="polite"
                    accessibilityLabel={feedback === 'back' ? words.skipBack : words.skipForward}
                  >
                    {feedback === 'back' ? '−10' : '+10'}
                  </Text>
                </View>
              )}
              {(props.caption || skip) && !ended && (
                <View
                  {...direction}
                  style={[StyleSheet.absoluteFill, pointerEventsStyles['box-none']]}
                >
                  <View
                    testID={props.testID && `${props.testID}-overlay`}
                    style={[
                      styles.overlay,
                      pointerEventsStyles['box-none'],
                      { bottom: overlayBottom, paddingStart: cueInset, paddingEnd: 12 },
                    ]}
                  >
                    {props.caption && (
                      <View style={[styles.caption, pointerEventsStyles['box-none']]}>
                        {props.caption}
                      </View>
                    )}
                    {skip && (
                      <Button
                        material="lens"
                        tone="neutral"
                        accessibilityLabel={skip.label}
                        {...(iconSkip
                          ? { iconOnly: true, icon: RiSkipForwardFill }
                          : { trailingIcon: RiSkipForwardFill })}
                        onPress={() => seek(skipTarget(skip, duration))}
                      >
                        {iconSkip ? undefined : skip.label}
                      </Button>
                    )}
                  </View>
                </View>
              )}
              {ended && (
                <View style={[styles.end, { bottom: toolbar }]}>
                  <VideoEnd
                    compact={compact}
                    shallow={short}
                    sideInset={Math.min(sideInset, Math.max(0, (width - 96) / 2))}
                    narrow={width > 0 && width - 2 * sideInset < 176}
                    tight={height - toolbar < 72}
                    testID={props.testID}
                    onReplay={endAction(replay)}
                    words={words}
                    countdown={{ ...countdown, cancel: endAction(cancelCountdown) }}
                    suggestions={props.suggestions}
                    onSuggestionPress={props.onSuggestionPress}
                  />
                </View>
              )}
            </>
          )}
        </View>
      </BloomColorScope>
    </FullscreenAnchor.Provider>
  );
  // The picture, not a parent card or dialog, is behind these controls.
  const overlay = <SurfaceLevelProvider level={0}>{controls}</SurfaceLevelProvider>;
  return props.renderSurface ? props.renderSurface(overlay) : overlay;
});

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, ...surfaceFillVars('var(--background)') },
  pointerFocus: { outlineWidth: 0 },
  center: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: 12 },
  pulse: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  recovery: { alignSelf: 'center' },
  message: {
    color: 'white',
    fontWeight: '600',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  scrim: {
    position: 'absolute',
    bottom: 0,
    start: 0,
    end: 0,
    height: '60%',
    maxHeight: 160,
    opacity: 0.56,
  },
  foot: { position: 'absolute', start: 12, end: 12, bottom: 12, gap: 6 },
  snugFoot: { start: 4, end: 4 },
  snugRow: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  space: { flexGrow: 1 },
  fixed: { flexShrink: 0 },
  time: {
    paddingHorizontal: 10,
    justifyContent: 'center',
    ...(IS_WEB ? {} : { direction: 'ltr' as const }),
    minWidth: 0,
    flexShrink: 0,
  },
  clock: {
    fontSize: 13,
    fontWeight: '500',
    color: 'white',
    fontVariant: ['tabular-nums'],
    writingDirection: 'ltr',
  },
  overlay: {
    position: 'absolute',
    start: 0,
    end: 0,
    maxHeight: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  caption: { flex: 1, minWidth: 0, alignItems: 'center' },
  end: { position: 'absolute', start: 0, end: 0, top: 0 },
});
