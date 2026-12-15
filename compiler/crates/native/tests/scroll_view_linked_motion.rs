//! The Android runtime shipped with a compiled app must give a ScrollView's descendants the
//! same live offset as its screen chrome. Nested scrolls override an enclosing list's offset.

#[test]
fn a_scroll_view_provides_its_own_offset_to_the_content() {
    let views = include_str!("../../../../runtime/android/so/oxy/bloom/ui/Views.kt");
    let scroll = views.split_once("fun ScrollView(").unwrap().1;
    let (scroll, _) = scroll.split_once("\n}\n").unwrap();
    let (_, local) = scroll
        .split_once("CompositionLocalProvider(LocalScrollOffset provides offset)")
        .expect("scroll-linked content reads the nearest scroll");
    assert!(local.contains("ScrollGlassViewport(Modifier.fillMaxSize().then(followEnd))"));
    assert!(local.contains("viewport.pageViewport(page).verticalScroll(scrolled, events)"));
    assert!(local.contains("content = content"));
    assert!(scroll.contains("val source = rememberStackSource(offset)"));
    assert!(scroll.contains("remember(scrolled) { ScrollOffset { scrolled.value.toFloat() } }"));
}
