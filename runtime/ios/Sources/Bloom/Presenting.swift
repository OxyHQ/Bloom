// Where the standard library's system sheets (share, document picker, photo picker) are shown from: the key window's topmost
// presented view controller, and a way to run UIKit work on the main thread from anywhere.
import Foundation

#if canImport(UIKit)
import UIKit

/// The view controller a system sheet is presented from: the key window's root, then whatever it presents on top.
@MainActor func bloomPresenter() -> UIViewController? {
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  let windows = scenes.flatMap(\.windows)
  var top = (windows.first { $0.isKeyWindow } ?? windows.first)?.rootViewController
  while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
  return top
}
#endif

/// Runs `body` on the main thread: at once when already there, else as soon as the main queue runs.
func bloomOnMain(_ body: @escaping @MainActor @Sendable () -> Void) {
  if Thread.isMainThread {
    MainActor.assumeIsolated { body() }
  } else {
    DispatchQueue.main.async { body() }
  }
}

/// A value handed across isolation once, by code that reads it on one side only.
struct BloomUncheckedBox<Value>: @unchecked Sendable {
  let value: Value
  init(_ value: Value) { self.value = value }
}
