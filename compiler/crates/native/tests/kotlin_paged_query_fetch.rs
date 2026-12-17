//! A trailing closure takes the arity of the parameter it fills. `@PagedQuery(key:, initialPage:, nextPage:) var x: Page =
//! { page, signal in … }` lowers to `usePagedQuery(key:, initialPage:, nextPage:) { page, signal in … }`, whose closure fills
//! `_ fetch:` (two parameters). It was given the arity of `nextPage` (the first function-typed parameter past the arguments, four):
//! `{ page, signal, _, _ -> … }`, which kotlinc cannot type ("Cannot infer type for this parameter").

fn emit(name: &str, source: &str) -> String {
    let root = std::env::temp_dir().join(format!("bloom-native-trailing-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Rooms");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Rooms\",\n  platforms: [.android(26)],\n  targets: [.module(\"Rooms\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Rooms.bloom"), source).expect("source");
    let program = bloom_native::load(&root).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{problems:?}");
    files.iter().map(|f| f.text.clone()).collect()
}

const PAGE: &str = "public struct Page: Equatable {\n  let page: Int\n  let total: Int\n}\n\nfunc load(_ page: Int, cancellation: TaskSignal?) async throws -> Page {\n  Page(page: page, total: 3)\n}\n\n";

/// The standard library's `usePagedQuery`, as `@PagedQuery` lowers onto it.
#[test]
fn a_paged_loader_takes_its_page_and_signal() {
    let text = emit(
        "paged",
        &format!(
            "{PAGE}public struct Rooms: View {{\n  let sort: String\n  @PagedQuery(key: [\"rooms\", sort], initialPage: 1, nextPage: {{ last, _ in last.page < last.total ? last.page + 1 : none }})\n  private var pages: Page = {{ page, signal in try await load(page, cancellation: signal) }}\n\n  var body: some View {{\n    Text(\"\\(pages.pages.count)\")\n  }}\n}}\n"
        ),
    );
    assert!(text.contains("{ page, signal ->"), "the loader's lambda:\n{text}");
    assert!(!text.contains("page, signal, _, _"), "the loader took nextPage's arity:\n{text}");
}

/// A function of the program with the same shape: the closure is `fetch`'s, named, and `nextPage` keeps its four.
#[test]
fn a_trailing_closure_takes_its_own_parameters_arity() {
    let text = emit(
        "own",
        &format!(
            "{PAGE}func paged(_ fetch: (Int, TaskSignal) async throws -> Page, key: [String], initialPage: Int, nextPage: (Page, [Page], Int, [Int]) -> Int?) -> Int {{\n  initialPage\n}}\n\nfunc rooms() -> Int {{\n  paged(key: [\"rooms\"], initialPage: 1, nextPage: {{ last, _ in last.page < last.total ? last.page + 1 : none }}) {{ page, signal in try await load(page, cancellation: signal) }}\n}}\n"
        ),
    );
    assert!(text.contains("fetch = { page, signal ->"), "the trailing closure:\n{text}");
    assert!(!text.contains("page, signal, _, _"), "the trailing closure took nextPage's arity:\n{text}");
    assert!(text.contains("nextPage = { last, _, _, _ ->"), "nextPage keeps its four:\n{text}");
}
