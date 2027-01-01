import { useBloomAppearance } from '../appearance';
import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { Button } from '../button';
import { DISABLED_OPACITY } from '../styles/tokens';

import { RiCameraSwitchLine } from '../icons/remix/RiCameraSwitchLine';
import { RiCastLine } from '../icons/remix/RiCastLine';
import { RiMicLine } from '../icons/remix/RiMicLine';
import { RiMicOffLine } from '../icons/remix/RiMicOffLine';
import { RiUserAddLine } from '../icons/remix/RiUserAddLine';
import { RiVideoOffLine } from '../icons/remix/RiVideoOffLine';
import { RiVideoOnLine } from '../icons/remix/RiVideoOnLine';
import { RiVolumeDownLine } from '../icons/remix/RiVolumeDownLine';
import { RiVolumeMuteLine } from '../icons/remix/RiVolumeMuteLine';
import { RiVolumeUpLine } from '../icons/remix/RiVolumeUpLine';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { CALL_UI_MESSAGES } from './messages';
import {
  CALL_CONTROL_GEOMETRY,
  CALL_CONTROL_ORDER,
  resolveCallPaint,
  type CallPaint,
} from './shared';
import { CallEndGlyph } from './glyphs';
import type { CallControlButtonProps, CallControlKey, CallControlsProps } from './types';
import { useMessages } from '../locale/messages';

/**
 * `CallControlButton`: one round control on a call stage.
 *
 *   rest      a raised wash of the stage (16% of the on-stage white)
 *   hover     26% — colour only, no scale; a control bar that grows under the
 *             pointer is a moving target on the one screen you cannot re-aim on
 *   active    the wash INVERTS: white fill, dark glyph. A toggle that is "on"
 *             has to be readable over a moving video frame, and an accent tint
 *             is not, because the frame behind it is any colour at all
 *   end       the negative ramp, always; `accept` the success ramp
 *
 * `active` also decides the ACCESSIBILITY shape. Passing it makes the button a
 * toggle — `aria-pressed` for web and `accessibilityState.selected` for native,
 * both spellings, because react-native-web reads only the first and React
 * Native has no concept of the second. Leaving it undefined makes a plain
 * action button: "flip camera" is not a state, and a button that reports
 * `aria-pressed="false"` forever is announcing one it does not have.
 *
 * The glyph is the whole button, so `label` is required — it is the accessible
 * name whether or not `showLabel` draws it.
 */

function CallControlButtonComponent({
  icon: Icon,
  activeIcon,
  label,
  caption,
  active,
  tone = 'default',
  size: sizeProp,
  disabled = false,
  onPress,
  showLabel = false,
  badge,
  accentColor,
  surface,
  style,
  testID,
}: CallControlButtonProps) {
  const { size: inheritedSize } = useBloomAppearance({}, { size: 'lg', tone: 'neutral' });
  const size = sizeProp ?? (inheritedSize === 'xs' ? 'sm' : inheritedSize);

  const theme = useTheme();
  const paint = useMemo(
    () => resolveCallPaint(theme, accentColor, surface),
    [theme, accentColor, surface],
  );
  const geometry = CALL_CONTROL_GEOMETRY[size];
  const Glyph = active === true && activeIcon !== undefined ? activeIcon : Icon;

  const rest = resolveControlColors(paint, tone, active === true, false);
  const hover = resolveControlColors(paint, tone, active === true, true);

  return (
    <View style={[{ alignItems: 'center', gap: 6 }, style]}>
      <Button
        iconOnly
        icon={Glyph}
        size={geometry.size}
        iconSize={geometry.glyph}
        tone="neutral"
        accessibilityLabel={label}
        pressed={active}
        disabled={disabled}
        disabledOpacity={DISABLED_OPACITY}
        onPress={onPress}
        color={rest.foreground}
        hoverColor={hover.foreground}
        activeColor={rest.foreground}
        activeHoverColor={hover.foreground}
        fill={rest.background}
        hoverFill={hover.background}
        testID={testID}
        style={badge === undefined ? undefined : { overflow: 'visible' }}
        decoration={
          badge === undefined ? undefined : (
            <View pointerEvents="none" style={{ position: 'absolute', top: -2, right: -2 }}>
              {badge}
            </View>
          )
        }
      />
      {showLabel ? (
        <Text
          variant={size === 'xl' ? 'body-2-medium' : 'caption-2-medium'}
          numberOfLines={1}
          style={{ color: paint.onStageMuted, maxWidth: geometry.size + 24, textAlign: 'center' }}
        >
          {caption ?? label}
        </Text>
      ) : null}
    </View>
  );
}

function resolveControlColors(
  paint: CallPaint,
  tone: CallControlButtonProps['tone'],
  active: boolean,
  hovered: boolean,
): { background: string; foreground: string } {
  if (tone === 'end') {
    return { background: hovered ? paint.endHover : paint.end, foreground: paint.onEnd };
  }
  if (tone === 'accept') {
    return { background: hovered ? paint.acceptHover : paint.accept, foreground: paint.onAccept };
  }
  if (active) {
    return { background: paint.controlActive, foreground: paint.onControlActive };
  }
  return {
    background: hovered ? paint.controlHover : paint.control,
    foreground: paint.onStage,
  };
}

