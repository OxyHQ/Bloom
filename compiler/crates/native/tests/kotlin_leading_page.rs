//! `NavigationStack(leading:leadingOpen:)`: the page before the first tab (a camera before Home) and whether it is settled open.
mod scratch;

#[test]
fn a_stack_takes_a_leading_page_and_its_open_state() {
    let root = scratch::fixture("leading-page");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("leading = {"), "{text}");
    assert!(text.contains("Camera(cameraOpen)") || text.contains("Camera(open = cameraOpen)"), "{text}");
    assert!(text.contains("leadingOpen = Binding({ cameraOpen }, { cameraOpen = it })"), "{text}");
}
