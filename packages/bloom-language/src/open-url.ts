import { Linking } from 'react-native';

/**
 * `@Environment(\.openURL)` (SwiftUI's `OpenURLAction`): opens a link with the system, the
 * browser or the app that handles it (React Native's `Linking`; a new tab on the web). A link
 * nothing can open is dropped, as SwiftUI's is.
 *
 * ```bloom
 * @Environment(\.openURL) private var openURL
 * Button("Help") { openURL(helpURL) }
 * Button("Join") { openURL(joinURL) { accepted in if !accepted { failed = true } } }
 * ```
 *
 * The completion (SwiftUI's `callAsFunction(_:completion:)`) is told whether the system opened
 * the link: `false` when nothing could.
 */
export function openURLAction(
  url: { readonly absoluteString: string },
  completion?: (accepted: boolean) => void,
): void {
  Linking.openURL(url.absoluteString).then(
    () => completion?.(true),
    () => completion?.(false),
  );
}
