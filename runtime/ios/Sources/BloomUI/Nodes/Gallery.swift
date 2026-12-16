// `.fullScreenCover($open, Gallery(items))` on SwiftUI: the kit's `ZoomableMediaGallery` (`ZoomableMediaGalleryBase.tsx`, its
// `constants.ts`), as Android's `Gallery.kt` (`GalleryCover`) and the DOM's `gallery.ts` draw it. One page per picture in a pager,
// the picture fitted to 0.9 of the screen at its corner; a tap closes it, a vertical drag past 0.15 of the screen's height closes it
// (the backdrop fading over 0.3, the picture shrinking towards half over 0.5), two fingers zoom it between 1 and 3 and one pans it
// while zoomed. Under it the "2 / 5" pill and the dots (or the strip), above them the alt text, and in the top row Close at its start
// and Share at its end. The backdrop is opaque, the media's canvas (the theme's background in the `page` style): nothing of the page
// shows through.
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

  /// The picture fitted to 0.9 of a `width` by `height` viewer at `ratio` (`fitForRatio`).
  static func fitted(ratio: Double, width: Double, height: Double) -> CGSize {
    var w = width * fitFraction
    var h = w / ratio
    if h > height * fitFraction {
      h = height * fitFraction
      w = h * ratio
    }
    return CGSize(width: max(0, w), height: max(0, h))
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

  /// The alt text's distance above the safe area: over the indicator with more than one picture.
  static func captionBottom(count: Int) -> Double { count > 1 ? 110 : 48 }
}

/// The media viewer: `items` from `.page($page)` (the first by default), each turn written back to it. A tap, a drag or Back flies it
/// out and then closes the cover it is presented in.
public struct Gallery: View {
  let items: [GalleryMedia]
  var pageBinding: Binding<Int>?
  var corner = "12"
  var thumbnails = false
  var opaque = false

  public init(_ items: [GalleryMedia]) { self.items = items }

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
  public func style(_ style: Tokens.GalleryStyle) -> Self { var g = self; g.opaque = style == .page; return g }

  public var body: some View {
    Group {
      if items.isEmpty {
        SwiftUI.Color.clear
      } else {
        GalleryViewer(items: items, start: pageBinding?.wrappedValue ?? 0, pageBinding: pageBinding, corner: corner, thumbnails: thumbnails, opaque: opaque)
      }
    }
    // The backdrop is the viewer's own, over the screen the cover is presented on.
    .presentationBackground(.clear)
  }
}

private struct GalleryViewer: View {
  let items: [GalleryMedia]
  let pageBinding: Binding<Int>?
  let corner: String
  let thumbnails: Bool
  let opaque: Bool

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

  init(items: [GalleryMedia], start: Int, pageBinding: Binding<Int>?, corner: String, thumbnails: Bool, opaque: Bool) {
    self.items = items
    self.pageBinding = pageBinding
    self.corner = corner
    self.thumbnails = thumbnails
    self.opaque = opaque
    _current = State(initialValue: min(max(start, 0), items.count - 1))
  }

  private var page: Int { min(max(current ?? 0, 0), items.count - 1) }
  private var ink: SwiftUI.Color { opaque ? palette.color(BloomColor(.foreground)) : .white }
  private var inkColor: BloomColor { opaque ? BloomColor(.foreground) : BloomColor(red: 1, green: 1, blue: 1) }
  private var scrim: SwiftUI.Color { palette.color(BloomColor(opaque ? .mutedFill : .mediaScrim)) }
  private var interactive: Bool { zoom <= 1 && !closing && settled }

