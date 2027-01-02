import { Easing, type EntryOrExitLayoutType, withTiming } from 'react-native-reanimated';

// All three tracks start together. A received message has much less distance
// to travel than a message lifting out of the local composer.
const CURVE = [0.22, 0.9, 0.27, 1] as const;
const SCALE = 0.82;
const GROW = 305;
const OPACITY = 135;

function arrival(lift: number, duration: number): EntryOrExitLayoutType {
  return () => {
    'worklet';
    const easing = Easing.bezier(...CURVE);
    return {
      initialValues: { opacity: 0, transform: [{ translateY: lift }, { scale: SCALE }] },
      animations: {
        opacity: withTiming(1, { duration: OPACITY, easing }),
        transform: [
          { translateY: withTiming(0, { duration, easing }) },
          { scale: withTiming(1, { duration: GROW, easing }) },
        ],
      },
    };
  };
}

const outgoing = { lift: 64, duration: 310 };
const incoming = { lift: 16, duration: 235 };

export const nativeArrival = {
  incoming: arrival(incoming.lift, incoming.duration),
  outgoing: arrival(outgoing.lift, outgoing.duration),
};

// Custom Reanimated layout worklets have no browser equivalent. CSS individual
// transforms keep the independent timelines composited and leave swipe alone.
const ease = `cubic-bezier(${CURVE.join(',')})`;
export const arrivalCSS = `
@keyframes bloom-message-in { from { translate: 0 ${incoming.lift}px } to { translate: 0 0 } }
@keyframes bloom-message-out { from { translate: 0 ${outgoing.lift}px } to { translate: 0 0 } }
@keyframes bloom-message-grow { from { scale: ${SCALE} } to { scale: 1 } }
@keyframes bloom-message-show { from { opacity: 0 } to { opacity: 1 } }
@media (prefers-reduced-motion: no-preference) {
  [data-bloom-message-arrival] {
    animation: var(--bloom-arrival-lift) ${ease}, bloom-message-grow ${GROW}ms ${ease}, bloom-message-show ${OPACITY}ms ${ease};
  }
  [data-bloom-message-arrival="incoming"] { --bloom-arrival-lift: bloom-message-in ${incoming.duration}ms }
  [data-bloom-message-arrival="outgoing"] { --bloom-arrival-lift: bloom-message-out ${outgoing.duration}ms }
}
`;
