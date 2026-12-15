#if canImport(SwiftUI)
import SwiftUI
import XCTest
import Bloom
@testable import BloomUI

@MainActor
final class AccountNodesTests: XCTestCase {
  // ---- QRCode ----

  func testEncodeFindsTheSmallestVersionWithItsFinderPatterns() throws {
    let code = try XCTUnwrap(QRCode.encode("hello", correction: .medium))
    XCTAssertEqual(code.size, 21)
    XCTAssertEqual(code.modules.count, 21)
    XCTAssertTrue(code.modules.allSatisfy { $0.count == 21 })
    // Finders at the top left, top right and bottom left; none at the bottom right.
    XCTAssertTrue(QRCodeCoreImage.hasFinder(code.modules, row: 0, column: 0))
    XCTAssertTrue(QRCodeCoreImage.hasFinder(code.modules, row: 0, column: 14))
    XCTAssertTrue(QRCodeCoreImage.hasFinder(code.modules, row: 14, column: 0))
    XCTAssertFalse(QRCodeCoreImage.hasFinder(code.modules, row: 14, column: 14))
    // The timing pattern alternates along row 6 between the finders.
    XCTAssertEqual((8...12).map { code.isDark(row: 6, column: $0) }, [true, false, true, false, true])
  }

  func testOutsideTheCodeIsLight() throws {
    let code = try XCTUnwrap(QRCode.encode("hello"))
    XCTAssertFalse(code.isDark(row: -1, column: 0))
    XCTAssertFalse(code.isDark(row: 0, column: 21))
  }

  func testMoreCorrectionOrMoreTextNeedsALargerCode() throws {
    let text = "https://auth.oxy.so/device?user_code=ABCD-1234"
    let low = try XCTUnwrap(QRCode.encode(text, correction: .low))
    let high = try XCTUnwrap(QRCode.encode(text, correction: .high))
    XCTAssertGreaterThan(high.size, low.size)
    XCTAssertEqual((high.size - 17) % 4, 0)
  }

  func testTextBeyondVersionFortyHasNoCode() {
    XCTAssertNotNil(QRCode.encode(String(repeating: "a", count: 2331), correction: .medium))
    XCTAssertNil(QRCode.encode(String(repeating: "a", count: 2332), correction: .medium))
  }

  func testDarkRunsCoverEveryDarkModule() throws {
    let code = try XCTUnwrap(QRCode.encode("Bloom"))
    let dark = code.modules.joined().filter { $0 }.count
    XCTAssertEqual(code.darkRuns.reduce(0) { $0 + $1.length }, dark)
    XCTAssertEqual(code.darkRuns.first, QRCode.DarkRun(row: 0, column: 0, length: 7))
  }

  func testTheViewIsTheCodeAndItsQuietZone() throws {
    let code = try XCTUnwrap(QRCode.encode("hello"))
    XCTAssertEqual(QRCodeView.side(code, moduleSize: 4), 116)
  }

  /// QRCode.bloom's `dots`: a quiet zone of one module, the three finders drawn whole (no module of theirs is a dot), and the finders'
  /// corner tokens for their radii.
  func testDotsAreTheCodeWithAOneModuleZone() throws {
    let code = try XCTUnwrap(QRCode.encode("hello"))
    XCTAssertEqual(QRCodeView.side(code, moduleSize: 4, style: .dots), Double(code.size + 2) * 4)
    XCTAssertTrue(QRCodeView.inFinder(code, row: 6, column: 6))
    XCTAssertTrue(QRCodeView.inFinder(code, row: 0, column: code.size - 1))
    XCTAssertTrue(QRCodeView.inFinder(code, row: code.size - 1, column: 0))
    XCTAssertFalse(QRCodeView.inFinder(code, row: code.size - 1, column: code.size - 1))
    XCTAssertFalse(QRCodeView.inFinder(code, row: 7, column: 7))
    XCTAssertEqual(QRCodeView.finderCorner(4 * 2.2), 8)
    XCTAssertEqual(QRCodeView.finderCorner(4 * 1.4), 4)
    XCTAssertEqual(QRCodeView.finderCorner(4 * 0.8), 4)
    XCTAssertEqual(QRCodeView.finderCorner(9 * 2.2), 20)
  }

  // ---- FollowButton ----

  func testFollowButtonMapsOntoTheButton() {
    XCTAssertEqual(FollowButton.buttonStyle(.subtle), .subtle)
    XCTAssertEqual(FollowButton.buttonTint(.support), .support)
    XCTAssertEqual(FollowButton.buttonSize(.sm), .compact)
    XCTAssertEqual(FollowButton.buttonSize(.md), .regular)
    XCTAssertEqual(FollowButton.buttonSize(.lg), .large)
  }

