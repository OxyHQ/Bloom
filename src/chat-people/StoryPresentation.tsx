import { type ReactNode, useContext } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { Button } from '../button';
import { Dialog } from '../dialog';
import { useIsRtl } from '../hooks/use-is-rtl';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { RiArrowLeftSLine } from '../icons/remix/RiArrowLeftSLine';
import { RiArrowRightSLine } from '../icons/remix/RiArrowRightSLine';
import { HeaderDockProvider } from '../layout/header-dock';
import { WindowSafeAreaInsetsContext, NO_CONSUMED_SAFE_AREA } from '../layout/safe-area-ownership';
import { useMessages } from '../locale/messages';
import { IS_WEB } from '../styles/platform';
import { useTheme } from '../theme/use-theme';
import { CHAT_PEOPLE_MESSAGES } from './messages';
import { resolveChatPeoplePaint } from './shared';
import { StoryGestureContext } from './story-gestures';
import { storyHinge, storyStage, type StoryDirection } from './story-stage';
import { STORY_EXIT_MS, useStoryOpening } from './use-story-opening';
import { useStoryTurn } from './use-story-turn';

export interface StoryPresentationProps {
  /** Stable for consecutive items by the same person or in the same highlight. */
  groupId: string;
  label: string;
  testID?: string;
  /** Passive covers only. The active page is the sole player and receipt owner. */
  previous?: ReactNode;
  next?: ReactNode;
  onTurn: (direction: StoryDirection) => void;
  onClose: () => void;
  children: (controls: {
    paused: boolean;
    turn: (direction: StoryDirection) => void;
    close: () => void;
  }) => ReactNode;
}

/** One reader per collection. Changing the active item leaves this dialog,
 * gesture state and the enclosing navigation stack in place. */
