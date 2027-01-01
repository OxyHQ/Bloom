import { useComposerButton } from './context';
import type React from 'react';
import { useEffect, useState } from 'react';
import { surfacePresenceStyle, useSurfacePresenceContent } from '../surface/use-surface-presence';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { CHAT_DISC_SIZE } from '../chat-composer/bar-layout';
import { RiSendPlaneFill } from '../icons/remix/RiSendPlaneFill';
import { RiArrowUpLine } from '../icons/remix/RiArrowUpLine';
import { RiMic2Line } from '../icons/remix/RiMic2Line';
import { RiStopFill } from '../icons/remix/RiStopFill';
import type { WebCssStyle } from '../styles/web-view-style';
import { Text } from '../typography';
import { CONTROL_SIZE, type ComposerPalette } from './shared';
import type { ComposerVoiceState } from './types';
import { IS_WEB } from '../styles/platform';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

const EASE_OUT = Easing.bezier(0, 0, 0.2, 1);
const EASE_IN_OUT = Easing.bezier(0.42, 0, 0.58, 1);

/** Staggered clocks and heights so the bars read as live audio, not a loop. */
const MIC_BARS = [
  { height: 8, duration: 900, delay: -400 },
  { height: 15, duration: 700, delay: -150 },
  { height: 11, duration: 1050, delay: -600 },
  { height: 14, duration: 800, delay: -300 },
] as const;

/** One equalizer bar: CSS keyframes on web, a reanimated loop on native. */
function MicBar({
  bar,
  color,
  active,
}: {
  bar: (typeof MIC_BARS)[number];
  color: string;
  active: boolean;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const scale = useSharedValue(0.7);
  useEffect(() => {
    if (IS_WEB) return;
    if (!active || reducedMotion) {
      scale.value = 0.7;
      return;
    }
    const half = bar.duration / 2;
    scale.value = 0.4;
    scale.value = withRepeat(
      withSequence(
        withTiming(1, { duration: half, easing: EASE_IN_OUT }),
        withTiming(0.4, { duration: half, easing: EASE_IN_OUT }),
      ),
      -1,
    );
    return () => cancelAnimation(scale);
  }, [active, bar.duration, reducedMotion, scale]);
  const nativeStyle = useAnimatedStyle(
    () => ({ transform: [{ scaleY: scale.value }] }),
    IS_WEB ? [scale] : undefined,
  );

  const base = { width: 2.5, height: bar.height, borderRadius: 9999, backgroundColor: color };
  if (IS_WEB) {
    // The keyframes live in the family sheet; each bar runs its own clock.
    const web: WebCssStyle =
      !active || reducedMotion
        ? { ...base, transform: [{ scaleY: 0.7 }] }
        : {
            ...base,
            animation: `bloom-composer-mic-bars ${bar.duration}ms ease-in-out ${bar.delay}ms infinite`,
          };
    return <View style={web} />;
  }
  return <Animated.View style={[base, nativeStyle]} />;
}

/** A layer that blurs/scales out to 0.8 as it leaves and back in as it arrives (280ms ease-out). */
function SwapLayer({ shown, children }: { shown: boolean; children: React.ReactNode }) {
  const reducedMotion = usePrefersReducedMotion();
  const progress = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    progress.value = reducedMotion
      ? shown
        ? 1
        : 0
      : withTiming(shown ? 1 : 0, { duration: 280, easing: EASE_OUT });
  }, [shown, reducedMotion, progress]);
  // On the web the layer only scales: it can hold a material button, and an
  // opacity or a filter on it would make it a backdrop root. The fade and blur
  // run on its content through its presence. Native fades the layer itself.
  const style = useAnimatedStyle(
    () => ({
      ...(IS_WEB ? null : { opacity: progress.value }),
      transform: [{ scale: 0.8 + 0.2 * progress.value }],
    }),
    IS_WEB ? [progress] : undefined,
  );
  const [node, setNode] = useState<React.ComponentRef<typeof View> | null>(null);
  const presenceMs = reducedMotion ? 0 : 280;
  useSurfacePresenceContent(node, {
    presence: shown ? 1 : 0,
    duration: presenceMs,
    easing: 'cubic-bezier(0, 0, 0.2, 1)',
    blur: 3,
  });
  return (
    <Animated.View
      ref={setNode}
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
        IS_WEB ? surfacePresenceStyle(shown ? 1 : 0, presenceMs) : null,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Out of sight, in the accessibility tree: the one way to announce without drawing. */
const ANNOUNCE_ONLY = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  opacity: 0,
} as const;

