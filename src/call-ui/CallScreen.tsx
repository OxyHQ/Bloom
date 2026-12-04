import { memo, useContext, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useSurfaceLevelValue } from '../styles/surface-levels';
import { NO_SAFE_AREA_INSETS, useCssSafeAreaInsets } from '../hooks/use-css-safe-area-insets';

import { Button } from '../button';
import { TopToolbar } from '../top-toolbar';
import { ScrollArea } from '../layout/ScrollArea';
import { Avatar } from '../avatar/Avatar';
import { RiChat3Line } from '../icons/remix/RiChat3Line';
import { RiCollapseDiagonalLine } from '../icons/remix/RiCollapseDiagonalLine';
import { RiGroupLine } from '../icons/remix/RiGroupLine';
import { RiLockLine } from '../icons/remix/RiLockLine';
import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { useMessages } from '../locale/messages';
import { CallControls } from './CallControls';
import { CallMinimisedPill } from './CallMinimisedPill';
import { CallScrim, CallStageBackdrop, PictureInPicture } from './parts';
import { CALL_UI_MESSAGES } from './messages';
import {
  CALL_PIP_CYCLE,
  CALL_UI_RADIUS,
  callIsLive,
  resolveCallPaint,
  resolveCallStatusLine,
} from './shared';
import type { CallScreenProps } from './types';

/**
 * `CallScreen`: the whole call, as one presentational surface.
 *
 *   voice     a 128px avatar over an accent wash (see `parts.tsx`), the name in
 *             `title-1-semibold`, the status line, then the encryption line
 *   video     `remoteVideo` fills the stage, the name and status move to a
 *             compact overlay under the top bar, and the local camera sits in a
 *             corner as a 96×140 PiP
 *   top bar   minimise · (slot) · chat · participants
 *   bottom    `CallControls`, over a scrim
 *
 * The shared top toolbar scrim and bottom control scrim keep video chrome legible
 * while preserving the full brightness of the picture between them.
 *
 * `status` is never read directly for the line under the name — that is
 * `resolveCallStatusLine`, which owns the precedence (a `duration` surviving
 * into `ended` is the bug it exists for).
 *
 * The PiP MOVES BY PRESS, not by drag. A drag has no keyboard and no
 * screen-reader equivalent, so pressing the PiP cycles the corners clockwise
 * and reports the new one through `onMoveLocal` — the whole 96×140 frame is
 * the target, which is also the easiest thing to hit with a thumb. An app that
 * wants a real drag gesture wraps the screen and reports the corner it landed
 * in; `localVideoCorner` is a controlled prop, so both paths drive the same
 * state.
 */

const AVATAR_SIZE = 128;
const BOTTOM_SCRIM_HEIGHT = 200;

