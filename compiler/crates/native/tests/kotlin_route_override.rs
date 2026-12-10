//! `@route("/@:handle")` on the Kotlin backend: the case's `routeSegments` (what `href` writes and a push shows) and the enum's table (what a deep link
//! opens). A literal first segment is tried before a prefix and a value, that before a bare value; fewer values first, then as declared. Opened on a device
//! by `scripts/route-override-device.mjs`.

mod scratch;

use std::path::Path;

fn emit(root: &str) -> String {
    let root = scratch::fixture(root.trim_start_matches("tests/"));
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|file| file.text.as_str()).collect()
}

#[test]
fn a_case_is_served_at_its_own_address() {
    let text = emit("tests/route-override");
    assert!(text.contains("data class Gemie(val handle: String) : Route { override val routeSegments: List<String> get() = listOf(\"@${handle}\") }"), "{text}");
    assert!(text.contains("listOf(\"@${handle}\", \"details\")"), "{text}");
    // `@tab("/@:handle")`: the address of the screen whose tab the case is, its value filled in.
    assert!(
        text.contains(
            "listOf(\"@${handle}\", \"details\"); override val routeTabOf: String? get() = \"/@${handle}\" }"
        ),
        "{text}"
    );
    assert!(text.contains("data object AgentNew : Route { override val routeSegments: List<String> get() = listOf(\"agents\", \"new\") }"), "{text}");
    assert!(text.contains("listOf(\"agents\", \"${id}\")"), "{text}");
    // A raw-valued enum is its raw value in the path; an Optional last value is left off when it is none.
    assert!(text.contains("listOf(\"plans\", \"${tier.rawValue}\")"), "{text}");
    assert!(text.contains("listOf(\"search\") + listOfNotNull(query?.let { \"${it}\" })"), "{text}");
    // A label the path does not name is the query's: the path is what `href` writes.
    assert!(text.contains("data class FeedView(val descriptor: String) : Route { override val routeSegments: List<String> get() = listOf(\"feeds\", \"view\") }"), "{text}");
    assert!(text.contains("data class Find(val page: Long?) : Route { override val routeSegments: List<String> get() = listOf(\"find\") }"), "{text}");
    // `@redirect` is the DOM's: on Android the case is an ordinary one, served at its name, with its own screen.
    assert!(
        text.contains(
            "data object Gone : Route { override val routeSegments: List<String> get() = listOf(\"gone\") }"
        ),
        "{text}"
    );
    // A case without one is as it was.
    assert!(text.contains("data class C(val id: String) : Route { override val routeSegments: List<String> get() = listOf(\"c\", \"${id}\") }"), "{text}");
}

#[test]
fn the_table_tries_the_cases_by_how_fixed_their_first_segment_is() {
    let text = emit("tests/route-override");
    let at =
        |needle: &str| text.find(needle).unwrap_or_else(|| panic!("{needle} is not in the table: {text}"));
    let settings = at("segments[0] == \"settings\"");
    let agent_new = at("segments[1] == \"new\"");
    let agent = at("toLongOrNull()");
    let gemie = at("segments[0].startsWith(\"@\") && segments[0].length > 1) {");
    let anything = at("return Anything(");
    assert!(settings < gemie && agent_new < agent && agent < gemie, "static routes first: {text}");
    assert!(gemie < anything, "a prefix and a value before a bare value: {text}");
    // An enum with raw values is read by its raw value; a value that does not read is no match (the next case is tried).
    assert!(text.contains("Tier.entries.firstOrNull { it.rawValue.toString() == segments[1] }"), "{text}");
    assert!(text.contains("if (v0 != null) return Agent(v0)"), "{text}");
    // The `@` is the address's own: a prefix, then the value.
    assert!(text.contains("segments[0].substring(1)"), "{text}");
}

#[test]
fn a_value_the_path_does_not_hold_is_the_querys() {
    let text = emit("tests/route-override");
    // `/find` opens `find(page: null)` and `/find?page=2` `find(page: 2)`; `/feeds/view` opens only with its required `descriptor` in the query.
    assert!(text.contains("segments.size == 1 && segments[0] == \"find\""), "{text}");
    assert!(text.contains("val v0 = query[\"page\"]?.toLongOrNull()\n          return Find(v0)"), "{text}");
    assert!(
        text.contains("val v0 = query[\"descriptor\"]\n          if (v0 != null) return FeedView(v0)"),
        "{text}"
    );
}

#[test]
fn the_runtime_keeps_the_at_sign_and_reads_the_authority() {
    let navigation = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../runtime/android/so/oxy/bloom/ui/Navigation.kt"),
    )
    .expect("Navigation.kt");
    // `href` does not escape the `@` (`/@pepe`, not `/%40pepe`); `gemies://@pepe` has `@pepe` for authority, where `Uri.getHost()` loses the `@`.
    assert!(navigation.contains(".replace(\"%40\", \"@\")"));
    assert!(navigation.contains("val authority = uri.authority"));
    assert!(!navigation.contains("val host = uri.host"));
}

/// An Optional last value the pattern does not name (`@route("/people/:username")` over `person(username:, tab: String?)`) is
/// the address's query (`none` when it has none), and the case is in the table: it was skipped, no link opened it. One named by the pattern keeps both addresses.
#[test]
fn an_optional_last_value_the_pattern_leaves_out_is_none() {
    let text = emit("tests/route-override");
    assert!(text.contains("data class Person(val username: String, val tab: String?) : Route { override val routeSegments: List<String> get() = listOf(\"people\", \"${username}\") }"), "{text}");
    let at = text.find("segments[0] == \"people\"").unwrap_or_else(|| panic!("the case is skipped: {text}"));
    let table = &text[at..];
    let end = table.find("return null\n").unwrap_or(table.len());
    let case = &table[..end];
    assert!(case.contains("segments.size == 2 &&"), "one address, two segments: {case}");
    assert!(case.contains("val v1 = query[\"tab\"]"), "{case}");
    assert!(case.contains("return Person(v0, v1)") || case.contains("return Person(v0, v1)\n"), "{case}");
    // A named one is still both `/search` and `/search/<query>`.
    assert!(text.contains("(segments.size == 1 || segments.size == 2)"), "{text}");
}
