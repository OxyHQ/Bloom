// An open hold presentation lives outside its virtual row. Follow the
// source and keyboard/zoom viewport in the same frame, only while open.
export function holdViewport(anchor: HTMLElement) {
  const view = anchor.ownerDocument.defaultView ?? window;
  const vv = view.visualViewport;
  return {
    rect: anchor.getBoundingClientRect(),
    width: vv?.width ?? view.innerWidth,
    height: vv?.height ?? view.innerHeight,
    left: vv?.offsetLeft ?? 0,
    top: vv?.offsetTop ?? 0,
  };
}

export function followAnchor(
  anchor: HTMLElement,
  panel: HTMLElement,
  place: () => void,
  speaker?: HTMLElement | null,
  targetSize?: MediaQueryList,
) {
  const view = anchor.ownerDocument.defaultView ?? window;
  let pending: number | undefined;
  const schedule = () => {
    if (pending !== undefined) return;
    pending = view.requestAnimationFrame(() => {
      pending = undefined;
      place();
    });
  };
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
  const scroller = anchor.closest('.bl-vlist, .bl-scroll');
  if (scroller) {
    resize?.observe(scroller);
    scroller.addEventListener('scroll', schedule, { passive: true });
  }
  resize?.observe(anchor);
  if (speaker) resize?.observe(speaker);
  resize?.observe(panel);
  const viewport = view.visualViewport ?? view;
  targetSize?.addEventListener?.('change', schedule);
  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule, { passive: true });
  return () => {
    resize?.disconnect();
    scroller?.removeEventListener('scroll', schedule);
    targetSize?.removeEventListener?.('change', schedule);
    viewport.removeEventListener('resize', schedule);
    viewport.removeEventListener('scroll', schedule);
    if (pending !== undefined) view.cancelAnimationFrame(pending);
  };
}

/** Follow an already recognized hold while its original pointer is down.
 * The browser still targets the source control, so resolve the option at
 * the current screen point. A normal scroll never installs these listeners. */
export function followHold(
  strip: HTMLElement,
  options?: { selector: string; anchor: () => DOMRect; dismiss: () => void },
): () => void {
  const doc = strip.ownerDocument;
  const controller = new AbortController();
  const listen = { capture: true, signal: controller.signal };
  let aimed: HTMLButtonElement | undefined;
  const stop = () => {
    controller.abort();
    aimed?.removeAttribute('data-aimed');
    aimed = undefined;
  };
  const hit = (point: { clientX: number; clientY: number }) => {
    const el = doc.elementFromPoint(point.clientX, point.clientY);
    const button = el?.closest<HTMLButtonElement>(options?.selector ?? 'button[aria-pressed]');
    return button && strip.contains(button) ? button : undefined;
  };
  doc.addEventListener(
    'pointermove',
    (e) => {
      if (!e.isPrimary || !(e.buttons & 1)) return;
      const next = hit(e);
      if (next === aimed) return;
      aimed?.removeAttribute('data-aimed');
      aimed = next;
      aimed?.setAttribute('data-aimed', '');
    },
    listen,
  );
  doc.addEventListener(
    'pointerup',
    (e) => {
      if (!e.isPrimary) return;
      const target = hit(e);
      // A late list update must not turn a release into a new selection.
      const picked = aimed && (!options || target === aimed) ? target : undefined;
      stop();
      if (picked) picked.click();
      else if (options) {
        const rect = options.anchor();
        // Lifting on the original control leaves the choices up for a tap.
        if (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        )
          options.dismiss();
      }
    },
    listen,
  );
  // A pinch, a second press, a cancelled touch or switching windows hands
  // control straight back to the ordinary modal and its scrolling regions.
  const cancel = () => {
    stop();
    options?.dismiss();
  };
  doc.addEventListener('pointerdown', (e) => (e.isPrimary ? stop() : cancel()), listen);
  doc.addEventListener('pointercancel', cancel, listen);
  doc.defaultView?.addEventListener('blur', cancel, { signal: controller.signal });
  doc.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length !== 1) cancel();
      else if (e.cancelable) e.preventDefault();
    },
    { ...listen, passive: false },
  );
  return stop;
}
