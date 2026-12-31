// `.fullScreenCover($open, Gallery(items))` on SwiftUI: the kit's `ZoomableMediaGallery` (`ZoomableMediaGalleryBase.tsx`, its
// `constants.ts`), as Android's `Gallery.kt` (`GalleryCover`) and the DOM's `gallery.ts` draw it. One page per picture in a pager,
// the picture fitted to the available space. A tap shows or hides details in adaptive mode, a vertical drag closes the viewer
// (the backdrop fading over 0.3, the picture shrinking towards half over 0.5), two fingers zoom it between 1 and 3 and one pans it
// while zoomed. The toolbar holds Close and Share. Adaptive albums use its centre for the current title and position,
// leaving just the strip or dots below. A single photo's caption wraps below it. The backdrop covers the presenting screen.
//
// The viewer fades in at the centre and shrinks and fades out there (the kit's flight without a thumbnail rect); the flight out of
// the pressed thumbnail (Android's `GallerySources`) is not drawn here. `GalleryMedia` is the standard library's
// (`stdlib/Bloom/Gallery.bloom`).
#if canImport(SwiftUI)
import SwiftUI
import Bloom
#if canImport(UIKit)
import UIKit
#endif

/// A picture of the media viewer (the kit's `GalleryImage`).
public struct GalleryMedia: Equatable, Hashable, Sendable {
  /// The picture shown full screen.
  public let uri: String
  /// A smaller copy already on screen (a feed's thumbnail), shown until `uri` has loaded.
  public var previewUri: String?
  /// The author's description: the caption over the indicator, and the picture's name for assistive technology.
  public var alt: String?
  /// Width over height, when known before the picture loads.
  public var aspectRatio: Double?
  /// What Share hands the share sheet: a link to what holds the picture (a post's); none shares `uri`.
  public var shareUrl: String?

  public init(uri: String, previewUri: String? = nil, alt: String? = nil, aspectRatio: Double? = nil, shareUrl: String? = nil) {
    self.uri = uri
    self.previewUri = previewUri
    self.alt = alt
    self.aspectRatio = aspectRatio
    self.shareUrl = shareUrl
  }
}

/// The viewer's numbers (`constants.ts`, `Gallery.kt`) and its pure geometry.
enum GalleryMetrics {
  static let fitFraction = 0.9
  static let maxDragFraction = 0.3
  static let scaleDragFraction = 0.5
  static let minDragScale = 0.5
  static let dismissFraction = 0.15
  static let maxZoom = 3.0
  static let zoomSnapThreshold = 1.1
  static let zoomPanDamping = 0.8
  static let zoomPanMaxBase = 100.0
  /// `OPACITY_DURATION`: the fade at the centre, and the whole flight with the animations off.
  static let opacitySeconds = 0.2
  /// `DEFAULT_ASPECT_RATIO`.
  static let defaultRatio = 4.0 / 3.0

  /// A corner token as points: a rung of `Radius` its value, a number itself; 12 by default (`full` is a capsule, `isCircle`).
  static func cornerPoints(_ corner: String) -> Double {
    if let points = Double(corner) { return points }
    switch corner {
    case "none": return 0
    case "2xs": return 2
    case "xs": return 4
    case "sm": return 8
    case "lg": return 16
    case "xl": return 20
    case "2xl": return 24
    case "3xl": return 28
    default: return 12
    }
  }

  static func isCircle(_ corner: String) -> Bool { corner == "full" || corner == "infinite" }

  /// The picture's ratio, width over height (`itemRatio`).
  static func ratio(of item: GalleryMedia) -> Double {
    guard let ratio = item.aspectRatio, ratio > 0, ratio.isFinite else { return defaultRatio }
    return ratio
  }

  static let adaptiveFitFraction = 0.96

  static func fitted(ratio: Double, width: Double, height: Double, adaptive: Bool = false) -> CGSize {
    let w = max(0, min(width, height * ratio)) * (adaptive ? adaptiveFitFraction : fitFraction)
    return CGSize(width: w, height: w / ratio)
  }

