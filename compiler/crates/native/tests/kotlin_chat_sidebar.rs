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
    assert!(
        text.contains("closeLabel = \"Close chats\", navOpen = Binding({ open }, { open = it })"),
        "{text}"
    );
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

/// `.menuStyle(.sheet)` asks for the bottom sheet by name, on a menu and on a select; without it both open anchored.
#[test]
fn a_menu_and_a_select_take_the_sheet_style_by_name() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/menu-style");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert_eq!(text.matches("menuStyle = MenuStyle.sheet").count(), 2, "{text}");
}

/// `Submenu("Share") { … }.icon(…)` is a composable of the runtime, with its rows as the content: the glass menu reads them as a
/// level one deep, and a menu that is not the glass draws them under the title.
#[test]
fn a_submenu_is_a_row_with_rows_of_its_own() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/menu-submenu");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("Submenu(\"Share\""), "{text}");
    assert!(text.contains("Item(\"Email\""), "{text}");
}

/// `.tabBarStyle(.bare)` on a `NavigationStack(tabs:)` is the stack's own option: its bar is the bare one (no capsule, no labels).
#[test]
fn a_stack_takes_the_style_of_its_tab_bar() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/tab-bar-style");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("tabBarStyle = BottomBarStyle.bare"), "{text}");
}

/// `Tab(...).badge(.dot)` and `.badge(TabBadge.count(3).tinted(.info))` on a `NavigationStack`'s tabs: a mark on the tab (a dot, or a number, in a
/// tone), carried by the tab itself; a tab with none draws none.
#[test]
fn a_tab_carries_its_badge() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/tab-bar-style");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text: String = files.iter().map(|file| file.text.as_str()).collect();
    assert!(text.contains("icon = \"robot2\").badge(TabBadge__dot)"), "{text}");
    assert!(text.contains(".badge(TabBadge__count(3L).tinted(TabBadgeTone.info))"), "{text}");
    assert!(text.contains("icon = \"sparkling\"),"), "the first tab has no badge: {text}");
    // `Route` has a case with associated values, so it is a sealed interface and each tab's route a subtype of it: a tab that carries a badge (a call of
    // its own, with no expected type) is a `Tab<Route.Gemies>`, which has to fit the stack's `List<Tab<Route>>`: `Tab` is covariant.
    assert!(text.contains("sealed interface Route"), "{text}");
    let navigation = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../runtime/android/so/oxy/bloom/ui/Navigation.kt"),
    )
    .expect("Navigation.kt");
    assert!(navigation.contains("class Tab<out T>("), "Tab is invariant in its route");
}
