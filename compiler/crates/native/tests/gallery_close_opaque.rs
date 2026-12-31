//! Gallery keeps the text of the page behind the photo unreadable. Only an adaptive
//! viewer with blur may reveal its colours. Explicit page and dark canvases and
//! fallback presentations stay opaque. Close and Share use the toolbar slots.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

#[test]
fn android_viewer_protects_the_page_and_closes_from_its_top_row() {
    let gallery = read("../../../runtime/android/so/oxy/bloom/ui/Gallery.kt");
    assert!(
        gallery.contains("adaptive -> OverlayBackdrop.wash")
            && gallery.contains("pageStyle -> Colors.background")
            && gallery.contains("else -> MediaTokens.canvas")
            && gallery.contains("SurfaceContent(canvas)")
            && gallery.contains("if (blurred) OverlayBackdrop.fill else Colors.surfaceFill"),
        "the gallery must pass the selected surface to the shared backdrop"
    );
    let material = read("../../../runtime/android/so/oxy/bloom/ui/Material.kt");
    assert!(gallery.contains("adaptive && window != null && BloomWindowBlur(window, presenter)"));
    assert!(gallery.contains(".bloomBackdrop(backdropFill)"));
    assert!(gallery.contains("scrollEdge = if (adaptive) ScrollEdge.always"));
    assert!(!gallery.contains("ToolbarEdgeScrim("), "the toolbar already draws the gradient");
    assert!(gallery.contains("appearance = TitleAppearance.plain"));
    assert!(material.contains("removeCrossWindowBlurEnabledListener"));
    assert!(
        gallery.contains("TopToolbarIconButton(Icons.close, closeLabel ?: so.oxy.bloom.std.BloomWords.closeMediaViewer, dismiss)"),
        "the viewer needs a labelled Close action"
    );
    let (_, toolbar) = gallery.split_once("TopToolbar(").expect("the shared top toolbar");
    assert!(toolbar.contains("backHidden = true"));
    let (leading, trailing) = toolbar.split_once("toolbar = {").expect("trailing slot");
    assert!(leading.contains("leading = {") && leading.contains("Icons.close"));
    assert!(trailing.contains("TopToolbarIconButton(Icons.share,") && trailing.contains("shareUrl("));
    assert!(gallery.contains("LocalScreenBackdrop provides rememberScreenBackdrop(canvas)"));
    assert!(gallery.contains(".recordScreenBackdrop(scene)"));
    assert!(
        gallery.contains("LocalSheetDismiss provides null")
            && gallery.contains("LocalRootToolbarLeading provides null")
    );
    assert!(gallery.contains("if (thumb != null) withFrameNanos {}"), "give the thumbnail a frame to paint");
}

#[test]
fn swiftui_viewer_protects_the_page_and_closes_from_its_top_row() {
    let gallery = read("../../../runtime/ios/Sources/BloomUI/Nodes/Gallery.swift");
    assert!(
        gallery.contains("let canvas = GlassTokens.mediaCanvas"),
        "the backdrop is not the media's canvas"
    );
    assert!(gallery.contains("BloomBackdrop(progress: 1, protectContent: true)"));
    assert!(gallery.contains(".bloomScrollEdge(adaptive ? .always"));
    assert!(gallery.contains(".titleAppearance(.plain)"));
    assert!(!gallery.contains("BloomTopToolbarScrim("), "the toolbar already draws the gradient");
    assert!(gallery.contains("palette.color(BloomColor(.background)).ignoresSafeArea()"));
    assert!(gallery.contains(".modifier(GalleryFade(animatableData: progress, canvas: true))"));
    assert!(gallery.contains("TopToolbarRow(topToolbar: header,"));
    let (leading, trailing) = gallery.split_once(".bloomToolbar {").expect("shared trailing slot");
    assert!(leading.contains(".bloomToolbarLeading {") && leading.contains("Button(Icon(.close))"));
    assert!(trailing.contains("Button(Icon(.share))") && trailing.contains("GalleryShare.present("));
    assert!(gallery.contains(".bloomOnPress { close() }"), "Close does not close");
    assert!(!gallery.contains("Spacer("), "a spacer box in the top row");
}
