import { createContext, type ReactElement, useContext } from 'react';
import { GestureDetector, type Gesture } from 'react-native-gesture-handler';

export const StoryGestureContext = createContext<ReturnType<typeof Gesture.Pan> | null>(null);

/** Only the two tap regions capture a swipe. Sticker, header and reply
 * controls above them keep their own gestures and text selection. */
export function StorySwipeTarget({ children }: { children: ReactElement }) {
  const pan = useContext(StoryGestureContext);
  if (!pan) return children;
  return (
    <GestureDetector gesture={pan} touchAction="none">
      {children}
    </GestureDetector>
  );
}