  /// Keep the picture centred unless it meets the toolbar or the details. The
  /// pager's coordinates and the fit fraction do not change on a tap.
  static func picture(ratio: Double, canvas: CGSize, adaptive: Bool, top: CGFloat, bottom: CGFloat) -> CGRect {
    let full = fitted(ratio: ratio, width: canvas.width, height: canvas.height, adaptive: adaptive)
    let inset = adaptive && canvas.height - top - bottom >= 104
    let shown = inset ? min(full.height, canvas.height - top - bottom) : full.height
    let margin = (canvas.height - shown) / 2
    let offset = inset ? max(top - margin, 0) - max(bottom - margin, 0) : 0
    let width = shown < full.height ? shown * ratio : full.width
    return CGRect(x: (canvas.width - width) / 2, y: margin + offset, width: width, height: shown)
  }

  /// The picture's scale as it is dragged `dragY` on a viewer `height` tall: down to half over half the height.
  static func dragScale(dragY: Double, height: Double) -> Double {
    max(1 - abs(dragY) / (max(height, 1) * scaleDragFraction), minDragScale)
  }

  /// The backdrop's opacity: its fade, dimmed by the drag over 0.3 of the height.
  static func backdrop(fade: Double, dragY: Double, height: Double) -> Double {
    let drag = min(max(1 - abs(dragY) / (max(height, 1) * maxDragFraction), 0), 1)
    return fade * drag
  }

  // One reversible timeline. The buttons crossfade in place. The gallery's
  // text waits until the presenting screen's text is fully covered.
  private static let covered = 0.8
  static func canvasAlpha(_ progress: Double) -> Double { min(1, max(0, progress / covered)) }
  static func detailsAlpha(_ progress: Double) -> Double { min(1, max(0, (progress - covered) / (1 - covered))) }

  /// Whether a drag let go at `dragY` closes the viewer.
  static func dismisses(dragY: Double, height: Double) -> Bool { abs(dragY) > height * dismissFraction }

  /// The counter pill's text (`"2 / 5"`).
  static func counter(page: Int, count: Int) -> String { "\(page + 1) / \(count)" }

  /// The pan while zoomed: damped and held within 100 points a zoom step.
  static func pan(_ base: CGSize, by translation: CGSize, zoom: Double) -> CGSize {
    let limit = zoomPanMaxBase * zoom
    let x = Double(base.width) + Double(translation.width) * zoomPanDamping
    let y = Double(base.height) + Double(translation.height) * zoomPanDamping
    return CGSize(width: min(max(x, -limit), limit), height: min(max(y, -limit), limit))
  }

  /// Measure the footer as a unit, independent of the caption's line count or the type of marks.
  static let footerInset: CGFloat = 48
  static let footerSpacing: CGFloat = 10
}

/// The media viewer: `items` from `.page($page)` (the first by default), each turn written back to it. A tap, a drag or Back flies it
/// out and then closes the cover it is presented in.
public struct Gallery: View {
  private var words = GalleryWords()
  let items: [GalleryMedia]
  var pageBinding: Binding<Int>?
  var corner = "12"
  var thumbnails = false
  @Environment(\.adaptiveGalleries) private var defaultAdaptive
  private var requestedStyle: Tokens.GalleryStyle?
  private var toolbar: Binding<Bool>?

  public init(_ items: [GalleryMedia]) { self.items = items }

  /// Localize the viewer without changing a photo's own alternative text.
  public func labels(
    close: String? = nil, share: String? = nil, previous: String? = nil, next: String? = nil,
    goTo: ((Int, Int) -> String)? = nil
  ) -> Self {
    var copy = self
    copy.words = GalleryWords(close: close, share: share, previous: previous, next: next, goTo: goTo)
    return copy
  }

