//! B0520–B0528: a screen's chrome is Bloom's toolbar (`chrome.rs`, docs/toolbar-contract.md §9). Each rule against the shapes the
//! apps wrote by hand before they moved to Bloom's toolbar (Gemies' and Mention's history: the exchange's own Back, the welcome's
//! edge on its deck, the conversation pushed with the menu, the boxes holding room under an overlaid toolbar, about thirty sheets'
//! title rows and closes), and the toolbar declared the Bloom way passing.

use bloom_lang::chrome::{Source, check};

/// The codes `files` breaks, as `path:code`, in file order.
fn codes(files: &[(&str, &str)]) -> Vec<String> {
    let sources: Vec<Source> =
        files.iter().map(|(path, source)| Source { path, shown: path, source }).collect();
    check(&sources)
        .into_iter()
        .flat_map(|(index, diagnostics)| {
            diagnostics.into_iter().map(move |d| {
                assert!(!d.rendered.is_empty(), "rendered");
                format!("{}:{}", files[index].0, d.code)
            })
        })
        .collect()
}

fn one(source: &str) -> Vec<String> {
    codes(&[("components/Example.bloom", source)])
        .into_iter()
        .map(|c| c.rsplit(':').next().unwrap().to_string())
        .collect()
}

/// A view around `body`.
fn view(body: &str) -> String {
    format!("struct Example: View {{\n  var body: some View {{\n    {body}\n  }}\n}}\n")
}

