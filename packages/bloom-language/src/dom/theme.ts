// The reader's saved theme on a page with no app running (ADR 0004): what Bloom's theme provider
// persisted (`{ mode, colorPreset }` under the app's `themeStorageKey`), read before the page
// mounts, as Bloom's theme bootstrap reads it (`getThemeBootstrap`). The page's stylesheet is
// baked from the app's preset (`App(theme:)`); another preset the reader chose is its own sheet
// (`bloom-theme-<preset>.css`, beside the page's script), linked here.

/** What `bloom build web --renderer dom` hands the page: the app's theme and the sheets it built. */
export interface PageTheme {
  /** The `localStorage` key Bloom's theme provider persists the reader's theme under. */
  readonly key: string;
  /** The app's own preset, the one the page's stylesheet is baked from. */
  readonly preset: string;
  /** The other presets with a sheet of their own beside the page. */
  readonly presets: readonly string[];
  /** Where those sheets are: the page script's own URL (its `import.meta.url`). */
  readonly base: string;
}

/** How long the page waits for a saved preset's sheet before it draws with the app's. */
const SHEET_WAIT_MS = 3000;

/**
 * Applies the reader's saved theme: the mode (`data-bloom-theme-mode`, unless the document's own
 * bootstrap set it already) and a preset other than the app's, whose sheet it links. Resolves
 * when that sheet has loaded (or failed, or after a few seconds), so the page's first frame is
 * drawn in the reader's colours; at once when there is nothing to load.
 */
export function $theme(theme: PageTheme): Promise<void> {
  let saved: { mode?: unknown; colorPreset?: unknown } | null = null;
  try {
    saved = JSON.parse(globalThis.localStorage?.getItem(theme.key) ?? 'null');
  } catch {
    saved = null;
  }
  const root = document.documentElement;
  const mode = saved?.mode;
  // A light or dark choice over the system's; `system` (and `adaptive`) leave the system's live.
  if (!root.hasAttribute('data-bloom-theme-mode') && (mode === 'light' || mode === 'dark')) {
    root.setAttribute('data-bloom-theme-mode', mode);
    root.classList.toggle('dark', mode === 'dark');
  }
  const preset = saved?.colorPreset;
  if (typeof preset !== 'string' || preset === theme.preset || !theme.presets.includes(preset)) {
    return Promise.resolve();
  }
  root.setAttribute('data-bloom-theme-preset', preset);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL(`bloom-theme-${preset}.css`, theme.base).href;
  return new Promise<void>((resolve) => {
    const done = () => resolve();
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    setTimeout(done, SHEET_WAIT_MS);
    document.head.appendChild(link);
  });
}