  /// `.page($page)`: the picture it opens on, and the one in front as it turns.
  public func page(_ value: Binding<Int>) -> Self { var g = self; g.pageBinding = value; return g }
  /// `.mediaCorner(.full)`: the pictures' corner (`full` a capsule).
  public func mediaCorner(_ token: Tokens.CornerRadius) -> Self { var g = self; g.corner = token.rawValue; return g }
  /// `.mediaCorner("15")`: the pictures' corner in points.
  public func mediaCorner(_ points: String) -> Self { var g = self; g.corner = points; return g }
  public func mediaCorner(_ points: Double) -> Self { var g = self; g.corner = String(points); return g }
  /// `.pageIndicator(.thumbnails)`: a strip of the pictures in place of the dots.
  public func pageIndicator(_ indicator: Tokens.GalleryIndicator) -> Self { var g = self; g.thumbnails = indicator == .thumbnails; return g }
  /// `.style(.page)`: the theme's background behind the pictures in place of the scrim.
  /// Touch presentations of an adaptive gallery keep the presenting page behind the material.
  public func style(_ style: Tokens.GalleryStyle) -> Self {
    var gallery = self
    gallery.requestedStyle = style
    return gallery
  }

  fileprivate func covering(_ toolbar: Binding<Bool>) -> Self {
    var copy = self
    copy.toolbar = toolbar
    return copy
  }

  public var body: some View {
    let adaptive = requestedStyle == .adaptive || (requestedStyle == nil && defaultAdaptive)
    let themed = adaptive || requestedStyle == .page
    Group {
      if items.isEmpty {
        SwiftUI.Color.clear
      } else {
        GalleryViewer(items: items, start: pageBinding?.wrappedValue ?? 0, pageBinding: pageBinding, corner: corner,
          thumbnails: thumbnails, themed: themed, adaptive: adaptive, words: words, toolbar: toolbar)
      }
    }
    // For a dark media canvas, give the controls light ink even on a light page.
    .bloomWhen(requestedStyle != .page) { $0.bloomColorScope(scheme: .dark) }
    .presentationBackground(.clear)
  }
}

#if os(iOS)
extension View {
  /// Gallery animates its own entrance and exit. Only the presentation of its
  /// transparent window skips the system slide, not the photo or the presenter.
  public func bloomFullScreenCover(_ isPresented: Binding<Bool>, _ gallery: Gallery) -> some View {
    modifier(GalleryPresentation(isPresented: isPresented, gallery: gallery))
  }
}

private struct GalleryPresentation: ViewModifier {
  @Binding var isPresented: Bool
  let gallery: Gallery
  @State private var covered = false

  func body(content: Content) -> some View {
    content.transaction({ $0.disablesAnimations = true }) { base in
      base.fullScreenCover(isPresented: $isPresented, onDismiss: { covered = false }) {
        gallery.covering($covered)
      }
    }
    .bloomCoversBottomToolbar(isPresented && covered)
  }
}
#endif

/// Split the animated value on each frame, including a drag that reverses.
private struct GalleryFade: ViewModifier, Animatable {
  nonisolated var animatableData: Double
  let canvas: Bool

  func body(content: Content) -> some View {
    content.opacity(canvas ? GalleryMetrics.canvasAlpha(animatableData) : GalleryMetrics.detailsAlpha(animatableData))
  }
}

private struct GalleryWords {
  var close: String?
  var share: String?
  var previous: String?
  var next: String?
  var goTo: ((Int, Int) -> String)?
}

private struct GalleryViewer: View {
  let words: GalleryWords
  let items: [GalleryMedia]
  let pageBinding: Binding<Int>?
  let corner: String
  let thumbnails: Bool
  let themed: Bool
  let adaptive: Bool
  let covering: Binding<Bool>?
  @State private var hideDetails = false
  @State private var headerHeight: CGFloat = 0
  @State private var footerHeight: CGFloat = 0

  @State private var current: Int?
  @State private var zoom = 1.0
  @State private var zoomBase = 1.0
  @State private var pan = CGSize.zero
  @State private var panBase = CGSize.zero
  @State private var dragY = 0.0
  @State private var dragVertical: Bool?
  /// The backdrop's fade, a sheet's.
  @State private var fade = 0.0
  /// The picture's own opacity: faded in and out at the centre.
  @State private var mediaAlpha = 0.0
  /// The kit's `flight`: 0 away, 1 the picture where the drag has it.
  @State private var flight = 0.0
  @State private var fallbackScale = 1.0
  @State private var closing = false
  @State private var settled = false
  @Environment(\.dismiss) private var dismiss
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  // Reanimated's springs (`OPEN_SPRING`, `CLOSE_SPRING`, `SNAP_BACK_SPRING`).
  private static let openSpring = Animation.interpolatingSpring(mass: 0.4, stiffness: 400, damping: 18)
  private static let closeSpring = Animation.interpolatingSpring(mass: 0.35, stiffness: 450, damping: 22)
  private static let snapBackSpring = Animation.interpolatingSpring(mass: 0.4, stiffness: 400, damping: 20)

