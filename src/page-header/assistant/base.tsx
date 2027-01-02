import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type PropsWithChildren,
  Fragment,
} from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import type { Button as ButtonComponent } from '../../button';
import { BUTTON_GEOMETRY, floatingControlSize } from '../../button/shared';
import { useIsRtl } from '../../hooks/use-is-rtl';
import { usePrefersReducedMotion } from '../../hooks/use-prefers-reduced-motion';
import { OxyMicFill } from '../../icons/oxy/OxyMicFill';
import { OxySparkle } from '../../icons/oxy/OxySparkle';
import { RiPhoneFill } from '../../icons/remix/RiPhoneFill';
import { RiMicOffFill } from '../../icons/remix/RiMicOffFill';
import { useScreenVisible } from '../../screen/use-screen-visible';
import { IS_WEB } from '../../styles/platform';
import { useTouchInput } from '../../styles/pointer';
import { pointerEventsStyle } from '../../styles/pointer-events';
import { useReducedTransparency } from '../../theme/reduced-transparency';
import { useTheme } from '../../theme/use-theme';
import { Text } from '../../typography/Typography';
import { HeaderActionsHostContext } from '../context';
import { LiveCaption } from './LiveCaption';
import {
  FADE,
  LABEL_REST,
  READING_LIMIT,
  RESIZE,
  readingRoute,
  type SpectrumProps,
} from './motion';
import type { AssistantButtonProps, CaptionProps } from './types';

const Voice = lazy(() => import('./Voice'));
const AnimatedView = Animated.createAnimatedComponent(View);
const spareRoom = () => READING_LIMIT;
const noSubscription = () => () => {};
const empty: readonly string[] = [];

interface Parts {
  Button: typeof ButtonComponent;
  Spectrum: ComponentType<SpectrumProps>;
  Caption: ComponentType<CaptionProps>;
  Edge?: ComponentType<PropsWithChildren>;
}

/** The action host owns the available width. Keep the outer slot fixed while
 * the visible button grows towards the title, never moving other controls. */
