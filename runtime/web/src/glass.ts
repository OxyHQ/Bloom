// Bloom's glass on the web (ADR 0014, ADR 0017, `docs/glass-material.md`): the one API every glass thing is made with, `glass(e, options)`.
//
// The glass is CSS alone (`.bl-glass` in `nodes.css`), the recipe of Android's glass (`GlassRecipe`, `bloomGlass`) with the theme's
// numbers (`--glass-*`, written per scheme from `spec.glass` by the paint engine): what is behind it blurred, saturated and its levels
// lifted under a veil of the theme's colour (its `::before`), and a rim one point wide inside its edge that takes the colour of the glass
// under it (its `::after`). The compositor draws both from the page's own pixels on every frame, a scroll's too: no picture of
// the page, no canvas, no observer, no frame asked for. Nothing on the glass moves by itself.

/**
 * Makes `e` glass (`.bl-glass`), or no glass again with `false`. Every glass of the runtime is made here: a glass button, a group's island,
 * the bottom bar's capsule, `.glass()`, `.blur()`, a menu, a popover, a sheet, a dialog, a search's plate. Whether it is also a step of the
 * paint ladder (`.bl-surface`, what its content is painted on) is the caller's. `overlay`: the glass of a floating panel (a menu, a popover,
 * a hover card, a select's list, a date picker, a dialog, a sheet), the same glass under a more opaque veil and a wider blur
 * (`--glass-overlay-veil`, `--glass-overlay-body`), so what it holds reads over busy content and the text behind it does not.
 */
export function glass(e: HTMLElement, on = true, level?: 'overlay'): void {
  // Glass is the view's material: a flat one it had (a button's) gives way.
  if (on) e.classList.remove('bl-material');
  e.classList.toggle('bl-glass', on);
  if (on && level) e.setAttribute('data-bl-glass', level);
  else e.removeAttribute('data-bl-glass');
}

/** How long a light that woke up moves before it rests: one lap of Alia's light. */
export const GLASS_AWAKE_MS = 4400;

/**
 * The one rule for a light that moves (Alia's light): it wakes when it appears (`wake()`) and when the person comes to it (a pointer over
 * it, a press, the focus), moves for `ms`, then rests. `onWake` and `onRest` are called on those turns; `stop` stops listening.
 */
export function wakeOnInteraction(
  host: HTMLElement,
  onWake: () => void,
  onRest: () => void,
  ms: number = GLASS_AWAKE_MS,
): { wake: () => void; stop: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    if (timer !== undefined) clearTimeout(timer);
    onWake();
    timer = setTimeout(() => {
      timer = undefined;
      onRest();
    }, ms);
  };
  const events = ['pointerenter', 'pointerdown', 'focusin'] as const;
  for (const name of events) host.addEventListener(name, wake, { passive: true });
  return {
    wake,
    stop: () => {
      if (timer !== undefined) clearTimeout(timer);
      for (const name of events) host.removeEventListener(name, wake);
    },
  };
}
