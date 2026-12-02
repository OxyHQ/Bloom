//! A view's keyed queries on the DOM renderer, observed with no React (`$observe` over the std's
//! readers). (Its own file, not `dom.rs`: tests appended to one shared file made every pair of PRs
//! conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, Renderer, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_keyed_queries").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

const MANIFEST: &str = r#"let package = Package(
  name: "Bench",
  platforms: [.web],
  targets: [
    .module("Settings"),
  ]
)
"#;

fn dom() -> Options {
    Options { renderer: Renderer::Dom, platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

/// A view's keyed queries on the DOM (core21's option 1 on #1208, lang-dom-5's `$observe`): each
/// is the std's reader with no renderer (`observeKeyedQuery`, `observeSelectedQuery`,
/// `observeQuerySpec`, `observePagedQuery`), given the hook's arguments in its parameters' order,
/// then `onChange` and the observation to reuse, and read through a getter. A key that reads a
/// state is read inside `$observe`, which runs it again when the state changes.
#[test]
fn a_views_keyed_queries_are_observed_with_no_react() {
    let source = r#"public struct Page {
  public let items: [String]
  public var next: String? = none
}

private func list(_ id: String, _ cursor: String?) async throws -> Page { Page(items: [id]) }
private func load(_ id: String) async throws -> [String] { [id] }

public func feedSpec(_ id: String) -> QuerySpec<[String]> {
  QuerySpec(key: ["spec", id]) { signal in try await load(id) }
}

public struct Feed: View {
  let id: String
  @State private var filter = "all"
  @Query(key: ["feed", id, filter], staleTime: .seconds(30))
  private var feed: [String] = { signal in try await load(id) }
  @Query(key: ["count", id], select: { (items: [String]) in items.count })
  private var count: Int = { try await load(id) }
  @Query private var spec: [String] = feedSpec(id)
  @PagedQuery(key: ["pages", id], initialPage: none, nextPage: { last, _ in last.next })
  private var pages: Page = { cursor, signal in try await list(id, cursor) }

  var body: some View {
    VStack {
      Text("\(feed.value?.count ?? 0) \(count.value ?? 0) \(spec.value?.count ?? 0) \(pages.pages.count)")
      Button("more") { filter = "more" }
    }
  }
}
"#;
    let root = package(
        "a_views_keyed_queries_are_observed_with_no_react",
        &[("Package.bloom", MANIFEST), ("Sources/Settings/Feed.bloom", source)],
    );
    let out = build(&root, "Sources/Settings/Feed.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains(
            "const feed = $observe(($prev, $onChange) => observeKeyedQuery(async (signal: AbortSignal) => await (load(props.id)), [\"feed\", props.id, filter()], undefined, (Duration$$seconds)(30), undefined, undefined, undefined, undefined, undefined, undefined, undefined, $onChange, $prev));"
        ),
        "{js}"
    );
    assert!(js.contains("const count = $observe(($prev, $onChange) => observeSelectedQuery("), "{js}");
    assert!(
        js.contains("const spec = $observe(($prev, $onChange) => observeQuerySpec(feedSpec(props.id), $onChange, $prev));"),
        "{js}"
    );
    assert!(js.contains("const pages = $observe(($prev, $onChange) => observePagedQuery("), "{js}");
    // Read through the getters, where the body places them.
    assert!(js.contains("feed().value?.length ?? 0"), "{js}");
    assert!(js.contains("pages().pages.length"), "{js}");
    assert!(!js.contains("$hooks") && !js.contains("\"react"), "{js}");
    // No hook is imported: each reader runs in its hook's place.
    for hook in ["useKeyedQuery", "useSelectedQuery", "useQuerySpec", "usePagedQuery"] {
        assert!(!js.contains(hook), "{hook}: {js}");
    }
    // Built for React, the same members are the hooks.
    let react = build(&root, "Sources/Settings/Feed.bloom", &Options::default());
    assert!(react.code.contains("= useKeyedQuery("), "{}", react.code);
    assert!(!react.code.contains("observeKeyedQuery"), "{}", react.code);
}

/// End to end on the bench (`Settings/Queried`): a page that reads one keyed query whose key
/// reads a state compiles for the DOM with no hook and no React, the query an observation under
/// `$observe` read as a getter. Its bundle (`bloom build web --renderer dom`, which fails on a
/// bundle that reaches React) is 23.3 KiB min / 8.1 KiB gzip, parity 0 with the React path in
/// light and dark, and "Next" moves the key on both paths alike (lang-dom-6, with #1247).
#[test]
fn a_page_reading_a_keyed_query_reaches_no_react() {
    let source = include_str!("../../../bench/noreact/app/Sources/Settings/Queried.bloom");
    let root = package("queried", &[("Package.bloom", MANIFEST), ("Sources/Settings/Queried.bloom", source)]);
    let out = build(&root, "Sources/Settings/Queried.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(js.contains("const feed = $observe(($prev, $onChange) => "), "{js}");
    assert!(js.contains("observeKeyedQuery("), "{js}");
    // The hook is neither called nor imported: its reader runs in its place.
    assert!(!js.contains("useKeyedQuery"), "{js}");
    assert!(!js.contains("\"react"), "{js}");
    // The key reads the page's state where the observation is made, so a new page re-observes.
    assert!(js.contains("page()"), "{js}");
}
