import { useLayoutEffect, useMemo, useRef } from 'react';
import { Pressable, StyleSheet, View, type KeyDownEvent } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  usePinchGesture,
  useRotationGesture,
  useSimultaneousGestures,
} from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useDirectionProps, useIsRtl } from '../hooks/use-is-rtl';
import { useHapticFeedback, useHaptics } from '../hooks/use-haptics';
import { COMMON_MESSAGES } from '../locale/common-messages';
import { useMessages } from '../locale/messages';
import { useStableCallback } from '../motion/gestures';
import { IS_WEB } from '../styles/platform';
import { CHAT_PEOPLE_MESSAGES } from './messages';
import { STORY_CANVAS_WIDTH } from './story-sticker';
import {
  dragSticker,
  resting,
  sameGuides,
  stickerPoint,
  storyScale,
  storyTurn,
} from './story-sticker-placement';
import type {
  StoryStickerEditorProps,
  StoryStickerGesture,
  StoryStickerPlacement,
} from './story-sticker-types';

const PAN = 1;
const PINCH = 2;
const TURN = 4;
const arrowKeys: Record<string, string> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  '+': 'larger',
  '=': 'larger',
  '-': 'smaller',
  '[': 'turnLeft',
  ']': 'turnRight',
  Delete: 'remove',
};

function useEditorActions(
  { disabled, onChange, onRemove, layer }: StoryStickerEditorProps,
  rtl: boolean,
) {
  const {
    messages: { sticker },
  } = useMessages(CHAT_PEOPLE_MESSAGES);
  const { messages: common } = useMessages(COMMON_MESSAGES);
  const actions = [
    { name: 'left', label: sticker.left },
    { name: 'right', label: sticker.right },
    { name: 'up', label: sticker.up },
    { name: 'down', label: sticker.down },
    { name: 'larger', label: sticker.larger },
    { name: 'smaller', label: sticker.smaller },
    { name: 'turnLeft', label: sticker.turnLeft },
    { name: 'turnRight', label: sticker.turnRight },
  ];
  if (onRemove) actions.push({ name: 'remove', label: common.delete });
  function adjust(action: string) {
    if (disabled) return;
    const next = { x: layer.x, y: layer.y, rotation: layer.rotation, scale: layer.scale ?? 1 };
    const step = rtl ? -0.05 : 0.05;
    switch (action) {
      case 'up':
        next.y = Math.max(0, next.y - 0.05);
        break;
      case 'down':
        next.y = Math.min(1, next.y + 0.05);
        break;
      case 'left':
        next.x = Math.max(0, Math.min(1, next.x - step));
        break;
      case 'right':
        next.x = Math.max(0, Math.min(1, next.x + step));
        break;
      case 'larger':
        next.scale = storyScale(next.scale + 0.1);
        break;
      case 'smaller':
        next.scale = storyScale(next.scale - 0.1);
        break;
      case 'turnLeft':
        next.rotation = storyTurn(next.rotation - 15);
        break;
      case 'turnRight':
        next.rotation = storyTurn(next.rotation + 15);
        break;
      case 'remove':
        onRemove?.();
        return;
      default:
        return;
    }
    onChange(next);
  }
  const keyDown = (e: KeyDownEvent) => {
    const { key, altKey, ctrlKey, metaKey, repeat, isComposing } = e.nativeEvent;
    if (disabled || altKey || ctrlKey || metaKey || isComposing || e.defaultPrevented) return;
    const action = arrowKeys[key];
    if (!action || (action === 'remove' && (!onRemove || repeat))) return;
    e.preventDefault();
    e.stopPropagation();
    adjust(action);
  };
  return IS_WEB
    ? { onKeyDown: keyDown }
    : {
        accessibilityActions: actions,
        onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) =>
          adjust(event.nativeEvent.actionName),
      };
}

/** One layer, including its visual override (e.g. a GIF). The host owns layer
 * ordering, the toolbar, guides and undo. A cancelled drag never modifies a draft. */
