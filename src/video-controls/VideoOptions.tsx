import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '../dropdown-menu';
import { useIsRtl } from '../hooks/use-is-rtl';
import { OxyArrowRightS } from '../icons/oxy/OxyArrowRightS';
import { OxyArrowLeftS } from '../icons/oxy/OxyArrowLeftS';
import { RiSettings3Line } from '../icons/remix/RiSettings3Line';
import { RiClosedCaptioningFill } from '../icons/remix/RiClosedCaptioningFill';
import { RiClosedCaptioningLine } from '../icons/remix/RiClosedCaptioningLine';
import { RiCollapseDiagonalLine } from '../icons/remix/RiCollapseDiagonalLine';
import { RiExpandDiagonalSLine } from '../icons/remix/RiExpandDiagonalSLine';
import { RiWindowLine } from '../icons/remix/RiWindowLine';
import { formatDurationText, formatMultiplier } from '../locale/format-number';
import { pointerEventsStyles } from '../styles/pointer-events';
import { Switch } from '../switch';
import { Text } from '../typography';
import { useTheme } from '../theme/use-theme';
import { formatDuration, mediaShortcut } from '../media-controls/shared';
import { qualityBadge, type PlacedChapter, type VideoLabels } from './video-model';
import type { VideoControlsProps, VideoTrackChoice, VideoTrackSelection } from './video-types';

const MINUTES = [10, 15, 20, 30, 45, 60];
const RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
export type SleepTimer = 'off' | 'end' | number;

