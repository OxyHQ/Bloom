import {
  SurfaceLevelProvider,
  surfaceFillVars,
  useSurfaceFill,
  useSurfaceLevelValue,
} from '../styles/surface-levels';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { parseRgba } from '../theme/color-utils';
import { SurfacePaint } from '../surface/SurfacePaint';
import { hasOverlayBorder } from '../styles/overlay-edge';
import {
  surfacePresenceVars,
  useEnteredPresence,
  useSurfacePresenceContent,
} from '../surface/use-surface-presence';
import type React from 'react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { BloomImage } from '../image';

import { Avatar } from '../avatar';
import { resolveButtonRamps } from '../button/shared';
import {
  MENU_MOTION_BLUR,
  MENU_MOTION_DURATION,
  MENU_MOTION_EASING,
  MENU_MOTION_SCALE_FROM,
} from '../floating/constants';
import { resolveMenuPalette } from '../floating/menu-palette';
import { useInteractionState } from '../hooks/use-interaction-state';
import { useInsideHoverCardSurface } from '../hover-card/context';
import { RiVerifiedBadgeFill } from '../icons/remix/RiVerifiedBadgeFill';
import { useImageResolver } from '../image-resolver/context';
import { isImageUrl } from '../image-resolver/is-image-url';
import { SUPPORTS_NATIVE_DRIVER } from '../styles/native-driver';
import type { WebCssStyle } from '../styles/web-view-style';
import type { Theme } from '../theme/types';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import {
  USER_HOVER_CARD_BORDER,
  USER_HOVER_CARD_CONTENT_WIDTH,
  USER_HOVER_CARD_INSET,
  USER_HOVER_CARD_WIDTH,
} from './constants';
import type { UserHoverCardProps, UserHoverCardStat } from './types';
import { IS_WEB } from '../styles/platform';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

const WIDTH = USER_HOVER_CARD_WIDTH;
const PADDING = USER_HOVER_CARD_INSET;
const AVATAR_SIZE = 64;
const AVATAR_RING = 3;
const COVER_HEIGHT = 88;
const GAP = 12;
const VERIFIED_SIZE = 16;
const RADIUS = 16;
const OVERLAP = AVATAR_SIZE / 2 + AVATAR_RING;
// Let the panel material itself show through the gap around the portrait.
const cutout = `radial-gradient(circle at ${PADDING + OVERLAP}px 100%, transparent ${OVERLAP - 0.5}px, black ${OVERLAP + 0.5}px)`;
const coverMask: WebCssStyle | null = IS_WEB
  ? { maskImage: cutout, WebkitMaskImage: cutout }
  : null;

const MENU_EASING = Easing.bezier(...MENU_MOTION_EASING);
const MENU_CSS_EASING = `cubic-bezier(${MENU_MOTION_EASING.join(', ')})`;

interface HoverCardPalette {
  surface: string;
  border: string;
  shadow: string;
  text: string;
  textSecondary: string;
  cover: string;
  skeleton: string;
  verified: string;
}

export function resolveUserHoverCardPalette(theme: Theme): HoverCardPalette {
  const menu = resolveMenuPalette(theme);
  const { accent } = resolveButtonRamps(theme);
  return {
    surface: menu.surface,
    border: menu.border,
    shadow: menu.shadow,
    text: menu.text,
    textSecondary: menu.textSecondary,
    cover: theme.colors.backgroundTertiary,
    skeleton: theme.colors.backgroundTertiary,
    verified: accent[500],
  };
}

/**
 * Entrance only: the card is mounted when it is shown and unmounted to hide.
 *
 * The card paints the material, so on the web it only scales: its layers fade
 * in through its presence and its content fades and un-blurs through
 * `useSurfacePresenceContent`. An opacity or a filter on the card itself would
 * make it a backdrop root and turn its material flat for the whole entrance.
 * Native fades the card itself, as before.
 */
