import type { ComponentRef } from 'react';
import type { LayoutRectangle, View } from 'react-native';

import { IS_WEB } from '../styles/platform';

function rect(x: number, y: number, width: number, height: number) {
  return [x, y, width, height].every(Number.isFinite) && width > 0 && height > 0
    ? { x, y, width, height }
    : null;
}

/** A measurement is only trusted when it is finite and has a size: an unmounted node reports zeros. */
export function measureWindow(
  node: ComponentRef<typeof View> | null | undefined,
): Promise<LayoutRectangle | null> {
  // Web controls also render semantic button/link hosts. They report
  // viewport coordinates directly without React Native's measurement mixin.
  if (IS_WEB && typeof Element !== 'undefined' && node instanceof Element) {
    const { left, top, width, height } = node.getBoundingClientRect();
    return Promise.resolve(rect(left, top, width, height));
  }
  return new Promise((resolve) => {
    if (!node?.measureInWindow) {
      resolve(null);
      return;
    }
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, 120);
    node.measureInWindow((x, y, width, height) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(rect(x, y, width, height));
    });
  });
}

/** Two frames: a control mounts, then lays out, before it is measured. */
export function afterLayout(run: () => void): () => void {
  const raf =
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (callback: () => void) => setTimeout(callback, 16) as unknown as number;
  const cancelRaf =
    typeof cancelAnimationFrame === 'function'
      ? cancelAnimationFrame
      : (id: number) => clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
  let second: number | undefined;
  const first = raf(() => {
    second = raf(run);
  });
  return () => {
    cancelRaf(first);
    if (second !== undefined) cancelRaf(second);
  };
}
