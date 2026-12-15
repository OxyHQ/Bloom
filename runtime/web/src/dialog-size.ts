import { motion } from './tokens.generated';

/** A screen at the root owns this dialog's footer. A toolbar nested in another
 * screen keeps its own scroll and never takes over the surrounding dialog. */
function dialogScreen(content: HTMLElement): HTMLElement | undefined {
  let child = content.firstElementChild;
  while (child?.classList.contains('bl-group-contents') && !child.nextElementSibling)
    child = child.firstElementChild;
  return child instanceof HTMLElement &&
    !child.nextElementSibling &&
    child.matches('.bl-bottom-toolbar-screen[data-bottom-toolbar-placement="inset"]')
    ? child
    : undefined;
}

/** Animate just one box. Its flex layout moves the content and toolbar with it,
 * including when a long step reaches the viewport ceiling and needs a scroller. */
export function observeDialogHeight(panel: HTMLElement, content: HTMLElement): () => void {
  if (
    panel.parentElement?.matches(
      '[data-edge], .bl-sheet-fill, .bl-sheet-full, .bl-sheet-detents, .bl-sheet-own-scroll',
    )
  )
    return () => {};
  const reduced = panel.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  let height: number | undefined;
  let flight: Animation | undefined;
  let previousHeight = '';
  let disposed = false;
  let observed: HTMLElement[] = [];
  let dock: HTMLElement | undefined;
  let title: string | undefined;
  const stop = () => {
    if (flight) {
      const current = flight;
      flight = undefined;
      current.cancel();
      panel.style.height = previousHeight;
    }
  };

  const measure = () => {
    if (disposed || !panel.isConnected) return;
    const from = flight ? panel.offsetHeight : height;
    stop();
    height = panel.offsetHeight;
    if (!from || !height || height === from || reduced?.matches || !panel.animate) return;

    // A pending animation has no start time yet. Hold its first frame explicitly
    // so the browser cannot paint the final size before starting the transition.
    previousHeight = panel.style.height;
    panel.style.height = `${from}px`;
    const next = panel.animate([{ height: `${from}px` }, { height: `${height}px` }], {
      ...motion.expand,
      fill: 'both',
    });
    flight = next;
    const landed = () => {
      if (flight !== next) return;
      panel.style.height = previousHeight;
      flight = undefined;
    };
    next.onfinish = () => {
      landed();
      next.cancel();
    };
    next.oncancel = landed;
  };

  // A step was already measured in the mutation microtask. Ignore its duplicate
  // resize notification while the first frame is pending, but retarget any
  // subsequent intrinsic changes, including a late image or a rewrapped line.
  const size =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (!flight?.pending) measure();
        })
      : undefined;
  const watch = () => {
    if (disposed || !panel.isConnected) return;
    const screen = dialogScreen(content);
    const viewport = screen?.querySelector<HTMLElement>(':scope > .bl-bottom-toolbar-viewport');
    const footer = screen?.querySelector<HTMLElement>(':scope > .bl-screen-bottom-toolbar');
    if (screen !== dock) {
      dock?.removeAttribute('data-dialog-viewport');
      dock = screen;
      dock?.setAttribute('data-dialog-viewport', '');
    }
    panel.toggleAttribute('data-dialog-toolbar', !!(viewport && footer));
    const scroller = viewport ?? content.parentElement;
    const heading = scroller?.querySelector('h1,h2,h3,[role="heading"]')?.textContent ?? '';
    if (scroller && title !== undefined && title !== heading) scroller.scrollTop = 0;
    title = heading;

    // Watch the intrinsic children. The viewport itself changes on every frame.
    const targets =
      viewport && footer
        ? [
            ...Array.from(viewport.children).filter(
              (node): node is HTMLElement => node instanceof HTMLElement,
            ),
            footer,
          ]
        : [content];
    if (targets.length !== observed.length || targets.some((node, i) => observed[i] !== node)) {
      size?.disconnect();
      observed = targets;
      for (const node of observed) size?.observe(node, { box: 'border-box' });
    }
    measure();
  };

  // A step change must be measured in the mutation microtask, before the next
  // animation frame. Late intrinsic changes (fonts, images, wrapping) still use RO.
  const steps = new MutationObserver(watch);
  steps.observe(content, { childList: true, characterData: true, subtree: true });
  watch();
  reduced?.addEventListener?.('change', stop);
  return () => {
    disposed = true;
    steps.disconnect();
    size?.disconnect();
    reduced?.removeEventListener?.('change', stop);
    stop();
  };
}