  func testFollowIsTintedAndFollowingTheNeutralGlass() {
    // ADR 0015's one Button: Follow is the glass in the theme's tertiary by default (its label the tertiary's ink), Following the
    // neutral glass, as Edit Profile is.
    var following = false
    let binding = Binding(get: { following }, set: { following = $0 })
    let idle = FollowButton(binding)
    XCTAssertEqual(idle.tone, .action)
    XCTAssertEqual(idle.appearance, .solid)
    XCTAssertEqual(Button(Text("Follow")).style(.solid).tint(.action).material, .glassProminent(.tertiary))
    XCTAssertEqual(Button(Text("Follow")).style(.solid).tint(.action).inkKey, "tertiaryForeground")
    XCTAssertEqual(Button(Text("Following")).style(.glass).tint(.neutral).material, .glass(.regular, interactive: true))
  }

  func testFollowButtonNameIsTheLabelShownUnlessSaid() {
    var options = FollowButtonOptions()
    XCTAssertEqual(FollowButton.accessibleName(options, following: false), "Follow")
    XCTAssertEqual(FollowButton.accessibleName(options, following: true), "Following")
    options.accessibilityLabel = "Follow @nate"
    XCTAssertEqual(FollowButton.accessibleName(options, following: true), "Follow @nate")
  }

  func testFollowButtonRecordAsEmitted() {
    let options = FollowButtonOptions.with { o1 in
      o1.label = "Follow"; o1.followingLabel = "Following"; o1.accessibilityLabel = "Follow"; o1.accessibilityHint = ""; o1.disabled = true
    }
    XCTAssertTrue(options.disabled)
    XCTAssertEqual(options.accessibilityHint, "")
  }

  func testCallSitesAsEmitted() throws {
    var following = false
    let size: Tokens.FollowButtonSize = .md
    _ = FollowButton(Binding(get: { following }, set: { _ in following.toggle() }), .with { o1 in
      o1.label = "Follow"; o1.followingLabel = "Following"; o1.accessibilityLabel = "Follow"; o1.accessibilityHint = ""; o1.disabled = false
    })
    .size(size)
    .loading(true)
    let onPress: () -> Void = {}
    _ = SocialButton("oxy", "Sign in with Oxy")
      .style(.colorful)
      .intent(.signIn)
      .fullWidth(true)
      .bloomOnPress { onPress() }
    let code = try XCTUnwrap(QRCode.encode("https://oxy.so", correction: .medium))
    _ = QRCodeView(code: code, moduleSize: 180 / Double(code.size + 8))
  }

  // ---- SocialButton ----

  func testSocialButtonPhrases() {
    XCTAssertEqual(SocialButton.phrase(.continue, brand: "Oxy"), "Continue with Oxy")
    XCTAssertEqual(SocialButton.phrase(.signIn, brand: "Google"), "Sign in with Google")
    XCTAssertEqual(SocialButton.phrase(.signUp, brand: "GitHub"), "Sign up with GitHub")
  }

  func testSocialButtonPaint() {
    // Oxy has no colour of its own: the accent button, its letters in the fill.
    let oxy = SocialButton.paint(brand: "oxy", style: .colorful)
    XCTAssertEqual(oxy.body, BloomColor(.primary))
    XCTAssertEqual(oxy.ink, BloomColor(.onPrimary))
    XCTAssertEqual(oxy.letters, BloomColor(.primary))
    // Outlined: no fill, the theme's text, Oxy's mark in the accent and its letters white.
    let white = SocialButton.paint(brand: "oxy", style: .white)
    XCTAssertNil(white.body)
    XCTAssertEqual(white.ink, BloomColor(.foreground))
    XCTAssertEqual(white.mark, BloomColor(.primary))
    XCTAssertEqual(white.letters, BloomColor(.white))
    // A provider's colour, white on it; near-black for `black`.
    let github = SocialButton.paint(brand: "github", style: .colorful)
    XCTAssertEqual(github.body, socialBrandColor(0xFF181717))
    XCTAssertEqual(github.ink, BloomColor(.white))
    XCTAssertEqual(SocialButton.paint(brand: "google", style: .black).body, BloomColor(hex: "#0A0A0A"))
  }

  func testEveryMarkParses() {
    XCTAssertEqual(SocialBrandData.providers.count, 25)
    XCTAssertEqual(SocialBrandData.colorLogos.count, 23)
    for (brand, provider) in SocialBrandData.providers {
      XCTAssertFalse(SVGPath.parse(provider.path).isEmpty, brand)
      XCTAssertEqual(SocialMarkPainter.viewBox(provider.viewBox).count, 4, brand)
    }
    for (brand, logo) in SocialBrandData.colorLogos {
      for node in logo.nodes {
        if let d = node.d { XCTAssertFalse(SVGPath.parse(d).isEmpty, brand) } else { XCTAssertEqual(node.circle?.count, 3, brand) }
        if let id = node.gradient { XCTAssertTrue(logo.gradients.contains { $0.id == id }, brand) }
      }
    }
    for d in [SocialBrandData.oxyOuter, SocialBrandData.oxyInner, SocialBrandData.oxyLetters] {
      XCTAssertFalse(SVGPath.parse(d).isEmpty)
    }
    XCTAssertEqual(SocialMarkPainter.viewBox("not a box"), [0, 0, 24, 24])
  }

