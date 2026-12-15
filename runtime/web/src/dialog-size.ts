import { motion } from './tokens.generated';

/**
 * Watch the unconstrained content, never the card whose height is being animated. This
 * includes replacement screens, wrapping text and illustrations that load later. The
 * dialog stays in normal flow, so its presentation keeps it centred or bottom anchored.
 */
export function observeDialogHeight(panel: HTMLElement, content: HTMLElement): () => void {
  if (typeof ResizeObserver !== 'function' || typeof panel.animate !== 'function') return () => {};
  const reduced = panel.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  let height: number | undefined;
  let flight: Animation | undefined;
  const stop = () => {
    flight?.cancel();
    flight = undefined;
  };
  let disposed = false;
  const size = new ResizeObserver(() => {
    if (disposed || !panel.isConnected) return;
    // The card may already be partway to another step. Read its current border box
    // before cancelling, then let CSS constrain the new intrinsic height to the viewport.
    const from = flight ? panel.offsetHeight : height;
    stop();
    height = panel.offsetHeight;
    if (!from || !height || height === from || reduced?.matches) return;
    if (
      panel.parentElement?.matches(
        '[data-edge], .bl-sheet-fill, .bl-sheet-full, .bl-sheet-detents, .bl-sheet-own-scroll',
      )
    )
      return;
    const next = panel.animate([{ height: `${from}px` }, { height: `${height}px` }], {
      ...motion.expand,
      fill: 'backwards',
    });
    flight = next;
    const landed = () => {
      if (flight === next) flight = undefined;
    };
    next.onfinish = landed;
    next.oncancel = landed;
  });
  size.observe(content, { box: 'border-box' });
  reduced?.addEventListener?.('change', stop);
  return () => {
    disposed = true;
    size.disconnect();
    reduced?.removeEventListener?.('change', stop);
    stop();
  };
}
