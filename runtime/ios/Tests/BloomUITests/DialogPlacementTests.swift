#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Test func aDialogUsesTheWidestNamedTierAndKeepsTheCentreAtTheBottomOnPhones() {
  let tiers = DialogTiers.with { value in
    value.sm = .bottom
    value.md = .center
    value.lg = .bottom
    value.xl = .center
  }
  #expect(tiers.placement(at: 639, base: .center) == .center)
  #expect(tiers.placement(at: 640, base: .center) == .bottom)
  let dialog = DialogPresentation(base: .bottom, tiers: tiers)
  #expect(dialog.surface(at: 767.9, direction: .leftToRight) == .bottom)
  #expect(dialog.surface(at: 768, direction: .leftToRight) == .center)
  #expect(dialog.surface(at: 1024, direction: .leftToRight) == .bottom)
  #expect(dialog.surface(at: 1280, direction: .leftToRight) == .center)
  let sparse = DialogPresentation(base: .bottom, tiers: .with { $0.md = .center })
  #expect(sparse.surface(at: 1440, direction: .leftToRight) == .center)
  #expect(DialogPresentation(base: .bottom).surface(at: 1440, direction: .leftToRight) == .bottom)
  #expect(DialogPresentation().surface(at: 390, direction: .leftToRight) == .bottom)
  #expect(DialogPresentation().surface(at: 768, direction: .leftToRight) == .center)
}

@Test func sideDialogsUseTheirOpeningEdgeEvenOnPhones() {
  for direction in [LayoutDirection.leftToRight, .rightToLeft] {
    let rtl = direction == .rightToLeft
    func resolve(_ placement: Tokens.DialogPlacement) -> DialogSurface {
      DialogPresentation(base: placement).surface(at: 390, direction: direction)
    }
    #expect(resolve(.start) == .side(.leading))
    #expect(resolve(.end) == .side(.trailing))
    #expect(resolve(.left) == .side(rtl ? .trailing : .leading))
    #expect(resolve(.right) == .side(rtl ? .leading : .trailing))
  }
  let tiers = DialogTiers.with { $0.md = .start; $0.xl = .center }
  let dialog = DialogPresentation(base: .bottom, tiers: tiers)
  #expect(dialog.surface(at: 600, direction: .leftToRight) == .bottom)
  #expect(dialog.surface(at: 768, direction: .leftToRight) == .side(.leading))
  #expect(dialog.surface(at: 1280, direction: .leftToRight) == .center)
}

@Test func sideDialogsKeepTheirAuthoredWidthAndAFreeEdge() {
  #expect(DialogPresentation().sideWidth(in: 1024) == 460)
  #expect(DialogPresentation(width: 260.0).sideWidth(in: 1032) == 260)
  #expect(DialogPresentation(width: 260.0).sideWidth(in: 240) == 216)
  #expect(DialogPresentation(width: 520.0, maxWidth: 400).sideWidth(in: 1024) == 400)
  #expect(DialogPresentation(width: "50%").sideWidth(in: 768) == 384)
  #expect(DialogPresentation().sideWidth(in: 16) == 0)
}

@Test func aCentredDialogFitsTheSafeRectangleAndItsOwnWidthAndHeightLimits() {
  let viewport = CGSize(width: 1000, height: 800)
  let safe = EdgeInsets(top: 32, leading: 60, bottom: 16, trailing: 20)
  func bounds(_ dialog: DialogPresentation) -> SheetBounds {
    SheetBounds(centered: dialog, viewport: viewport, safeArea: safe)
  }
  // The safe width is 920. Each side is measured inside it.
  let card = bounds(DialogPresentation())
  #expect(card.side == 220 && card.bottom == 0 && card.height == 720)
  #expect(bounds(DialogPresentation(maxWidth: 1200)).side == 20)
  #expect(bounds(DialogPresentation(width: 360.0, maxWidth: 420)).side == 280)
  #expect(bounds(DialogPresentation(width: 900.0, maxWidth: 420)).side == 250)
  #expect(bounds(DialogPresentation(width: "50%")).side == 240)
  #expect(bounds(DialogPresentation(heightRatio: 0.5)).height == 400)
  #expect(bounds(DialogPresentation(heightRatio: 1)).height == 752)
}
#endif
