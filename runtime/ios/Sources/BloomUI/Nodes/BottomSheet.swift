// `BottomSheet { content }` on SwiftUI, as Android draws it: a BottomSheet describes the content of the `.sheet` that presents it. The
// emitter reads a BottomSheet written in a `.sheet`'s closure and hands its modifiers to `bloomDetachedSheet` (Material/Sheet.swift);
// one a view or a helper builds (`AskAliaSheet`'s body, `func accountSheet(_ content: View) -> View { BottomSheet { content }.bleed() }`)
// is reached here, inside the sheet the `.sheet` already presents, and its content is drawn. Its presentation modifiers belong to the
// presenter (the card is already up), so here they are kept and draw nothing, as Kotlin's emitter drops them.
#if canImport(SwiftUI)
import SwiftUI

/// What a BottomSheet's own modifiers said: the presentation the presenter reads (`bloomDetachedSheet`'s arguments).
public struct BottomSheetPresentation: Equatable, Sendable {
  public var detached = false
  public var dragIndicator: Tokens.DragIndicator = .visible
  public var cornerRadius: Double?
  public var background: BloomColor?
  public var backdrop: BloomColor?
  public var material: Tokens.SheetMaterial = .surface
  public var scrollable = true
  public var sizing: Tokens.SheetSizing = .content
  public var bleed = false
  public var interactiveDismissDisabled = false
  public var manualActivation = false
  public var maxHeightRatio: Double?
  public var maxWidth: Double?
  public var glassTransition: Tokens.GlassTransition?
  /// `.keyboardAvoiding(false)`: the sheet stays where it is when the keyboard comes up (its content makes its own room).
  public var keyboardAvoiding = true

  public init() {}
}

public struct BottomSheet<Content: View>: View {
  let content: Content
  /// The modifiers it was given, for a presenter that reads them.
  public private(set) var presentation = BottomSheetPresentation()
  var dismissAttempt: (() -> Void)?

  /// `BottomSheet(view)`: a view handed in (`BottomSheet(Deferred { Screen() })`, `BottomSheet(viewer)`).
  public init(_ content: Content) { self.content = content }

  /// `BottomSheet { content }`.
  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View { content }

  private func with(_ change: (inout BottomSheetPresentation) -> Void) -> Self {
    var copy = self
    change(&copy.presentation)
    return copy
  }

  public func detached(_ value: Bool = true) -> Self { with { $0.detached = value } }
  public func dragIndicator(_ value: Tokens.DragIndicator) -> Self { with { $0.dragIndicator = value } }
  public func presentationCornerRadius(_ points: Double) -> Self { with { $0.cornerRadius = points } }
  public func presentationBackground(_ color: BloomColor) -> Self { with { $0.background = color } }
  public func backdrop(_ color: BloomColor) -> Self { with { $0.backdrop = color } }
  public func material(_ value: Tokens.SheetMaterial) -> Self { with { $0.material = value } }
  public func scrollable(_ value: Bool = true) -> Self { with { $0.scrollable = value } }
  public func sizing(_ value: Tokens.SheetSizing) -> Self { with { $0.sizing = value } }
  public func bleed(_ value: Bool = true) -> Self { with { $0.bleed = value } }
  public func bloomKeyboardAvoiding(_ value: Bool = true) -> Self { with { $0.keyboardAvoiding = value } }
  public func interactiveDismissDisabled(_ value: Bool = true) -> Self { with { $0.interactiveDismissDisabled = value } }
  public func manualActivation(_ value: Bool = true) -> Self { with { $0.manualActivation = value } }
  public func maxHeightRatio(_ ratio: Double) -> Self { with { $0.maxHeightRatio = ratio } }
  public func maxWidth(_ points: Double) -> Self { with { $0.maxWidth = points } }
  public func maxWidth(_ space: Tokens.Space) -> Self { with { $0.maxWidth = space.value } }
  public func glassTransition(_ value: Tokens.GlassTransition) -> Self { with { $0.glassTransition = value } }
  /// `.glassID(id, namespace)`: the control the card grows out of; the presenter's (`BloomSheetGlassIdentity`).
  public func glassID(_ id: String, _ namespace: Namespace.ID) -> Self { self }
  /// `.onDismissAttempt { … }`: what a refused dismissal runs; the presenter's.
  public func onDismissAttempt(_ action: @escaping () -> Void) -> Self { var copy = self; copy.dismissAttempt = action; return copy }
  /// `.onDismissed { … }`: what runs once the sheet has gone; the presenter's (`bloomDetachedSheet(onDismissed:)`), which the emitter
  /// hands it from a BottomSheet written in the `.sheet`'s closure.
  public func onDismissed(_ action: @escaping @MainActor () -> Void) -> Self { self }
}
#endif
