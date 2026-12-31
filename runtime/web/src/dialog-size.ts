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

/** Animate the panel's actual frame so the live layout moves its fields and
 * toolbars together, even when just one step needs a second column. */
export function observeDialogSize(panel: HTMLElement, content: HTMLElement): () => void {
  if (
    panel.parentElement?.matches(
      '[data-edge], .bl-sheet-fill, .bl-sheet-full, .bl-sheet-detents, .bl-sheet-own-scroll',
    )
  )
    return () => {};
  const reduced = panel.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  const bounds = () => ({ width: panel.offsetWidth, height: panel.offsetHeight });
  const frame = () =>
    `${panel.style.getPropertyValue('--bl-dialog-width')}|${panel.style.getPropertyValue('--bl-dialog-max-width')}`;
  let request = frame();
  let target: ReturnType<typeof bounds> | undefined;
  let flight: { box: Animation; wide: boolean; restore: () => void } | undefined;
  let disposed = false;
  let observed: HTMLElement[] = [];
  let dock: HTMLElement | undefined;
  let title: string | undefined;
  const stop = () => {
    if (flight) {
      const current = flight;
      flight = undefined;
      current.box.cancel();
      current.restore();
    }
  };

  const measure = (reframe = false, incoming = false) => {
    if (disposed || !panel.isConnected) return;
    const from = flight ? bounds() : target;
    // A new max-width is already in force. Only a running width transition
    // holds the previous width while the app declares the next frame.
    if (flight && !flight.wide && from && target) from.width = target.width;
    const changingWidth = reframe || flight?.wide;
    stop();
    target = bounds();
    if (!from?.height || !target.height || reduced?.matches || !panel.animate) return;
    const wide =
      !!changingWidth && from.width !== target.width && from.width > 0 && target.width > 0;
    if (!wide && target.height === from.height) return;

    const { width, maxWidth, height } = panel.style;
    const key = (box: ReturnType<typeof bounds>) => ({
      height: `${box.height}px`,
      ...(wide && { width: `${box.width}px` }),
    });
    const start = key(from);
    // Hold the first frame until the browser starts the animation. The new
    // narrow cap must not clip the outgoing width. Keep the viewport limit.
    if (wide) panel.style.maxWidth = '100%';
    Object.assign(panel.style, start);
    const timing = { ...motion.expand, fill: 'both' as const };
    const box = panel.animate([start, key(target)], timing);
    // Newly mounted columns enter on the same clock as their space. The real
    // controls stay in flow and retain their focus and normal text size.
    const reveal = wide && incoming && content.animate?.([{ opacity: 0 }, { opacity: 1 }], timing);
    const restore = () => {
      if (reveal) reveal.cancel();
      panel.style.height = height;
      if (wide) Object.assign(panel.style, { width, maxWidth });
    };
    flight = { box, wide, restore };
    box.onfinish = () => {
      if (flight?.box !== box) return;
      stop();
      // Reconcile late image/font loads once at the final wrapping width.
      if (wide) measure();
    };
    box.oncancel = () => {
      if (flight?.box !== box) return;
      flight = undefined;
      restore();
    };
  };

  // A step was already measured in the mutation microtask. Ignore its duplicate
  // resize notification while the first frame is pending, but retarget any
  // subsequent intrinsic changes, including a late image or a rewrapped line.
  const size =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          // Rewrapping during a width animation changes the observed children
          // every frame. Retargeting from those frames would restart the spring.
          if (!flight?.wide && !flight?.box.pending) measure();
        })
      : undefined;
  const watch = (records?: MutationRecord[]) => {
    if (disposed || !panel.isConnected) return;
    const next = frame();
    const reframe = request !== next;
    request = next;
    // Only the frame declarations matter here. Ignore our own temporary styles.
    const incoming = records?.some((record) => record.target !== panel) ?? false;
    if (records && !incoming && !reframe) return;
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
    // A toolbar follows its content in the DOM. Its title names the step,
    // even when the page begins with a changing balance or result count.
    const heading =
      scroller?.querySelector('.bl-top-toolbar-title-name')?.textContent ||
      scroller?.querySelector('h1,h2,h3,[role="heading"]')?.textContent ||
      '';
    const step = title !== undefined && title !== heading;
    if (scroller && step) scroller.scrollTop = 0;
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
    if (!flight?.wide || reframe || step) measure(reframe, incoming);
  };

  // A step change must be measured in the mutation microtask, before the next
  // animation frame. Late intrinsic changes (fonts, images, wrapping) still use RO.
  const steps = new MutationObserver(watch);
  steps.observe(content, { childList: true, characterData: true, subtree: true });
  steps.observe(panel, { attributes: true, attributeFilter: ['style'] });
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