#[test]
fn a_back_glyph_of_its_own_is_b0520() {
    // Gemies' exchange between gemies drew a solid Back button where the stack's glass island belongs.
    assert_eq!(
        one(&view(
            r#"VStack { Text("x") }.topToolbar(TopToolbar("").toolbarLeading(Button(Icon(.arrowLeft)).onPress { back() }))"#
        )),
        ["B0520"]
    );
    assert_eq!(
        one(&view(r#"Button(Icon(selection.isEmpty ? .arrowLeftLine : .close)).onPress { back() }"#)),
        ["B0520"]
    );
    assert_eq!(one(&view(r#"Button { Icon(.arrowLeftSLine) }.label("Back")"#)), ["B0520"]);
    // A swap glyph and a glyph that is no button are not Back.
    assert!(
        one(&view(r#"HStack { Button(Icon(.arrowLeftRightLine)).label("Swap"); Icon(.arrowLeft) }"#))
            .is_empty()
    );
}

#[test]
fn a_left_arrow_beside_its_right_arrow_steps_a_sequence_and_is_no_back() {
    // A story viewer's arrows at the card's sides on a wide window: the story before and the story after.
    assert!(
        one(&view(
            r#"HStack { Button(Icon(.arrowLeftS)).iconOnly().label("Previous story").onPress { back() }; Card(); Button(Icon(.arrowRightS)).iconOnly().label("Next story").onPress { forward() } }"#
        ))
        .is_empty()
    );
    // A table's pages: the glyph beside the word, on either side of it.
    assert!(
        one(&view(
            r#"HStack { Button(Icon(.arrowLeft), Text("Previous")).onPress { before() }; Pages(); Button(Text("Next"), Icon(.arrowRight)).onPress { after() } }"#
        ))
        .is_empty()
    );
    // A left arrow alone is Back, and so is one whose right arrow is another arrow's, or in another stack.
    assert_eq!(one(&view(r#"HStack { Button(Icon(.arrowLeftS)).label("Back"); Text("Title") }"#)), ["B0520"]);
    assert_eq!(
        one(&view(
            r#"HStack { Button(Icon(.arrowLeftLine)).label("Back"); Button(Icon(.arrowRightS)).label("On") }"#
        )),
        ["B0520"]
    );
    assert_eq!(
        one(&view(
            r#"VStack { HStack { Button(Icon(.arrowLeftS)).label("Back") }; HStack { Button(Icon(.arrowRightS)).label("On") } }"#
        )),
        ["B0520"]
    );
}

#[test]
fn the_menu_glyph_on_buttons_of_two_views_is_b0521() {
    let menu = "public struct MenuButton: View {\n  var body: some View { Button(Icon(.menuLine)).label(\"Menu\").onPress { open() } }\n}\n";
    let web = "public struct MenuButton: View {\n  var body: some View { if wide { ZStack {} } else { Button(Icon(.menuLine)).onPress { open() } } }\n}\n";
    // One view, in its platform files.
    assert!(
        codes(&[("components/shell/MenuButton.bloom", menu), ("components/shell/MenuButton.web.bloom", web)])
            .is_empty()
    );
    let own = view(
        r#"VStack {}.topToolbar(TopToolbar("Feed").toolbarLeading(Button(Icon(.menuLine)).onPress { open() }))"#,
    );
    assert_eq!(
        codes(&[("components/shell/MenuButton.bloom", menu), ("components/feed/Example.bloom", &own)]),
        ["components/shell/MenuButton.bloom:B0521", "components/feed/Example.bloom:B0521"]
    );
}

const MENU: &str = "public struct MenuButton: View {\n  var body: some View { Button(Icon(.menuLine)).label(\"Menu\").onPress { open() } }\n}\n";

const LAYOUT: &str = "struct RootLayout: View {\n  var body: some View {\n    NavigationStack(root: Route.home, tabs: [Tab(route: Route.home, title: \"Home\", icon: \"home\"), activityTab()]) { route in RouteScreen(route: route) }\n  }\n}\nfunc activityTab() -> Tab<Route> { Tab(route: Route.activity, title: \"Activity\", icon: \"bell\") }\n";

#[test]
fn the_menu_on_a_pushed_screen_is_b0522_and_on_a_root_is_not() {
    let home = "struct HomeScreen: View {\n  var body: some View { Feed().topToolbar(TopToolbar(\"Home\").toolbarLeading(MenuButton())) }\n}\n";
    let activity = "struct ActivityScreen: View {\n  var body: some View { ActivityList() }\n}\nprivate struct ActivityList: View {\n  var body: some View { VStack {}.topToolbar(TopToolbar(\"Activity\").toolbarLeading(MenuButton())) }\n}\n";
    // Gemies' conversation pushed over another screen led its toolbar with the menu beside Back.
    let thread = "struct ConversationScreen: View {\n  let id: String\n  var body: some View { ThreadChat(id: id) }\n}\nprivate struct ThreadChat: View {\n  let id: String\n  var body: some View { Chat(id: id, leading: { MenuButton() }) }\n}\n";
    // A destination of the menu hides its Back: the menu is its way out.
    let agents = "struct AgentsScreen: View {\n  let id: String?\n  var body: some View { if let one = id { AgentDetail(id: one) } else { Catalogue() } }\n}\nprivate struct Catalogue: View {\n  var body: some View { VStack {}.topToolbar(TopToolbar(\"Agents\").toolbarLeading(MenuButton())).navigationBarBackButtonHidden() }\n}\n";
    let found = codes(&[
        ("app/_layout.bloom", LAYOUT),
        ("app/index.bloom", home),
        ("app/activity.bloom", activity),
        ("app/c/[id].bloom", thread),
        ("app/agents/[[id]].bloom", agents),
        ("components/shell/MenuButton.bloom", MENU),
    ]);
    assert_eq!(found, ["app/c/[id].bloom:B0522"]);
}

#[test]
fn a_tabs_folder_s_screens_are_roots() {
    let tab = "struct FeedScreen: View {\n  var body: some View { VStack {}.topToolbar(TopToolbar(\"Feed\").toolbarLeading(MenuButton())) }\n}\n";
    let tabs = "struct TabsLayout: View {\n  let content: View\n  var body: some View { content }\n}\n";
    assert!(
        codes(&[
            ("app/(tabs)/_tabs.bloom", tabs),
            ("app/(tabs)/feed.bloom", tab),
            ("components/shell/MenuButton.bloom", MENU)
        ])
        .is_empty()
    );
    assert_eq!(
        codes(&[("app/feed.bloom", tab), ("components/shell/MenuButton.bloom", MENU)]),
        ["app/feed.bloom:B0522"]
    );
}

#[test]
fn back_wiring_on_a_screen_is_b0520_and_a_sheet_s_own_steps_keep_it() {
    // A screen that hands dismiss() to its toolbar, and one that takes onBack to hand on (Mention dropped it from 29 screens).
    let screen = "struct PostScreen: View {\n  var body: some View { PostBody(onBack: { dismiss() }).topToolbar(TopToolbar(\"Post\").onBack { dismiss() }) }\n}\nprivate struct PostBody: View {\n  let onBack: () -> Void\n  var body: some View { Detail(onBack: onBack) }\n}\n";
    assert_eq!(codes(&[("app/p/[id].bloom", screen)]), ["app/p/[id].bloom:B0520", "app/p/[id].bloom:B0520"]);
    // Content that leaves by itself (an empty state's Go Back) is the content's.
    let gone = "struct ProfileScreen: View {\n  var body: some View { Unavailable(onBack: { dismiss() }) }\n}\nprivate struct Unavailable: View {\n  var onBack: (() -> Void)? = none\n  var body: some View { if let back = onBack { Button(\"Go Back\").onPress { back() } } }\n}\n";
    assert!(codes(&[("app/@[handle].bloom", gone)]).is_empty());
    // A step inside a sheet: there `.onBack` is the only Back there is.
    let sheet = "struct ComposeScreen: View {\n  var body: some View { Text(\"\").sheet(open, { BottomSheet { Preview(onBack: { step = 0 }) } }) }\n}\nprivate struct Preview: View {\n  let onBack: () -> Void\n  var body: some View { VStack {}.topToolbar(TopToolbar(\"Preview\").onBack { onBack() }) }\n}\n";
    assert!(codes(&[("app/compose.bloom", sheet)]).is_empty());
    // An interception is not the router's Back; `.onBack(none)` hides it.
    let keep = "struct DraftScreen: View {\n  var body: some View { VStack {}.topToolbar(TopToolbar(\"Draft\").onBack { saveDraft(); dismiss() }).onBack(none) }\n}\n";
    assert!(codes(&[("app/draft.bloom", keep)]).is_empty());
}

#[test]
fn an_edge_away_from_its_toolbar_is_b0523() {
    // Alia's welcome put its edge on the deck under a toolbar declared above it.
    assert_eq!(
        one(&view(
            "SuggestionStack(cards, options)\n    .topToolbarPlacement(.overlay)\n    .scrollEdge(.soft)\n    .underlay(AmbientField({ intensity: 1.0 }))"
        )),
        ["B0523"]
    );
    assert!(one(&view("ScrollView { Rows() }.topToolbar(TopToolbar(title)).scrollEdge(.soft)")).is_empty());
    assert!(one(&view("ScrollView { Rows() }\n    .topToolbar(\n      TopToolbar(title)\n        .scrollEdge(.none),\n    )")).is_empty());
    assert!(one(&view("List {}.title(\"Saved\").scrollEdge(.soft)")).is_empty());
    assert!(one(&view("VStack {}.bottomToolbar(BottomToolbar { Composer() }.scrollEdge(.soft))")).is_empty());
}

#[test]
fn a_row_made_into_a_top_toolbar_is_b0524() {
    assert_eq!(
        one(&view(
            "HStack(alignment: .center, spacing: .sm) {\n      Button(Icon(.close)).label(cancel).onPress { onCancel() }\n      Text(title).font(.headline).weight(.semibold).lines(1).grow()\n    }"
        )),
        ["B0524"]
    );
    // Only the innermost row is the bar.
    assert_eq!(
        one(&view(
            "HStack { HStack { Button(Icon(.menuLine)).onPress { open() }; Text(title).font(.title2) } }"
        )),
        ["B0524"]
    );
    // A row of a toolbar's items is the toolbar's; a row without a title is no bar.
    assert!(one(&view("VStack {}.topToolbar(TopToolbar(\"\").toolbarLeading(HStack { Button(Icon(.close)).onPress { x() }; Text(t).font(.headline) }))")).is_empty());
    assert!(
        one(&view(
            "HStack { Text(name).font(.sm); Button(Icon(.close)).label(\"Remove\").onPress { remove() } }"
        ))
        .is_empty()
    );
}

#[test]
fn a_close_made_by_hand_is_b0525() {
    // Mention's sheets drew a title and a close of their own under the grabber.
    assert_eq!(
        one(&view(
            "ZStack {\n      Text(\"About\").weight(.bold)\n      Button(Icon(.close))\n        .style(.subtle)\n        .label(String(localized: \"common.close\", defaultValue: \"Close\"))\n        .onPress { }\n    }"
        )),
        ["B0525"]
    );
    assert_eq!(one(&view("Button(Icon(.close)).label(text.close).onPress { dismiss() }")), ["B0525"]);
    // In a toolbar's items it is the toolbar's; a × named for what it removes is no close.
    assert!(one(&view("VStack {}.topToolbar(TopToolbar(\"New\").toolbarLeading(Button(Icon(.close)).label(\"Close\").onPress { }))")).is_empty());
    assert!(one(&view("VStack {}.topToolbar(TopToolbar(\"Replies\").toolbar { if let close = onClose { Button(Icon(.close)).label(\"Close\").onPress { close() } } })")).is_empty());
    assert!(one(&view("HStack { Text(\"photo.jpg\"); Button(Icon(.close)).label(String(localized: \"compose.remove\")).onPress { } }")).is_empty());
}

#[test]
fn a_sheet_that_opens_with_its_title_is_b0526() {
    let host = "struct Host: View {\n  var body: some View { Text(\"\").sheet(open, { BottomSheet { PayTitled() } }) }\n}\n";
    let titled = "struct PayTitled: View {\n  var body: some View {\n    VStack(alignment: .leading, spacing: .lg) {\n      Text(\"Pay\").font(.lg).weight(.semibold)\n      Text(\"Total\")\n    }\n  }\n}\n";
    // Across files: the view a sheet shows, reported where its title is.
    assert_eq!(
        codes(&[("components/Host.bloom", host), ("components/PayTitled.bloom", titled)]),
        ["components/PayTitled.bloom:B0526"]
    );
    // The sheet's own content, and a dialog's.
    assert_eq!(
        one(&view(
            "Text(\"\").sheet(open, {\n      BottomSheet {\n        VStack {\n          Text(title).font(.xl).role(.header)\n          Search($q)\n        }\n      }\n    })"
        )),
        ["B0526"]
    );
    assert_eq!(
        one(&view(
            "Dialog(VStack { Text(\"Cancel?\").font(\"headline\").weight(.semibold); Text(\"Sure?\") })"
        )),
        ["B0526"]
    );
    // A section's heading at the text's size; a content that declares its toolbar (its first row is the content's); a page no sheet shows.
    assert!(one(&view("Text(\"\").sheet(open, { BottomSheet { VStack { Text(\"Boosted by\").weight(.semibold).role(.header) }.topToolbar(TopToolbar(\"Boost\")) } })")).is_empty());
    assert!(one(&view("Text(\"\").sheet(open, { BottomSheet { VStack { Text(\"Recents\").font(.lg).weight(.semibold) }.topToolbar(TopToolbar(\"Add to story\")) } })")).is_empty());
    assert!(one(&view("VStack { Text(\"Welcome\").font(.xl).weight(.bold) }")).is_empty());
}

#[test]
fn a_box_that_only_holds_room_is_b0527() {
    // The chat's and a gemie's page held room under an overlaid toolbar with a box.
    assert_eq!(one(&view("VStack { ZStack {}.frame(width: .full, height: CHAT_HEADER_SPACE) }")), ["B0527"]);
    assert_eq!(one(&view("VStack { ZStack {}.grow() }")), ["B0527"]);
    // A box that paints is a shape; one a finger uses is a control.
    assert!(
        one(&view("ZStack {}\n        .frame(width: 8, height: 8)\n        .background(.muted)")).is_empty()
    );
    assert!(one(&view("ZStack {}.grow().frame(width: .full).onPress { done() }")).is_empty());
    assert!(one(&view("ZStack {}.frame(width: .full, height: .full).drag { d in draw(d) }")).is_empty());
    assert!(one(&view("if wide { ZStack {} } else { Text(\"x\") }")).is_empty());
}

#[test]
fn a_second_line_under_a_tab_strip_is_b0529() {
    // Mention's search band: the tabs, the Posts filters and the refreshing bar, ruled at its foot under the strip's own baseline
    // (two hairlines 3 px apart on the Pixel, docked or not).
    let band = "VStack(spacing: .none) {\n      Tabs($tab) { TabItem(\"all\", \"All\") }\n      .style(.underline)\n      if posts { FilterChips(chips: chips) }\n      VStack {}.frame(width: .full, height: .xxs)\n    }\n    .border(.border, .thin, .bottom)";
    assert_eq!(one(&view(band)), ["B0529"]);
    // The default style is the underline; a strip inside an `if` of the row is the row's too.
    assert_eq!(
        one(&view("VStack { Tabs($tab) { TabItem(\"a\", \"A\") } }.border(.border, .thin, .bottom)")),
        ["B0529"]
    );
    assert_eq!(
        one(&view(
            "HStack { if tabs.isEmpty { Text(title) } else { Tabs($tab) { TabItem(\"a\", \"A\") }.style(.underline) } }.border(.surfaceFill, .thin, .bottom)"
        )),
        ["B0529"]
    );
    // The view right under the strip ruling its top.
    assert_eq!(
        one(&view(
            "VStack { Tabs($tab) { TabItem(\"a\", \"A\") }.style(.underline); Text(\"x\").border(.border, \"0.5\", .top) }"
        )),
        ["B0529"]
    );
    // One line: the strip's alone, a row that rules itself over a bare strip (a card's header), a pill or a filled strip (no
    // baseline), rows that rule their own foot under the strip, a card's outline.
    assert!(one(&view("VStack { Tabs($tab) { TabItem(\"a\", \"A\") }.style(.underline); Text(\"x\").border(.border, \"0.5\", .bottom) }")).is_empty());
    assert!(one(&view("HStack { Tabs($tab) { TabItem(\"a\", \"A\") }.style(.underline).separator(.none) }.border(.border, .thin, .bottom)")).is_empty());
    assert!(
        one(&view(
            "VStack { Tabs($tab) { TabItem(\"a\", \"A\") }.style(.pill) }.border(.border, .thin, .bottom)"
        ))
        .is_empty()
    );
    assert!(
        one(&view(
            "VStack { Tabs($tab) { TabItem(\"a\", \"A\") }.style(.filled) }.border(.border, .thin, .bottom)"
        ))
        .is_empty()
    );
    assert!(one(&view("VStack { Tabs($tab) { TabItem(\"a\", \"A\") } }.border(.border, .thin)")).is_empty());
    assert!(one(&view("VStack { Text(\"x\") }.border(.border, .thin, .bottom)")).is_empty());
}

#[test]
fn an_allow_keeps_an_exception_while_it_holds() {
    let camera = "// bloom:allow B0520 B0527 the camera's own controls over its viewfinder\n";
    let body = view("VStack { Button(Icon(.arrowLeft)).onPress { back() }; ZStack {}.grow() }");
    assert!(one(&format!("{camera}{body}")).is_empty());
    // An allow that keeps nothing, one that says no why, one that names no chrome rule.
    assert_eq!(one(&format!("{camera}{}", view("Text(\"x\")"))), ["B0528", "B0528"]);
    assert_eq!(one(&format!("// bloom:allow B0527\n{}", view("ZStack {}.grow()"))), ["B0528", "B0527"]);
    assert_eq!(one(&format!("// bloom:allow B0509 colours\n{}", view("Text(\"x\")"))), ["B0528"]);
}

#[test]
fn the_toolbar_declared_the_bloom_way_passes() {
    let screen = view(
        "ScrollView { Text(\"x\") }\n    .topToolbar(\n      TopToolbar(text.title)\n        .toolbarLeading(Button(Icon(.share)).label(share))\n        .toolbar(Button(Icon(.add)).label(add)),\n    )\n    // The edge is the toolbar's.\n    .scrollEdge(.soft)",
    );
    assert!(one(&screen).is_empty());
    // A file that does not parse is the checker's.
    assert!(one("struct Broken: View {").is_empty());
}
