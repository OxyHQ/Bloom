// BloomUI: `PerAccount`, what a screen is, drawn for the account in front (`AccountScope`, Bloom's AccountScope.swift): the standard
// library's AccountViews.bloom, which the web and Android compile, in SwiftUI.
#if canImport(SwiftUI)
import Bloom
import SwiftUI

/// The identity boundary shared by PerAccount and app-owned readers.
public struct Keyed<Content: View>: View {
  let identity: String
  let content: () -> Content

  public init(identity: String, @ViewBuilder content: @escaping () -> Content) {
    self.identity = identity
    self.content = content
  }

  public var body: some View {
    Group { content() }.id(identity)
  }
}

/// What `content` is, drawn for the account in front (`AccountScope.shared.key`): another account in front makes it again, its
/// `@State` fresh and its tasks cancelled, so nothing a screen read or held as one account is drawn for another. The stack it is in
/// keeps its place (a screen pushed stays pushed, as the same screen of the new account).
///
///     NavigationStack(root: Route.home) { route in PerAccount { RouteScreen(route: route) } }
public struct PerAccount<Content: View>: View {
  let content: () -> Content

  public init(@ViewBuilder content: @escaping () -> Content) {
    self.content = content
  }

  public var body: some View {
    Keyed(identity: AccountScope.shared.key, content: content)
  }
}
#endif
