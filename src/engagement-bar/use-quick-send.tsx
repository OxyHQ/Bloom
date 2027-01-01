import {
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ComponentRef,
  type ReactElement,
  type Ref,
  type RefObject,
} from 'react';
import type { PressableProps, View } from 'react-native';
import type { EngagementBarContextValue } from './context';
import { QuickHold, type Point } from './quick-hold';
import type { QuickSendOptions } from './types';

const loadTray = () => import('./QuickSendTray');
type ButtonHost = ComponentRef<typeof View> | null;

export interface QuickSendProps {
  button: Omit<PressableProps, 'onPress'> & {
    ref?: Ref<ComponentRef<typeof View>>;
    onPress?: () => void;
  };
  options: QuickSendOptions;
  haptic: EngagementBarContextValue['haptic'];
}

interface QuickSendBinding {
  source: RefObject<ButtonHost>;
  active: RefObject<QuickHold | null>;
  suppressPress(value: boolean): void;
  trigger: QuickSendProps['button'];
  panel: ReactElement | null;
  open(origin?: Point): QuickHold | undefined;
  disabled: PressableProps['disabled'];
}

/** One press host. No portal, directory subscription or overlay render per feed row. */
export function useQuickSend({ button, options, haptic }: QuickSendProps): QuickSendBinding {
  const { ref, disabled, onPress, accessibilityActions, onAccessibilityAction } = button;
  const source = useRef<ButtonHost>(null);
  useImperativeHandle<ButtonHost, ButtonHost>(ref, () => source.current, []);
  const active = useRef<QuickHold | null>(null);
  const suppress = useRef(false);
  const [panel, setPanel] = useState<ReactElement | null>(null);
  function suppressPress(value: boolean) {
    suppress.current = value;
  }

  useLayoutEffect(
    () => () => {
      active.current?.dismiss();
    },
    [],
  );

  function open(origin?: Point) {
    const node = source.current;
    if (disabled || !node || active.current) return;
    if (origin) suppress.current = true;
    haptic('medium');
    const hold = new QuickHold(options, node, origin, onPress, () => {
      active.current = null;
      setPanel(null);
    });
    active.current = hold;
    void loadTray().then(
      ({ QuickSendTray }) => {
        if (!hold.signal.aborted) setPanel(<QuickSendTray hold={hold} />);
      },
      (error) => {
        if (hold.signal.aborted) return;
        hold.dismiss();
        options.onError?.(error);
      },
    );
    return hold;
  }

  const trigger: QuickSendProps['button'] = {
    ...button,
    ref: source,
    'aria-expanded': !!panel,
    accessibilityActions: [
      ...(accessibilityActions ?? []).filter((item) => item.name !== 'longpress'),
      { name: 'longpress', label: options.label },
    ],
    onAccessibilityAction: (event) => {
      if (event.nativeEvent.actionName === 'longpress') open();
      else onAccessibilityAction?.(event);
    },
    onPress: () => {
      if (!active.current && !suppress.current) onPress?.();
      suppress.current = false;
    },
  };
  return { source, active, suppressPress, trigger, panel, open, disabled };
}
