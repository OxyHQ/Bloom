import ExpoModulesCore
import UIKit

public final class BloomGlassSheetMorphModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BloomGlassSheetMorph")
    View(BloomGlassSheetMorphView.self) {
      Events("onSheetCaptured", "onSheetProgress", "onSheetSettled", "onSheetUnavailable")
      Prop("sourceTag") { (view: BloomGlassSheetMorphView, tag: Int) in view.sourceTag = tag }
      Prop("targetTag") { (view: BloomGlassSheetMorphView, tag: Int) in view.targetTag = tag }
      Prop("expanded") { (view: BloomGlassSheetMorphView, expanded: Bool) in view.expanded = expanded }
      Prop("dark") { (view: BloomGlassSheetMorphView, dark: Bool) in view.dark = dark }
      Prop("radius") { (view: BloomGlassSheetMorphView, radius: CGFloat) in view.radius = radius }
      Prop("originTint") { (_: BloomGlassSheetMorphView, _: UIColor) in }
      Prop("sheetTint") { (_: BloomGlassSheetMorphView, _: UIColor) in }
      OnViewDidUpdateProps { (view: BloomGlassSheetMorphView) in view.prepare() }
    }
  }
}

/**
 * UIKit owns the matched presentation from the actual Fabric trigger. A short-lived
 * snapshot keeps the live sheet, scroll responder, text input and accessibility tree
 * in their original React hierarchy. Once UIKit settles, the original sheet takes
 * over in the same bounds; its scroll position and first responder survive closing.
 */
final class BloomGlassSheetMorphView: ExpoView {
  var sourceTag = 0
  var targetTag = 0
  var expanded = true
  var dark = false
  var radius: CGFloat = 0
  let onSheetCaptured = EventDispatcher()
  let onSheetProgress = EventDispatcher()
  let onSheetSettled = EventDispatcher()
  let onSheetUnavailable = EventDispatcher()

  private weak var source: UIView?
  private weak var target: UIView?
  private var transient: UIViewController?
  private var preparing = false
  private var settledOpen = false
  private var failed = false
  private var earliestAttempt: CFTimeInterval?
  private var sourceAlpha: CGFloat = 1
  private var probe: UIView?
  private var displayLink: CADisplayLink?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      clear()
    } else {
      prepare()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    prepare()
  }

  func prepare() {
    guard window != nil, !preparing, transient == nil, !failed, expanded != settledOpen,
          sourceTag != 0, targetTag != 0 else { return }
    preparing = true
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      self.preparing = false
      guard self.window != nil, self.transient == nil, self.expanded != self.settledOpen else { return }
      #if compiler(>=6.0)
      if #available(iOS 18.0, *), !UIAccessibility.isReduceMotionEnabled {
        self.start()
      } else { self.fallback() }
      #else
      self.fallback()
      #endif
    }
  }

  #if compiler(>=6.0)
  @available(iOS 18.0, *)
  private func start() {
    guard let window,
          let source = appContext?.findView(withTag: sourceTag, ofType: UIView.self),
          let target = appContext?.findView(withTag: targetTag, ofType: UIView.self),
          source.window === window, target.window === window, !target.bounds.isEmpty,
          var presenter = window.rootViewController else { return retry() }
    while let next = presenter.presentedViewController { presenter = next }
    guard presenter.viewIfLoaded?.window != nil, !presenter.isBeingDismissed, !presenter.isBeingPresented
    else { return retry() }
    earliestAttempt = nil
    if self.source !== source {
      self.source?.alpha = sourceAlpha
      sourceAlpha = source.alpha
      self.source = source
    }
    self.target = target
    target.alpha = 1
    target.layoutIfNeeded()
    guard let copy = target.snapshotView(afterScreenUpdates: true) else { return fallback() }
    let frame = target.convert(target.bounds, to: window)
    target.alpha = 0
    let image = UIViewController()
    image.loadViewIfNeeded()
    image.view.backgroundColor = .clear
    image.view.frame = window.bounds
    copy.frame = frame
    image.view.addSubview(copy)
    image.modalPresentationStyle = .overFullScreen
    image.isModalInPresentation = true
    image.overrideUserInterfaceStyle = dark ? .dark : .light
    let options = UIViewController.Transition.ZoomOptions()
    options.dimmingColor = .clear
    options.interactiveDismissShouldBegin = { _ in false }
    options.alignmentRectProvider = { [weak copy] context in
      guard let copy else { return nil }
      return copy.convert(copy.bounds, to: context.zoomedViewController.view)
    }
    image.preferredTransition = .zoom(options: options) { [weak self] _ in
      guard let self else { return nil }
      return self.appContext?.findView(withTag: self.sourceTag, ofType: UIView.self)
    }
    transient = image
    let opening = expanded
    source.alpha = sourceAlpha
    if opening {
      onSheetCaptured()
      presenter.present(image, animated: true) { [weak self, weak image] in
        guard let self, let image, self.transient === image else { return }
        self.target?.alpha = 1
        self.source?.alpha = 0
        image.dismiss(animated: false) { [weak self] in self?.finish(true) }
      }
      watch(image, opening: true)
    } else {
      presenter.present(image, animated: false) { [weak self, weak image] in
        guard let self, let image, self.transient === image else { return }
        image.dismiss(animated: true) { [weak self] in self?.finish(false) }
        self.watch(image, opening: false)
      }
    }
  }

  #endif

  private func retry() {
    let first = earliestAttempt ?? CACurrentMediaTime()
    earliestAttempt = first
    guard CACurrentMediaTime() - first < 1 else { return fallback() }
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.0 / 60) { [weak self] in self?.prepare() }
  }

  // Sample UIKit's own transition for the surrounding Bloom backdrop; there is no second animation clock.
  private func watch(_ controller: UIViewController, opening: Bool) {
    guard let coordinator = controller.transitionCoordinator else { return }
    let sample = UIView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
    sample.isUserInteractionEnabled = false
    sample.backgroundColor = .clear
    sample.alpha = opening ? 0 : 1
    controller.view.addSubview(sample)
    probe = sample
    coordinator.animate(alongsideTransition: { _ in sample.alpha = opening ? 1 : 0 })
    let link = CADisplayLink(target: self, selector: #selector(sampleProgress))
    displayLink = link
    link.add(to: .main, forMode: .common)
  }

  @objc private func sampleProgress() {
    guard let probe, let opacity = probe.layer.presentation()?.opacity else { return }
    onSheetProgress(["progress": Double(opacity)])
  }

  private func stopSampling() {
    displayLink?.invalidate()
    displayLink = nil
    probe?.removeFromSuperview()
    probe = nil
  }

  private func finish(_ open: Bool) {
    stopSampling()
    transient = nil
    settledOpen = open
    source?.alpha = open ? 0 : sourceAlpha
    target?.alpha = open ? 1 : 0
    onSheetProgress(["progress": open ? 1.0 : 0.0])
    if expanded == open { onSheetSettled(["expanded": open]) }
    else { prepare() }
  }

  private func fallback() {
    failed = true
    clear()
    onSheetUnavailable([:])
  }

  private func clear() {
    let current = transient
    transient = nil
    stopSampling()
    current?.dismiss(animated: false)
    source?.alpha = sourceAlpha
    target?.alpha = 1
  }
}
