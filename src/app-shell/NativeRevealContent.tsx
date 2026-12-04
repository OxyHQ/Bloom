import type * as React from 'react';

/**
 * Web reveals its drawer with CSS (`webReveal`) and never renders this; the idle preparation of a
 * closed native drawer lives in `NativeRevealContent.native.tsx`.
 */
export function NativeRevealContent({
  visible,
  children,
}: React.PropsWithChildren<{ visible: boolean }>) {
  return visible ? children : null;
}