  init(items: [GalleryMedia], start: Int, pageBinding: Binding<Int>?, corner: String, thumbnails: Bool, themed: Bool,
    adaptive: Bool, words: GalleryWords, toolbar: Binding<Bool>?) {
    self.covering = toolbar
    self.words = words
    self.items = items
    self.pageBinding = pageBinding
    self.corner = corner
    self.thumbnails = thumbnails
    self.themed = themed
    self.adaptive = adaptive
    _current = State(initialValue: min(max(start, 0), items.count - 1))
  }

  private var page: Int { min(max(current ?? 0, 0), items.count - 1) }
  private var ink: SwiftUI.Color { themed ? palette.color(BloomColor(.foreground)) : .white }
  private var inkColor: BloomColor { themed ? BloomColor(.foreground) : BloomColor(red: 1, green: 1, blue: 1) }
  private var scrim: SwiftUI.Color { palette.color(BloomColor(.mediaScrim)) }
  private var adaptivePortrait: Bool { adaptive && GalleryMetrics.ratio(of: items[page]) < 1 }
  private var interactive: Bool { zoom <= 1 && !closing && settled }

  var body: some View {
    GeometryReader { proxy in
      let height = Double(proxy.size.height)
      let chrome = GalleryMetrics.backdrop(fade: fade, dragY: dragY, height: height)
      let scale = fallbackScale + (GalleryMetrics.dragScale(dragY: dragY, height: height) - fallbackScale) * flight
      SwiftUI.ZStack {
        backdrop(chrome)
        pager(insets: proxy.safeAreaInsets)
          // SwiftUI can retain the old horizontal offset after rotation even though
          // its scroll position still points at the selected page.
          .id(adaptive && proxy.size.width > proxy.size.height)
          .opacity(mediaAlpha)
          .scaleEffect(scale)
          .offset(y: dragY * flight)
          .simultaneousGesture(dismissDrag(height: height), including: interactive ? .all : .subviews)
        chromeLayer(size: proxy.size, progress: chrome)
          .opacity(chrome)
          .allowsHitTesting(!closing)
          .accessibilityHidden(closing)
      }
    }
    .onAppear(perform: open)
    .onChange(of: settled) { _, up in covering?.wrappedValue = up && !adaptive }
    .onChange(of: current) { _, next in
      zoom = 1
      zoomBase = 1
      pan = .zero
      panBase = .zero
      if let next { pageBinding?.wrappedValue = next }
    }
  }

  // MARK: Backdrop

  @ViewBuilder private func backdrop(_ progress: Double) -> some View {
    Group {
      if adaptive {
        BloomBackdrop(progress: 1, protectContent: true)
      } else if themed {
        palette.color(BloomColor(.background)).ignoresSafeArea()
      } else {
        // The media's canvas (`spec.glass.media`, the web's `--media-canvas`), opaque in every scheme.
        let canvas = GlassTokens.mediaCanvas
        SwiftUI.Color(red: canvas.red, green: canvas.green, blue: canvas.blue).ignoresSafeArea()
      }
    }
    .modifier(GalleryFade(animatableData: progress, canvas: true))
    .contentShape(Rectangle())
    .onTapGesture { close() }
  }

  // MARK: Pager

  private func pager(insets: SwiftUI.EdgeInsets) -> some View {
    SwiftUI.ScrollView(.horizontal) {
      LazyHStack(spacing: 0) {
        ForEach(items.indices, id: \.self) { index in
          picture(index, insets: insets).containerRelativeFrame([.horizontal, .vertical])
        }
      }
      .scrollTargetLayout()
    }
    .scrollTargetBehavior(.paging)
    .scrollPosition(id: $current)
    .scrollIndicators(.hidden)
    .scrollDisabled(!interactive)
    .ignoresSafeArea()
  }

