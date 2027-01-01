import { RiCloseLine as DismissActionIcon } from '../icons/remix/RiCloseLine';
import type React from 'react';
import { memo, useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View, type ViewStyle } from 'react-native';
import { SurfacePaint } from '../surface/SurfacePaint';
import { hasOverlayBorder } from '../styles/overlay-edge';
import { IS_WEB } from '../styles/platform';

import { useTheme } from '../theme/use-theme';
import { useMessages } from '../locale/messages';
import { Avatar } from '../avatar';
import { Button } from '../button';
import { Text } from '../typography';
import { RiCheckboxCircleFill } from '../icons/remix/RiCheckboxCircleFill';
import { RiErrorWarningFill } from '../icons/remix/RiErrorWarningFill';
import { RiInformationFill } from '../icons/remix/RiInformationFill';
import { RiNotification3Fill } from '../icons/remix/RiNotification3Fill';
import { RiAlertFill } from '../icons/remix/RiAlertFill';
import type { WebCssStyle } from '../styles/web-view-style';
import {
  NOTIFICATION_GEOMETRY as G,
  NOTIFICATION_MOTION,
  resolveNotificationPaint,
  type NotificationPaint,
} from './shared';
import { NOTIFICATION_MESSAGES } from './messages';
import { EASE_OUT, useCardMotion } from './use-card-motion';
import type { NotificationAvatar, NotificationProps, NotificationStatus } from './types';
import type { BloomIconComponent } from '../icons/icon-component';

/**
 * `Notification`: geometry is fixed to the pixel (see `shared.ts`); colours
 * come from Bloom's paired semantic roles.
 *
 * A self-contained card: it owns its dismissal (exit animation, then unmount,
 * then `onDismiss`), its optional auto-dismiss countdown and its optional
 * entrance. For a STACK of transient notifications use `toast` — the toast
 * engine renders this same card and owns viewport placement, stacking, swipe
 * and timers, which is why Bloom ships no `NotificationViewport`.
 */

export const NOTIFICATION_STATUS_ICON: Record<NotificationStatus, BloomIconComponent> = {
  neutral: RiNotification3Fill,
  information: RiInformationFill,
  success: RiCheckboxCircleFill,
  warning: RiAlertFill,
  error: RiErrorWarningFill,
};

/** The 40px status disc with its 20px glyph. Shared with the toast renderer. */
export function NotificationStatusVisual({
  status,
  icon,
  paint,
  children,
}: {
  status: NotificationStatus;
  icon?: BloomIconComponent;
  paint: NotificationPaint;
  /** Replaces the glyph (e.g. a spinner) while keeping the disc. */
  children?: React.ReactNode;
}) {
  const Icon = icon ?? NOTIFICATION_STATUS_ICON[status];
  const tone = paint.status[status];
  return (
    <View
      style={{
        width: G.visual,
        height: G.visual,
        borderRadius: G.visual / 2,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tone.background,
      }}
    >
      {children ?? <Icon width={G.icon} height={G.icon} fill={tone.foreground} />}
    </View>
  );
}

function NotificationAvatarVisual({
  avatar: { presence, ...avatar },
  paint,
}: {
  avatar: NotificationAvatar;
  paint: NotificationPaint;
}) {
  return (
    <View style={{ position: 'relative', flexShrink: 0 }}>
      <Avatar {...avatar} size={G.visual} />
      {presence ? (
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            width: G.presence,
            height: G.presence,
            borderRadius: G.presence / 2,
            borderWidth: G.presenceBorder,
            borderColor: paint.surface,
            backgroundColor: paint.presence[presence],
          }}
        />
      ) : null}
    </View>
  );
}

/** The card chrome, shared with the toast renderer. */
export function notificationCardStyle(paint: NotificationPaint): WebCssStyle {
  return {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: G.gap,
    overflow: 'hidden',
    paddingTop: G.padding,
    paddingBottom: G.padding,
    paddingLeft: G.padding,
    paddingRight: G.paddingRight,
    borderRadius: G.radius,
    borderWidth: 1,
    borderColor: paint.border,
    backgroundColor: 'transparent',
  };
}

/** The card's stroke while its surface is absent, so it leaves with the material. */
const HIDDEN_STROKE: ViewStyle = { borderColor: 'transparent' };

const CLOSE_POSITION: ViewStyle = { position: 'absolute', top: G.closeInset, right: G.closeInset };

function Countdown({ duration, delay, color }: { duration: number; delay: number; color: string }) {
  const progress = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const animation = Animated.timing(progress, {
      toValue: 0,
      duration,
      delay,
      easing: Easing.linear,
      // `width` cannot ride the native driver.
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [progress, duration, delay]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        left: 0,
        bottom: 0,
        height: G.countdown,
        backgroundColor: color,
        width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
      }}
    />
  );
}