  var body: some View {
    GeometryReader { proxy in
      let height = Double(proxy.size.height)
      let chrome = GalleryMetrics.backdrop(fade: fade, dragY: dragY, height: height)
      let scale = fallbackScale + (GalleryMetrics.dragScale(dragY: dragY, height: height) - fallbackScale) * flight
      SwiftUI.ZStack {
        backdrop(chrome)
        pager
          .opacity(mediaAlpha)
          .scaleEffect(scale)
          .offset(y: dragY * flight)
          .simultaneousGesture(dismissDrag(height: height), including: interactive ? .all : .subviews)
        if !closing {
          chromeLayer.opacity(chrome)
        }
      }
    }
    .onAppear(perform: open)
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
      if opaque {
        palette.color(BloomColor(.background)).opacity(progress).ignoresSafeArea()
      } else {
        // The media's canvas (`spec.glass.media`, the web's `--media-canvas`), opaque in every scheme.
        let canvas = GlassTokens.mediaCanvas
        SwiftUI.Color(red: canvas.red, green: canvas.green, blue: canvas.blue).opacity(progress).ignoresSafeArea()
      }
    }
    .contentShape(Rectangle())
    .onTapGesture { close() }
  }

  // MARK: Pager

  private var pager: some View {
    SwiftUI.ScrollView(.horizontal) {
      LazyHStack(spacing: 0) {
        ForEach(items.indices, id: \.self) { index in
          picture(index).containerRelativeFrame([.horizontal, .vertical])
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

  private func picture(_ index: Int) -> some View {
    let item = items[index]
    let active = index == page
    return GeometryReader { geo in
      let fit = GalleryMetrics.fitted(ratio: GalleryMetrics.ratio(of: item), width: Double(geo.size.width), height: Double(geo.size.height))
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
      .frame(width: geo.size.width, height: geo.size.height)
      .contentShape(Rectangle())
      .onTapGesture { if zoom <= 1 && settled { close() } }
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

  private var chromeLayer: some View {
    SwiftUI.ZStack {
      let alt = items[page].alt?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
      if !alt.isEmpty {
        // The alt text over the indicator: 110 above the safe area with one, 48 without.
        Text(alt)
          .bloomFont(13)
          .bloomLeading(18)
          .bloomForeground(inkColor)
          .lineLimit(4)
          .padding(.horizontal, 14)
          .padding(.vertical, 8)
          .background(RoundedRectangle(cornerRadius: 12, style: .circular).fill(scrim))
          .frame(maxWidth: 600)
          .padding(.horizontal, 24)
          .padding(.bottom, CGFloat(GalleryMetrics.captionBottom(count: items.count)))
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
          .allowsHitTesting(false)
      }
      if items.count > 1 {
        // The counter pill over the dots or the strip, 48 above the safe area, 10 apart.
        SwiftUI.VStack(spacing: 10) {
          Text(GalleryMetrics.counter(page: page, count: items.count))
            .bloomFont(13)
            .bloomWeight(.semibold)
            .bloomForeground(inkColor)
            .padding(.horizontal, 12)
            .padding(.vertical, 4)
            .background(Capsule().fill(scrim))
          if thumbnails { strip } else { dots }
        }
        .padding(.bottom, 48)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
      }
      // The top row, 16 in from the top corners: Close at its start, always (the viewer is closed by a press on what says so, not only
      // by a tap or a drag), and Share at its end: the picture's link (a post's, a profile's) through the system's sheet.
      SwiftUI.HStack {
        Button(Icon(.close))
          .style(.glass)
          .tint(.neutral)
          .shape(.circle)
          .iconOnly()
          .bloomLabel(String.common(.closeMediaViewer))
          .bloomOnPress { close() }
          // It takes the row's room, Share at the end of it.
          .frame(maxWidth: .infinity, alignment: .leading)
        Button(Icon(.upload2))
          .style(.glass)
          .tint(.neutral)
          .shape(.circle)
          .iconOnly()
          .bloomLabel(String.common(.share))
          .bloomOnPress {
            let item = items[page]
            GalleryShare.present(item.shareUrl ?? item.uri)
          }
      }
      .padding(.top, 16)
      .padding(.horizontal, 16)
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
    SwiftUI.ScrollView(.horizontal) {
      SwiftUI.HStack(spacing: 8) {
        ForEach(items.indices, id: \.self) { i in
          let item = items[i]
          Image(item.previewUri ?? item.uri)
            .contentFit(.cover)
            .frame(width: 52, height: 52)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .circular))
            .overlay(RoundedRectangle(cornerRadius: 8, style: .circular).strokeBorder(i == page ? ink : ink.opacity(0.25), lineWidth: 2))
            .contentShape(Rectangle())
            .onTapGesture { withAnimation { current = i } }
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(item.alt ?? GalleryMetrics.counter(page: i, count: items.count))
        }
      }
      .padding(.horizontal, 16)
    }
    .scrollIndicators(.hidden)
    .fixedSize(horizontal: false, vertical: true)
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
    let item: Any = URL(string: link) ?? link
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