  private func picture(_ index: Int, insets: SwiftUI.EdgeInsets) -> some View {
    let item = items[index]
    let active = index == page
    return GeometryReader { geo in
      let frame = GalleryMetrics.picture(
        ratio: GalleryMetrics.ratio(of: item), canvas: geo.size, adaptive: adaptive,
        top: insets.top + headerHeight + GalleryMetrics.footerSpacing,
        bottom: insets.bottom + (hideDetails ? 0 : footerHeight) + GalleryMetrics.footerSpacing)
      let fit = frame.size
      SwiftUI.ZStack {
        if let preview = item.previewUri, preview != item.uri {
          Image(preview).contentFit(.contain)
        }
        Image(item.uri, item.alt).contentFit(.contain)
      }
      .frame(width: fit.width, height: fit.height)
      .clipShape(pictureShape(fit))
      .scaleEffect(active ? zoom : 1)
      .offset(x: active ? pan.width * zoom : 0, y: active ? pan.height * zoom : 0)
      .gesture(zoomGesture, including: active && !closing ? .all : .subviews)
      .simultaneousGesture(zoomPan, including: active && zoom > 1 ? .all : .subviews)
      .offset(y: frame.midY - geo.size.height / 2)
      .frame(width: geo.size.width, height: geo.size.height)
      .contentShape(Rectangle())
      .onTapGesture {
        guard interactive else { return }
        if adaptive {
          withAnimation(reduceMotion ? nil : .easeInOut(duration: GalleryMetrics.opacitySeconds)) {
            hideDetails.toggle()
          }
        } else { close() }
      }
    }
  }

  private func pictureShape(_ fit: CGSize) -> AnyShape {
    if GalleryMetrics.isCircle(corner) { return AnyShape(Capsule()) }
    let radius = min(GalleryMetrics.cornerPoints(corner), Double(min(fit.width, fit.height)) / 2)
    return AnyShape(RoundedRectangle(cornerRadius: CGFloat(radius), style: .circular))
  }

  // MARK: Gestures

  /// Two fingers zoom between 1 and 3; let go under 1.1 it snaps back.
  private var zoomGesture: some Gesture {
    MagnifyGesture()
      .onChanged { value in zoom = min(max(zoomBase * Double(value.magnification), 1), GalleryMetrics.maxZoom) }
      .onEnded { _ in
        if zoom < GalleryMetrics.zoomSnapThreshold {
          zoom = 1
          pan = .zero
          panBase = .zero
        }
        zoomBase = zoom
      }
  }

  /// One finger pans the zoomed picture, damped and held.
  private var zoomPan: some Gesture {
    DragGesture()
      .onChanged { value in pan = GalleryMetrics.pan(panBase, by: value.translation, zoom: zoom) }
      .onEnded { _ in panBase = pan }
  }

  /// A vertical drag moves the picture and dims the backdrop; past 0.15 of the height it closes, short of it it springs back.
  private func dismissDrag(height: Double) -> some Gesture {
    DragGesture(minimumDistance: 10)
      .onChanged { value in
        if dragVertical == nil { dragVertical = abs(value.translation.height) > abs(value.translation.width) }
        guard dragVertical == true, interactive || dragY != 0 else { return }
        dragY = Double(value.translation.height)
      }
      .onEnded { _ in
        defer { dragVertical = nil }
        guard dragVertical == true else { return }
        if GalleryMetrics.dismisses(dragY: dragY, height: height) {
          close()
        } else {
          withAnimation(Self.snapBackSpring) { dragY = 0 }
        }
      }
  }

  // MARK: Chrome

  private var toolbarDetails: Bool { adaptive && items.count > 1 }
  private var description: String { items[page].alt?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "" }
  private var position: String { GalleryMetrics.counter(page: page, count: items.count) }

