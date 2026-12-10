// What a page remembers of its own colour and the style that paints it before any script has run (`theme.ts` writes it, the entry `<head>` reads it).
// Kept apart from `theme.ts`, which carries Bloom's colour engine: the runtime releases the prepaint for every app, one that names no colour included.

/** Where the page saves its own colour: `{ preset | seed, scheme?, bg, fg }` (`theme.ts`' `pageTheme`). */
export const PAGE_THEME_KEY = 'bloom.page-theme';
/** The `<style>` the entry's head script writes from it. */
export const PREPAINT_ID = 'bloom-prepaint';

let settled = false;

/** The app named a colour for the page this session. */
export function markPageSettled(): void {
  settled = true;
}

/**
 * The app's first frame is drawn: the prepaint style gives way to the page's own scope. An app that names no colour of its own for the page
 * forgets what an older version of it saved.
 */
export function releasePrepaint(): void {
  globalThis.document?.getElementById(PREPAINT_ID)?.remove();
  if (settled) return;
  try {
    globalThis.localStorage?.removeItem(PAGE_THEME_KEY);
  } catch {
    // Nothing saved to forget.
  }
}
