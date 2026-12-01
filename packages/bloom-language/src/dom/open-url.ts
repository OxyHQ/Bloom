// `@Environment(\.openURL)` on the DOM (ADR 0004): the React path's `openURLAction` without
// React Native, doing what react-native-web's `Linking.openURL` does there, so a link opens the
// same way under either renderer.

/**
 * Opens `url` as SwiftUI's `OpenURLAction` does: resolved against the page, a `tel:` link in this
 * window, any other in a new tab (`noopener`). The completion is told, after this call returns,
 * whether it was opened: `false` only for a link that is not a URL.
 */
export function openURLAction(
  url: { readonly absoluteString: string },
  completion?: (accepted: boolean) => void,
): void {
  let accepted = true;
  try {
    const href = new URL(url.absoluteString, window.location.href).toString();
    if (href.startsWith('tel:')) window.location.href = href;
    else window.open(href, '_blank', 'noopener');
  } catch {
    accepted = false;
  }
  if (completion) queueMicrotask(() => completion(accepted));
}
