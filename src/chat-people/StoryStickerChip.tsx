import { Pressable, StyleSheet, View } from 'react-native';
import { RiAtLine } from '../icons/remix/RiAtLine';
import { RiBarChartHorizontalLine } from '../icons/remix/RiBarChartHorizontalLine';
import { RiEyeOffLine } from '../icons/remix/RiEyeOffLine';
import { RiFileGifLine } from '../icons/remix/RiFileGifLine';
import { RiGalleryLine } from '../icons/remix/RiGalleryLine';
import { RiHashtag } from '../icons/remix/RiHashtag';
import { RiImageAddLine } from '../icons/remix/RiImageAddLine';
import { RiImageLine } from '../icons/remix/RiImageLine';
import { RiLayoutGridLine } from '../icons/remix/RiLayoutGridLine';
import { RiLinkM } from '../icons/remix/RiLinkM';
import { RiMapPin2Line } from '../icons/remix/RiMapPin2Line';
import { RiMusic2Line } from '../icons/remix/RiMusic2Line';
import { RiQuestionLine } from '../icons/remix/RiQuestionLine';
import { RiTimerLine } from '../icons/remix/RiTimerLine';
import { RiUserSmileLine } from '../icons/remix/RiUserSmileLine';
import { Text } from '../typography';
import { ink, paper } from './story-sticker';
import type { StoryStickerChipProps } from './story-sticker-types';

// The tray's illustrations keep their original pigments on white paper. The
// name and accessible button identify each tool independently of its colour.
const glyphs = {
  location: [RiMapPin2Line, '#8b5cf6'],
  mention: [RiAtLine, '#f97316'],
  music: [RiMusic2Line, '#ec4899'],
  photo: [RiImageLine, '#22c55e'],
  gif: [RiFileGifLine, '#10b981'],
  addYours: [RiImageAddLine, '#e11d48'],
  frames: [RiGalleryLine, '#0ea5e9'],
  reveal: [RiEyeOffLine, '#d946ef'],
  addYoursMusic: [RiMusic2Line, '#c026d3'],
  question: [RiQuestionLine, '#a855f7'],
  avatar: [RiUserSmileLine, '#f59e0b'],
  addYoursTemplate: [RiLayoutGridLine, '#f97316'],
  poll: [RiBarChartHorizontalLine, '#d946ef'],
  link: [RiLinkM, '#0ea5e9'],
  hashtag: [RiHashtag, '#c026d3'],
  countdown: [RiTimerLine, '#a21caf'],
} as const;

function Artwork({ kind, label }: Pick<StoryStickerChipProps, 'kind' | 'label'>) {
  if (kind === 'emoji') return <Text style={styles.emoji}>😍</Text>;
  if (kind === 'slider')
    return (
      <View style={styles.slider}>
        <View style={[styles.track, styles.fill]} />
        <Text style={styles.thumb}>😍</Text>
        <View style={[styles.track, styles.rest]} />
      </View>
    );
  const [Icon, tint] = glyphs[kind];
  return (
    <>
      <Icon width={18} height={18} fill={tint} />
      <Text style={styles.words} numberOfLines={2}>
        {label}
      </Text>
    </>
  );
}

/** A tool in the sticker tray. Search, ordering and creation belong to the host. */
export function StoryStickerChip({
  kind,
  label,
  disabled,
  onPress,
  testID,
}: StoryStickerChipProps) {
  return (
    <Pressable
      accessible
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.chip,
        kind === 'emoji' && styles.round,
        disabled ? styles.disabled : pressed && styles.pressed,
      ]}
    >
      <Artwork kind={kind} label={label} />
    </Pressable>
  );
}
const styles = StyleSheet.create({
  chip: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 5,
    backgroundColor: paper,
    borderRadius: 12,
  },
  words: {
    minWidth: 0,
    flexShrink: 1,
    color: ink,
    fontWeight: '500',
    fontSize: 18,
    lineHeight: 23,
    textAlign: 'center',
  },
  slider: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center' },
  track: { height: 6, borderRadius: 3, flexShrink: 1 },
  fill: { width: 48, backgroundColor: '#ec4899' },
  rest: { width: 40, backgroundColor: '#e6e6e6' },
  thumb: { color: ink, fontSize: 24, lineHeight: 28 },
  emoji: { color: ink, fontSize: 28, lineHeight: 36 },
  round: { width: 48, height: 48, paddingHorizontal: 0, paddingVertical: 0, borderRadius: 24 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
});