  private var toolbar: TopToolbar {
    TopToolbar(toolbarDetails ? (description.isEmpty ? position : description) : "")
      .bloomSubtitle(toolbarDetails && !description.isEmpty ? position : nil)
      .titleAlign(.center)
      .titleAppearance(.plain)
      .bloomNavigationBarBackButtonHidden()
      .bloomScrollEdge(adaptive ? .always : .none)
      .bloomToolbarLeading {
        Button(Icon(.close))
          .style(.glass).tint(.neutral).shape(.circle).iconOnly()
          .bloomLabel(words.close ?? String.common(.closeMediaViewer))
          .bloomOnPress { close() }
      }
      .bloomToolbar {
        Button(Icon(.share))
          .style(.glass).tint(.neutral).shape(.circle).iconOnly()
          .bloomLabel(words.share ?? String.common(.share))
          .bloomOnPress {
            guard settled else { return }
            let item = items[page]
            GalleryShare.present(item.shareUrl ?? item.uri)
          }
      }
  }

  @ViewBuilder private var pageActions: some View {
    if page > 0 {
      SwiftUI.Button(words.previous ?? String.common(.previousItem)) {
        withAnimation(reduceMotion ? nil : .default) { current = page - 1 }
      }
    }
    if page + 1 < items.count {
      SwiftUI.Button(words.next ?? String.common(.nextItem)) {
        withAnimation(reduceMotion ? nil : .default) { current = page + 1 }
      }
    }
  }

