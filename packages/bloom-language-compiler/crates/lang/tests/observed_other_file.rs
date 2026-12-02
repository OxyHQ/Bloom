//! A view subscribes to what an `@Observable` model's computed property reads when the model's
//! class is declared in another file: of its own module, or of a module it imports, and whether
//! the view holds the model as a prop or reads it through `@Environment`. The member's body was
//! never checked in the view's file, so it reads every field; it used to read none, and the view
//! never drew again (oxy-services-bloom's `OxyAuthState.isAuthenticated`). A member of the view's
//! own file that reads nothing of its `self` still subscribes to nothing. (Its own file, not
//! `dom.rs`: tests appended to one shared file made every pair of PRs conflict.)

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

const MODEL: &str = r#"@Observable
public final class Session {
  public var token: String? = none
  public var name = ""
  public var canUsePrivateApi: Bool { token != none }
}

public let auth = EnvironmentKey("auth", default: Session())
"#;

fn package(name: &str, manifest: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("observed_other_file").join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, text) in [("Package.bloom", manifest)].iter().chain(files) {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    }
    root
}

fn code(root: &Path, file: &str) -> String {
    let path = root.join(file);
    let source = std::fs::read_to_string(&path).unwrap();
    let out = compile(&source, &path.to_string_lossy(), &Options::default());
    let errors: Vec<&str> = out.diagnostics.iter().map(|d| d.rendered.as_str()).collect();
    assert!(errors.is_empty(), "{}", errors.join("\n"));
    out.code
}

const ONE_MODULE: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App"),
  ]
)
"#;

const TWO_MODULES: &str = r#"let package = Package(
  name: "App",
  targets: [
    .app("App", dependencies: ["Model"]),
    .module("Model"),
  ]
)
"#;

const PROP_PROBE: &str = r#"public struct Probe: View {
  let session: Session
  var body: some View {
    Text(session.canUsePrivateApi ? "yes" : "no")
  }
}
"#;

const ENV_PROBE: &str = r#"public struct Probe: View {
  @Environment(\.auth) private var session
  var body: some View {
    Text(session.canUsePrivateApi ? "yes" : "no")
  }
}
"#;

fn subscribes_to_every_field(out: &str) {
    assert!(out.contains(r#"const $fields0 = ["name", "token"] as const;"#), "{out}");
    assert!(out.contains("useObserved(session, $fields0)"), "{out}");
}

#[test]
fn a_prop_models_computed_property_from_another_file_of_the_module() {
    let root = package(
        "prop-same-module",
        ONE_MODULE,
        &[("Sources/App/Session.bloom", MODEL), ("Sources/App/Probe.bloom", PROP_PROBE)],
    );
    subscribes_to_every_field(&code(&root, "Sources/App/Probe.bloom"));
}

#[test]
fn a_prop_models_computed_property_from_an_imported_module() {
    let probe = format!("import Model\n\n{PROP_PROBE}");
    let root = package(
        "prop-imported",
        TWO_MODULES,
        &[("Sources/Model/Session.bloom", MODEL), ("Sources/App/Probe.bloom", &probe)],
    );
    subscribes_to_every_field(&code(&root, "Sources/App/Probe.bloom"));
}

#[test]
fn an_environment_models_computed_property_from_an_imported_module() {
    let probe = format!("import Model\n\n{ENV_PROBE}");
    let root = package(
        "env-imported",
        TWO_MODULES,
        &[("Sources/Model/Session.bloom", MODEL), ("Sources/App/Probe.bloom", &probe)],
    );
    subscribes_to_every_field(&code(&root, "Sources/App/Probe.bloom"));
}

#[test]
fn a_computed_property_of_the_views_own_file_reads_only_its_fields() {
    let source = format!("{MODEL}\n{PROP_PROBE}");
    let root = package("own-file", ONE_MODULE, &[("Sources/App/Probe.bloom", &source)]);
    let out = code(&root, "Sources/App/Probe.bloom");
    assert!(out.contains(r#"const $fields0 = ["token"] as const;"#), "{out}");
}

#[test]
fn a_member_of_the_views_own_file_that_reads_no_field_subscribes_to_nothing() {
    let source = r#"@Observable
public final class Clock {
  public var ticks = 0
  public var label: String { "clock" }
}

public struct Probe: View {
  let clock: Clock
  var body: some View {
    Text(clock.label)
  }
}
"#;
    let root = package("own-file-nothing", ONE_MODULE, &[("Sources/App/Probe.bloom", source)]);
    let out = code(&root, "Sources/App/Probe.bloom");
    assert!(!out.contains("useObserved"), "{out}");
}

#[test]
fn another_files_member_called_only_in_a_handler_subscribes_to_nothing() {
    let probe = r#"public struct Probe: View {
  let session: Session
  var body: some View {
    Button(Text("Check")).onPress { if session.canUsePrivateApi { print("yes") } }
  }
}
"#;
    let root = package(
        "handler-only",
        ONE_MODULE,
        &[("Sources/App/Session.bloom", MODEL), ("Sources/App/Probe.bloom", probe)],
    );
    let out = code(&root, "Sources/App/Probe.bloom");
    assert!(!out.contains("useObserved"), "{out}");
}
