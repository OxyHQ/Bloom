#if canImport(SwiftUI)
import SwiftUI

private struct ComposerScope: FocusedValueKey { typealias Value = Namespace.ID }
extension FocusedValues {
  fileprivate var bloomComposerScope: Namespace.ID? {
    get { self[ComposerScope.self] }
    set { self[ComposerScope.self] = newValue }
  }
}

/// Only the placement changes. The field, keyboard selection and submit remain in the same
/// SwiftUI subtree when the focused item moves between the field and its toolbar.
public struct ComposerFocusLayout<Editor: View, Accessory: View, Action: View, Collapsed: View>: View {
  private let editor: Editor
  private let accessory: Accessory
  private let action: Action
  /// The pill's start (the add button): it stays at the foot of the pill at its start, folded or expanded, as in Bloom's
  /// React pill; only the field beside it moves, and the mode control (the accessory) that fades in after it.
  private let collapsed: Collapsed
  @Namespace private var scope
  @FocusedValue(\.bloomComposerScope) private var current
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init(_ editor: Editor, _ accessory: Accessory, _ action: Action, _ collapsed: Collapsed) {
    self.editor = editor
    self.accessory = accessory
    self.action = action
    self.collapsed = collapsed
  }

  public init(_ editor: Editor, _ accessory: Accessory, _ action: Action) where Collapsed == EmptyView {
    self.init(editor, accessory, action, EmptyView())
  }

  public var body: some View {
    let active = current == scope
    ComposerPlacement(progress: active ? 1 : 0) {
      editor
      accessory.opacity(active ? 1 : 0).disabled(!active)
        .allowsHitTesting(active).accessibilityHidden(!active)
      action
      collapsed
    }
    .clipped()
    .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: active)
    .focusedValue(\.bloomComposerScope, scope)
  }
}

private struct ComposerPlacement: Layout {
  var progress: CGFloat
  var animatableData: CGFloat {
    get { progress }
    set { progress = newValue }
  }

  private func measure(_ width: CGFloat?, _ children: Subviews) ->
    (width: CGFloat, height: CGFloat, field: CGSize, accessory: CGSize, action: CGSize, start: CGSize) {
    let action = children[2].sizeThatFits(.unspecified)
    let start = children[3].sizeThatFits(.unspecified)
    let gap: CGFloat = start.width > 0 ? 10 : 0
    let available = width ?? (children[0].sizeThatFits(.unspecified).width + action.width + start.width + gap)
    let fieldWidth = max(0, available - action.width * (1 - progress) - (start.width + gap) * (1 - progress))
    let field = children[0].sizeThatFits(.init(width: fieldWidth, height: nil))
    let accessory = children[1].sizeThatFits(.init(width: max(0, available - action.width - start.width - gap), height: nil))
    let compact = max(field.height, action.height, start.height)
    let expanded = field.height + max(action.height, accessory.height, start.height)
    return (available, compact + (expanded - compact) * progress,
            CGSize(width: fieldWidth, height: field.height), accessory, action, start)
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    let size = measure(proposal.width, subviews)
    return CGSize(width: size.width, height: size.height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let size = measure(bounds.width, subviews)
    let gap: CGFloat = size.start.width > 0 ? 10 : 0
    // The controls of the toolbar row stay docked to the foot; the pill grows above them.
    let compact = max(size.field.height, size.action.height, size.start.height)
    let top = bounds.minY + (compact - size.field.height) * (1 - progress) / 2
    subviews[0].place(at: CGPoint(x: bounds.minX + (size.start.width + gap) * (1 - progress), y: top), proposal: .init(size.field))
    subviews[3].place(at: CGPoint(x: bounds.minX, y: bounds.maxY - size.start.height), proposal: .init(size.start))
    subviews[1].place(at: CGPoint(x: bounds.minX + size.start.width + gap, y: bounds.maxY - size.accessory.height), proposal: .init(size.accessory))
    subviews[2].place(at: CGPoint(x: bounds.maxX - size.action.width, y: bounds.maxY - size.action.height), proposal: .init(size.action))
  }
}
#endif
