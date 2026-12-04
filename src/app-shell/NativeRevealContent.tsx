import * as React from 'react';
import { AppState } from 'react-native';

/**
 * Prepare a closed drawer only during an idle period. A hidden Activity retains the rendered
 * tree but disconnects its effects and subscriptions. Give those views back when the app leaves
 * the foreground or the system asks for memory. React 19.0 hosts keep the on-demand lifecycle.
 */
export function NativeRevealContent({
  visible,
  children,
}: React.PropsWithChildren<{ visible: boolean }>) {
  const Activity = React.Activity;
  const [prepared, setPrepared] = React.useState(false);
  React.useEffect(() => {
    if (!Activity || typeof requestIdleCallback !== 'function') return;
    let idle: number | undefined;
    let active = true;
    const discard = () => {
      if (idle !== undefined) cancelIdleCallback(idle);
      idle = undefined;
      setPrepared(false);
    };
    const prepare = () => {
      if (idle !== undefined) return;
      idle = requestIdleCallback(() => {
        idle = undefined;
        if (active) React.startTransition(() => setPrepared(true));
      });
    };
    if (AppState.currentState === 'active') prepare();
    const foreground = AppState.addEventListener('change', (state) => {
      if (state === 'active') prepare();
      else discard();
    });
    const memory = AppState.addEventListener('memoryWarning', discard);
    return () => {
      active = false;
      if (idle !== undefined) cancelIdleCallback(idle);
      foreground.remove();
      memory.remove();
    };
  }, [Activity]);
  if (!Activity) return visible ? children : null;
  if (!visible && !prepared) return null;
  return <Activity mode={visible ? 'visible' : 'hidden'}>{children}</Activity>;
}
