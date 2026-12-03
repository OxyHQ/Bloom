import { useComposerButton } from './context';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { RecordingMeter } from './RecordingMeter';
import {
  surfacePresenceStyle,
  useEnteredPresence,
  useSurfacePresenceContent,
} from '../surface/use-surface-presence';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { CHAT_DISC_SIZE } from '../chat-composer/bar-layout';
import { RiSendPlaneFill } from '../icons/remix/RiSendPlaneFill';
import { RiArrowUpLine } from '../icons/remix/RiArrowUpLine';
import { RiMic2Line } from '../icons/remix/RiMic2Line';
import { RiStopFill } from '../icons/remix/RiStopFill';
import { Text } from '../typography';
import { CONTROL_SIZE, type ComposerPalette } from './shared';
import type { ComposerVoiceState } from './types';
import { IS_WEB } from '../styles/platform';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

const EASE_OUT = Easing.bezier(0, 0, 0.2, 1);
const SWAP_MS = 280;

/** A layer that blurs/scales out to 0.8 as it leaves and back in as it arrives (280ms ease-out). */
function SwapLayer({
  shown,
  initiallyShown,
  reducedMotion,
  children,
}: {
  shown: boolean;
  initiallyShown: boolean;
  reducedMotion: boolean;
  children: React.ReactNode;
}) {
  const progress = useSharedValue(initiallyShown ? 1 : 0);
  useEffect(() => {
    progress.value = reducedMotion
      ? shown
        ? 1
        : 0
      : withTiming(shown ? 1 : 0, { duration: SWAP_MS, easing: EASE_OUT });
  }, [shown, reducedMotion, progress]);
  // On the web the layer only scales: it can hold a material button, and an
  // opacity or a filter on it would make it a backdrop root. The fade and blur
  // run on its content through its presence. Native fades the layer itself.
  const style = useAnimatedStyle(
    () => ({
      ...(IS_WEB ? null : { opacity: progress.value }),
      transform: [{ scale: 0.8 + 0.2 * progress.value }],
    }),
    [progress],
  );
  const [node, setNode] = useState<React.ComponentRef<typeof View> | null>(null);
  const entered = useEnteredPresence(true, IS_WEB && !reducedMotion);
  const visible = IS_WEB && !reducedMotion && !entered ? initiallyShown : shown;
  const presenceMs = reducedMotion ? 0 : SWAP_MS;
  useSurfacePresenceContent(node, {
    presence: visible ? 1 : 0,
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
        IS_WEB ? surfacePresenceStyle(visible ? 1 : 0, presenceMs) : null,
      ]}
    >
      {children}
    </Animated.View>
  );
}

function RecordingLayers({
  recording,
  initiallyRecording,
  palette,
  onExited,
}: {
  recording: boolean;
  initiallyRecording: boolean;
  palette: Pick<ComposerPalette, 'accent500' | 'iconPrimary'>;
  onExited: () => void;
}) {
  const reducedMotion = usePrefersReducedMotion();
  useEffect(() => {
    if (recording) return;
    if (reducedMotion) {
      onExited();
      return;
    }
    const timeout = setTimeout(onExited, SWAP_MS);
    return () => clearTimeout(timeout);
  }, [recording, reducedMotion, onExited]);
  return (
    <>
      <SwapLayer
        shown={recording}
        initiallyShown={initiallyRecording}
        reducedMotion={reducedMotion}
      >
        <RecordingMeter active={recording && !reducedMotion} color={palette.accent500} />
      </SwapLayer>
      <SwapLayer
        shown={!recording}
        initiallyShown={!initiallyRecording}
        reducedMotion={reducedMotion}
      >
        <RiMic2Line width={20} height={20} fill={palette.iconPrimary} />
      </SwapLayer>
    </>
  );
}

function MicrophoneArtwork({
  recording,
  palette,
}: {
  recording: boolean;
  palette: Pick<ComposerPalette, 'accent500' | 'iconPrimary'>;
}) {
  const [phase, setPhase] = useState<'idle' | 'entering' | 'recording'>(
    recording ? 'recording' : 'idle',
  );
  if (recording && phase === 'idle') setPhase('entering');
  const release = useCallback(() => setPhase('idle'), []);
  if (phase === 'idle') return <RiMic2Line width={20} height={20} fill={palette.iconPrimary} />;
  return (
    <RecordingLayers
      recording={recording}
      initiallyRecording={phase === 'recording'}
      palette={palette}
      onExited={release}
    />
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
        <MicrophoneArtwork recording={recording} palette={palette} />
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