function useEntrance(enabled: boolean, host: unknown) {
  const reducedMotion = usePrefersReducedMotion();
  const animate = enabled && !reducedMotion;
  const progress = useRef(new Animated.Value(animate ? 0 : 1)).current;
  const [settled, setSettled] = useState(false);
  const entered = useEnteredPresence(true);
  const presence = !animate || entered ? 1 : 0;
  const duration = animate ? MENU_MOTION_DURATION : 0;
  useSurfacePresenceContent(host, {
    presence,
    duration,
    easing: MENU_CSS_EASING,
    blur: MENU_MOTION_BLUR,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: intentional dependency list (carried over from the former eslint-disable)
  useEffect(() => {
    if (!animate) return;
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: MENU_MOTION_DURATION,
      easing: MENU_EASING,
      useNativeDriver: SUPPORTS_NATIVE_DRIVER,
    });
    animation.start((result) => {
      if (result?.finished !== false) setSettled(true);
    });
    return () => animation.stop();
    // Mount-only, like the panel's own enter.
  }, []);

  const style = useMemo(() => {
    const scale = {
      transform: [
        {
          scale: progress.interpolate({
            inputRange: [0, 1],
            outputRange: [MENU_MOTION_SCALE_FROM, 1],
          }),
        },
      ],
    };
    if (IS_WEB) {
      return {
        ...(animate && !settled ? scale : null),
        ...surfacePresenceVars(presence, duration),
      } as Animated.WithAnimatedValue<WebCssStyle>;
    }
    if (!animate || settled) return null;
    return { opacity: progress, ...scale } as Animated.WithAnimatedValue<WebCssStyle>;
  }, [animate, settled, progress, presence, duration]);
  return { style, presence, duration };
}

function SkeletonBlock({ style, color }: { style: ViewStyle; color: string }) {
  return <View style={[style, { backgroundColor: color }]} />;
}