export function StoryStickerEditor(props: StoryStickerEditorProps) {
  const {
    frame: { width, height },
    layer: { x, y, scale = 1, rotation },
    children,
    disabled,
    onRemove,
    onChange,
    onGestureChange,
    accessibilityLabel,
    testID,
    onPress,
  } = props;
  const enabled = !disabled && width > 0 && height > 0;
  const removable = !!onRemove;
  const rtl = useIsRtl();
  const direction = useDirectionProps();
  const sign = rtl ? -1 : 1;
  const fit = width / STORY_CANVAS_WIDTH;
  const haptics = useHapticFeedback();
  const impact = useHaptics();
  const moves = useEditorActions(props, rtl);
  const size = useSharedValue({ width: 0, height: 0 });
  const start = useMemo(
    () => ({ x, y, scale: storyScale(scale), rotation }),
    [x, y, scale, rotation],
  );
  const shown = useSharedValue(start);
  const active = useSharedValue(0);
  const guides = useSharedValue(resting);
  const canceled = useSharedValue(false);
  const panStart = useSharedValue(start);
  const pinchStart = useSharedValue(scale);
  const turnStart = useSharedValue(rotation);
  const finger = useSharedValue({ x: 0, y: 0 });
  const origin = useSharedValue({ x: 0, y: 0 });
  // RN Web sends a compatibility click when a dragged sticker follows the
  // pointer all the way to release. It must not reopen the editor on drop.
  const moved = useRef(false);
  const held = useRef(resting);
  const live = useRef(false);

  const report = useStableCallback((state: StoryStickerGesture) => {
    if (!live.current) return;
    const previous = held.current;
    held.current = state;
    if (state.active) moved.current = true;
    if (state.overTrash && !previous.overTrash) impact('medium');
    else if (
      (state.guideX && !previous.guideX) ||
      (state.guideY && !previous.guideY) ||
      (state.guideLeft && !previous.guideLeft) ||
      (state.guideRight && !previous.guideRight) ||
      (state.guideTop && !previous.guideTop) ||
      (state.guideBottom && !previous.guideBottom)
    )
      haptics.selection();
    onGestureChange?.(state);
  });
  const commit = useStableCallback((next: StoryStickerPlacement, remove: boolean) => {
    if (!live.current) return;
    if (remove) onRemove?.();
    else onChange(next);
  });

  useLayoutEffect(() => {
    live.current = enabled;
    shown.value = start;
    active.value = 0;
    guides.value = resting;
    return () => {
      if (held.current.active) report(resting);
      live.current = false;
    };
  }, [enabled, active, guides, report, shown, start]);

  const session = useMemo(() => {
    const guide = (next: StoryStickerGesture) => {
      'worklet';
      if (sameGuides(guides.value, next)) return;
      guides.value = next;
      runOnJS(report)(next);
    };
    const begin = (kind: number) => {
      'worklet';
      if (!active.value) {
        canceled.value = false;
        guide({ ...resting, active: true });
      }
      active.value |= kind;
    };
    const finish = (kind: number, aborted: boolean) => {
      'worklet';
      if (!(active.value & kind)) return;
      if (aborted) canceled.value = true;
      active.value &= ~kind;
      // A two-finger gesture can end its three recognizers on different
      // frames. Wait for the last owner before committing or rolling back.
      if (active.value) return;
      const remove = guides.value.overTrash;
      guide(resting);
      if (canceled.value) shown.value = start;
      else runOnJS(commit)(shown.value, remove);
    };
    return { begin, finish, guide };
  }, [active, canceled, commit, guides, report, shown, start]);

  const pan = usePanGesture({
    enabled,
    minDistance: 5,
    averageTouches: true,
    onBegin: (event) => {
      'worklet';
      const placement = shown.value;
      origin.value = { x: event.absoluteX, y: event.absoluteY };
      finger.value = stickerPoint(
        placement,
        width,
        height,
        size.value.width,
        size.value.height,
        event.x,
        event.y,
        rtl,
        fit * placement.scale,
      );
    },
    onActivate: () => {
      'worklet';
      panStart.value = shown.value;
      session.begin(PAN);
    },
    onUpdate: ({ absoluteX, absoluteY, numberOfPointers, translationX, translationY }) => {
      'worklet';
      if (!(active.value & PAN)) return;
      // On web translation starts after the activation slop. The page
      // coordinates cover the full movement from first contact.
      const single = numberOfPointers === 1;
      const dx = single ? absoluteX - origin.value.x : translationX;
      const dy = single ? absoluteY - origin.value.y : translationY;
      const next = dragSticker(
        panStart.value,
        dx,
        dy,
        width,
        height,
        size.value.width,
        size.value.height,
        rtl,
        shown.value.scale * fit,
        finger.value.x + dx,
        finger.value.y + dy,
        removable,
      );
      shown.value = { ...shown.value, x: next.x, y: next.y };
      session.guide(next.gesture);
    },
    onDeactivate: (event) => {
      'worklet';
      session.finish(PAN, event.canceled);
    },
  });
  const pinch = usePinchGesture({
    enabled,
    onActivate: () => {
      'worklet';
      pinchStart.value = shown.value.scale;
      session.begin(PINCH);
    },
    onUpdate: (event) => {
      'worklet';
      if (!(active.value & PINCH) || event.scale <= 0) return;
      shown.value = { ...shown.value, scale: storyScale(pinchStart.value * event.scale) };
    },
    onDeactivate: (event) => {
      'worklet';
      session.finish(PINCH, event.canceled);
    },
  });
  const tick = haptics.selection;
  const turn = useRotationGesture({
    enabled,
    onActivate: () => {
      'worklet';
      turnStart.value = shown.value.rotation;
      session.begin(TURN);
    },
    onUpdate: (event) => {
      'worklet';
      if (!(active.value & TURN)) return;
      const angle = storyTurn(turnStart.value + (event.rotation * 180) / Math.PI);
      if (angle % 90 === 0 && shown.value.rotation !== angle) runOnJS(tick)();
      shown.value = { ...shown.value, rotation: angle };
    },
    onDeactivate: (event) => {
      'worklet';
      session.finish(TURN, event.canceled);
    },
  });
  const gesture = useSimultaneousGestures(pan, pinch, turn);
  const transform = useAnimatedStyle(
    () => {
      const p = shown.value;
      const w = size.value.width,
        h = size.value.height;
      return {
        zIndex: active.value ? 1 : 0,
        transformOrigin: [(rtl ? 1 - p.x : p.x) * w, p.y * h, 0],
        transform: [
          { translateX: sign * p.x * (width - w) },
          { translateY: p.y * (height - h) },
          { rotate: `${p.rotation}deg` },
          { scale: p.scale * fit },
        ],
      };
    },
    IS_WEB ? [active, fit, height, rtl, shown, sign, size, width] : undefined,
  );
  return (
    <GestureDetector gesture={gesture} touchAction="none" userSelect="none">
      <Animated.View
        {...direction}
        collapsable={false}
        onLayout={({ nativeEvent: { layout } }) => {
          size.value = { width: layout.width, height: layout.height };
        }}
        style={[styles.layer, transform]}
      >
        <Pressable
          accessible
          {...moves}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          disabled={!enabled}
          testID={testID}
          onPressIn={() => {
            if (!held.current.active) moved.current = false;
          }}
          onPress={() => {
            if (!moved.current && enabled) onPress();
            moved.current = false;
          }}
        >
          <View pointerEvents="none" aria-hidden>
            {children}
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    insetInlineStart: 0,
    top: 0,
    maxWidth: STORY_CANVAS_WIDTH * 0.84,
    alignItems: 'center',
  },
});
