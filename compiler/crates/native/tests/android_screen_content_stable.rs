//! A screen's content keeps its place in the composition while its chrome changes.

/// The screen's bottom toolbar hides while the keyboard is up. The content was composed in one branch with the toolbar and in another
/// without it, so the keyboard leaving composed the content anew: Mention's Search field focused itself again (`.autoFocus()`), raised
/// the keyboard, which hid the toolbar and composed it anew once more. The chrome's layers call the content once, in one place.
#[test]
fn the_screen_chrome_composes_its_content_in_one_place() {
    let chrome = include_str!("../../../../runtime/android/so/oxy/bloom/ui/Chrome.kt");
    let start = chrome.find("private fun ScreenChromeLayers(").expect("ScreenChromeLayers");
    let end = start + chrome[start..].find("\nprivate object BottomToolbarSlot").expect("its end");
    let layers = &chrome[start..end];
    let layout = layers.find("Layout(content = {").expect("the layers' Layout");
    assert_eq!(
        layers[layout..].matches("content()").count(),
        1,
        "the content is called once in the layers' Layout, whatever the bottom toolbar does"
    );
}