function CallScreenComponent({
  mode = 'voice',
  presentation = 'standard',
  avatarSlot,
  notice,
  name,
  subtitle,
  avatar,
  avatarVariant,
  status,
  duration,
  statusText,
  accentColor,
  surface: requestedSurface,
  encryption,
  backdrop,
  topToolbar,
  voiceBody,
  remoteVideo,
  localVideo,
  localVideoCorner = 'top-right',
  onMoveLocal,
  localVideoWidth = 96,
  controls,
  controlsSlot,
  onMinimise,
  onOpenChat,
  onOpenParticipants,
  participantCount,
  topBarSlot,
  minimised = false,
  labels,
  children,
  style,
  testID,
}: CallScreenProps) {
  const { messages } = useMessages(CALL_UI_MESSAGES);
  const theme = useTheme();
  const surfaceLevel = useSurfaceLevelValue();
  const surface = mode === 'video' && remoteVideo != null ? 'media' : requestedSurface;
  const paint = useMemo(
    () => resolveCallPaint(theme, accentColor, surface),
    [theme, accentColor, surface],
  );
  const l = useMemo(
    () => ({ ...messages.status, ...messages.screen, ...labels }),
    [messages, labels],
  );

  const line = resolveCallStatusLine({ status, duration, statusText, labels: l });
  const live = callIsLive(status);
  const onStage = mode === 'video' && remoteVideo !== undefined;
  const immersive = presentation === 'immersive' && mode === 'voice';
  const customBody = immersive ? voiceBody : undefined;
  // A decorative backdrop composes over the panel that already paints the page.
  const hostedBackdrop = surface === 'app' && surfaceLevel > 0 && backdrop != null;
  const { height } = useWindowDimensions();
  const short = height < 520;
  const insets = useCssSafeAreaInsets(useContext(SafeAreaInsetsContext) ?? NO_SAFE_AREA_INSETS);

  if (minimised) {
    return (
      <CallMinimisedPill
        name={name}
        duration={duration}
        statusText={status === 'active' ? statusText : line}
        mode={mode}
        muted={controls?.muted}
        muteDisabled={controls?.disabled || controls?.disabledControls?.includes('mute')}
        onMutedChange={controls?.onMutedChange}
        onExpand={onMinimise}
        onEndCall={controls?.onEndCall}
        surface={surface}
        accentColor={accentColor}
        style={style}
        testID={testID}
      />
    );
  }

  const visual = avatarSlot ?? (
    <Avatar
      source={avatar}
      variant={avatarVariant}
      name={name}
      size={immersive ? 68 : AVATAR_SIZE}
      testID={testID ? `${testID}-avatar` : undefined}
    />
  );
  const identity = (
    <View style={{ alignItems: 'center', gap: 6 }}>
      {immersive ? null : (
        <Text
          variant="title-1-semibold"
          numberOfLines={1}
          style={{ color: paint.onStage, textAlign: 'center' }}
          testID={testID ? `${testID}-name` : undefined}
        >
          {name}
        </Text>
      )}
      {immersive || subtitle === undefined ? null : (
        <Text
          variant="body-regular"
          numberOfLines={1}
          style={{ color: paint.onStageMuted, textAlign: 'center' }}
        >
          {subtitle}
        </Text>
      )}
      <Text
        variant={immersive ? 'title-1-semibold' : 'body-medium'}
        numberOfLines={immersive ? undefined : 1}
        style={[
          { color: immersive ? paint.onStage : paint.onStageMuted, textAlign: 'center' },
          immersive && { fontVariant: ['tabular-nums'] },
        ]}
        testID={testID ? `${testID}-status` : undefined}
      >
        {line}
      </Text>
      {notice ? (
        <Text
          variant="body-regular"
          accessibilityLiveRegion="polite"
          aria-live="polite"
          style={{ color: paint.onStage, textAlign: 'center' }}
          testID={testID ? `${testID}-notice` : undefined}
        >
          {notice}
        </Text>
      ) : null}
      {encryption === undefined ? null : (
        <View
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}
          testID={testID ? `${testID}-encryption` : undefined}
        >
          <RiLockLine width={13} height={13} fill={paint.onStageMuted} />
          {typeof encryption === 'string' ? (
            <Text variant="caption-1-regular" style={{ color: paint.onStageMuted }}>
              {encryption}
            </Text>
          ) : (
            encryption
          )}
        </View>
      )}
    </View>
  );

  return (
    <View
      style={[
        {
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
          borderRadius: immersive ? 0 : CALL_UI_RADIUS.stage,
        },
        !hostedBackdrop && {
          backgroundColor: immersive && backdrop == null ? paint.stageAccent : paint.stage,
        },
        immersive && {
          paddingTop: insets.top + (topToolbar != null ? 0 : short ? 10 : 38),
          paddingBottom: Math.max(insets.bottom, 14) + (short ? 4 : 28),
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
        style,
      ]}
      testID={testID}
    >
      {onStage ? (
        <View style={StyleSheet.absoluteFill} testID={testID ? `${testID}-remote` : undefined}>
          {remoteVideo}
        </View>
      ) : backdrop != null ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
          {backdrop}
        </View>
      ) : (
        <CallStageBackdrop paint={paint} immersive={immersive && surface !== 'app'} />
      )}

      {onStage ? (
        <CallScrim paint={paint} edge="bottom" height={BOTTOM_SCRIM_HEIGHT} opacity={0.78} />
      ) : null}

      {topToolbar ?? (
        <TopToolbar
          onBack={null}
          sticky={false}
          tone={surface === 'app' && !onStage ? undefined : 'onImage'}
          scrim={onStage ? 'always' : 'none'}
          title={immersive ? name : topBarSlot}
          {...(immersive
            ? ({
                overline: topBarSlot,
                subtitle,
                titleVisual: visual,
                titleAlign: 'center',
                titleLayout: 'stacked',
                titleVariant: 'title-3-semibold',
                safeArea: false,
                style: styles.immersiveTopToolbar,
              } as const)
            : {})}
          leading={
            onMinimise === undefined ? null : (
              <Button
                tone="neutral"
                appearance="outline"
                iconOnly
                leadingIcon={RiCollapseDiagonalLine}
                accessibilityLabel={l.minimise}
                onPress={onMinimise}
                testID={testID ? `${testID}-minimise` : undefined}
              />
            )
          }
          actions={
            onOpenChat || onOpenParticipants ? (
              <Button.Group>
                {onOpenChat === undefined ? null : (
                  <Button
                    tone="neutral"
                    appearance="outline"
                    iconOnly
                    leadingIcon={RiChat3Line}
                    accessibilityLabel={l.chat}
                    onPress={onOpenChat}
                    testID={testID ? `${testID}-chat` : undefined}
                  />
                )}
                {onOpenParticipants === undefined ? null : (
                  <Button
                    tone="neutral"
                    appearance="outline"
                    iconOnly
                    leadingIcon={RiGroupLine}
                    accessibilityLabel={
                      participantCount === undefined
                        ? l.participants
                        : `${l.participants} (${participantCount})`
                    }
                    onPress={onOpenParticipants}
                    testID={testID ? `${testID}-participants` : undefined}
                  />
                )}
              </Button.Group>
            ) : undefined
          }
          testID={testID ? `${testID}-top-toolbar` : undefined}
        />
      )}

      {/* An immersive voice body can own a single native viewport for both status and actions. */}
      {customBody != null ? (
        <View style={styles.voiceBody}>{customBody}</View>
      ) : (
        <ScrollArea
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={{
            flexGrow: 1,
            alignItems: 'center',
            justifyContent: onStage || immersive ? 'flex-start' : 'center',
            paddingTop: immersive ? (short ? 12 : 32) : 0,
            gap: 24,
            paddingRight: onStage ? 16 : 24,
            paddingLeft: onStage ? 16 : 24,
          }}
          testID={testID ? `${testID}-identity-scroll` : undefined}
        >
          {onStage || immersive ? null : visual}
          {identity}
        </ScrollArea>
      )}

      {/* Local picture-in-picture */}
      {localVideo === undefined ? null : (
        <PictureInPicture
          corner={localVideoCorner}
          width={localVideoWidth}
          borderColor={paint.pipBorder}
          backgroundColor={paint.tile}
          moveLabel={
            onMoveLocal === undefined ? undefined : l.movePip(CALL_PIP_CYCLE[localVideoCorner])
          }
          onMove={
            onMoveLocal === undefined
              ? undefined
              : () => onMoveLocal(CALL_PIP_CYCLE[localVideoCorner])
          }
          hintColor={paint.onStage}
          hintBackground={paint.tilePill}
          testID={testID ? `${testID}-pip` : undefined}
        >
          {localVideo}
        </PictureInPicture>
      )}

      {children}

      {/* Controls */}
      {customBody == null && (
        <ScrollArea
          style={{ flexGrow: 0, flexShrink: 1, minHeight: 0 }}
          contentContainerStyle={{
            paddingRight: 16,
            paddingBottom: immersive ? 0 : 24,
            ...(immersive ? styles.immersiveControls : {}),
            paddingLeft: 16,
            paddingTop: 8,
          }}
          testID={testID ? `${testID}-controls-scroll` : undefined}
        >
          {controlsSlot !== undefined ? (
            controlsSlot
          ) : controls !== undefined && live ? (
            <CallControls
              surface={surface}
              {...controls}
              size={controls.size ?? (immersive ? 'xl' : undefined)}
              accentColor={controls.accentColor ?? accentColor}
              testID={testID ? `${testID}-controls` : undefined}
            />
          ) : null}
        </ScrollArea>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  voiceBody: { flex: 1, minHeight: 0, width: '100%' },
  immersiveTopToolbar: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  immersiveControls: { width: '100%', maxWidth: 422, alignSelf: 'center' },
});

export const CallScreen = memo(CallScreenComponent);
CallScreen.displayName = 'CallScreen';