  // ---- SubscriptionPlans ----

  private struct AppBenefit {
    let id: String
    let title: String
    let description: String
    let icon: any View
  }

  private struct AppPlan {
    let id: String
    let label: String
    let subtitle: String
    var heroTitle: AnyView? = nil
    var price: String?
    var amount: Double?
    var currency: String?
    var suffix: String?
    var priceDescription: String?
    let benefits: [AppBenefit]
  }

  private struct IntPlan {
    let id: String
    let label: String
    let amount: Int
    let disabled: Bool?
  }

  func testPlansAreReadFromTheAppsStructs() throws {
    let card = AppPlan(
      id: "Pro", label: "Pro", subtitle: "For you", heroTitle: AnyView(Text("+")), amount: 9.99, currency: "USD", suffix: "/mo",
      benefits: [AppBenefit(id: "credits", title: "1,000 credits", description: "Every month", icon: Text("*"))])
    let plan = try XCTUnwrap(SubscriptionPlan.from(card))
    XCTAssertEqual(plan.id, "Pro")
    XCTAssertEqual(plan.subtitle, "For you")
    XCTAssertNotNil(plan.heroTitle)
    XCTAssertNil(plan.price)
    XCTAssertEqual(plan.amount, 9.99)
    XCTAssertEqual(plan.currency, "USD")
    XCTAssertEqual(plan.suffix, "/mo")
    XCTAssertNil(plan.priceDescription)
    XCTAssertFalse(plan.disabled)
    XCTAssertEqual(plan.benefits.count, 1)
    XCTAssertEqual(plan.benefits.first?.title, "1,000 credits")
    XCTAssertEqual(plan.benefits.first?.description, "Every month")
    XCTAssertNotNil(plan.benefits.first?.icon)

    let ints = try XCTUnwrap(SubscriptionPlan.from(IntPlan(id: "Go", label: "Go", amount: 5, disabled: true)))
    XCTAssertEqual(ints.amount, 5)
    XCTAssertNil(ints.heroTitle)
    XCTAssertTrue(ints.disabled)

    let own = SubscriptionPlan(id: "Free", label: "Free", price: "Free")
    XCTAssertEqual(SubscriptionPlan.from(own)?.price, "Free")
    XCTAssertNil(SubscriptionPlan.from("not a plan"))
  }

  func testOptionsAsEmitted() {
    var pressed = false
    let cards: [AppPlan] = [AppPlan(id: "Free", label: "Free", subtitle: "", price: "Free", benefits: [])]
    let options = SubscriptionPlansOptions.with { o1 in
      o1.productName = "Oxy One"
      o1.heroBackground = AnyView(Text("art"))
      o1.plans = cards.map { $0 }
      o1.selectorLabel = "Choose a plan"
      o1.controls = AnyView(Text("controls"))
      o1.terms = AnyView(Text("terms"))
      o1.primaryAction = .with { o2 in o2.label = "Unavailable"; o2.disabled = true; o2.onPress = {
      } }
      o1.moreBenefits = .with { o2 in o2.label = "More"; o2.onPress = {
        pressed = true
      } }
    }
    XCTAssertEqual(options.plans.count, 1)
    XCTAssertEqual(options.primaryAction?.label, "Unavailable")
    XCTAssertEqual(options.heroBackgroundHeight, 260)
    options.moreBenefits?.onPress?()
    XCTAssertTrue(pressed)
    _ = SubscriptionPlans(.constant("Free"), options)
  }

  func testPurchaseActionIsOffWithoutAnEnabledPlan() {
    let action = SubscriptionAction(label: "Buy")
    let plan = SubscriptionPlan(id: "Pro", label: "Pro")
    XCTAssertTrue(SubscriptionPlans.actionOff(chosen: nil, action: action))
    XCTAssertFalse(SubscriptionPlans.actionOff(chosen: plan, action: action))
    XCTAssertTrue(SubscriptionPlans.actionOff(chosen: SubscriptionPlan(id: "Pro", label: "Pro", disabled: true), action: action))
    XCTAssertTrue(SubscriptionPlans.actionOff(chosen: plan, action: SubscriptionAction(label: "Buy", loading: true)))
  }

  func testPlanAmountInItsCurrency() {
    XCTAssertEqual(formatPlanAmount(9.99, currency: "USD", locale: "en-US"), "$9.99")
    XCTAssertEqual(formatPlanAmount(12, currency: "EUR", locale: "en-US"), "€12.00")
  }
}
#endif