function ProfileStat({ stat, palette }: { stat: UserHoverCardStat; palette: HoverCardPalette }) {
  const hover = useInteractionState();
  const line = hover.state ? styles.underline : null;
  const label = (
    <>
      <Text variant="body-bold" style={[{ color: palette.text }, line]} numberOfLines={1}>
        {stat.value}
      </Text>
      <Text
        variant="body-regular"
        style={[styles.statLabel, { color: palette.textSecondary }, line]}
        numberOfLines={1}
      >
        {stat.label}
      </Text>
    </>
  );
  return stat.onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${stat.value} ${stat.label}`}
      onPress={stat.onPress}
      onHoverIn={hover.onIn}
      onHoverOut={hover.onOut}
      style={styles.stat}
    >
      {label}
    </Pressable>
  ) : (
    <View style={styles.stat}>{label}</View>
  );
}

const UserHoverCardComponent: React.FC<UserHoverCardProps> = ({
  avatar,
  variant,
  displayName,
  username,
  bio,
  stats,
  verified = false,
  cover,
  coverVariant,
  loading = false,
  animateIn = true,
  onPressProfile,
  action,
  badge,
  footer,
  style,
  testID,
}) => {
  const theme = useTheme();
  const palette = useMemo(() => resolveUserHoverCardPalette(theme), [theme]);
  const resolver = useImageResolver();
  const surface = useInsideHoverCardSurface();
  const bare = !!surface;
  const inset = surface === true ? 0 : PADDING;
  const parentFill = useSurfaceFill();
  const parentLevel = useSurfaceLevelValue();
  const customSurface = StyleSheet.flatten(style);
  const background = customSurface?.backgroundColor ?? (bare ? undefined : palette.surface);
  const publishedFill =
    typeof background === 'string' && background !== 'transparent' && parseRgba(background)?.a !== 0
      ? resolveSurfaceMaterial({ fill: background, parentFill, paint: !bare }).publishedFill
      : undefined;
  const [host, setHost] = useState<React.ComponentRef<typeof View> | null>(null);
  const entrance = useEntrance(animateIn && !bare, host);

  const hasCover = typeof cover === 'string';
  const coverUri = cover
    ? isImageUrl(cover)
      ? cover
      : resolver?.(cover, coverVariant)
    : undefined;

  const materialEdge = !!publishedFill && !hasOverlayBorder(customSurface);
  const cardStyle: WebCssStyle = bare
    ? {
        width: USER_HOVER_CARD_CONTENT_WIDTH + inset * 2,
        maxWidth: '100%',
        padding: inset,
        overflow: 'visible',
      }
    : {
        width: WIDTH,
        maxWidth: '100%',
        paddingTop: PADDING,
        paddingBottom: PADDING,
        paddingLeft: PADDING,
        paddingRight: PADDING,
        borderRadius: RADIUS,
        borderWidth: USER_HOVER_CARD_BORDER,
        backgroundColor: palette.surface,
        borderColor:
          materialEdge || (IS_WEB && !entrance.presence) ? 'transparent' : palette.border,
        ...(IS_WEB
          ? {
              transitionProperty: 'border-color',
              transitionDuration: `${entrance.duration}ms`,
              transitionTimingFunction: MENU_CSS_EASING,
            }
          : null),
        // The card clips nothing: the `footer` slot is documented as unclipped,
        // and the cover clips itself to the inner radius.
        overflow: 'visible',
        transformOrigin: 'top',
      };

  const material =
    bare || !publishedFill ? null : (
      <SurfacePaint
        fill={background as string}
        radius={customSurface?.borderRadius ?? RADIUS}
        rim={materialEdge}
        outset={materialEdge ? 1 : 0}
      />
    );

  const actionZone: ViewStyle = {
    top: inset + (hasCover ? COVER_HEIGHT - PADDING + 8 : 0),
    right: inset,
    maxWidth: USER_HOVER_CARD_CONTENT_WIDTH - (hasCover ? OVERLAP * 2 : AVATAR_SIZE) - GAP,
    minHeight: hasCover ? undefined : AVATAR_SIZE,
  };

  const coverView = hasCover ? (
    <View
      testID={testID ? `${testID}-cover` : undefined}
      style={[styles.cover, coverMask, { backgroundColor: palette.cover }]}
    >
      {coverUri ? (
        <BloomImage
          source={{ uri: coverUri }}
          style={styles.coverImage}
          contentFit="cover"
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  ) : null;

  const avatarView = (
    <View
      style={[
        styles.avatarWrap,
        hasCover
          ? {
              marginTop: -OVERLAP,
              padding: AVATAR_RING,
              borderRadius: OVERLAP,
              backgroundColor: IS_WEB ? undefined : palette.surface,
            }
          : null,
      ]}
    >
      {loading ? (
        <SkeletonBlock
          color={palette.skeleton}
          style={{ width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2 }}
        />
      ) : (
        <Avatar
          source={avatar ?? undefined}
          variant={variant}
          name={displayName}
          size={AVATAR_SIZE}
        />
      )}
    </View>
  );

  const identity = (
    <View>
      {avatarView}
      <View style={styles.identityText}>
        {loading ? (
          <>
            <SkeletonBlock color={palette.skeleton} style={styles.skeletonName} />
            <SkeletonBlock color={palette.skeleton} style={styles.skeletonHandle} />
          </>
        ) : (
          <>
            <View style={styles.nameRow}>
              <Text
                variant="title-3-bold"
                numberOfLines={1}
                style={[styles.displayName, { color: palette.text }]}
              >
                {displayName}
              </Text>
              {verified ? (
                <RiVerifiedBadgeFill
                  fill={palette.verified}
                  width={VERIFIED_SIZE}
                  height={VERIFIED_SIZE}
                  style={styles.marker}
                />
              ) : null}
              {badge != null ? <View style={styles.marker}>{badge}</View> : null}
            </View>
            {username ? (
              <Text
                variant="body-regular"
                numberOfLines={1}
                style={{ color: palette.textSecondary }}
              >
                @{username}
              </Text>
            ) : null}
          </>
        )}
      </View>
    </View>
  );

  const content = (
    <Animated.View
      ref={setHost}
      testID={testID}
      aria-busy={loading}
      accessibilityState={{ busy: loading }}
      style={[
        cardStyle,
        entrance.style,
        style,
        surfaceFillVars(publishedFill),
        !bare && publishedFill ? { backgroundColor: 'transparent' } : null,
      ]}
    >
      {material}
      {coverView}
      {onPressProfile && !loading ? (
        <Pressable
          onPress={onPressProfile}
          accessibilityRole="button"
          accessibilityLabel={username ? `${displayName} (@${username})` : displayName}
        >
          {identity}
        </Pressable>
      ) : (
        identity
      )}

      {/* Independent controls stay out of the identity press target. */}
      {loading ? (
        <>
          <View style={styles.bio}>
            <SkeletonBlock color={palette.skeleton} style={styles.skeletonLine} />
            <SkeletonBlock color={palette.skeleton} style={styles.skeletonLineShort} />
          </View>
          <View style={styles.statsRow}>
            <SkeletonBlock color={palette.skeleton} style={styles.skeletonStat} />
            <SkeletonBlock color={palette.skeleton} style={styles.skeletonStat} />
          </View>
        </>
      ) : (
        <>
          {action != null ? <View style={[styles.action, actionZone]}>{action}</View> : null}
          {bio ? (
            <View style={styles.bio}>
              {typeof bio === 'string' ? (
                <Text variant="body-regular" numberOfLines={3} style={{ color: palette.text }}>
                  {bio}
                </Text>
              ) : (
                bio
              )}
            </View>
          ) : null}
          {stats?.length ? (
            <View style={styles.statsRow}>
              {stats.map((stat) => (
                <ProfileStat key={stat.label} stat={stat} palette={palette} />
              ))}
            </View>
          ) : null}
          {footer != null ? <View style={styles.footer}>{footer}</View> : null}
        </>
      )}
    </Animated.View>
  );
  return publishedFill ? (
    <SurfaceLevelProvider level={bare ? parentLevel : 1} fill={publishedFill}>
      {content}
    </SurfaceLevelProvider>
  ) : (
    content
  );
};

const styles = StyleSheet.create({
  cover: {
    height: COVER_HEIGHT,
    marginTop: -PADDING,
    marginLeft: -PADDING,
    marginRight: -PADDING,
    // The panel's 16 minus its 1px border.
    borderTopLeftRadius: RADIUS - 1,
    borderTopRightRadius: RADIUS - 1,
    overflow: 'hidden',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  avatarWrap: {
    alignSelf: 'flex-start',
  },
  identityText: {
    marginTop: GAP,
    gap: 2,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  displayName: { flexShrink: 1, lineHeight: 24 },
  marker: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: 3 },
  action: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  bio: {
    marginTop: GAP,
    gap: 6,
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 16,
    rowGap: 4,
    marginTop: GAP,
  },
  stat: { flexDirection: 'row', gap: 4, alignItems: 'baseline', maxWidth: '100%' },
  statLabel: { flexShrink: 1 },
  underline: { textDecorationLine: 'underline' },
  footer: {
    marginTop: GAP,
  },
  skeletonName: { width: 136, height: 16, marginTop: 3, marginBottom: 3, borderRadius: 6 },
  skeletonHandle: { width: 88, height: 14, marginTop: 3, marginBottom: 3, borderRadius: 6 },
  skeletonLine: { width: '100%', height: 14, borderRadius: 6 },
  skeletonLineShort: { width: '64%', height: 14, borderRadius: 6 },
  skeletonStat: { width: 100, height: 14, marginTop: 3, marginBottom: 3, borderRadius: 6 },
});

export const UserHoverCard = memo(UserHoverCardComponent);
UserHoverCard.displayName = 'UserHoverCard';