export function StoryPresentation({
  groupId,
  label,
  testID,
  previous,
  next,
  onTurn,
  onClose,
  children,
}: StoryPresentationProps) {
  const { width, height } = useWindowDimensions();
  const windowInsets = useContext(WindowSafeAreaInsetsContext);
  const localInsets = useContext(SafeAreaInsetsContext);
  const rtl = useIsRtl();
  const reduced = usePrefersReducedMotion();
  const { messages } = useMessages(CHAT_PEOPLE_MESSAGES);
  const paint = resolveChatPeoplePaint(useTheme());
  const stage = storyStage(width, height, windowInsets ?? localInsets ?? NO_CONSUMED_SAFE_AREA);
  const { origin, progress, close, transferring, exiting } = useStoryOpening(
    groupId,
    stage,
    reduced,
    onClose,
  );
  const { pan, turn, down, held, value } = useStoryTurn({
    groupId,
    width: stage.width,
    height: stage.height,
    hasPrevious: previous != null,
    hasNext: next != null,
    onTurn,
    close,
    reduced,
    rtl,
  });
  const paused = transferring || held;
  const stageHeight = stage.height;
  const stageWidth = stage.width;
  const stageMotion = useAnimatedStyle(
    () => {
      const remaining = 1 - progress.value;
      const originScale = 1 - (1 - origin.value.scale) * remaining;
      const dragging = Math.min(1, down.value / stageHeight);
      return {
        opacity: Math.min(1, progress.value * 6),
        transform: [
          { translateX: origin.value.x * remaining },
          { translateY: origin.value.y * remaining + down.value * progress.value },
          { scale: originScale * (1 - dragging * 0.27 * progress.value) },
        ],
      };
    },
    IS_WEB ? [progress, down, origin, stageHeight] : undefined,
  );
  // Clip the artwork in local coordinates. The source starts as a circle and
  // the media inside keeps its final aspect throughout the transfer.
  const aperture = useAnimatedStyle(
    () => {
      const cutX = (1 - progress.value) * origin.value.cutX;
      const cutY = (1 - progress.value) * origin.value.cutY;
      return {
        left: cutX,
        right: cutX,
        top: cutY,
        bottom: cutY,
        borderRadius: ((1 - progress.value) * Math.min(stageWidth, stageHeight)) / 2,
      };
    },
    IS_WEB ? [origin, progress, stageWidth, stageHeight] : undefined,
  );
  const offset = useAnimatedStyle(
    () => ({
      transform: [
        { translateX: -(1 - progress.value) * origin.value.cutX },
        { translateY: -(1 - progress.value) * origin.value.cutY },
      ],
    }),
    IS_WEB ? [progress, origin] : undefined,
  );
  const dim = useAnimatedStyle(
    () => ({
      opacity: 0.91 * progress.value * (1 - Math.min(0.8, down.value / stageHeight)),
    }),
    IS_WEB ? [progress, down, stageHeight] : undefined,
  );
  const arrows = ([-1, 1] as const).map((direction) => {
    if (stage.compact || (direction === 1 ? next : previous) == null) return null;
    const left = rtl ? direction === 1 : direction === -1;
    return (
      <Animated.View
        key={direction}
        style={[
          styles.arrow,
          {
            top: stage.y + stage.height / 2 - 22,
            left: left ? stage.x - 56 : stage.x + stage.width + 12,
          },
          dim,
        ]}
      >
        <Button
          iconOnly
          tone="neutral"
          appearance="outline"
          leadingIcon={left ? RiArrowLeftSLine : RiArrowRightSLine}
          accessibilityLabel={direction === 1 ? messages.story.next : messages.story.previous}
          testID={testID ? `${testID}-${direction === 1 ? 'next' : 'previous'}` : undefined}
          disabled={paused}
          onPress={() => turn(direction)}
        />
      </Animated.View>
    );
  });

  return (
    <Dialog
      open={!exiting}
      presentation="custom"
      exitDuration={STORY_EXIT_MS}
      placement="center"
      scrollable={false}
      label={label}
      testID={testID}
      onClose={close}
      contentPadding={0}
      morph={false}
      width={width}
      minSideGutter={0}
      maxWidth={width}
      maxHeightRatio={1}
      containerStyle={styles.container}
      panelStyle={styles.panel}
    >
      <HeaderDockProvider>
        <View style={styles.reader}>
          <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: paint.stage }, dim]}>
            <Pressable
              accessibilityLabel={messages.story.close}
              role="button"
              style={StyleSheet.absoluteFill}
              onPress={close}
            />
          </Animated.View>
          <Animated.View
            style={[
              styles.stage,
              { left: stage.x, top: stage.y, width: stage.width, height: stage.height },
              stageMotion,
            ]}
          >
            <Animated.View style={[styles.aperture, aperture]}>
              <Animated.View style={[{ width: stage.width, height: stage.height }, offset]}>
                {previous != null && (
                  <Face face={rtl ? 1 : -1} value={value} width={stage.width} shade={paint.stage}>
                    {previous}
                  </Face>
                )}
                {next != null && (
                  <Face face={rtl ? -1 : 1} value={value} width={stage.width} shade={paint.stage}>
                    {next}
                  </Face>
                )}
                <Face face={0} value={value} width={stage.width} shade={paint.stage}>
                  <StoryGestureContext.Provider value={pan}>
                    {children({ paused, turn, close })}
                  </StoryGestureContext.Provider>
                </Face>
              </Animated.View>
            </Animated.View>
          </Animated.View>
          {arrows}
        </View>
      </HeaderDockProvider>
    </Dialog>
  );
}

function Face({
  face,
  value,
  width,
  children,
  shade,
}: {
  face: StoryDirection | 0;
  value: SharedValue<number>;
  width: number;
  children: ReactNode;
  shade: string;
}) {
  const motion = useAnimatedStyle(
    () => {
      const hinge = storyHinge(width, value.value, face);
      return {
        opacity: hinge.visible ? 1 : 0,
        transform: [
          { perspective: width * 3.7 },
          { translateX: hinge.pivot },
          { rotateY: `${hinge.angle}deg` },
          { translateX: hinge.center },
        ],
      };
    },
    IS_WEB ? [width, face, value] : undefined,
  );
  const shadow = useAnimatedStyle(
    () => ({
      opacity: storyHinge(width, value.value, face).shade,
    }),
    IS_WEB ? [width, face, value] : undefined,
  );
  return (
    <Animated.View
      pointerEvents={face === 0 ? 'auto' : 'none'}
      importantForAccessibility={face === 0 ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={face !== 0}
      aria-hidden={face !== 0}
      style={[StyleSheet.absoluteFill, styles.face, motion]}
    >
      {children}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: shade }, shadow]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { inset: 0, padding: 0, overflow: 'hidden' },
  panel: {
    width: '100%',
    height: '100%',
    maxWidth: '100%',
    maxHeight: '100%',
    borderRadius: 0,
    backgroundColor: 'transparent',
  },
  reader: { flex: 1, overflow: 'hidden' },
  stage: { position: 'absolute' },
  aperture: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
  face: { overflow: 'hidden', borderRadius: 20, backfaceVisibility: 'hidden' },
  arrow: {
    width: 44,
    height: 44,
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
