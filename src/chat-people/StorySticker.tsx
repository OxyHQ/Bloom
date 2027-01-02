import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, type KeyDownEvent } from 'react-native';
import { Avatar } from '../avatar/Avatar';
import { useIsRtl } from '../hooks/use-is-rtl';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { RiLinkM } from '../icons/remix/RiLinkM';
import { RiMapPin2Line } from '../icons/remix/RiMapPin2Line';
import { RiMusic2Line } from '../icons/remix/RiMusic2Line';
import { BloomImage } from '../image/BloomImage';
import { formatGregorian } from '../locale/format-date';
import { IS_WEB } from '../styles/platform';
import { Text } from '../typography';
import { StoryPrintShake, canShakePrint } from './StoryPrintShake';
import { StoryStickerCard } from './StoryStickerCard';
import {
  ink,
  paper,
  quiet,
  storyDestinationName,
  storyLettering,
  useStickerLabels,
  useStickerPaint,
} from './story-sticker';
import type { StoryStickerLayer, StoryStickerProps } from './story-sticker-types';

function Destination({
  layer,
  interactive,
  busy,
  onOpen,
  accessibilityLabel,
  testID,
}: StoryStickerProps) {
  const { accent, link } = useStickerPaint();
  const { kind } = layer;
  const name = storyDestinationName(layer, accessibilityLabel);
  if (!name) return null;
  const content =
    kind === 'mention' ? (
      <Text numberOfLines={2} style={styles.mention}>
        {name}
      </Text>
    ) : kind === 'hashtag' ? (
      <Text numberOfLines={2} style={styles.hashtag}>
        <Text style={{ color: accent, fontWeight: '800' }}>#</Text>
        {name.slice(1)}
      </Text>
    ) : kind === 'location' ? (
      <>
        <View aria-hidden>
          <RiMapPin2Line width={18} height={18} fill={accent} />
        </View>
        <Text numberOfLines={2} style={[styles.place, { color: accent }]}>
          {name}
        </Text>
      </>
    ) : (
      <>
        <View aria-hidden>
          <RiLinkM width={18} height={18} fill={link} />
        </View>
        <Text numberOfLines={2} style={[styles.link, { color: link }]}>
          {name}
        </Text>
      </>
    );
  const style = [
    styles.tag,
    kind === 'mention' && styles.darkTag,
    kind === 'link' && styles.linkTag,
  ];
  if (!interactive || !onOpen) {
    return (
      <View testID={testID} pointerEvents="none" accessible accessibilityLabel={name} style={style}>
        {content}
      </View>
    );
  }
  // A callback-only link has no href. RN Web otherwise leaves Enter to the
  // browser, which has no anchor to activate. Never follow an unverified URL.
  const pressKey = (event: KeyDownEvent) => {
    const { key, repeat, isComposing } = event.nativeEvent;
    if (busy || key !== 'Enter' || repeat || isComposing || event.defaultPrevented) return;
    event.preventDefault();
    onOpen();
  };
  return (
    <Pressable
      accessible
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={name}
      disabled={busy}
      onPress={busy ? undefined : onOpen}
      {...(IS_WEB ? { onKeyDown: pressKey } : {})}
      hitSlop={5}
      style={({ pressed }) => [style, pressed && styles.pressed]}
    >
      {content}
    </Pressable>
  );
}

function PhotoPrint(props: StoryStickerProps) {
  const { layer, interactive, busy, createdAt, testID } = props;
  const { l, locale } = useStickerLabels(props);
  const reduced = usePrefersReducedMotion();
  const [developed, setDeveloped] = useState(false);
  const pale = !!interactive && !developed;
  const [film] = useState(() => new Animated.Value(pale ? 0.8 : 0));
  useEffect(() => {
    if (pale || reduced) {
      film.setValue(pale ? 0.8 : 0);
      return;
    }
    if (!developed) return;
    const transition = Animated.timing(film, {
      toValue: 0,
      duration: 900,
      easing: Easing.out(Easing.ease),
      useNativeDriver: !IS_WEB,
    });
    transition.start();
    return () => transition.stop();
  }, [developed, pale, reduced, film]);

  const taken = Date.parse(layer.photo?.takenAt ?? createdAt ?? '');
  const stamp = Number.isFinite(taken)
    ? formatGregorian(new Date(taken), locale, { dateStyle: 'medium', timeStyle: 'short' })
    : undefined;
  const caption = layer.photo?.caption;
  const reveal = pale && !busy ? () => setDeveloped(true) : undefined;
  const shake = canShakePrint && !props.paused && !reduced ? reveal : undefined;
  const hint = shake ? (props.labels?.shake ?? props.labels?.develop ?? l.shake) : l.develop;
  return (
    <Pressable
      accessible
      testID={testID ?? 'story-print'}
      disabled={!reveal}
      onLongPress={reveal}
      onPress={reveal}
      accessibilityRole={pale ? 'button' : 'image'}
      accessibilityLabel={[caption || layer.text, stamp, pale && hint].filter(Boolean).join(', ')}
      pointerEvents={pale ? 'auto' : 'none'}
      style={styles.print}
    >
      {shake && <StoryPrintShake onShake={shake} />}
      <View style={styles.paper}>
        <View style={styles.square}>
          <BloomImage
            source={layer.image}
            cachePolicy="memory"
            recyclingKey={layer.image}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { opacity: film, backgroundColor: '#f4f2ec' }]}
          />
        </View>
        {!!caption && (
          <Text style={styles.caption} numberOfLines={2}>
            {caption}
          </Text>
        )}
        {!!stamp && (
          <Text style={styles.stamp} numberOfLines={2}>
            {stamp}
          </Text>
        )}
      </View>
      {pale && <Text style={styles.develop}>{hint}</Text>}
    </Pressable>
  );
}

