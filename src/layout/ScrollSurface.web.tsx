import { useInteractiveWebCss } from '../styles/interactive-web-css';
import { ScrollArea } from './ScrollArea.web';
import { createScrollSurface } from './ScrollSurfaceBase';
import type { ScrollSurfaceProps } from './types';

/**
 * The web viewport: its overscroll stays inside, and keyboard focus draws an
 * inset ring instead of the browser's outline.
 */
const SCROLL_SURFACE_CSS = `[data-bloom-scroll-surface] { overscroll-behavior: contain; outline-style: none; }
[data-bloom-scroll-surface]:focus-visible { box-shadow: inset 0 0 0 2px var(--ring); }`;

const Surface = createScrollSurface(ScrollArea);
const webViewportProps = { dataSet: { bloomScrollSurface: '' } };

export function ScrollSurface(props: ScrollSurfaceProps) {
  useInteractiveWebCss('bloom-scroll-surface', SCROLL_SURFACE_CSS);
  return <Surface {...webViewportProps} {...props} />;
}
