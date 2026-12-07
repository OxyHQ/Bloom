//! File routes (ADR 0010) on the Kotlin backend: the generated `Route` is an ordinary `Routable` enum, so its route table and `routeSegments`
//! are the hand-written form's; a catch-all holds the rest of the path; Android compiles one file of a route's platform alternatives.

use std::path::Path;

fn emitted() -> Vec<(String, String)> {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../lang/tests/fixtures/file-routes");
    let app = bloom_native::load(&root).unwrap_or_else(|problems| panic!("{}", problems[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files
        .iter()
        .map(|f| (f.path.file_name().unwrap().to_string_lossy().into_owned(), f.text.clone()))
        .collect()
}

#[test]
fn the_files_are_the_routes_table() {
    let files = emitted();
    let text: String = files.iter().map(|(_, t)| t.as_str()).collect();
    assert!(text.contains("data class P(val id: String, val ref: String?) : Route { override val routeSegments: List<String> get() = listOf(\"p\", \"${id}\") }"), "{text}");
    assert!(text.contains("listOf(\"@${handle}\")"), "{text}");
    // A catch-all: the rest of the path, one segment or more, tried after the other routes of its rank; `+not-found` after every other.
    assert!(text.contains("data class Docs(val rest: List<String>) : Route { override val routeSegments: List<String> get() = listOf(\"docs\") + rest }"), "{text}");
    assert!(
        text.contains(
            "if (segments.size >= 2 && segments[0] == \"docs\") {\n          val v0 = segments.drop(1)"
        ),
        "{text}"
    );
    let docs = text.find("return Docs(").unwrap();
    let likes = text.find("return Likes(").unwrap();
    let profile = text.find("return Profile(").unwrap();
    let not_found = text.find("return NotFound(").unwrap();
    assert!(likes < docs && docs < profile && profile < not_found, "{text}");
    // Layouts wrap the screens, the group's inside the root's.
    assert!(text.contains("RootLayout({"), "{text}");
    assert!(text.contains("ShopLayout({"), "{text}");
    // Android draws the redirect's screen: its `Redirect` replaces the route.
    assert!(text.contains("bloomRedirectNavigator.replace(bloomRedirectTo)"), "{text}");
}

#[test]
fn android_compiles_one_alternative_and_plain_file_names() {
    let files = emitted();
    let names: Vec<&str> = files.iter().map(|(n, _)| n.as_str()).collect();
    // `search.web.bloom` is the web's: Android compiles `search.bloom`, so `SearchScreen` is declared once.
    assert!(!names.iter().any(|n| n.contains("web")), "{names:?}");
    let search: Vec<&(String, String)> =
        files.iter().filter(|(_, t)| t.contains("fun SearchScreen(")).collect();
    assert_eq!(search.len(), 1, "{names:?}");
    // A route file's name is a plain file name.
    for name in &names {
        assert!(!name.contains(['[', ']', '+', '@', '(', ')']), "{name}");
    }
}