function Song({ layer }: { layer: StoryStickerLayer }) {
  const title = layer.music?.title || layer.text;
  const artist = layer.music?.artist || layer.subtitle;
  const cover = layer.music?.coverUrl || layer.image;
  if (!title && !artist) return null;
  return (
    <View
      pointerEvents="none"
      accessible
      accessibilityLabel={[title, artist].filter(Boolean).join(', ')}
      style={styles.song}
    >
      {cover ? (
        <BloomImage source={cover} recyclingKey={cover} cachePolicy="memory" style={styles.cover} />
      ) : (
        <View style={styles.cover}>
          <RiMusic2Line width={16} height={16} fill={paper} />
        </View>
      )}
      <View style={styles.shrink}>
        {!!title && (
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
        )}
        {!!artist && (
          <Text numberOfLines={1} style={styles.artist}>
            {artist}
          </Text>
        )}
      </View>
    </View>
  );
}

function Words({ layer }: { layer: StoryStickerLayer }) {
  const rtl = useIsRtl();
  return (
    <Text
      pointerEvents="none"
      style={[styles.words, !layer.style && styles.captionInset, storyLettering(layer, rtl)]}
    >
      {layer.text}
    </Text>
  );
}

/** The same authored artwork on the canvas and in the viewer. The host owns
 * placement and playback of files, and opts into each permitted action. */
export function StorySticker(props: StoryStickerProps) {
  const { layer } = props;
  const { kind, text, image, subtitle } = layer;
  switch (kind) {
    case 'mention':
    case 'hashtag':
    case 'location':
    case 'link':
      return <Destination {...props} />;
    case 'music':
      return <Song layer={layer} />;
    case 'text':
      return text ? <Words layer={layer} /> : null;
    case 'avatar':
      return image ? (
        <BloomImage
          source={image}
          cachePolicy="memory"
          recyclingKey={image}
          pointerEvents="none"
          alt={text}
          style={styles.avatar}
        />
      ) : null;
    case 'reply':
      if (!text) return null;
      return (
        <View
          pointerEvents="none"
          style={styles.reply}
          accessible
          accessibilityLabel={[subtitle, text].filter(Boolean).join(', ')}
        >
          {(image || subtitle) && (
            <Avatar source={image} name={subtitle} size={32} alt={subtitle} />
          )}
          <View style={styles.bubble}>
            <Text numberOfLines={3} style={styles.replyWords}>
              {text}
            </Text>
          </View>
        </View>
      );
    case 'photo':
      if (!image) return null;
      return layer.photo?.frame === 'polaroid' ? (
        <PhotoPrint key={image} {...props} />
      ) : (
        <BloomImage
          source={image}
          cachePolicy="memory"
          recyclingKey={image}
          pointerEvents="none"
          alt={text}
          style={styles.photo}
        />
      );
    case 'drawing':
    case 'gif':
    case 'sticker':
      return null;
    default:
      return <StoryStickerCard key={layer.id} {...props} />;
  }
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    maxWidth: '100%',
    gap: 4,
    backgroundColor: paper,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
    minHeight: 32,
  },
  darkTag: { backgroundColor: 'rgba(0,0,0,0.53)', paddingHorizontal: 8, borderRadius: 8 },
  linkTag: { paddingVertical: 8 },
  pressed: { opacity: 0.8 },
  hashtag: { fontSize: 18, lineHeight: 23, fontWeight: '700', flexShrink: 1, color: ink },
  mention: { fontSize: 16, lineHeight: 21, fontWeight: '700', flexShrink: 1, color: paper },
  place: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '700',
    flexShrink: 1,
    textTransform: 'uppercase',
  },
  link: { fontSize: 14, lineHeight: 19, fontWeight: '600', flexShrink: 1 },
  shrink: { minWidth: 0, flexShrink: 1 },
  song: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 4,
    paddingEnd: 8,
    backgroundColor: paper,
    borderRadius: 8,
  },
  cover: {
    width: 28,
    height: 28,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ink,
  },
  title: { color: ink, fontSize: 11, lineHeight: 14, fontWeight: '600' },
  artist: { color: quiet, fontSize: 10, lineHeight: 13 },
  avatar: { width: 96, height: 96, borderRadius: 48, borderWidth: 3, borderColor: paper },
  reply: {
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  bubble: {
    minWidth: 0,
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.60)',
  },
  replyWords: { fontSize: 16, lineHeight: 21, color: paper },
  words: {
    maxWidth: '100%',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  captionInset: { paddingHorizontal: 16 },
  photo: { width: 168, aspectRatio: 0.8, borderRadius: 12 },
  print: { width: 168, maxWidth: '100%', alignItems: 'center', gap: 8 },
  paper: {
    width: '100%',
    borderRadius: 3,
    padding: 8,
    paddingBottom: 12,
    gap: 4,
    backgroundColor: '#fbfaf6',
  },
  square: { width: '100%', aspectRatio: 1 },
  caption: { color: '#1c1c1c', fontSize: 16, lineHeight: 21, fontWeight: '500' },
  stamp: { fontSize: 11, lineHeight: 14, color: '#6b6b6b' },
  develop: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 20,
    color: paper,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'center',
  },
});
