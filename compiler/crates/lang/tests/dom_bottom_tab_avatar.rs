//! A bar's tab with a person's picture in its glyph's place on the DOM: `BottomBar(Tab(…).avatar(picture))` is the runtime's `barTab` with
//! the picture last, read again as what it is written from changes (a session that loads the reader), its glyph still imported for the tab's
//! other forms; a tab without one stays the four-argument call.

use std::path::PathBuf;

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("dom_bottom_tab_avatar").join(name);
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

#[test]
fn a_tab_with_a_picture_hands_it_to_the_bar_reactively() {
    let source = r#"@Observable
public final class Me {
  public var url: String? = none
  public var loading: Bool = true
}

public struct Bar: View {
  let me: Me

  var body: some View {
    BottomBar(
      Tab(route: "index", title: "Home", icon: "home5"),
      Tab(route: "you", title: "Profile", icon: "accountCircle")
        .avatar(DestinationAvatar(url: me.url, name: "Nate", loading: me.loading)),
    )
  }
}
"#;
    let root = package("bar", &[("Package.bloom", MANIFEST), ("Sources/Shell/Bar.bloom", source)]);
    let path = root.join("Sources/Shell/Bar.bloom");
    let out = compile(
        source,
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    // Home: its glyph and its filled one, nothing after.
    assert!(js.contains("\"Home\", \"index\", GlyphMetaHomeprism, GlyphMetaHomeprismFill)"), "{js}");
    // Profile: its glyphs, no badge, and the picture as a getter over the observable.
    assert!(
        js.contains(
            "barTab(\"Profile\", \"you\", GlyphAccountCircle, GlyphAccountCircleFill, undefined, $r(() => ({ url: me$observed().url, name: \"Nate\", loading: me$observed().loading })))"
        ),
        "{js}"
    );
}

/// A badge written from state (an unread count) is handed as a getter too, so the bar shows it once the count arrives and drops it at 0;
/// a constant badge stays a value.
#[test]
fn a_tab_badge_from_state_is_read_again_as_it_changes() {
    let source = r#"@Observable
public final class Inbox {
  public var unread: Int = 0
}

public struct Bar: View {
  let inbox: Inbox

  var body: some View {
    BottomBar(
      Tab(route: "index", title: "Home", icon: "home5").badge(TabBadge.dot),
      Tab(route: "activity", title: "Activity", icon: "notification3")
        .badge(inbox.unread > 0 ? TabBadge.count(inbox.unread) : none),
    )
  }
}
"#;
    let root = package("badge", &[("Package.bloom", MANIFEST), ("Sources/Shell/Bar.bloom", source)]);
    let path = root.join("Sources/Shell/Bar.bloom");
    let out = compile(
        source,
        &path.to_string_lossy(),
        &Options { platform: Some(bloom_lang::Platform::Web), ..Options::default() },
    );
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let js = out.code;
    let activity = js.find("\"Activity\", \"activity\"").expect(&js);
    let call = &js[activity..activity + js[activity..].find('\n').unwrap_or(js.len() - activity)];
    assert!(call.contains("$r(() =>") && call.contains("inbox$observed().unread"), "{js}");
}
