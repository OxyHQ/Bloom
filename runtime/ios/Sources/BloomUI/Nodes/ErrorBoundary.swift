// `ErrorBoundary { … }` on iOS: its content in a column, as the DOM's `error-boundary.ts` and Compose's `ErrorBoundary` draw it while it
// has not failed. A SwiftUI view cannot fail while it draws (Swift's errors are values, handled where they are thrown, and an effect's
// closure throws nothing), so there is nothing for it to catch: its fallback is never drawn and `.onError` never told. `.resetKey(k)`
// draws it anew when `k` changes, as Compose's does. `.title`, `.message`, `.retryLabel`, `.onError` and `.fallback` are taken, so one
// source builds for the three platforms.

import SwiftUI

/// What a failure is, for an error boundary's `onError` and fallback: its message.
public struct ErrorBoundaryFailure {
  public let message: String
}

/// What an error boundary's fallback is given: the failure, `retry()`, and the retries since it was drawn.
public struct ErrorBoundaryContext {
  public let error: ErrorBoundaryFailure
  public let retry: () -> Void
  public let retryCount: Int
}

/// What an error boundary's `onError` is given beside the failure: there is no component tree, so `componentStack` is empty.
public struct ErrorBoundaryInfo {
  public let componentStack: String
}

public struct ErrorBoundary<Content: View>: View {
  let content: Content
  var key: AnyHashable?

  public init(@ViewBuilder content: () -> Content) {
    self.content = content()
  }

  public var body: some View {
    SwiftUI.VStack(alignment: .leading, spacing: 0) { content }.id(key)
  }

  public func resetKey<Key: Hashable>(_ value: Key?) -> Self { var b = self; b.key = value.map { AnyHashable($0) }; return b }
  public func title(_ value: String) -> Self { self }
  public func message(_ value: String) -> Self { self }
  public func retryLabel(_ value: String) -> Self { self }
  public func onError(_ handler: @escaping (ErrorBoundaryFailure, ErrorBoundaryInfo) -> Void) -> Self { self }
  public func fallback<Fallback: View>(_ view: Fallback) -> Self { self }
  public func fallback<Fallback: View>(@ViewBuilder _ build: @escaping (ErrorBoundaryContext) -> Fallback) -> Self { self }
}
