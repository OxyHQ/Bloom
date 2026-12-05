import React, {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { Platform } from 'react-native';
import { useDerivedValue, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { ScreenHostContext, ScreenViewportContext } from '../screen/context';
import { useScreenContext } from '../screen/context';
import { useScrollOffset } from './scroll-offset';
import { TopEdgeProvider, useTopEdgeInset } from './top-edge';

interface ToolbarDockState {
  scrollY: SharedValue<number>;
  topToolbarHeight: SharedValue<number>;
  overlay: SharedValue<boolean>;
  overlaps: boolean;
  setOverlaps: React.Dispatch<React.SetStateAction<boolean>>;
  sectionOffset: SharedValue<number>;
  progress: SharedValue<number>;
  targets: React.MutableRefObject<Map<object, number>>;
}
const ToolbarDockContext = createContext<ToolbarDockState | null>(null);
export function useToolbarDockContext() {
  return useContext(ToolbarDockContext);
}

/** Native lists already below an inline top toolbar need no additional clearance. */
export function useToolbarDockInset(): number {
  const dock = useToolbarDockContext();
  const height = useTopEdgeInset();
  return Platform.OS === 'web' || dock?.overlaps ? height : 0;
}

/** Pairs one top toolbar and its docking section without rendering on scroll frames. */
export function ToolbarDockProvider({
  children,
  scrollY: supplied,
}: PropsWithChildren<{ scrollY?: SharedValue<number> }>) {
  const screen = useScreenContext();
  const contextual = useScrollOffset();
  const viewport = useContext(ScreenViewportContext);
  const host = useContext(ScreenHostContext);
  const rest = useSharedValue(0);
  const scrollY =
    supplied ??
    viewport?.metrics.scrollY ??
    host.metrics?.scrollY ??
    screen?.scrollY ??
    contextual ??
    rest;
  const topToolbarHeight = useSharedValue(0);
  const overlay = useSharedValue(false);
  const [overlaps, setOverlaps] = useState(false);
  const sectionOffset = useSharedValue(Number.POSITIVE_INFINITY);
  const targets = useRef(new Map<object, number>());
  const progress = useDerivedValue(
    () =>
      Math.min(
        1,
        Math.max(
          0,
          (scrollY.value -
            sectionOffset.value +
            (Platform.OS === 'web' || overlay.value ? topToolbarHeight.value : 0) +
            12) /
            12,
        ),
      ),
    [scrollY, sectionOffset, topToolbarHeight, overlay],
  );
  const value = useMemo(
    () => ({
      scrollY,
      topToolbarHeight,
      sectionOffset,
      progress,
      targets,
      overlay,
      overlaps,
      setOverlaps,
    }),
    [scrollY, topToolbarHeight, sectionOffset, progress, overlay, overlaps],
  );
  return (
    <TopEdgeProvider>
      <ToolbarDockContext.Provider value={value}>{children}</ToolbarDockContext.Provider>
    </TopEdgeProvider>
  );
}
