import { Linking } from 'react-native';

/**
 * `@Environment(\.openURL)` (SwiftUI's `OpenURLAction`): opens a link with the system, the
 * browser or the app that handles it (React Native's `Linking`; a new tab on the web). A link
 * nothing can open is dropped, as SwiftUI's is.
 *
 * ```bloom
 * @Environment(\.openURL) private var openURL
 * Button("Help") { openURL(helpURL) }
 * ```
 */
export function openURLAction(url: { readonly absoluteString: string }): void {
  Linking.openURL(url.absoluteString).catch(() => {});
}
