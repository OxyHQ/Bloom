import { startTransition, useEffect, useState, type ReactNode } from 'react';
import { ScreenActivity } from '../screen/ScreenActivity';
import { useScreenVisible } from '../screen/use-screen-visible';
import { Sidebar } from '../sidebar';
import { SidebarMorphDuration } from '../sidebar/parts';
import type { SidebarProps } from '../sidebar/types';
import { IS_WEB } from '../styles/platform';
import { PANEL_LAYOUT_MS } from './panel-motion';
import type { AppShellSidebarProps } from './types';
import { normalizeSidebarWidth } from './use-sidebar-metrics';

/** A full Sidebar replacement, without adding another Sidebar or scroll owner. */
export function SidebarSlot({
  alignTopToPanels: _alignTopToPanels,
  render,
  width,
  ...props
}: SidebarProps & Pick<AppShellSidebarProps, 'render' | 'width' | 'alignTopToPanels'>) {
  const expandedWidth = normalizeSidebarWidth(width);
  const resolved: SidebarProps =
    expandedWidth !== undefined && props.variant !== 'rail'
      ? {
          ...props,
          // Keep Sidebar's expanded content and collapse clock on the region width.
          fluid: true,
          style:
            props.mobile || !props.collapsed
              ? [props.style, { width: expandedWidth }]
              : props.style,
        }
      : props;
  const content = render ? render(resolved) : <Sidebar {...resolved} />;
  if (!IS_WEB || props.mobile || props.variant === 'rail') return content;
  return (
    <SidebarMorphDuration.Provider value={PANEL_LAYOUT_MS}>{content}</SidebarMorphDuration.Provider>
  );
}

/** The UI thread can reveal a rail before React has committed its destinations.
 * Warm the same slot at low priority, without rerendering the page to do it.
 * The host still owns input, focus and the closing animation. */
export function PreparedReveal({
  open,
  held,
  children,
}: {
  open: boolean;
  held: boolean;
  children: ReactNode;
}) {
  const visible = useScreenVisible();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!visible) {
      setReady(false);
      return;
    }
    if (typeof requestIdleCallback !== 'function') return;
    const idle = requestIdleCallback(() => startTransition(() => setReady(true)));
    return () => cancelIdleCallback(idle);
  }, [visible]);

  if (!open && !held && !(visible && ready)) return null;
  return <ScreenActivity active={open}>{children}</ScreenActivity>;
}
