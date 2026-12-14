// How the person last reached the page, on the root as `data-bl-input`: `pointer` (a mouse, a finger, a pen) or `keyboard`. A focus ring is
// the keyboard's (`:focus-visible`), and `nodes.css` takes it away whenever the last input was a pointer: a view focused by a tap (an
// `SVGIcon` with a press, Home's mark, which some browsers ring as soon as it is focused) or focused by the app's code right after one
// never shows a ring, and the first key shows it again. A text field keeps its own (typing into it is the keyboard's).

let installed = false;

/** Installs the page's listeners once (`mount` calls it). */
export function installInputModality(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  const root = document.documentElement;
  const set = (input: 'pointer' | 'keyboard') => {
    if (root.getAttribute('data-bl-input') !== input) root.setAttribute('data-bl-input', input);
  };
  document.addEventListener('pointerdown', () => set('pointer'), { capture: true, passive: true });
  document.addEventListener(
    'keydown',
    (event) => {
      // A modifier alone moves no focus (a Cmd held to open a link in a tab).
      if (
        event.key === 'Meta' ||
        event.key === 'Control' ||
        event.key === 'Alt' ||
        event.key === 'Shift'
      )
        return;
      set('keyboard');
    },
    { capture: true, passive: true },
  );
}
