//! A `@State` instance's callbacks given again on each render (`bloom_lang::refresh`): a class's
//! `@ObservationIgnored var` that its `init` sets from the parameter of the same name is written
//! with `useLatest(state, { field: value })` after the state, when the value reads the render.
//! (Its own file, not `stdlib.rs` or `dom.rs`: tests appended to one shared file made every pair
//! of PRs conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MANIFEST: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("state_refresh").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", MANIFEST)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn build(root: &Path, file: &str) -> bloom_lang::Output {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let out = compile(&source, &path.to_string_lossy(), &Options::default());
    let errors: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(errors.is_empty(), "{}", errors.join("\n"));
    out
}

/// mc8's hazard: a `@State` Mutation's `onSuccess:` reads a prop. Built once, it would keep the
/// first render's; each render now gives it the current one. Its `perform`, which reads only its
/// parameter, is a module constant and is left alone.
#[test]
fn a_state_mutations_handler_that_reads_a_prop_is_given_again_each_render() {
    const LIKE: &str = r#"func toast(_ s: String) {}

public struct LikeButton: View {
  let id: String
  let label: String
  @State private var like = Mutation(key: ["like"], onSuccess: { _, _ in toast(label) }) { (id: String) in
    id.count > 0
  }
  var body: some View {
    Button(label) { like.start(id) }
  }
}
"#;
    let root = package("prop", &[("Sources/App/Like.bloom", LIKE)]);
    let out = build(&root, "Sources/App/Like.bloom");
    assert!(
        out.code.contains("useLatest(like, { onSuccess: (_: boolean, _1: string) => toast(label) });"),
        "{}",
        out.code
    );
    assert!(out.code.contains("useLatest, view } from \"@oxy.so/bloom-language/core\""), "{}", out.code);
    // Right after the state, before anything the body draws.
    let state = out.code.find("const [like, setLike] = useState").expect("the state");
    let latest = out.code.find("useLatest(like").expect("the refresh");
    assert!(state < latest, "{}", out.code);
    assert!(!out.code.contains("perform:"), "{}", out.code);
}

/// Closures that read only module values (or none given) are the same on every render: nothing
/// is emitted, and the runtime's helper is not imported.
#[test]
fn a_state_mutation_reading_only_module_values_is_not_refreshed() {
    const SAVE: &str = r#"func log(_ s: String) {}

public struct Save: View {
  @State private var save = Mutation(onError: { _, _ in log("failed") }) { (text: String) in
    text.count
  }
  var body: some View {
    Button("Save") { save.start("a") }
  }
}
"#;
    let root = package("module", &[("Sources/App/Save.bloom", SAVE)]);
    let out = build(&root, "Sources/App/Save.bloom");
    assert!(!out.code.contains("useLatest"), "{}", out.code);
}

/// A trailing `perform` that reads a prop is refreshed too, beside a handler that reads a local
/// of the body; a hook function's `@State var` is refreshed as a view's is.
#[test]
fn a_trailing_perform_and_a_hook_functions_state_are_refreshed() {
    const SEND: &str = r#"func post(_ to: String, _ text: String) async throws -> Int { text.count }

public func useSend(_ to: String) -> Mutation<String, Int> {
  @State var send = Mutation { (text: String) in try await post(to, text) }
  return send
}

public struct Composer: View {
  let to: String
  @State private var draft = ""
  @State private var send = Mutation(onSuccess: { _, _ in draft = "" }) { (text: String) in
    try await post(to, text)
  }
  let other = useSend(to)
  var body: some View {
    Button("Send") { send.start(draft) }
  }
}
"#;
    let root = package("trailing", &[("Sources/App/Composer.bloom", SEND)]);
    let out = build(&root, "Sources/App/Composer.bloom");
    // The hook function's, then the view's (its handler's block spans lines).
    let refreshes: Vec<&str> = out.code.split("useLatest(").skip(1).collect();
    assert_eq!(refreshes.len(), 2, "{}", out.code);
    assert!(
        refreshes[0].starts_with("send, { perform: async (text: string) => await (post(to, text)) });"),
        "{}",
        out.code
    );
    assert!(refreshes[1].starts_with("send, { onSuccess: (_: number, _1: string) => {\nsetDraft(\"\");\n}, perform: async (text: string) => await (post(to, text)) });"), "{}", out.code);
}

/// Any class's `@ObservationIgnored var` set from its `init`'s parameter of the same name is
/// refreshed, from another module too; an observed `var` (a write would be a render) and a `let`
/// are not.
#[test]
fn an_apps_class_with_an_unobserved_callback_is_refreshed_across_modules() {
    const TIMER: &str = r#"@Observable
public final class Ticker {
  public private(set) var ticks: Int = 0
  @ObservationIgnored var onTick: (Int) -> Unit
  var onLabel: (Int) -> String
  let onStop: () -> Unit

  public init(onTick: (Int) -> Unit, onLabel: (Int) -> String, onStop: () -> Unit) {
    self.onTick = onTick
    self.onLabel = onLabel
    self.onStop = onStop
  }

  public func tick() {
    self.ticks += 1
    self.onTick(self.ticks)
  }
}
"#;
    const CLOCK: &str = r#"import Model

func log(_ s: String) {}

public struct Clock: View {
  let name: String
  @State private var ticker = Ticker(onTick: { n in log("\(name) \(n)") }, onLabel: { n in "\(name) \(n)" }, onStop: { log(name) })
  var body: some View {
    Button(name) { ticker.tick() }
  }
}
"#;
    let root = package("class", &[("Sources/Model/Ticker.bloom", TIMER), ("Sources/App/Clock.bloom", CLOCK)]);
    build(&root, "Sources/Model/Ticker.bloom");
    let out = build(&root, "Sources/App/Clock.bloom");
    let refreshes: Vec<&str> = out.code.lines().filter(|l| l.contains("useLatest(")).collect();
    assert_eq!(refreshes.len(), 1, "{}", out.code);
    assert!(refreshes[0].starts_with("useLatest(ticker, { onTick: "), "{}", out.code);
    assert!(!refreshes[0].contains("onLabel") && !refreshes[0].contains("onStop"), "{}", out.code);
}

/// An imported class keeps what its members say of their fields (the defs it is first read as
/// are merged with the whole declaration): the std's `Mutation.isPending` is `private(set)`, so an
/// app's write of it is reported, as one inside its own module is.
#[test]
fn an_imported_classs_private_set_field_is_assigned_only_inside_it() {
    const SEAL: &str = r#"public struct Seal: View {
  @State private var like = Mutation { (id: String) in id.count }
  var body: some View {
    Button("x") { like.isPending = true }
  }
}
"#;
    let root = package("sealed", &[("Sources/App/Seal.bloom", SEAL)]);
    let path = root.join("Sources/App/Seal.bloom");
    let out = compile(SEAL, &path.to_string_lossy(), &Options::default());
    let codes: Vec<&str> = out.diagnostics.iter().map(|d| d.code).collect();
    assert_eq!(codes, ["B0404"], "{:?}", out.diagnostics.iter().map(|d| &d.rendered).collect::<Vec<_>>());
}
