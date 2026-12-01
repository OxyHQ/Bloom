/**
 * What a page tells the shell around it, as SwiftUI's preferences rise: the panel it fills the
 * row with (`.expandedPanel(.main)`, Bloom's `panelLayout.expandedPanel`). An `AppLayout` that
 * draws a page provides the setter; the page's screen reports its value while it is drawn.
 */
import { createContext, useContext, useLayoutEffect } from 'react';

export const ExpandedPanelContext = createContext<((panel: string | undefined) => void) | null>(
  null,
);

/** Reports `panel` to the shell around the screen, if any, while the caller is drawn. */
export function useExpandedPanel(panel: string | undefined): void {
  const report = useContext(ExpandedPanelContext);
  useLayoutEffect(() => {
    if (report === null || panel === undefined) return;
    report(panel);
    return () => report(undefined);
  }, [report, panel]);
}
