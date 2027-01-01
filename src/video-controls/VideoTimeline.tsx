import { memo } from 'react';
import { View, StyleSheet } from 'react-native';
import { pointerEventsStyles } from '../styles/pointer-events';
import { IS_WEB } from '../styles/platform';
import { clamp } from '../styles/clamp';
import { useTheme } from '../theme/use-theme';
import { withAlpha } from '../theme/color-utils';
import { Text } from '../typography';
import { MediaTrack } from '../media-controls/MediaTrack';
import { formatDuration } from '../media-controls/shared';
import { barSegments, chapterIndexAt, type PlacedChapter } from './video-model';

interface Props {
  chapters: readonly PlacedChapter[];
  duration: number;
  currentTime: number;
  buffered: number;
  onSeek: (seconds: number) => void;
  onDragChange: (time: number | null) => void;
  label: string;
  valueText: (elapsed: string, total: string) => string;
}

/** Time always increases left to right, independently of the toolbar's language. */
export const VideoTimeline = memo(function VideoTimeline({
  chapters,
  duration,
  currentTime,
  buffered,
  onSeek,
  onDragChange,
  label,
  valueText,
}: Props) {
  const { colors } = useTheme();
  const rail = withAlpha(colors.text, 0.28);
  const buffer = withAlpha(colors.text, 0.48);
  return (
    <MediaTrack
      max={duration}
      value={currentTime}
      step={10}
      onCommit={onSeek}
      onDragChange={onDragChange}
      disabled={!duration}
      style={styles.hit}
      accessibilityLabel={label}
      valueText={(value) => valueText(formatDuration(value), formatDuration(duration))}
      renderRail={({ shown, dragging, hover, fraction, width }) => {
        const highlight = dragging ? shown : hover;
        const active = highlight !== null && duration > 0;
        const chapter = active ? chapters[chapterIndexAt(chapters, highlight)] : null;
        const previewWidth = Math.min(width, chapter ? 160 : 80);
        const radius = active ? 7 : 6;
        return (
          <View
            {...(IS_WEB ? { dir: 'ltr' } : null)}
            style={[styles.track, pointerEventsStyles.none]}
          >
            {barSegments(chapters, shown, buffered, duration).map((segment) => (
              <View
                key={segment.start}
                style={[
                  styles.segment,
                  {
                    flex: segment.share,
                    backgroundColor: rail,
                    height:
                      dragging || (active && highlight >= segment.start && highlight <= segment.end)
                        ? 6
                        : 4,
                  },
                ]}
              >
                <View
                  style={[
                    styles.fill,
                    { width: `${segment.buffered * 100}%`, backgroundColor: buffer },
                  ]}
                />
                <View
                  style={[
                    styles.fill,
                    { width: `${segment.played * 100}%`, backgroundColor: colors.primary },
                  ]}
                />
              </View>
            ))}
            {duration > 0 && (
              <View
                style={{
                  position: 'absolute',
                  start: `${fraction * 100}%`,
                  marginStart: -radius,
                  borderRadius: radius,
                  width: radius * 2,
                  height: radius * 2,
                  backgroundColor: colors.primary,
                }}
              />
            )}
            {active && width > 0 && (
              <View
                style={[
                  styles.preview,
                  {
                    width: previewWidth,
                    start: clamp(
                      (width * highlight) / duration - previewWidth / 2,
                      0,
                      width - previewWidth,
                    ),
                  },
                ]}
              >
                {chapter && (
                  <Text numberOfLines={1} style={styles.previewText}>
                    {chapter.title}
                  </Text>
                )}
                <Text numberOfLines={1} style={styles.previewText}>
                  {formatDuration(highlight)}
                </Text>
              </View>
            )}
          </View>
        );
      }}
    />
  );
});
const styles = StyleSheet.create({
  hit: { height: 24, width: '100%', justifyContent: 'center' },
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    ...(IS_WEB ? {} : { direction: 'ltr' as const }),
  },
  segment: { overflow: 'hidden', borderRadius: 8, minWidth: 0 },
  fill: { position: 'absolute', start: 0, top: 0, bottom: 0 },
  preview: {
    position: 'absolute',
    bottom: 16,
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: 'rgba(0,0,0,0.78)',
  },
  previewText: {
    fontSize: 13,
    lineHeight: 17,
    color: 'white',
    fontVariant: ['tabular-nums'],
    maxWidth: '100%',
  },
});
