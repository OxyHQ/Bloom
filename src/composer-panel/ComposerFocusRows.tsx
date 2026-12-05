import type { ReactNode } from 'react';
import { useState } from 'react';
import { useFocusRowMotion } from './use-focus-row-motion';
import { View, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { ComposerBackFrame } from './ComposerBackFrame';
import { CONTROL_SIZE } from './shared';
import {
  compactInputHeight,
  inlineInputLineHeight,
  inlineInputInset as INSET,
  inlineInputGap as INLINE_GAP,
} from '../chat-composer/composer-bar.generated';

const VERTICAL_INSET = (compactInputHeight - CONTROL_SIZE) / 2;
const GAP = 6;

type Props = {
  expanded: boolean;
  onKeyboardClosed: () => void;
  editor: ReactNode;
  leading: ReactNode;
  modes: ReactNode;
  trailing: ReactNode;
  testID?: string;
};

/**
 * The editor stays in flow and the toolbar stays docked to its bottom edge.
 * Only intrinsic control sizes go through layout callbacks. CSS transitions on
 * web and Reanimated's native transitions interpolate the insets on the UI side.
 */
export function ComposerFocusRows({
  expanded,
  onKeyboardClosed,
  editor,
  leading,
  modes,
  trailing,
  testID,
}: Props) {
  const reduced = usePrefersReducedMotion();
  const [leadingWidth, setLeadingWidth] = useState(CONTROL_SIZE);
  const [trailingWidth, setTrailingWidth] = useState(CONTROL_SIZE * 2 + 8);
  const [toolbarHeight, setToolbarHeight] = useState(CONTROL_SIZE);
  const duration = reduced ? 0 : 200;
  const insetStart = leading ? leadingWidth + INLINE_GAP : INSET;
  const inlineVertical = Math.max(0, (CONTROL_SIZE - inlineInputLineHeight) / 2);

  const motion = useFocusRowMotion({
    expanded,
    onKeyboardClosed,
    duration,
    start: insetStart,
    end: trailingWidth + INLINE_GAP,
    vertical: inlineVertical,
    expandedInset: INSET,
    toolbar: toolbarHeight + GAP,
  });

  return (
    <ComposerBackFrame editing={expanded} style={styles.frame}>
      <Animated.View
        style={
          motion?.editor ?? {
            marginStart: expanded ? INSET : insetStart,
            marginEnd: expanded ? INSET : trailingWidth + INLINE_GAP,
            paddingTop: expanded ? 5 : inlineVertical,
            paddingBottom: expanded ? toolbarHeight + GAP : inlineVertical,
            transitionProperty: [
              'marginLeft',
              'marginRight',
              'marginStart',
              'marginEnd',
              'paddingTop',
              'paddingBottom',
            ],
            transitionDuration: duration,
            transitionTimingFunction: 'ease-out',
          }
        }
      >
        {editor}
      </Animated.View>
      <View
        pointerEvents="box-none"
        testID={expanded && testID ? `${testID}-toolbar` : undefined}
        style={styles.toolbar}
        onLayout={(event) => setToolbarHeight(event.nativeEvent.layout.height)}
      >
        {leading && (
          <View onLayout={(event) => setLeadingWidth(event.nativeEvent.layout.width)}>
            {leading}
          </View>
        )}
        {modes && (
          <Animated.View
            pointerEvents={expanded ? 'auto' : 'none'}
            importantForAccessibility={expanded ? 'auto' : 'no-hide-descendants'}
            accessibilityElementsHidden={!expanded}
            aria-hidden={!expanded}
            style={[
              {
                flexShrink: 1,
                flexDirection: 'row',
                alignItems: 'center',
                height: expanded ? undefined : CONTROL_SIZE,
              },
              motion?.modes ?? {
                opacity: expanded ? 1 : 0,
                transform: [{ translateY: expanded ? 0 : 4 }],
                transitionProperty: ['opacity', 'transform'],
                transitionDuration: duration,
                transitionTimingFunction: 'ease-out',
              },
            ]}
          >
            {modes}
          </Animated.View>
        )}
        <View
          style={styles.trailing}
          onLayout={(event) => setTrailingWidth(event.nativeEvent.layout.width)}
        >
          {trailing}
        </View>
      </View>
    </ComposerBackFrame>
  );
}

const styles = StyleSheet.create({
  frame: {
    paddingHorizontal: INSET,
    paddingVertical: VERTICAL_INSET,
    minHeight: compactInputHeight,
  },
  toolbar: {
    position: 'absolute',
    start: INSET,
    end: INSET,
    bottom: VERTICAL_INSET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: GAP,
  },
  trailing: { marginStart: 'auto', flexDirection: 'row', alignItems: 'center', gap: 8 },
});
