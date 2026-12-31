//! The DOM renderer (ADR 0004): a function that returns a view is a region the DOM draws again
//! when the state it reads changes; one that reads nothing is called once.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_function_view").join(name);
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
    Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() }
}

fn build(root: &Path, file: &str, options: &Options) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    compile(&source, &path.to_string_lossy(), options)
}

#[test]
fn a_function_view_reading_state_is_a_region_built_again() {
    let root = package(
        "function_view",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Filters.bloom",
                r#"func filterRow(_ values: [String], selected: String, pick: (String) -> Void) -> some View {
  HStack {
    for value in values {
      Button(value) { pick(value) }.foreground(selected == value ? .primary : .foreground)
    }
  }
}

func caption() -> some View { Text("Languages") }

func chips(_ values: [String], selected: String?) -> View? {
  if !values.isEmpty {
    HStack {
      for value in values {
        Text(value).foreground(selected == value ? .primary : .foreground)
      }
    }
  }
}

public struct Filters: View {
  @State private var languages: [String]? = nil
  @State private var language = "en"

  func summary() -> some View { Text(language) }

  var body: some View {
    VStack {
      caption()
      caption()
      filterRow(languages ?? [], selected: language) { language = $0 }.padding(.md)
      summary()
      chips(languages ?? [], selected: language)
    }
    .task { languages = ["en", "es"] }
  }
}
"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Filters.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // Reading state through its arguments: a region over the whole chain, its data handed as getters (a live view function), so the
    // region is built again only for what the function reads as it builds; each is read where it is used (`$v(values)`).
    assert!(
        js.contains("$r(() => m$padding(filterRow($r(() => languages() ?? []), $r(() => language()), "),
        "{js}"
    );
    assert!(js.contains("export function filterRow(values: Value<readonly string[]>, selected: Value<string>, pick: (p0: string) => void): Node {"), "{js}");
    assert!(js.contains("HStack($each(() => $v(values), "), "{js}");
    // A function whose view may be nothing (`-> View?`): a region too.
    assert!(js.contains("$r(() => chips($r(() => languages() ?? []), $r(() => language())))"), "{js}");
    // Reading state through the view's `fn` member.
    assert!(js.contains("$r(() => summary())"), "{js}");
    // Reading nothing reactive: called once, as before.
    assert!(js.contains("caption(), "), "{js}");
    assert!(!js.contains("$r(() => caption())"), "{js}");
    // A DOM node is one element in one place: a function's constant view is built at each call,
    // never a module constant two calls would move between places.
    assert!(js.contains("return Text(\"Languages\");"), "{js}");
    if std::env::var_os("BLOOM_DOM_PRINT").is_some() {
        println!("{js}");
    }
}

/// A function that returns a view and belongs to no view draws its nodes with the runtime's: the React kit's `Avatar`, from the language's
/// `/core` (which the DOM resolves to its token table), is no export a page can import.
#[test]
fn a_function_outside_any_view_draws_its_nodes_with_the_runtimes() {
    let root = package(
        "free_function",
        &[
            ("Package.bloom", MANIFEST),
            (
                "Sources/Settings/Mark.bloom",
                r#"func mark(_ uri: String?, _ name: String, _ size: AvatarSize) -> View { Avatar(uri, { name: name }).size(size) }

func maybe(_ name: String?) -> View? {
  if let name { Text(name) }
}
"#,
            ),
        ],
    );
    let out = build(&root, "Sources/Settings/Mark.bloom", &dom());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // Its data is live: read where the node uses it.
    assert!(js.contains("Avatar($r(() => $v(uri)), $r(() => ({ name: $v(name) })))"), "{js}");
    assert!(
        js.lines().any(|l| l.starts_with("import {")
            && l.contains("Avatar")
            && l.ends_with("\"@oxy.so/bloom-language/dom\";")),
        "{js}"
    );
    assert!(!js.contains("@oxy.so/bloom-language/core"), "{js}");
}

#[test]
fn library_chat_views_take_live_bindings_and_keep_message_actions_in_the_dom() {
    let source = r#"public struct Chat: View {
  @Binding var draft: String
  @State private var choosing = false

  public var body: some View {
    VStack {
      MessageContextMenu(Text("Hello"), [{ label: "Reply", onPress: { draft = "Hello" } }])
        .presented($choosing)
      TextEditor($draft, "Message")
    }
  }
}
"#;
    let file = "Sources/Settings/Chat.bloom";
    let root = package("live-message", &[("Package.bloom", MANIFEST), (file, source)]);
    let options = Options { root: Some(root.clone()), library: true, ..dom() };
    let out = build(&root, file, &options);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    assert!(out.code.contains("readonly [Value<string>, (value: string) => void]"), "{}", out.code);
    assert!(out.code.contains("m$presented(MessageContextMenu("), "{}", out.code);
}
