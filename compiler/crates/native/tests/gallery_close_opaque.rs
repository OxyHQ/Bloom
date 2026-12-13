//! The media viewer (`Gallery`) is opaque and has a Close control on every host (a real-device QA pass: the page's text read through its
//! see-through scrim, and nothing on screen said how to leave it). The backdrop is the media's canvas (the theme's background in the `page`
//! style); the top row holds Close at its start and Share at its end. The web's is held by `runtime/web/src/__tests__/gallery.test.ts`.

fn read(path: &str) -> String {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join(path);
    std::fs::read_to_string(&at).unwrap_or_else(|e| panic!("{}: {e}", at.display()))
}

#[test]
fn android_viewer_is_opaque_and_closes_from_its_top_row() {
    let gallery = read("../../../runtime/android/so/oxy/bloom/ui/Gallery.kt");
    assert!(
        gallery.contains(".background(if (opaque) Colors.background else MediaTokens.canvas)"),
        "the backdrop is not opaque"
    );
    assert!(!gallery.contains("bloomBackdrop"), "the see-through scrim is back");
    assert!(!gallery.contains("BloomWindowBlur("), "an opaque viewer blurs nothing behind it");
    assert!(
        gallery.contains("content = { Icon(Icons.close) },\n          onPress = dismiss,"),
        "no Close control"
    );
    assert!(
        gallery.contains("horizontalArrangement = Arrangement.SpaceBetween"),
        "Close and Share are not one row"
    );
}

#[test]
fn swiftui_viewer_is_opaque_and_closes_from_its_top_row() {
    let gallery = read("../../../runtime/ios/Sources/BloomUI/Nodes/Gallery.swift");
    assert!(
        gallery.contains("let canvas = GlassTokens.mediaCanvas"),
        "the backdrop is not the media's canvas"
    );
    assert!(!gallery.contains("BloomBackdrop(progress: progress)"), "the see-through scrim is back");
    assert!(gallery.contains("Button(Icon(.close))"), "no Close control");
    assert!(gallery.contains(".bloomOnPress { close() }"), "Close does not close");
    assert!(!gallery.contains("Spacer("), "a spacer box in the top row");
}
