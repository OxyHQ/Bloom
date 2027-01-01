import { IS_WEB } from '../styles/platform';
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
import { createEdgeStore, type EdgeStore } from './edge-store';
import { TopEdgeProvider, useTopEdgeInset } from './top-edge';

interface HeaderDockState {
  scrollY: SharedValue<number>;
  headerHeight: SharedValue<number>;
  overlay: SharedValue<boolean>;
  overlaps: boolean;
  setOverlaps: React.Dispatch<React.SetStateAction<boolean>>;
  sectionOffset: SharedValue<number>;
  progress: SharedValue<number>;
  sectionSize: EdgeStore;
  targets: React.MutableRefObject<Map<object, number>>;
}
export const HeaderDockContext = createContext<HeaderDockState | null>(null);
export function useHeaderDockContext() {
  return useContext(HeaderDockContext);
}

/** Native lists already below an inline header need no additional clearance. */
export function useHeaderDockInset(): number {
  const dock = useHeaderDockContext();
  const height = useTopEdgeInset();
  return Platform.OS === 'web' || dock?.overlaps ? height : 0;
}

/** Pairs one header and its docking section without rendering on scroll frames. */
export function HeaderDockProvider({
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
  const headerHeight = useSharedValue(0);
  const overlay = useSharedValue(false);
  const [overlaps, setOverlaps] = useState(false);
  const sectionOffset = useSharedValue(Number.POSITIVE_INFINITY);
  const [sectionSize] = useState(createEdgeStore);
  const targets = useRef(new Map<object, number>());
  const progress = useDerivedValue(
    () =>
      Math.min(
        1,
        Math.max(
          0,
          (scrollY.value -
            sectionOffset.value +
            (Platform.OS === 'web' || overlay.value ? headerHeight.value : 0) +
            12) /
            12,
        ),
      ),
    IS_WEB ? [scrollY, sectionOffset, headerHeight, overlay] : undefined,
  );
  const value = useMemo(
    () => ({
      scrollY,
      headerHeight,
      sectionOffset,
      progress,
      sectionSize,
      targets,
      overlay,
      overlaps,
      setOverlaps,
    }),
    [scrollY, headerHeight, sectionOffset, progress, overlay, overlaps, sectionSize],
  );
  return (
    <TopEdgeProvider>
      <HeaderDockContext.Provider value={value}>{children}</HeaderDockContext.Provider>
    </TopEdgeProvider>
  );
}