export function AssistantButtonBase({
  Button,
  Edge,
  Spectrum,
  Caption,
  label,
  shortLabel,
  suggestions = empty,
  onPress,
  ref,
  compact: iconOnly = false,
  paused,
  activity,
  trailing,
  testID,
}: AssistantButtonProps & Parts) {
  const host = useContext(HeaderActionsHostContext);
  const budget = useSyncExternalStore(
    host?.subscribe ?? noSubscription,
    host?.getWidth ?? spareRoom,
    spareRoom,
  );
  const Light = host && !trailing && Edge ? Edge : Fragment;
  const { colors, mode } = useTheme();
  const visible = useScreenVisible();
  const reduced = usePrefersReducedMotion();
  const opaque = useReducedTransparency();
  const rtl = useIsRtl();
  const size = floatingControlSize(useTouchInput());
  const { height, type, lineHeight } = BUTTON_GEOMETRY[size];
  const maxScale = Math.max(1, (height - 8) / lineHeight);
  const [adjacent, setAdjacent] = useState(height);
  const gap = trailing ? Math.min(8, Math.max(0, budget - 2 * height)) : 0;
  const room = iconOnly
    ? height
    : Math.max(height, Math.min(READING_LIMIT, budget - (trailing ? adjacent + gap : 0)));
  const [measures, setMeasures] = useState<Record<string, number>>({});
  const measure = (word: string, value: number) => {
    if (value > 0)
      setMeasures((prev) => (prev[word] === value ? prev : { ...prev, [word]: value }));
  };
  const inset = Math.max(6, Math.round(height * 0.22));
  const minimum = 2 * Math.max(4, Math.round(height * 0.14));
  const name = (measures[label] ?? 0) + minimum <= room ? label : (shortLabel ?? label);
  const active = visible ? activity : undefined;
  const mic = active?.microphone;
  const Icon =
    mic === 'muted'
      ? RiMicOffFill
      : mic === 'pending'
        ? RiPhoneFill
        : mic
          ? OxyMicFill
          : OxySparkle;
  const leading = mic ? height / 2 + 8 : 0;
  const compact =
    iconOnly ||
    (mic ? room < height + leading : !measures[name] || measures[name] + minimum > room);
  const motion = visible && !reduced;
  const count = motion && !active && !paused && !compact ? suggestions.length : 0;
  const [step, setStep] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [wake, setWake] = useState(0);
  const suggestion = step < 2 * count && step % 2 === 1 ? (step - 1) / 2 : undefined;
  const text = suggestion === undefined ? name : (suggestions[suggestion] ?? name);
  const natural = measures[text] ?? 0;
  const width = compact
    ? height
    : active
      ? room
      : Math.min(room, Math.max(height, natural + 2 * inset));
  const route = readingRoute(text, natural, width, height, rtl);
  const delay = leaving ? FADE : suggestion === undefined ? LABEL_REST : route.hold;
  useEffect(() => {
    if (!count) {
      setPressed(false);
      setStep(0);
      setLeaving(false);
      return;
    }
    if (pressed || step >= 2 * count || !natural) return;
    const timer = setTimeout(() => {
      if (leaving) setStep(step + 1);
      setLeaving(!leaving);
    }, delay);
    return () => clearTimeout(timer);
  }, [count, step, natural, leaving, delay, pressed]);
  const awaken = () => {
    if (!motion || paused || active) return;
    setWake((n) => n + 1);
    if (step >= 2 * count) setStep(0);
  };
  const extent = useSharedValue(width);
  const resize = motion && step > 0 && !active;
  useEffect(() => {
    extent.value = resize
      ? withTiming(width, { duration: RESIZE, easing: Easing.bezier(0.45, 0, 0.55, 1) })
      : width;
  }, [resize, width, extent]);
  const animated = useAnimatedStyle(() => ({ width: extent.value }), IS_WEB ? [extent] : undefined);
  const words = iconOnly
    ? []
    : Array.from(new Set([label, ...(shortLabel ? [shortLabel] : []), ...suggestions]));
  const props = { variant: type, maxScale, height, rtl, color: colors.text };
  return (
    <View
      style={[{ flexDirection: 'row', alignItems: 'center', gap }, pointerEventsStyle('box-none')]}
    >
      {!iconOnly && (
        <View
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            { position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 },
            pointerEventsStyle('none'),
          ]}
        >
          <View style={{ position: 'absolute', width: 4096, alignItems: 'flex-start' }}>
            {words.map((word, index) => (
              <Text
                key={word}
                testID={testID ? `${testID}-measure-${index}` : undefined}
                numberOfLines={1}
                variant={type}
                maxFontSizeMultiplier={maxScale}
                onLayout={(e) => measure(word, e.nativeEvent.layout.width)}
              >
                {word}
              </Text>
            ))}
          </View>
        </View>
      )}
      <View
        style={[{ width: room, height, alignItems: 'flex-end' }, pointerEventsStyle('box-none')]}
      >
        <AnimatedView style={[{ height, maxWidth: room }, animated]}>
          <Button
            ref={ref}
            size={size}
            style={{ width: '100%' }}
            paddingHorizontal={0}
            material="lens"
            appearance="outline"
            tone="neutral"
            testID={testID}
            accessibilityLabel={active?.label ?? label}
            accessibilityHint={suggestion === undefined ? undefined : text}
            onPress={() => (suggestion === undefined ? onPress() : onPress(suggestion))}
            onPressIn={() => setPressed(true)}
            onPressOut={() => setPressed(false)}
            onHoverIn={awaken}
            onFocus={awaken}
            iconOnly={compact}
            leadingIcon={compact ? Icon : undefined}
          />
          {!opaque && (
            <Light>
              {active ? (
                <Suspense fallback={null}>
                  <Voice
                    width={width}
                    height={height}
                    dark={mode === 'dark'}
                    animate={motion}
                    accent={active.speaker === 'user' ? colors.tertiary : colors.primary}
                  />
                </Suspense>
              ) : (
                <Spectrum
                  width={width}
                  height={height}
                  dark={mode === 'dark'}
                  animate={motion && !paused}
                  key={wake}
                />
              )}
            </Light>
          )}
          {!compact && (
            <View
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={[
                {
                  position: 'absolute',
                  inset: 0,
                  overflow: 'hidden',
                  borderRadius: height / 2,
                  flexDirection: 'row',
                  alignItems: 'center',
                },
                pointerEventsStyle('none'),
              ]}
            >
              {mic && (
                <View style={{ width: leading, alignItems: 'center' }}>
                  <Icon size={20} fill={colors.text} />
                </View>
              )}
              <View style={{ flex: 1, height }}>
                {active ? (
                  <LiveCaption
                    key={active.phraseId}
                    {...props}
                    width={width - leading}
                    text={active.text || name}
                    reduced={!motion}
                  />
                ) : (
                  <Caption
                    key={text}
                    {...props}
                    text={text}
                    natural={natural}
                    route={route}
                    reveal={motion && step > 0}
                    leaving={Boolean(count) && leaving}
                  />
                )}
              </View>
            </View>
          )}
        </AnimatedView>
      </View>
      {trailing && (
        <View
          testID={testID ? `${testID}-trailing` : undefined}
          onLayout={(e) => setAdjacent(e.nativeEvent.layout.width)}
        >
          {trailing(Math.max(height + 4, budget - height - gap), height)}
        </View>
      )}
    </View>
  );
}
