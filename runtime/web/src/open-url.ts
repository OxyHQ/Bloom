// `@Environment(\.openURL)` on the DOM (ADR 0004): the React path's `openURLAction` without
// React Native, doing what react-native-web's `Linking.openURL` does there, so a link opens the
// same way under either renderer.

/**
 * Opens `url` as SwiftUI's `OpenURLAction` does: resolved against the page, a `tel:` link in this
 * window, any other in a new tab (`noopener`). A scheme that runs or reads something instead of naming
 * a place (`javascript:`, `data:`, `file:`, …, the Android opener's same list) opens nothing: links
 * come from what people write. The completion is told, after this call returns, whether it was opened:
 * `false` for a link that is not a URL or that is refused.
 */
/** The schemes no link opens (Android's `REFUSED_LINK_SCHEMES`). */
export const REFUSED_LINK_SCHEMES: ReadonlySet<string> = new Set([
  'javascript:',
  'vbscript:',
  'data:',
  'file:',
  'content:',
  'intent:',
  'android-app:',
  'blob:',
  'filesystem:',
  'about:',
]);

/** Whether `href` names a refused scheme (`REFUSED_LINK_SCHEMES`): a link with one draws as no link at all. A relative address is not. */
export function refusedLink(href: string | null | undefined): boolean {
  const scheme = /^\s*([a-z][a-z0-9+.-]*):/i.exec(href ?? '');
  return scheme != null && REFUSED_LINK_SCHEMES.has(`${scheme[1]!.toLowerCase()}:`);
}

export function openURLAction(
  url: { readonly absoluteString: string },
  completion?: (accepted: boolean) => void,
): void {
  let accepted = true;
  try {
    const parsed = new URL(url.absoluteString, window.location.href);
    const href = parsed.toString();
    if (REFUSED_LINK_SCHEMES.has(parsed.protocol.toLowerCase())) accepted = false;
    else if (href.startsWith('tel:')) window.location.href = href;
    else window.open(href, '_blank', 'noopener');
  } catch {
    accepted = false;
  }
  if (completion) queueMicrotask(() => completion(accepted));
}
