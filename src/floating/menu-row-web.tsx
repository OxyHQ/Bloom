import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import type { GestureResponderEvent } from 'react-native';
import type { AriaPressableProps } from '../styles/aria-hosts';
import { useInteractiveWebCss } from '../styles/interactive-web-css';
import { resolveNativeWebStyle } from '../styles/resolve-native-web-style';

const ROW = '[data-bloom-menu-action]';
const ACTIVE =
  '--bloom-menu-fill:var(--bloom-menu-active-fill);--bloom-menu-ink:var(--bloom-menu-active-ink)';
const CSS = `
${ROW} {
  appearance:none;display:flex;box-sizing:border-box;flex-shrink:0;align-self:stretch;
  min-height:0;margin:0;padding:0;border:0;font:inherit;text-align:start;text-decoration:none;
  color:inherit;touch-action:manipulation;-webkit-tap-highlight-color:transparent;
  --bloom-menu-fill:initial;--bloom-menu-ink:initial
}
${ROW}[data-active],${ROW}:not(:disabled):is(:focus-visible,:active){${ACTIVE}}
@media (hover:hover){${ROW}:not(:disabled):hover{${ACTIVE}}}
@media (prefers-reduced-motion:reduce){${ROW}{transition-duration:0s!important}}
`;

/** A normal web menu action gets its press semantics from the browser. The row and its glyphs
 * can change colour on a pointer crossing without scheduling work on React's event loop. */
export function MenuRowWeb({
  role,
  href,
  nativeID,
  testID,
  disabled,
  accessibilityLabel,
  style,
  children,
  onPress,
  selected,
  activeFill,
  activeInk,
  ...state
}: Omit<AriaPressableProps, 'children'> & {
  children?: ReactNode;
  'aria-current'?: 'page';
  href?: string;
  selected?: boolean;
  activeFill?: string;
  activeInk?: string;
}) {
  useInteractiveWebCss('bloom-menu-action', CSS);
  const props = {
    id: nativeID,
    role,
    'data-testid': testID,
    'data-bloom-menu-action': '',
    'data-active': selected && !disabled ? '' : undefined,
    'aria-label': accessibilityLabel,
    'aria-disabled': disabled,
    'aria-checked': state['aria-checked'],
    'aria-current': state['aria-current'],
    'aria-expanded': state['aria-expanded'],
    'aria-haspopup': state['aria-haspopup'],
    style: {
      '--bloom-menu-active-fill': activeFill,
      '--bloom-menu-active-ink': activeInk,
      ...resolveNativeWebStyle(style),
    } as CSSProperties,
    onClick:
      disabled || !onPress
        ? undefined
        : (event: MouseEvent<HTMLElement>) => onPress(event as unknown as GestureResponderEvent),
  };
  return href && !disabled ? (
    <a {...props} href={href}>
      {children}
    </a>
  ) : (
    <button {...props} type="button" disabled={disabled ?? false}>
      {children}
    </button>
  );
}
