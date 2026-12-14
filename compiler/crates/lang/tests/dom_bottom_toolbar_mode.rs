//! A screen's bottom toolbar mode on the DOM (`docs/toolbar-contract.md` §10): `.bottomToolbar(mode)` takes the standard library's
//! `BottomToolbarMode` (`.tabs`, `.docked`, `.hidden`, `.search(…)`, `.reply(…)` and its builders), and `.bottomToolbar(view, options)`
//! stays the screen's own bar in the tabs' place.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_bottom_toolbar_mode").join(name);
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
    .module("Shell"),
  ]
)
"#;

fn web(name: &str, source: &str) -> bloom_lang::Output {
    let root = package(name, &[("Package.bloom", MANIFEST), ("Sources/Shell/Screen.bloom", source)]);
    let path = root.join("Sources/Shell/Screen.bloom");
    compile(
        source,
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    )
}

#[test]
fn a_reply_mode_type_checks_and_reaches_the_runtime() {
    let source = r#"public struct Post: View {
  @State var draft: String = ""

  var body: some View {
    VStack { Text("post") }
      .bottomToolbar(
        .reply("Reply to @nate", text: draft, onText: { words in draft = words })
          .avatar(DestinationAvatar(url: none, name: "Nate"))
          .action("image", "Gallery") { }
          .onExpand { words in draft = words }
          .onSubmit { words in draft = "" }
      )
  }
}
"#;
    let out = web("reply", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // The app's toolbar takes the mode, read again as the draft changes; the struct's builders are its methods.
    assert!(
        js.contains("m$bottomToolbarMode(VStack(Text(\"post\")), $r(() => BottomToolbarMode$onSubmit("),
        "{js}"
    );
    assert!(
        js.contains("BottomToolbarMode$avatar((BottomToolbarMode$$reply)(\"Reply to @nate\", draft()"),
        "{js}"
    );
    assert!(!js.contains("m$bottomToolbar("), "{js}");
}

#[test]
fn the_tabs_modes_and_a_choice_of_modes_are_modes() {
    let source = r#"public struct Explore: View {
  @State var query: String = ""
  @State var searching: Bool = false
  let mode: BottomToolbarMode = .docked

  var body: some View {
    VStack {
      Text("a").bottomToolbar(.tabs)
      Text("b").bottomToolbar(.hidden.sending(false))
      Text("c").bottomToolbar(searching ? .search("Search", text: query, onText: { q in query = q }) : .tabs)
      Text("d").bottomToolbar(mode)
      Text("e").bottomToolbar(BottomToolbarMode.docked)
    }
  }
}
"#;
    let out = web("tabs", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert_eq!(js.matches("m$bottomToolbarMode(").count(), 5, "{js}");
    assert!(!js.contains("m$bottomToolbar("), "{js}");
}

#[test]
fn a_screens_own_bar_stays_a_view_with_its_options() {
    let source = r#"public struct Chat: View {
  var body: some View {
    VStack { Text("chat") }
      .bottomToolbar(Text("composer"), { tabs: true, placement: "overlay" })
  }
}
"#;
    let out = web("own", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    assert!(
        js.contains("m$bottomToolbar(VStack(Text(\"chat\")), Text(\"composer\"), { tabs: true, placement: \"overlay\" })"),
        "{js}"
    );
    assert!(!js.contains("m$bottomToolbarMode("), "{js}");
}

#[test]
fn a_mode_of_the_wrong_kind_is_refused() {
    let source = r#"public struct Post: View {
  var body: some View {
    VStack { Text("post") }
      .bottomToolbar(.reply("Reply", text: 3, onText: { words in }))
  }
}
"#;
    let out = web("wrong", source);
    assert!(!out.diagnostics.is_empty(), "a number is no reply's text");
}

/// `.replacesBottomBar(…)`, deprecated by `.bottomToolbar(mode)` and its options, is removed: a screen that still writes it does not
/// compile, so no app keeps the old form unseen.
#[test]
fn replaces_bottom_bar_is_removed() {
    let output = web(
        "removed",
        "public struct Screen: View {\n  var body: some View {\n    Text(\"camera\").replacesBottomBar()\n  }\n}\n",
    );
    assert!(!output.diagnostics.is_empty(), "{:#?}", output.warnings);
}

/// A chain's own `.bottomToolbar(.hidden)` beside its own bar (a compose screen's Publish row) is applied outside the bar, in either order:
/// the bar steps aside only for a `.hidden` a view inside it declares (an app's foot bar around a full-screen route), as on Android and
/// SwiftUI. A mode further in than another bar of its own is that bar's, and stays where it is.
#[test]
fn a_chains_own_mode_is_applied_outside_its_own_bar() {
    let source = r#"public struct Compose: View {
  var body: some View {
    VStack { Text("draft") }
      .bottomToolbar(.hidden)
      .padding(.md)
      .bottomToolbar(Text("Publish"), { placement: "inset" })
  }
}

public struct Write: View {
  var body: some View {
    VStack { Text("draft") }
      .bottomToolbar(Text("Publish"), { placement: "inset" })
      .bottomToolbar(.hidden)
  }
}

public struct Foot: View {
  var body: some View {
    VStack { Text("draft") }
      .bottomToolbar(.reply("Reply", text: "", onText: { words in }))
      .bottomToolbar(Text("Publish"), { placement: "inset" })
      .bottomToolbar(Text("Sign in"), { placement: "overlay", tabs: true })
  }
}
"#;
    let out = web("beside", source);
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    let body = |name: &str| {
        let start = js.find(&format!("function {name}(")).unwrap_or_else(|| panic!("{name}:\n{js}"));
        let rest = &js[start..];
        rest[..rest.find("\n}\n").unwrap_or(rest.len())].to_string()
    };
    for name in ["Compose", "Write"] {
        let text = body(name);
        let mode = text.find("m$bottomToolbarMode(").unwrap_or_else(|| panic!("{name}:\n{text}"));
        let bar = text.find("m$bottomToolbar(").unwrap_or_else(|| panic!("{name}:\n{text}"));
        // The outermost call is written first: the mode wraps the bar.
        assert!(mode < bar, "{name}'s own `.hidden` is inside its own bar:\n{text}");
        assert_eq!(text.matches("m$bottomToolbarMode(").count(), 1, "{text}");
    }
    assert!(body("Compose").contains("m$padding("), "{js}");
    // The reply is inside the Publish row's chain, which the outer bar holds: it goes out to the Publish row, not past the bar around it.
    let foot = body("Foot");
    let sign_in = foot.find("m$bottomToolbar(").unwrap();
    let mode = foot.find("m$bottomToolbarMode(").unwrap();
    assert!(sign_in < mode, "{foot}");
    assert_eq!(foot.matches("m$bottomToolbar(").count(), 2, "{foot}");
}