  private func chromeLayer(size: CGSize, progress: Double) -> some View {
    SwiftUI.ZStack {
      let alt = description
      let compact = adaptivePortrait && size.width > size.height && size.height < 500
      let footer = compact ? AnyLayout(HStackLayout(spacing: GalleryMetrics.footerSpacing))
        : AnyLayout(VStackLayout(spacing: GalleryMetrics.footerSpacing))
      footer {
        if !toolbarDetails && !alt.isEmpty {
          Text(alt)
            .bloomFont(13)
            .bloomLeading(18)
            .bloomForeground(inkColor)
            .lineLimit(4)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .bloomWhen(themed) { $0.bloomMaterial(.glass(.regular), in: RoundedRectangle(cornerRadius: 20, style: .continuous)) }
            .bloomWhen(!themed) { $0.background(RoundedRectangle(cornerRadius: 12).fill(scrim)) }
            .frame(maxWidth: compact ? nil : 600)
            .padding(.horizontal, compact ? 0 : 24)
            .allowsHitTesting(false)
        }
        if items.count > 1 {
          if !toolbarDetails {
            Text(position)
              .bloomFont(13)
              .bloomWeight(.semibold)
              .bloomForeground(inkColor)
              .padding(.horizontal, 12)
              .padding(.vertical, 4)
              .bloomWhen(themed) { $0.bloomGlass() }
              .bloomWhen(!themed) { $0.background(Capsule().fill(scrim)) }
              .accessibilityActions { pageActions }
          }
          if thumbnails { strip } else { dots }
        }
      }
      .opacity(hideDetails ? 0 : 1)
      .modifier(GalleryFade(animatableData: progress, canvas: false))
      .allowsHitTesting(!hideDetails)
      .accessibilityHidden(hideDetails)
      .padding(.bottom, adaptive ? 12 : GalleryMetrics.footerInset)
      .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { footerHeight = $0 }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
      let header = toolbar
      TopToolbarRow(topToolbar: header, searchOpen: .constant(false), identity:
        header.identity
          .modifier(GalleryFade(animatableData: progress, canvas: false))
          .opacity(hideDetails ? 0 : 1)
          .accessibilityHidden(hideDetails)
          .accessibilityActions { pageActions },
        standaloneFill: BloomColor(.mediaScrim))
      .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { headerHeight = $0 }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
  }

  private var dots: some View {
    SwiftUI.HStack(spacing: 6) {
      ForEach(items.indices, id: \.self) { i in
        Circle().fill(i == page ? ink : ink.opacity(0.4)).frame(width: 7, height: 7)
      }
    }
    .allowsHitTesting(false)
  }

  private var strip: some View {
    let edge: CGFloat = 52
    let gap: CGFloat = 8
    let inset: CGFloat = 16
    // Keep a short strip centered without swallowing a pinch in the empty space on either side.
    let width = CGFloat(items.count) * (edge + gap) - gap + 2 * inset
    return SwiftUI.ScrollViewReader { scroll in
      SwiftUI.ScrollView(.horizontal) {
        SwiftUI.LazyHStack(spacing: gap) {
          ForEach(items.indices, id: \.self) { i in
            let item = items[i]
            Image(item.previewUri ?? item.uri)
              .contentFit(.cover)
              .frame(width: edge, height: edge)
              .clipShape(RoundedRectangle(cornerRadius: 8, style: .circular))
              .overlay(RoundedRectangle(cornerRadius: 8, style: .circular).strokeBorder(i == page ? ink : ink.opacity(0.25), lineWidth: 2))
              .contentShape(Rectangle())
              .onTapGesture { withAnimation(reduceMotion ? nil : .default) { current = i } }
              .id(i)
              .accessibilityAddTraits(i == page ? .isSelected : [])
              .accessibilityAddTraits(.isButton)
              .accessibilityLabel(words.goTo?(i + 1, items.count) ?? item.alt ?? GalleryMetrics.counter(page: i, count: items.count))
              .accessibilityValue(words.goTo == nil && item.alt != nil ? GalleryMetrics.counter(page: i, count: items.count) : "")
          }
        }
        .padding(.horizontal, inset)
      }
      .scrollIndicators(.hidden)
      .frame(maxWidth: adaptivePortrait ? width : nil)
      .frame(height: edge)
      .onAppear { scroll.scrollTo(page, anchor: .center) }
      .onChange(of: page) { _, index in
        withAnimation(reduceMotion ? nil : .default) { scroll.scrollTo(index, anchor: .center) }
      }
    }
  }

  // MARK: Open and close

  /// The open: the picture fades in at the centre while the backdrop fades in.
  private func open() {
    fallbackScale = 1
    withAnimation(.easeInOut(duration: GalleryMetrics.opacitySeconds)) { mediaAlpha = 1 }
    withAnimation(BloomMotion.sheetFade) { fade = 1 }
    let flightAnimation = reduceMotion ? Animation.easeInOut(duration: GalleryMetrics.opacitySeconds) : Self.openSpring
    withAnimation(flightAnimation, completionCriteria: .logicallyComplete) {
      flight = 1
    } completion: {
      if !closing { settled = true }
    }
  }

  /// Every close: the picture shrinks towards half and fades at the centre, the backdrop fades, then the cover goes.
  private func close() {
    guard !closing else { return }
    closing = true
    settled = false
    fallbackScale = reduceMotion ? GalleryMetrics.dragScale(dragY: dragY, height: 1_000) : GalleryMetrics.minDragScale
    withAnimation(.easeInOut(duration: GalleryMetrics.opacitySeconds)) { mediaAlpha = 0 }
    withAnimation(BloomMotion.sheetFade) { fade = 0 }
    let flightAnimation = reduceMotion ? Animation.easeInOut(duration: GalleryMetrics.opacitySeconds) : Self.closeSpring
    withAnimation(flightAnimation, completionCriteria: .logicallyComplete) {
      flight = 0
    } completion: {
      // The viewer has played its own exit: the cover goes without the system's slide.
      var transaction = Transaction()
      transaction.disablesAnimations = true
      withTransaction(transaction) { dismiss() }
    }
  }
}

/// Share's sheet: the system's activity sheet over the window in front.
enum GalleryShare {
  @MainActor static func present(_ link: String) {
    #if canImport(UIKit) && !os(watchOS)
    let item: Any = (PackedImage.url(link) ?? URL(string: link)) ?? link
    let sheet = UIActivityViewController(activityItems: [item], applicationActivities: nil)
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    guard let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow), var top = window.rootViewController else { return }
    while let presented = top.presentedViewController { top = presented }
    sheet.popoverPresentationController?.sourceView = top.view
    sheet.popoverPresentationController?.sourceRect = CGRect(x: top.view.bounds.maxX - 40, y: 40, width: 1, height: 1)
    top.present(sheet, animated: true)
    #endif
  }
}
#endif
