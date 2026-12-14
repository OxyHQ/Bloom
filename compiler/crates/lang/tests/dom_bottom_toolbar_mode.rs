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

/// The deprecated `.replacesBottomBar(…)` (`deprecated_chains.rs`): a warning (B0951) that says what to write, and the chain compiled as
/// the new form is, byte for byte, in each of its four shapes.
#[test]
fn the_deprecated_replaces_bottom_bar_is_its_new_form() {
    let shapes: [(&str, &str, &str); 7] = [
        // An own bar, no argument (or `true`): the bar takes the tabs' place, the new default.
        (
            "own",
            r#"Text("compose").bottomToolbar(Text("Publish")).replacesBottomBar()"#,
            r#"Text("compose").bottomToolbar(Text("Publish"))"#,
        ),
        // An own bar, `false`: the tabs stay under it.
        (
            "own-false",
            r#"Text("chat").bottomToolbar(Text("composer"), { placement: "overlay" }).replacesBottomBar(false)"#,
            r#"Text("chat").bottomToolbar(Text("composer"), { placement: "overlay", tabs: true })"#,
        ),
        // An own bar, a value: the tabs stay under it while the value is false.
        (
            "own-value",
            r#"Text("feed").bottomToolbar(Text("Sign in"), { placement: "overlay", foot: "bleed" }).replacesBottomBar(!signedIn)"#,
            r#"Text("feed").bottomToolbar(Text("Sign in"), { placement: "overlay", foot: "bleed", tabs: !(!signedIn) })"#,
        ),
        // An own bar written as a builder: its builder in a `Group`, its options after it.
        (
            "own-builder",
            r#"Text("draft").bottomToolbar { Text("composer") }.replacesBottomBar(false)"#,
            r#"Text("draft").bottomToolbar(Group { Text("composer") }, { tabs: true })"#,
        ),
        // No own bar: the app's toolbar goes.
        ("none", r#"Text("camera").replacesBottomBar()"#, r#"Text("camera").bottomToolbar(.hidden)"#),
        // No own bar, `false`: nothing.
        ("none-false", r#"Text("page").replacesBottomBar(false)"#, r#"Text("page")"#),
        // No own bar, a value: the toolbar goes while it is true.
        (
            "none-value",
            r#"Text("reel").replacesBottomBar(signedIn)"#,
            r#"Text("reel").bottomToolbar(signedIn ? .hidden : .tabs)"#,
        ),
    ];
    for (name, old, new) in shapes {
        let view = |chain: &str| {
            format!(
                "public struct Screen: View {{\n  let signedIn: Bool\n\n  var body: some View {{\n    {chain}\n  }}\n}}\n"
            )
        };
        let deprecated = web(&format!("{name}-old"), &view(old));
        let current = web(&format!("{name}-new"), &view(new));
        assert!(deprecated.diagnostics.is_empty(), "{name}: {:#?}", deprecated.diagnostics);
        assert!(current.diagnostics.is_empty(), "{name}: {:#?}", current.diagnostics);
        let warned: Vec<_> = deprecated.warnings.iter().filter(|w| w.code == "B0951").collect();
        assert_eq!(warned.len(), 1, "{name}: {:#?}", deprecated.warnings);
        assert!(warned[0].message.contains("`.replacesBottomBar` is deprecated"), "{name}");
        assert!(current.warnings.iter().all(|w| w.code != "B0951"), "{name}: {:#?}", current.warnings);
        assert_eq!(deprecated.code, current.code, "{name}");
    }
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