/**
 * Voice input: a 36px shared Button surface with a mic that crossfades to four
 * dancing accent-500 bars (2.5 wide, 2.5 apart) while recording. While
 * transcribing the button is `loading` — a spinner, `aria-busy`, presses
 * ignored — is named `transcribingLabel`, and says so in a polite live region:
 * a name that changes under a disabled control is not announced by itself.
 */
export function MicButton({
  state,
  onToggle,
  label,
  transcribingLabel,
  palette,
  standalone = false,
}: {
  standalone?: boolean;
  state: ComposerVoiceState;
  onToggle: () => void;
  label: string;
  transcribingLabel: string;
  palette: Pick<ComposerPalette, 'accent500' | 'iconPrimary'>;
}) {
  const Button = useComposerButton();
  const recording = state === 'recording';
  const transcribing = state === 'transcribing';
  return (
    <>
      <Button
        appearance="solid"
        tone="neutral"
        size="md"
        iconOnly
        accessibilityLabel={transcribing ? transcribingLabel : label}
        pressed={recording}
        loading={transcribing}
        onPress={onToggle}
        style={{
          width: standalone ? CHAT_DISC_SIZE : CONTROL_SIZE,
          height: standalone ? CHAT_DISC_SIZE : CONTROL_SIZE,
          borderRadius: 9999,
          flexShrink: 0,
          paddingLeft: 0,
          paddingRight: 0,
        }}
      >
        <SwapLayer shown={recording}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2.5 }}>
            {MIC_BARS.map((bar, index) => (
              <MicBar key={index} bar={bar} color={palette.accent500} active={recording} />
            ))}
          </View>
        </SwapLayer>
        <SwapLayer shown={!recording}>
          <RiMic2Line width={20} height={20} fill={palette.iconPrimary} />
        </SwapLayer>
      </Button>
      <Text role="status" aria-live="polite" style={ANNOUNCE_ONLY}>
        {transcribing ? transcribingLabel : ''}
      </Text>
    </>
  );
}

/** Send delegates its material, state colours and accessible disabled behavior to Button. */
export function SendButton({
  disabled,
  onPress,
  label,
  chat = false,
}: {
  disabled: boolean;
  onPress: () => void;
  label: string;
  chat?: boolean;
}) {
  const Button = useComposerButton();
  return (
    <Button
      appearance="solid"
      tone={chat ? 'accent' : 'action'}
      size="md"
      iconOnly
      icon={chat ? RiSendPlaneFill : RiArrowUpLine}
      iconSize={20}
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        width: CONTROL_SIZE,
        height: CONTROL_SIZE,
        borderRadius: 9999,
        flexShrink: 0,
        paddingLeft: 0,
        paddingRight: 0,
      }}
    />
  );
}

/** Cancellation stays enabled while the composer's draft/send controls are disabled. */
export function StopButton({ onPress, label }: { onPress?: () => void; label: string }) {
  const Button = useComposerButton();
  return (
    <Button
      appearance="solid"
      tone="action"
      size="md"
      iconOnly
      icon={RiStopFill}
      iconSize={20}
      onPress={onPress}
      accessibilityLabel={label}
      style={{
        width: CONTROL_SIZE,
        height: CONTROL_SIZE,
        flexShrink: 0,
        paddingLeft: 0,
        paddingRight: 0,
      }}
    />
  );
}
