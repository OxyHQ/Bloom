// How a build's page (`bloom build web`) hands its first paint to the app. The page paints before its stylesheet and its code have loaded:
// its head carries the rules of its colours and fonts (`<style id="bloom-first-paint">`) and asks for the stylesheet without holding the
// paint (`<link rel="preload" as="style" data-bloom-stylesheet>`). The entry turns the stylesheet on and draws once it has loaded
// (`pageStylesheet`). What a reader sees first is the app itself: a server's page of it (an origin's first frame, ADR 0013) is for
// crawlers and readers without JavaScript only, hidden by the page (`data-bloom-origin-frame`).

/**
 * The page's stylesheet, turned on (`data-bloom-stylesheet`, asked for with the page): resolves once it has loaded, or failed (the app
 * draws anyway, as it did when the stylesheet held the page). A page whose stylesheet is already on resolves at once.
 */
export function pageStylesheet(): Promise<void> {
  const link = globalThis.document?.querySelector<HTMLLinkElement>('link[data-bloom-stylesheet]');
  if (!link || link.rel === 'stylesheet') return Promise.resolve();
  return new Promise((done) => {
    link.addEventListener('load', () => done(), { once: true });
    link.addEventListener('error', () => done(), { once: true });
    link.rel = 'stylesheet';
  });
}
