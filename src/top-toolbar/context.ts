import { createContext, createRef, type ComponentRef, type RefObject } from 'react';
import type { StyleProp, View, ViewStyle } from 'react-native';
import type { AnimatedStyle } from 'react-native-reanimated';

type MeasuredTopToolbarView = RefObject<ComponentRef<typeof View> | null>;
interface ToolbarActionsHost {
  geometry: {
    bar: MeasuredTopToolbarView;
    centered: boolean;
    preferredTitleWidth: number;
    start: MeasuredTopToolbarView;
    title: MeasuredTopToolbarView;
    actions: MeasuredTopToolbarView;
    leading: number;
    rtl: boolean;
    gap: number;
    titlePadding: number;
    trailingInset: number;
  };
  subscribeLayout(listener: (rowOnly: boolean) => void): () => void;
  invalidateLayout(rowOnly?: boolean): void;
  subscribe(listener: () => void): () => void;
  getWidth(): number;
  setWidth(width: number): void;
}
/** Stable per-top toolbar geometry channel. No React state is published per pixel. */
export function createToolbarActionsHost(): ToolbarActionsHost {
  let width = 0;
  const listeners = new Set<() => void>();
  const layoutListeners = new Set<(rowOnly: boolean) => void>();
  return {
    geometry: {
      bar: createRef<ComponentRef<typeof View>>(),
      centered: false,
      preferredTitleWidth: 0,
      start: createRef<ComponentRef<typeof View>>(),
      title: createRef<ComponentRef<typeof View>>(),
      actions: createRef<ComponentRef<typeof View>>(),
      leading: 0,
      rtl: false,
      gap: 0,
      titlePadding: 0,
      trailingInset: 0,
    },
    subscribeLayout(listener: (rowOnly: boolean) => void) {
      layoutListeners.add(listener);
      return () => {
        layoutListeners.delete(listener);
      };
    },
    invalidateLayout(rowOnly = false) {
      layoutListeners.forEach((listener) => listener(rowOnly));
    },
    getWidth: () => width,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setWidth(next: number) {
      next = Math.max(0, next);
      if (next === width) return;
      width = next;
      listeners.forEach((listener) => listener());
    },
  };
}
export const ToolbarActionsHostContext = createContext<ToolbarActionsHost | null>(null);

/** A containing navigation panel owns the padding, paint and geometry of its top toolbar. */
export const EmbeddedTopToolbarLayout = createContext<{
  root?: StyleProp<AnimatedStyle<ViewStyle>>;
  row?: StyleProp<AnimatedStyle<ViewStyle>>;
  start?: StyleProp<AnimatedStyle<ViewStyle>>;
  actions?: StyleProp<ViewStyle>;
} | null>(null);

/** Padding owned by the top toolbar slot itself, above TopToolbar's own layout box. */
export const TopToolbarBackdropInsetContext = createContext(0);
