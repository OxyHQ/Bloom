import * as React from 'react';
import { AppState, NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { ScreenActivity } from '../screen/ScreenActivity';

type Lifetime = 'cold' | 'prepared' | 'retained' | 'background';

/**
 * An idle Activity can prepare the first render without starting effects. Fabric removes
 * its native views when hidden, so after the first actual reveal on Android keep the laid-out
 * rows until background or memory pressure. The shell controls opacity, touches and accessibility
 * on the moving rail; restoring its first visible frame does not need a JS visibility commit.
 */
export function NativeRevealContent({
  visible,
  children,
}: React.PropsWithChildren<{ visible: boolean }>) {
  const Activity = React.Activity;
  const pressure = Platform.OS === 'android' ? NativeModules?.BloomMemoryPressureV1 : null;
  const [lifetime, setLifetime] = React.useState<Lifetime>(() =>
    pressure && AppState.currentState && AppState.currentState !== 'active' ? 'background' : 'cold',
  );
  const foreground = lifetime !== 'background';

  React.useLayoutEffect(() => {
    if (pressure && foreground && visible) setLifetime('retained');
  }, [foreground, pressure, visible]);

  React.useEffect(() => {
    let idle: number | undefined;
    let subscribed = true;
    const cancel = () => {
      if (idle !== undefined) cancelIdleCallback(idle);
      idle = undefined;
    };
    const discard = () => {
      cancel();
      // A visible drawer stays usable. Its next close releases it as well.
      setLifetime((current) => (current === 'background' ? current : 'cold'));
    };
    const prepare = () => {
      if (!Activity || typeof requestIdleCallback !== 'function' || idle !== undefined) return;
      idle = requestIdleCallback(() => {
        idle = undefined;
        if (subscribed)
          React.startTransition(() => {
            setLifetime((current) => (current === 'cold' ? 'prepared' : current));
          });
      });
    };
    if (AppState.currentState === 'active') prepare();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setLifetime((current) => (current === 'background' ? 'cold' : current));
        prepare();
      } else {
        cancel();
        setLifetime(pressure ? 'background' : 'cold');
      }
    });
    const memory = pressure
      ? new NativeEventEmitter(pressure).addListener('bloomMemoryPressure', discard)
      : AppState.addEventListener('memoryWarning', discard);
    return () => {
      subscribed = false;
      cancel();
      appState.remove();
      memory.remove();
    };
  }, [Activity, pressure]);

  const mounted = foreground && (visible || lifetime === 'retained');
  if (!mounted && lifetime !== 'prepared') return null;
  const body = pressure ? <ScreenActivity active={visible}>{children}</ScreenActivity> : children;
  if (!Activity) return mounted ? body : null;
  return <Activity mode={mounted ? 'visible' : 'hidden'}>{body}</Activity>;
}