interface ChapterProps {
  chapters: readonly PlacedChapter[];
  index: number;
  onSeek: (time: number) => void;
  onOpenChange: (open: boolean) => void;
  words: Required<VideoLabels>;
}
function chapterRows({ chapters, index, onSeek }: ChapterProps) {
  return (
    <DropdownMenuRadioGroup
      value={String(index)}
      onValueChange={(value) => {
        const chapter = chapters[Number(value)];
        if (chapter) onSeek(chapter.start);
      }}
    >
      {chapters.map((chapter, i) => (
        <DropdownMenuRadioItem key={chapter.start} value={String(i)}>
          {`${formatDuration(chapter.start)} · ${chapter.title}`}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

export const VideoChapters = memo(function VideoChapters(props: ChapterProps) {
  const rtl = useIsRtl();
  const title = props.chapters[props.index]?.title;
  const name = title ? `${props.words.chapters} · ${title}` : props.words.chapters;
  return (
    <View style={styles.chapter}>
      <DropdownMenu onOpenChange={props.onOpenChange}>
        <DropdownMenuTrigger asChild lens label={name} style={styles.chapter}>
          <Button
            material="lens"
            tone="neutral"
            numberOfLines={1}
            accessibilityLabel={name}
            style={styles.chapter}
            trailingIcon={rtl ? OxyArrowLeftS : OxyArrowRightS}
            paddingHorizontal={8}
          >
            {title || props.words.chapters}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent label={props.words.chapters} side="top" align="start">
          {chapterRows(props)}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
});

interface OptionProps
  extends ChapterProps,
    Pick<
      VideoControlsProps,
      | 'playbackRate'
      | 'onPlaybackRateChange'
      | 'captions'
      | 'quality'
      | 'videoHeight'
      | 'audio'
      | 'autoplay'
      | 'onAutoplayChange'
      | 'loop'
      | 'onLoopChange'
      | 'pictureInPicture'
      | 'onPictureInPictureChange'
      | 'fullscreen'
      | 'onFullscreenChange'
    > {
  onToggleCaptions: () => void;
  compact: boolean;
  chapterInMenu: boolean;
  locale?: string;
  sleep: SleepTimer;
  setSleep: (value: SleepTimer) => void;
}

function qualityLabel({ height, label }: VideoTrackChoice) {
  if (!height || !Number.isSafeInteger(height) || label !== `${height}p`) return label;
  const badge = qualityBadge(height);
  return badge ? `${label} ${badge}` : label;
}

// Build actual menu parts. Android's native lens reads the menu tree before it opens.
function trackMenu(
  name: string,
  track?: VideoTrackSelection,
  {
    reset,
    summary = reset,
    label = (choice) => choice.label,
  }: { reset?: string; summary?: string; label?: (choice: VideoTrackChoice) => string } = {},
) {
  if (!track || track.options.length < (reset ? 1 : 2)) return null;
  const selected = track.options.findIndex((choice) => choice.id === track.selected);
  const choice = track.options[selected];
  const current = choice ? label(choice) : track.selected === null ? summary : undefined;
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{current ? `${name} · ${current}` : name}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent label={name}>
        <DropdownMenuRadioGroup
          value={!choice && track.selected !== null ? '' : String(selected)}
          onValueChange={(v) => track.onChange(track.options[Number(v)]?.id ?? null)}
        >
          {reset && <DropdownMenuRadioItem value="-1">{reset}</DropdownMenuRadioItem>}
          {track.options.map((option, index) => (
            <DropdownMenuRadioItem key={option.id} value={String(index)}>
              {label(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

export function VideoFullscreenButton({
  fullscreen,
  onChange,
  words,
}: {
  fullscreen?: boolean;
  onChange: (fullscreen: boolean) => void;
  words: Required<VideoLabels>;
}) {
  const label = fullscreen ? words.exitFullscreen : words.fullscreen;
  return (
    <Button
      iconOnly
      icon={fullscreen ? RiCollapseDiagonalLine : RiExpandDiagonalSLine}
      accessibilityLabel={label}
      {...mediaShortcut(label, 'F')}
      onPress={() => onChange(!fullscreen)}
    />
  );
}

export const VideoOptions = memo(function VideoOptions(props: OptionProps) {
  const {
    words: w,
    playbackRate = 1,
    onPlaybackRateChange,
    locale,
    compact,
    autoplay,
    onAutoplayChange,
    loop,
    onLoopChange,
    fullscreen,
    onFullscreenChange,
    pictureInPicture,
    onPictureInPictureChange,
    videoHeight = 0,
    captions,
    quality,
    audio,
    sleep,
    setSleep,
    onOpenChange,
  } = props;
  const { colors } = useTheme();
  // The decoder reports the picture on screen. A playlist's highest variant
  // or a selected resolution cap says nothing about the current frame.
  const height = Number.isSafeInteger(videoHeight) && videoHeight > 0 ? videoHeight : 0;
  const badge = qualityBadge(height);
  const cc = captions?.options.length ? captions : null;
  const pip = pictureInPicture ? w.exitPictureInPicture : w.pictureInPicture;
  const sleepLabel = (value: SleepTimer) =>
    value === 'off'
      ? w.sleepTimerOff
      : value === 'end'
        ? w.endOfVideo
        : formatDurationText(value * 60, locale, { style: 'long' });
  return (
    <>
      {!compact && onAutoplayChange && (
        <Switch
          checked={!!autoplay}
          onCheckedChange={onAutoplayChange}
          accessibilityLabel={w.autoplay}
        />
      )}
      <Button.Group material="lens">
        {!compact && cc && (
          <Button
            iconOnly
            icon={cc.selected !== null ? RiClosedCaptioningFill : RiClosedCaptioningLine}
            pressed={cc.selected !== null}
            accessibilityLabel={w.captions}
            {...mediaShortcut(w.captions, 'C')}
            onPress={props.onToggleCaptions}
          />
        )}
        <DropdownMenu onOpenChange={onOpenChange}>
          <DropdownMenuTrigger asChild lens label={w.settings}>
            <Button
              iconOnly
              icon={RiSettings3Line}
              accessibilityLabel={w.settings}
              title={w.settings}
              decoration={
                badge ? (
                  <View
                    style={[
                      pointerEventsStyles.none,
                      styles.badge,
                      { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text style={[styles.quality, { color: colors.primaryForeground }]}>
                      {badge}
                    </Text>
                  </View>
                ) : undefined
              }
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent label={w.settings} align="end" side="top">
            {props.chapterInMenu && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>{w.chapters}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent label={w.chapters}>
                  {chapterRows(props)}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {trackMenu(w.captions, captions, { reset: w.captionsOff })}
            {trackMenu(w.audio, audio)}
            {trackMenu(w.quality, quality, {
              reset: w.qualityAuto,
              summary: height ? `${w.qualityAuto} · ${height}p` : w.qualityAuto,
              label: qualityLabel,
            })}
            {onPlaybackRateChange && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>{`${w.playbackSpeed} · ${formatMultiplier(playbackRate, locale)}`}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent label={w.playbackSpeed}>
                  <DropdownMenuRadioGroup
                    value={String(playbackRate)}
                    onValueChange={(v) => onPlaybackRateChange(Number(v))}
                  >
                    {RATES.map((rate) => (
                      <DropdownMenuRadioItem key={rate} value={String(rate)}>
                        {formatMultiplier(rate, locale)}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>{`${w.sleepTimer} · ${sleepLabel(sleep)}`}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent label={w.sleepTimer}>
                <DropdownMenuRadioGroup
                  value={String(sleep)}
                  onValueChange={(v) => setSleep(v === 'end' || v === 'off' ? v : Number(v))}
                >
                  <DropdownMenuRadioItem value="off">{w.sleepTimerOff}</DropdownMenuRadioItem>
                  {MINUTES.map((min) => (
                    <DropdownMenuRadioItem key={min} value={String(min)}>
                      {sleepLabel(min)}
                    </DropdownMenuRadioItem>
                  ))}
                  <DropdownMenuRadioItem value="end">{w.endOfVideo}</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {onLoopChange && (
              <DropdownMenuCheckboxItem keepOpen checked={!!loop} onCheckedChange={onLoopChange}>
                {w.loop}
              </DropdownMenuCheckboxItem>
            )}
            {compact && onAutoplayChange && (
              <DropdownMenuCheckboxItem
                keepOpen
                checked={!!autoplay}
                onCheckedChange={onAutoplayChange}
              >
                {w.autoplay}
              </DropdownMenuCheckboxItem>
            )}
            {compact && onPictureInPictureChange && (
              <DropdownMenuItem onPress={() => onPictureInPictureChange(!pictureInPicture)}>
                {pip}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        {!compact && onPictureInPictureChange && (
          <Button
            iconOnly
            icon={RiWindowLine}
            accessibilityLabel={pip}
            {...mediaShortcut(pip, 'I')}
            onPress={() => onPictureInPictureChange(!pictureInPicture)}
          />
        )}
        {onFullscreenChange && (
          <VideoFullscreenButton words={w} fullscreen={fullscreen} onChange={onFullscreenChange} />
        )}
      </Button.Group>
    </>
  );
});
const styles = StyleSheet.create({
  chapter: { flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  badge: { position: 'absolute', end: 0, top: 1, paddingHorizontal: 3, borderRadius: 4 },
  quality: { fontSize: 9, lineHeight: 12, fontWeight: 'bold' },
});
