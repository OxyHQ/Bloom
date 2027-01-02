import type React from 'react';
import { memo, useContext, useState } from 'react';
import { Pressable, Text, type PressableStateCallbackType, type ViewStyle } from 'react-native';

import { SpinnerIcon } from '../loading/SpinnerIcon';
import { DISABLED_OPACITY } from '../styles/tokens';
import { IS_WEB } from '../styles/platform';
import { PRESS_HOST_STYLE } from '../styles/press-host';
import { ENGAGEMENT_HIT_SLOP } from './constants';
import { EngagementBarContext, type EngagementPress } from './context';
import { EngagementCountRoll } from './EngagementCountRoll';
import { EngagementPop } from './EngagementPop';
import { QuickSendTrigger } from './QuickSendTrigger';
import type { EngagementActionProps } from './types';
import type { QuickSendProps } from './use-quick-send';

/** The hook the bar's web sheet hangs hover and focus off. Native has no `dataSet`. */
const WEB_DATA = IS_WEB
  ? ({ dataSet: { bloomEngagementAction: '' } } as Record<string, unknown>)
  : null;

const DIMMED: ViewStyle = { opacity: DISABLED_OPACITY };

/**
 * One action in an `EngagementBar`: a glyph, an optional count, and a press.
 *
 * Built for a feed, where one is mounted per action per row. At rest it is ONE
 * pressable host with the glyph and, when there is a count, one text — no style
 * wrapper, no animated node, no mapper. It reads the bar's context and holds one
 * state slot.
 *
 * - Press feedback is the platform's own pressed state (`style` as a function),
 *   so a held action paints its tone's tint without a shared value.
 * - The pop and the count roll mount ONLY between an accepted press and the
 *   end of their animation, and only on the action that was pressed. A change
 *   that did not come from a press (a refetch, a recycled row) never animates.
 */
function EngagementActionComponent({
  ref,
  icon: Icon,
  activeIcon,
  accessibilityLabel,
  accessibilityHint,
  'aria-haspopup': popup,
  'aria-expanded': expanded,
  count,
  active,
  tone = 'primary',
  onPress,
  quickSend,
  onLongPress,
  onPressIn,
  onPressOut,
  onHoverIn,
  onHoverOut,
  onFocus,
  onBlur,
  accessibilityActions,
  onAccessibilityAction,
  popOnActivate = false,
  rollCount = false,
  busy = false,
  disabled = false,
  hitSlop = ENGAGEMENT_HIT_SLOP,
  style,
  testID,
}: EngagementActionProps) {
  const bar = useContext(EngagementBarContext);
  if (!bar) throw new Error('EngagementAction must be rendered inside an EngagementBar.');
  const [press, setPress] = useState<EngagementPress | null>(null);

  const on = active === true;
  const tonePaint = bar.paint.tones[tone];
  const color = on ? tonePaint.color : bar.paint.restColor;
  const shown = count != null && (count !== 0 || bar.showZeroCounts) ? count : null;
  const label = shown === null ? null : bar.formatCount(shown);

  const popping = press !== null && popOnActivate && on && !press.active;
  const rolling =
    press !== null && rollCount && label !== null && press.label !== null && press.label !== label;
  const Glyph = on && activeIcon ? activeIcon : Icon;
  const countStyle = on ? tonePaint.activeCount : bar.paint.restCount;

  let glyph: React.ReactNode;
  if (busy) {
    glyph = <SpinnerIcon key="busy" size={bar.paint.spinnerSize} color={bar.paint.restColor} />;
  } else if (popping) {
    glyph = (
      <EngagementPop
        key={`pop-${press.id}`}
        icon={Glyph}
        color={color}
        size={bar.paint.iconSize}
        // The roll outlasts the pop, so whichever is running last clears the press.
        onDone={rolling ? undefined : setPress}
      />
    );
  } else {
    glyph = (
      <Glyph key="glyph" width={bar.paint.iconSize} height={bar.paint.iconSize} fill={color} />
    );
  }

  let countNode: React.ReactNode = null;
  if (rolling && press.label !== null) {
    countNode = (
      <EngagementCountRoll
        key={`roll-${press.id}`}
        from={press.label}
        to={label}
        up={(shown ?? 0) > (press.count ?? 0)}
        style={countStyle}
        onDone={setPress}
      />
    );
  } else if (label !== null) {
    countNode = (
      <Text key="count" style={countStyle} selectable={false}>
        {label}
      </Text>
    );
  }

  const blocked = disabled || busy;
  const rest = disabled ? [tonePaint.rest, DIMMED] : tonePaint.rest;

  const button: QuickSendProps['button'] = {
    ...WEB_DATA,
    ref,
    role: 'button',
    accessibilityLabel,
    accessibilityHint,
    'aria-haspopup': popup,
    'aria-expanded': expanded,
    // BOTH spellings of the toggle state: react-native-web drops
    // `accessibilityState` and React Native has no `aria-pressed`.
    ...(active === undefined ? null : { 'aria-pressed': on }),
    accessibilityState:
      active === undefined && !blocked ? undefined : { selected: on, busy, disabled: blocked },
    'aria-disabled': disabled || undefined,
    'aria-busy': busy || undefined,
    accessibilityActions,
    onAccessibilityAction,
    disabled: blocked,
    onPress: onPress
      ? () => {
          if (onPress() === false) return;
          bar.haptic('light');
          if (popOnActivate || rollCount) {
            setPress({ id: (press?.id ?? 0) + 1, active: on, count: shown, label });
          }
        }
      : undefined,
    onLongPress:
      onLongPress && !quickSend
        ? () => {
            bar.haptic('medium');
            onLongPress();
          }
        : undefined,
    onPressIn,
    onPressOut,
    onHoverIn,
    onHoverOut,
    onFocus,
    onBlur,
    hitSlop,
    style: ({ pressed }: PressableStateCallbackType) => {
      const own = pressed && !blocked ? tonePaint.pressed : rest;
      const drawn = style === undefined ? own : [own, style];
      // On the web it carries the press host class (styles/press-host.ts).
      return PRESS_HOST_STYLE === undefined ? drawn : [drawn, PRESS_HOST_STYLE];
    },
    testID,
    // A lone child, not a one-item list: `Pressable` renders its children beside
    // its own debug view, and a list there costs a Fragment fiber per action.
    children: countNode === null ? glyph : [glyph, countNode],
  };
  return quickSend && !blocked ? (
    <QuickSendTrigger
      key={quickSend.contextKey}
      options={quickSend}
      button={button}
      haptic={bar.haptic}
    />
  ) : (
    <Pressable {...button} />
  );
}

export const EngagementAction = memo(EngagementActionComponent);
EngagementAction.displayName = 'EngagementAction';
