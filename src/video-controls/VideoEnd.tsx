import { useCallback, useEffect, useState, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { cancelAnimation, Easing, useSharedValue, withTiming } from 'react-native-reanimated';
import { Button } from '../button';
import { RiCloseLine } from '../icons/remix/RiCloseLine';
import { RiRefreshLine } from '../icons/remix/RiRefreshLine';
import { OxyPlayFill } from '../icons/oxy/OxyPlayFill';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { BloomImage } from '../image';
import { MeterRing } from '../stat-bar/MeterRing';
import { Text } from '../typography';
import type { VideoLabels } from './video-model';
import type { VideoControlsProps } from './video-types';

const COUNTDOWN_SECONDS = 5;

// The player owns the countdown. A portal may remount the end card when
// entering or leaving fullscreen, including after the viewer cancelled.
export function useVideoCountdown({
  suggestions,
  onSuggestionPress,
  ended,
  autoplay,
}: Pick<VideoControlsProps, 'suggestions' | 'onSuggestionPress' | 'ended' | 'autoplay'>) {
  const [cancelled, setCancelled] = useState(false);
  const [seconds, setSeconds] = useState(COUNTDOWN_SECONDS);
  const first = suggestions?.[0];
  const targetId = first?.id;
  const countdown = !!(ended && first && onSuggestionPress && autoplay && !cancelled);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
  const next = useRef({ first, onSuggestionPress, countdown });
  next.current = { first, onSuggestionPress, countdown };
  const cancel = useCallback(() => {
    clearInterval(timer.current);
    timer.current = undefined;
    setCancelled(true);
  }, []);
  const advance = useCallback(() => {
    const item = next.current.first;
    if (!next.current.countdown || !item || item.id !== targetId || timer.current === undefined)
      return;
    cancel();
    next.current.onSuggestionPress?.(item);
  }, [cancel, targetId]);
  useEffect(() => {
    if (!ended) {
      setCancelled(false);
      return;
    }
    if (!countdown) return;
    setSeconds(COUNTDOWN_SECONDS);
    let remaining = COUNTDOWN_SECONDS;
    timer.current = setInterval(() => {
      remaining -= 1;
      if (remaining > 0) setSeconds(remaining);
      else advance();
    }, 1000);
    return () => {
      clearInterval(timer.current);
      timer.current = undefined;
    };
  }, [ended, countdown, advance]);
  return { seconds: countdown ? seconds : undefined, cancel, advance };
}

// Decoration only. Remounting it after rotation never starts a new timer.
function CountdownRing({
  seconds,
  size,
  testID,
}: {
  seconds: number;
  size: number;
  testID?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const elapsed = 1 - seconds / COUNTDOWN_SECONDS;
  const progress = useSharedValue(elapsed);
  useEffect(() => {
    progress.value = reduced
      ? elapsed
      : withTiming(elapsed + 1 / COUNTDOWN_SECONDS, { duration: 1000, easing: Easing.linear });
    return () => cancelAnimation(progress);
  }, [elapsed, progress, reduced]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <MeterRing
        decorative
        progress={progress}
        size={size}
        thickness={size >= 64 ? 4 : 3}
        track="rgba(255,255,255,0.24)"
        fill="white"
        testID={testID && `${testID}-countdown`}
      />
    </View>
  );
}

interface EndProps extends Pick<VideoControlsProps, 'suggestions' | 'onSuggestionPress'> {
  countdown: ReturnType<typeof useVideoCountdown>;
  words: Required<VideoLabels>;
  onReplay: () => void;
  compact: boolean;
  shallow: boolean;
  /** Clear the floating header controls on either edge of a short inline picture. */
  sideInset: number;
  narrow: boolean;
  tight: boolean;
  testID?: string;
}

/** Mount only at the end so idle players never fetch the next artwork or own a timer. */
export function VideoEnd({
  suggestions,
  onSuggestionPress,
  countdown: { seconds, cancel, advance },
  words: w,
  onReplay,
  compact,
  shallow,
  sideInset,
  narrow,
  tight,
  testID,
}: EndProps) {
  const first = suggestions?.[0];
  const playSize = shallow ? 44 : 64;

  return (
    <View
      style={[
        styles.content,
        shallow && styles.shallow,
        tight && styles.inline,
        { paddingHorizontal: sideInset },
      ]}
    >
      {seconds !== undefined && first ? (
        <>
          {!tight && (
            <Text numberOfLines={1} style={styles.title}>
              {`${w.upNext} (${seconds})${shallow ? ` · ${first.title}` : ''}`}
            </Text>
          )}
          {!shallow && (
            <View style={[styles.row, styles.next]}>
              {first.poster && !narrow && (
                <BloomImage source={{ uri: first.poster }} alt="" style={styles.cover} />
              )}
              <Text numberOfLines={2} style={[styles.title, styles.nextTitle]}>
                {first.title}
              </Text>
            </View>
          )}
          <View style={shallow ? styles.row : styles.actions}>
            <Button
              material="flat"
              colors={{ background: 'rgba(0,0,0,0.36)', foreground: 'white' }}
              accessibilityLabel={`${w.playNext} · ${first.title}`}
              iconOnly
              size={playSize}
              iconSize={shallow ? 22 : 32}
              icon={OxyPlayFill}
              decoration={
                <CountdownRing key={first.id} size={playSize} seconds={seconds} testID={testID} />
              }
              onPress={advance}
            />
            {narrow ? (
              <Button
                material="lens"
                iconOnly
                icon={RiCloseLine}
                accessibilityLabel={w.cancel}
                onPress={cancel}
              />
            ) : (
              <Button material="lens" accessibilityLabel={w.cancel} onPress={cancel}>
                {w.cancel}
              </Button>
            )}
          </View>
        </>
      ) : (
        <>
          {first && onSuggestionPress && (
            <View style={[styles.row, styles.suggestions, tight && styles.single]}>
              {suggestions?.slice(0, tight ? 1 : compact ? 2 : 4).map((item) => (
                <Pressable
                  key={item.id}
                  accessibilityLabel={item.title}
                  role="button"
                  onPress={() => onSuggestionPress(item)}
                  style={[styles.card, shallow && styles.chip]}
                >
                  {item.poster && !shallow && (
                    <BloomImage source={{ uri: item.poster }} alt="" style={styles.poster} />
                  )}
                  <Text numberOfLines={compact ? 1 : 2} style={styles.title}>
                    {item.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          <View style={styles.row}>
            <Button
              material="lens"
              iconOnly
              icon={RiRefreshLine}
              accessibilityLabel={w.replay}
              onPress={onReplay}
            />
          </View>
        </>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  content: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 8,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  row: { flexDirection: 'row', gap: 8, justifyContent: 'center', maxWidth: '100%' },
  actions: { alignItems: 'center', gap: 12 },
  next: { maxWidth: 420, width: '100%', alignItems: 'center', gap: 12 },
  cover: { width: 112, height: 63, borderRadius: 8 },
  nextTitle: { flexShrink: 1, fontSize: 15 },
  shallow: { gap: 4, paddingVertical: 0 },
  inline: { flexDirection: 'row' },
  single: { flex: 1 },
  chip: { paddingVertical: 2 },
  suggestions: { width: '100%' },
  title: { color: 'white', fontSize: 14, lineHeight: 20, fontWeight: '600', maxWidth: '100%' },
  card: {
    minWidth: 0,
    maxWidth: 210,
    flex: 1,
    gap: 4,
    padding: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  poster: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8 },
});
