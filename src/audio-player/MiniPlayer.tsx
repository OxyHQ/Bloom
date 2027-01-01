import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../button';
import { Card } from '../card';
import { RiSkipForwardFill } from '../icons/remix/RiSkipForwardFill';
import { BloomImage } from '../image';
import { useCommonMessages } from '../locale/common-messages';
import { useMessages } from '../locale/messages';
import { PlayButton } from '../media-controls/PlayButton';
import { MEDIA_CONTROLS_MESSAGES } from '../media-controls/messages';
import { PressableScale } from '../pressable-scale';
import { space } from '../styles/tokens';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import type { MiniPlayerProps } from './types';

/** A controlled track row. Its host provides the surface and owns playback. */
export const MiniPlayer = memo(function MiniPlayer(props: MiniPlayerProps) {
  const {
    title,
    subtitle,
    artwork,
    playing,
    loading,
    disabled,
    onPlayPause,
    playLabel,
    pauseLabel,
    style,
    testID,
  } = props;
  const { colors } = useTheme();
  const { messages } = useMessages(MEDIA_CONTROLS_MESSAGES);
  const common = useCommonMessages();
  const inline = props.layout === 'inline';
  const name = subtitle ? `${title}, ${subtitle}` : title;
  const active = playing || !!loading;
  const info = (
    <View style={styles.info}>
      {artwork ? (
        <View aria-hidden style={[styles.art, inline ? styles.smallArt : styles.largeArt]}>
          {typeof artwork === 'string' ? (
            <BloomImage source={artwork} contentFit="cover" style={StyleSheet.absoluteFill} />
          ) : (
            artwork
          )}
        </View>
      ) : null}
      <View style={styles.flex}>
        <Text variant="body-semibold" numberOfLines={1} style={{ color: colors.text }}>
          {title}
          {inline && subtitle ? (
            <Text variant="body-regular" style={{ color: colors.textSecondary }}>
              {'  ·  '}
              {subtitle}
            </Text>
          ) : null}
        </Text>
        {!inline && subtitle ? (
          <Text
            variant="caption-1-regular"
            numberOfLines={1}
            style={{ color: colors.textSecondary }}
          >
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (props.layout === 'inline') {
    const label = active ? pauseLabel : playLabel;
    const action = active ? messages.pauseSubject : messages.playSubject;
    return (
      <PressableScale
        accessible
        accessibilityLabel={label ? `${label} ${name}` : action(name)}
        aria-busy={loading || undefined}
        disabled={disabled}
        onPress={onPlayPause}
        onLongPress={props.onLongPress}
        style={[styles.row, style]}
        testID={testID}
      >
        <PlayButton
          interactive={false}
          playing={active}
          loading={loading}
          disabled={disabled}
          size="sm"
          style={styles.disc}
        />
        {info}
      </PressableScale>
    );
  }

  return (
    <View style={[styles.row, style]} testID={testID}>
      {props.onExpand ? (
        <Card
          appearance="plain"
          style={styles.flex}
          onPress={props.onExpand}
          accessibilityLabel={name}
        >
          {info}
        </Card>
      ) : (
        info
      )}
      <PlayButton
        variant="plain"
        playing={active}
        loading={loading}
        disabled={disabled}
        subject={title}
        playLabel={playLabel}
        pauseLabel={pauseLabel}
        onPress={onPlayPause}
      />
      {props.onNext ? (
        <Button
          appearance="plain"
          tone="neutral"
          iconOnly
          icon={RiSkipForwardFill}
          accessibilityLabel={props.nextLabel ?? common.next}
          disabled={disabled}
          onPress={props.onNext}
        />
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: 0 },
  info: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flex: 1, minWidth: 0 },
  flex: { flex: 1, minWidth: 0 },
  art: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  smallArt: { width: 32, height: 32, borderRadius: 6 },
  largeArt: { width: 40, height: 40, borderRadius: 8 },
  disc: { width: 36, height: 36 },
});
