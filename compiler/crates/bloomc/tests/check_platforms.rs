//! `bloom check` holds a package to every platform it builds for: what the DOM renderer draws
//! (B0960), and what the Compose and SwiftUI backends emit, as `bloom build` would find them.
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

fn bloom(cwd: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_bloom")).current_dir(cwd).args(args).output().unwrap()
}

fn text(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned() + &String::from_utf8_lossy(&output.stdout)
}

fn scratch(name: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-check-platforms-{name}-{}", std::process::id()));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    root
}

/// A view generic over an item that conforms to a protocol type-checks and the native backends emit it, but the DOM renderer does not
/// draw it yet (its witnesses are not passed): B0960 on the web only. A view generic over any item is drawn (a generic TS function).
const GENERIC_VIEW: &str = "/// A view generic over what it frames.
public struct Framed<Item: Labelled>: View {
  public let item: Item

  public var body: some View {
    Text(item.label)
  }
}

/// What a framed item says.
public protocol Labelled {
  var label: String { get }
}
";

#[test]
fn check_reports_what_the_dom_renderer_does_not_draw() {
    let root = scratch("app");
    let made = bloom(&root, &["new", "Probe"]);
    assert!(made.status.success(), "{}", text(&made));
    let app = root.join("Probe");
    let clean = bloom(&app, &["check"]);
    let out = text(&clean);
    assert!(clean.status.success(), "{out}");
    // Every platform the manifest lists, in its order.
    let web = out.find("bloom: web:").expect(&out);
    let android = out.find("bloom: android: the Compose backend draws the package").expect(&out);
    let ios = out.find("bloom: ios: the SwiftUI backend draws the package").expect(&out);
    assert!(web < android && android < ios, "{out}");
    // Nothing changed: each platform's result is the last check's.
    let again = text(&bloom(&app, &["check"]));
    assert!(again.contains("compiled 0 of"), "{again}");
    assert!(
        again.contains("android: the Compose backend draws the package (unchanged since the last check)"),
        "{again}"
    );

    fs::write(app.join("lib/greeting/Framed.bloom"), GENERIC_VIEW).unwrap();
    let broken = bloom(&app, &["check"]);
    let out = text(&broken);
    assert!(!broken.status.success(), "a view the DOM does not draw fails the check: {out}");
    assert!(
        out.contains("error[B0960]: the DOM renderer does not draw a generic view whose type parameters conform to a protocol yet"),
        "{out}"
    );
    assert!(out.contains("lib/greeting/Framed.bloom:2:15"), "{out}");
    assert!(out.contains("(1 error)"), "{out}");
    // A failed file is compiled again, so its report is never lost to the cache.
    let again = text(&bloom(&app, &["check", "--platform", "web"]));
    assert!(again.contains("error[B0960]"), "{again}");

    // `--platform` picks the platforms: the native ones draw it.
    let native = bloom(&app, &["check", "--platform", "android,ios"]);
    let out = text(&native);
    assert!(native.status.success(), "{out}");
    assert!(!out.contains("bloom: web:") && !out.contains("B0960"), "{out}");
    assert!(out.contains("bloom: android:") && out.contains("bloom: ios:"), "{out}");
    let _ = fs::remove_dir_all(&root);
}

#[test]
fn a_library_is_checked_for_its_own_platforms() {
    let root = scratch("library");
    let made = bloom(&root, &["new", "Kit", "--template", "module"]);
    assert!(made.status.success(), "{}", text(&made));
    let kit = root.join("Kit");
    let manifest = fs::read_to_string(kit.join("bloom.json")).unwrap();
    fs::write(
        kit.join("bloom.json"),
        manifest
            .replace("\"name\": \"Kit\",", "\"name\": \"Kit\",\n  \"platforms\": [\"android\", \"web\"],"),
    )
    .unwrap();
    let checked = bloom(&kit, &["check"]);
    let out = text(&checked);
    assert!(checked.status.success(), "{out}");
    assert!(out.contains("bloom: web:") && out.contains("bloom: android:"), "{out}");
    assert!(!out.contains("bloom: ios:"), "a library is not held to a platform it does not list: {out}");
    let refused = bloom(&kit, &["check", "--platform", "ios"]);
    let out = text(&refused);
    assert!(!refused.status.success(), "{out}");
    assert!(
        out.contains("--platform ios: the manifest does not list it among its platforms (android, web)"),
        "{out}"
    );
    let _ = fs::remove_dir_all(&root);
}
