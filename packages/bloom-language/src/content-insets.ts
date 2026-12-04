/**
 * `@Environment(\.contentInsets)`: the room a full-bleed view keeps clear as it is drawn, the
 * standard library's `EdgeInsets`. That is the device's safe area plus the chrome the screen
 * draws over its content: Bloom `Screen`'s top toolbar above and bottom bar below (`topInset`,
 * `bottomInset`, each already holding the safe area under it). Outside a `Screen` it is the safe
 * area alone, as `@Environment(\.safeAreaInsets)` reads it. The keyboard is not part of it. The
 * same object while the insets hold, so a view that reads it draws again only when they change.
 */
import { useMemo } from 'react';
import * as bloomScreen from '@oxy.so/bloom/screen';

import { type SafeAreaEdgeInsets, useSafeAreaEdgeInsets } from './safe-area-insets';

type ScreenInsets = { readonly top: number; readonly bottom: number } | null;

const noScreen = (): ScreenInsets => null;

/**
 * Bloom's `useScreenInsets` (`@oxy.so/bloom/screen`); an app on a Bloom from before it has none,
 * and reads the safe area alone, never a TypeError. Chosen once, so the hooks a view calls are the
 * same on every render.
 */
const useScreenInsets: () => ScreenInsets =
  (bloomScreen as { useScreenInsets?: () => ScreenInsets }).useScreenInsets ?? noScreen;

export function useContentEdgeInsets(): SafeAreaEdgeInsets {
  const safe = useSafeAreaEdgeInsets();
  const screen = useScreenInsets();
  const top = Math.max(screen?.top ?? 0, safe.top);
  const bottom = Math.max(screen?.bottom ?? 0, safe.bottom);
  const { leading, trailing } = safe;
  return useMemo(() => ({ top, leading, bottom, trailing }), [top, leading, bottom, trailing]);
}
