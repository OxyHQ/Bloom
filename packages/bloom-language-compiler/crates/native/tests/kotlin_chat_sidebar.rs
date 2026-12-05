//! A shell owns the two independent slots. Its input retains the binding to state in its parent.
#[test]
fn emits_mobile_chat_navigation_and_preserves_the_conversation_draft() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/chat-sidebar");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("AiChatShell({"), "{text}");
    assert!(text.contains("DemoPage(Binding({ draft }, { draft = it }),"), "{text}");
    assert!(text.contains("}, sidebar = {"), "{text}");
    assert!(text.contains("closeLabel = \"Close chats\", navOpen = Binding({ open }, { open = it })"), "{text}");
    assert!(text.contains("VirtualList(rows, row = { row ->"), "{text}");
}

/// `navOpen` as an option of the shell (an app wrote it so and the emitter refused it) is the same controlled state
/// as the `.navOpen` modifier.
#[test]
fn takes_the_open_state_as_an_option_of_the_shell() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/chat-sidebar-option");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("navOpen = Binding({ open }, { open = it })"), "{text}");
}
