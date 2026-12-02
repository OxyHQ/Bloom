/**
 * `.onScreenFocus { }` / `.onScreenBlur { }` in Bloom: the screen's focus effect. The latest body
 * runs each time the screen comes into focus, and the cleanup it returned each time the screen
 * loses focus (expo-router's `useFocusEffect`, Bloom's panel-aware one, so a deck panel's screen
 * is focused while its panel shows it on the web).
 */
import { useCallback, useRef } from 'react';
import { useFocusEffect } from '@oxy.so/bloom/panel-routing/expo-router';

type FocusEffect = () => undefined | (() => void);

export function useScreenFocus(effect: FocusEffect): void {
  // The body a render wrote, read at focus time: a focus never runs a stale closure, and a new
  // render never re-runs it while the screen stays focused.
  const latest = useRef(effect);
  latest.current = effect;
  useFocusEffect(
    useCallback<FocusEffect>(() => {
      const cleanup = latest.current();
      return typeof cleanup === 'function' ? cleanup : undefined;
    }, []),
  );
}