export const CallControlButton = memo(CallControlButtonComponent);
CallControlButton.displayName = 'CallControlButton';

/**
 * `CallControls`: the row at the foot of a call.
 *
 * A control appears when you hand it a HANDLER. There is no `mode` prop and no
 * `show*` booleans: a voice call passes `onMutedChange` and `onSpeakerChange`,
 * a video call adds `onVideoChange` and `onFlipCamera`, and the bar is whatever
 * those add up to. The alternative — a list of what to show, kept in sync with
 * a list of what to do — is two sources of truth for one row, and the failure
 * is a button that does nothing.
 *
 * `controls` reorders and narrows that set; a key in it with no handler is
 * still skipped, so it can never put a dead button back.
 *
 * The end button follows custom children unless the caller gives it a position.
 */

function CallControlsComponent({
  muted = false,
  onMutedChange,
  speaker = false,
  onSpeakerChange,
  outputMuted = false,
  onOutputMutedChange,
  videoOn = false,
  onVideoChange,
  onFlipCamera,
  screenSharing = false,
  onScreenShareChange,
  onAddParticipant,
  onEndCall,
  controls,
  disabledControls,
  captions,
  size: sizeProp,
  disabled = false,
  showLabels = false,
  labels,
  accentColor,
  surface,
  children,
  style,
  testID,
}: CallControlsProps) {
  const { size: inheritedSize } = useBloomAppearance({}, { size: 'lg', tone: 'neutral' });
  const size = sizeProp ?? (inheritedSize === 'xs' ? 'sm' : inheritedSize);

  const { messages } = useMessages(CALL_UI_MESSAGES);
  const l = useMemo(() => ({ ...messages.controls, ...labels }), [messages, labels]);
  const geometry = CALL_CONTROL_GEOMETRY[size];

  const byKey: Partial<Record<CallControlKey, CallControlButtonProps>> = {
    mute:
      onMutedChange === undefined
        ? undefined
        : {
            icon: RiMicLine,
            activeIcon: RiMicOffLine,
            label: muted ? l.unmute : l.mute,
            active: muted,
            onPress: () => onMutedChange(!muted),
          },
    video:
      onVideoChange === undefined
        ? undefined
        : {
            // `active` is "the camera is OFF", so the toggled-on state is the
            // struck-through glyph — the same shape as mute, where the loud
            // state is the one that stops sending.
            icon: RiVideoOnLine,
            activeIcon: RiVideoOffLine,
            label: videoOn ? l.videoOff : l.videoOn,
            active: !videoOn,
            onPress: () => onVideoChange(!videoOn),
          },
    speaker:
      onSpeakerChange === undefined
        ? undefined
        : {
            icon: RiVolumeDownLine,
            activeIcon: RiVolumeUpLine,
            label: speaker ? l.speakerOff : l.speakerOn,
            active: speaker,
            onPress: () => onSpeakerChange(!speaker),
          },
    output:
      onOutputMutedChange === undefined
        ? undefined
        : {
            icon: RiVolumeUpLine,
            activeIcon: RiVolumeMuteLine,
            label: outputMuted
              ? (l.unmuteOutput ?? messages.controls.unmuteOutput)
              : (l.muteOutput ?? messages.controls.muteOutput),
            active: outputMuted,
            onPress: () => onOutputMutedChange(!outputMuted),
          },
    end:
      onEndCall === undefined
        ? undefined
        : { icon: CallEndGlyph, label: l.endCall, tone: 'end', onPress: onEndCall },
    screenShare:
      onScreenShareChange === undefined
        ? undefined
        : {
            icon: RiCastLine,
            label: screenSharing ? l.screenShareOff : l.screenShareOn,
            active: screenSharing,
            onPress: () => onScreenShareChange(!screenSharing),
          },
    flipCamera:
      onFlipCamera === undefined
        ? undefined
        : { icon: RiCameraSwitchLine, label: l.flipCamera, onPress: onFlipCamera },
    addParticipant:
      onAddParticipant === undefined
        ? undefined
        : { icon: RiUserAddLine, label: l.addParticipant, onPress: onAddParticipant },
  };

  const order = controls ?? CALL_CONTROL_ORDER;
  const button = (key: CallControlKey) => {
    const props = byKey[key];
    if (!props) return null;
    return (
      <CallControlButton
        key={key}
        {...props}
        size={size}
        disabled={disabled || disabledControls?.includes(key)}
        style={size === 'xl' ? { flexGrow: 1, minWidth: geometry.size, flexBasis: 0 } : undefined}
        caption={captions?.[key]}
        showLabel={showLabels}
        surface={surface}
        accentColor={accentColor}
        testID={testID ? `${testID}-${key}` : undefined}
      />
    );
  };

  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'flex-start',
          justifyContent: size === 'xl' ? 'space-around' : 'center',
          width: size === 'xl' ? '100%' : undefined,
          flexWrap: 'wrap',
          gap: geometry.gap,
        },
        style,
      ]}
      testID={testID}
    >
      {order.map(button)}
      {children}
      {order.includes('end') ? null : button('end')}
    </View>
  );
}

export const CallControls = memo(CallControlsComponent);
CallControls.displayName = 'CallControls';
