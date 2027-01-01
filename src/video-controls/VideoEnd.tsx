import { useEffect, useState, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../button';
import { RiRefreshLine } from '../icons/remix/RiRefreshLine';
import { OxyPlayFill } from '../icons/oxy/OxyPlayFill';
import { BloomImage } from '../image';
import { Text } from '../typography';
import type { VideoLabels } from './video-model';
import type { VideoControlsProps } from './video-types';

interface EndProps
  extends Pick<VideoControlsProps, 'suggestions' | 'onSuggestionPress' | 'autoplay'> {
  words: Required<VideoLabels>;
  onReplay: () => void;
  compact: boolean;
  shallow: boolean;
  /** Clear the floating header controls on either edge of a short inline picture. */
  sideInset: number;
  narrow: boolean;
}

/** Mount only at the end so idle players never fetch the next artwork or own a timer. */
export function VideoEnd({
  suggestions,
  onSuggestionPress,
  autoplay,
  words: w,
  onReplay,
  compact,
  shallow,
  sideInset,
  narrow,
}: EndProps) {
  const [cancelled, setCancelled] = useState(false);
  const [seconds, setSeconds] = useState(5);
  const first = suggestions?.[0];
  const countdown = !!(first && onSuggestionPress && autoplay && !cancelled);
  const next = useRef({ first, onSuggestionPress });
  next.current = { first, onSuggestionPress };
  useEffect(() => {
    if (!countdown) return;
    setSeconds(5);
    let remaining = 5;
    const timer = setInterval(() => {
      remaining -= 1;
      setSeconds(remaining);
      if (remaining > 0) return;
      clearInterval(timer);
      const item = next.current.first;
      if (item) next.current.onSuggestionPress?.(item);
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown, first?.id]);

  return (
    <View style={[styles.content, shallow && styles.shallow, { paddingHorizontal: sideInset }]}>
      {countdown && first ? (
        <>
          <Text
            numberOfLines={1}
            style={styles.title}
          >{`${w.upNext} (${seconds}) · ${first.title}`}</Text>
          <View style={styles.row}>
            <Button material="lens" onPress={() => setCancelled(true)}>
              {w.cancel}
            </Button>
            <Button
              material="lens"
              accessibilityLabel={w.playNext}
              {...(narrow ? { iconOnly: true, icon: OxyPlayFill } : { leadingIcon: OxyPlayFill })}
              onPress={() => {
                setCancelled(true);
                onSuggestionPress?.(first);
              }}
            >
              {narrow ? undefined : w.playNext}
            </Button>
          </View>
        </>
      ) : (
        <>
          {first && onSuggestionPress && (
            <View style={[styles.row, styles.suggestions]}>
              {suggestions?.slice(0, compact ? 2 : 4).map((item) => (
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
          <Button
            material="lens"
            iconOnly
            icon={RiRefreshLine}
            accessibilityLabel={w.replay}
            onPress={onReplay}
          />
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
  shallow: { gap: 4, paddingVertical: 0 },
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