function NotificationComponent({
  title,
  description,
  timestamp,
  status = 'neutral',
  icon,
  avatar,
  actions,
  dismissible = true,
  closeLabel: closeLabelProp,
  onDismiss,
  autoDismissDuration,
  introDelay,
  role,
  style,
  testID,
}: NotificationProps) {
  const { messages } = useMessages(NOTIFICATION_MESSAGES);
  const closeLabel = closeLabelProp ?? messages.dismiss;
  const theme = useTheme();
  const paint = useMemo(() => resolveNotificationPaint(theme), [theme]);
  const motion = useCardMotion({
    intro: NOTIFICATION_MOTION.intro,
    introDelay,
    exit: NOTIFICATION_MOTION.exit,
    exitEasing: EASE_OUT,
    onExited: onDismiss,
  });
  const { dismiss } = motion;
  const introDelayMs = (introDelay ?? 0) * 1000;
  const hasCountdown = autoDismissDuration !== undefined && autoDismissDuration > 0;

  useEffect(() => {
    if (!hasCountdown) return;
    const timer = setTimeout(dismiss, (autoDismissDuration ?? 0) + introDelayMs);
    return () => clearTimeout(timer);
  }, [hasCountdown, autoDismissDuration, introDelayMs, dismiss]);

  if (motion.gone) return null;

  // The card is a live region: an `error` interrupts, the rest are polite. A
  // reader says its text (not its buttons) when it APPEARS or changes; a card
  // that is on screen from the start — one of a list — is not said as it
  // renders. `aria-live` states the role's politeness so native has it too.
  const customSurface = StyleSheet.flatten(style);
  const paintsSurface = customSurface?.backgroundColor === undefined;
  const materialEdge = paintsSurface && !hasOverlayBorder(customSurface);
  const liveRole = role ?? (status === 'error' ? 'alert' : 'status');

  return (
    <Animated.View
      collapsable={false}
      role={liveRole}
      aria-live={liveRole === 'alert' ? 'assertive' : 'polite'}
      testID={testID}
      style={[
        notificationCardStyle(paint),
        // A title on its own centres against the 40px visual instead of hugging
        // its top and leaving an empty band where a description would sit.
        !description && !actions?.length ? { alignItems: 'center' } : null,
        motion.style,
        motion.presenceStyle,
        materialEdge || (IS_WEB && !motion.present) ? HIDDEN_STROKE : null,
        style,
      ]}
    >
      {paintsSurface ? (
        <SurfacePaint
          fill={paint.surface}
          radius={customSurface?.borderRadius ?? (materialEdge ? G.radius : G.radius - 1)}
          rim={materialEdge}
          outset={materialEdge ? 1 : 0}
          composite
        />
      ) : null}
      {/* Content fades in wrappers of its own, never over a surface material:
          the close button and the actions fade their material through the
          host's presence. */}
      <Animated.View style={[{ flexShrink: 0 }, motion.contentStyle]}>
        {avatar ? (
          <NotificationAvatarVisual avatar={avatar} paint={paint} />
        ) : (
          <NotificationStatusVisual status={status} icon={icon} paint={paint} />
        )}
      </Animated.View>

      <View style={{ flex: 1, minWidth: 0, gap: G.contentGap }}>
        <Animated.View style={[{ minWidth: 0, gap: G.contentGap }, motion.contentStyle]}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              columnGap: G.headerGapX,
              rowGap: G.headerGapY,
              minWidth: 0,
            }}
          >
            <Text variant="body-medium" style={{ color: paint.title, flexShrink: 1 }}>
              {title}
            </Text>
            {timestamp ? (
              <Text variant="body-regular" style={{ color: paint.timestamp }}>
                {timestamp}
              </Text>
            ) : null}
          </View>
          {description ? (
            <Text variant="body-regular" style={{ color: paint.description }}>
              {description}
            </Text>
          ) : null}
        </Animated.View>
        {actions?.length ? (
          <View
            style={{
              marginTop: G.actionsMarginTop,
              flexDirection: 'row',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: G.actionsGap,
            }}
          >
            {actions.map((action, index) => (
              <Button
                key={index}
                size="sm"
                appearance={action.appearance ?? (index === 0 ? 'subtle' : 'solid')}
                tone={action.tone ?? (index === 0 ? 'neutral' : 'accent')}
                onPress={action.onPress}
              >
                {action.label}
              </Button>
            ))}
          </View>
        ) : null}
      </View>

      {dismissible ? (
        <Button
          appearance="outline"
          tone="neutral"
          iconOnly
          icon={DismissActionIcon}
          size={20}
          accessibilityLabel={closeLabel}
          onPress={dismiss}
          style={[
            CLOSE_POSITION,
            // Title-only: the ✕ centres on the 40px visual like the title does.
            !description && !actions?.length ? { top: G.padding + (G.visual - 20) / 2 } : null,
          ]}
        />
      ) : null}

      {hasCountdown ? (
        <Countdown
          duration={autoDismissDuration ?? 0}
          delay={introDelayMs}
          color={paint.countdown}
        />
      ) : null}
    </Animated.View>
  );
}

export const Notification = memo(NotificationComponent);
Notification.displayName = 'Notification';
