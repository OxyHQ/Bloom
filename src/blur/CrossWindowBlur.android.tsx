import { useLayoutEffect, useState } from 'react';
import {
  findNodeHandle,
  requireNativeComponent,
  StyleSheet,
  UIManager,
  type ViewProps,
} from 'react-native';
import type { CrossWindowBlurProps } from './CrossWindowBlur';

const name = 'BloomCrossWindowBlurV1';
type Props = ViewProps & { sourceTag: number };
let cachedBoundary: ReturnType<typeof requireNativeComponent<Props>> | null | undefined;
function getBoundary() {
  if (cachedBoundary === undefined) {
    cachedBoundary = UIManager.hasViewManagerConfig?.(name)
      ? requireNativeComponent<Props>(name)
      : null;
  }
  return cachedBoundary;
}

export function CrossWindowBlur({ source, children }: CrossWindowBlurProps) {
  const Boundary = source ? getBoundary() : null;
  const [sourceTag, setSourceTag] = useState(0);
  useLayoutEffect(() => {
    if (Boundary) setSourceTag(findNodeHandle(source?.current ?? null) ?? 0);
  }, [Boundary, source]);
  if (!Boundary || !source) return children;
  return (
    <Boundary
      sourceTag={sourceTag}
      importantForAccessibility="no-hide-descendants"
      style={styles.fill}
    >
      {children}
    </Boundary>
  );
}

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill, pointerEvents: 'none' },
});
