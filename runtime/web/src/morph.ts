// One toolbar that transforms. A screen draws its own top toolbar, and going from one screen to another changes the stack's front screen; the
// bar the person sees is not replaced but turns into the next one, as Apple's does: what both bars have stays and moves to its new place (a
// title, a button), what only one has leaves or arrives, and a group that gains or loses a member changes its width.
//
// The browser does it (View Transitions): it keeps a picture of each named part before and after the change and moves one into the other on the
// GPU, so the script measures nothing and animates nothing. What Bloom does is name the controls by what they are (a button by its `.id`, or its
// label), only for the length of the change, scoped to the stack that draws them so two panels of a Deck never share a name. A control that the
// other bar has not appears with its screen; the title and the rest of the bar change as the screen does (a title of another size is not stretched
// into the next one).

/** Where the controls are that keep their identity from one screen to the next: the two sides of the top toolbar and the screen's bottom toolbar. */
const BARS = [
  'header.bl-top-toolbar .bl-top-toolbar-leading',
  'header.bl-top-toolbar .bl-top-toolbar-trailing',
  '.bl-screen-bottom-toolbar',
] as const;
const CONTROL = 'button, a, [role="button"]';

/**
 * What a control is, across screens: the `.id` its program gave it, else the label it is read by, else the text it shows, else the glyph it draws (the
 * same icon is the same control). A control with none of them has no identity to keep.
 */
function identity(control: HTMLElement): string {
  const given =
    control.dataset.blId || control.getAttribute('aria-label') || control.textContent?.trim();
  if (given) return given;
  const glyph = control.querySelector('svg path')?.getAttribute('d');
  return glyph ? `glyph-${glyph.length}-${glyph.slice(0, 48)}` : '';
}

/** A name the browser accepts (`<custom-ident>`): letters, digits, `-` and `_`. */
const ident = (text: string) => `bl-${text.replace(/[^A-Za-z0-9_-]/g, '_')}`;

let named: HTMLElement[] = [];

function release(): void {
  for (const part of named) part.style.viewTransitionName = '';
  named = [];
  globalThis.document?.documentElement.removeAttribute('data-bl-morphing');
}

/** Gives each part of every toolbar in the page its name, once: a name two parts claim goes to the first. */
function nameToolbars(): void {
  const doc = globalThis.document;
  const used = new Set<string>();
  const give = (part: HTMLElement, name: string) => {
    const value = ident(name);
    if (used.has(value)) return;
    used.add(value);
    part.style.viewTransitionName = value;
    named.push(part);
  };
  for (const bar of doc.querySelectorAll<HTMLElement>(BARS.join(','))) {
    const scope = bar.closest<HTMLElement>('.bl-navigation-stack')?.dataset.navigation;
    // A bar outside a stack has no screen to turn into, and one of a screen the stack keeps out of sight (covered, a tab kept) is not the bar that turns.
    if (!scope || bar.closest('[hidden]')) continue;
    for (const control of bar.querySelectorAll<HTMLElement>(CONTROL)) {
      const key = identity(control);
      if (key) give(control, `${scope}:${key}`);
    }
    // The capsule a group of controls sits in is one thing from screen to screen, whoever is in it: the nth group of the side, so it grows or shrinks as members come and go.
    const side = bar.classList.contains('bl-top-toolbar-leading')
      ? 'leading'
      : bar.classList.contains('bl-top-toolbar-trailing')
        ? 'trailing'
        : 'bottom';
    bar
      .querySelectorAll<HTMLElement>('.bl-button-group')
      .forEach((group, nth) => give(group, `${scope}:${side}-group-${nth}`));
  }
}

/** Whether the page can show a change as a transformation, and the person has not asked for less motion. */
function canMorph(): boolean {
  const doc = globalThis.document;
  return (
    doc !== undefined &&
    typeof doc.startViewTransition === 'function' &&
    doc.visibilityState === 'visible' &&
    !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Applies `update` (what changes the screen in front) as a transformation of the toolbars. Without the browser's support, or with reduced motion,
 * the change is applied at once. The update is applied inside the transition, a frame after the call, and what it writes has drawn when it ends.
 */
let generation = 0;

export function morph(update: () => void): void {
  if (!canMorph()) {
    update();
    return;
  }
  const doc = globalThis.document;
  const mine = ++generation;
  release();
  nameToolbars();
  doc.documentElement.setAttribute('data-bl-morphing', '');
  const transition = doc.startViewTransition(
    () =>
      new Promise<void>((done, fail) => {
        try {
          update();
        } catch (error) {
          fail(error);
          return;
        }
        // A write schedules one flush in a microtask (`reactive.ts`): the promise resolves after it, so the page has drawn the screen when the browser looks.
        queueMicrotask(() => {
          if (mine === generation) {
            release();
            doc.documentElement.setAttribute('data-bl-morphing', '');
            nameToolbars();
          }
          done();
        });
      }),
  );
  // A later change has taken the names over: it releases them itself.
  const finish = () => {
    if (mine === generation) release();
  };
  transition.updateCallbackDone.catch(() => {});
  transition.ready.catch(() => {});
  transition.finished.then(finish, finish);
}
