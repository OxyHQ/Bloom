//! A bar's tab with a person's picture in its glyph's place on the DOM: `BottomBar(Tab(…).avatar(picture))` is the runtime's `barTab` with
//! the picture last, read again as what it is written from changes (a session that loads the reader), its glyph still imported for the tab's
//! other forms; a tab without one stays the four-argument call.

use std::path::{Path, PathBuf};

use bloom_lang::{Options, compile};

fn package(name: &str, files: &[(&str, &str)]) -> PathBuf {
    let root = Path::new(env!("CARGO_TARGET_TMPDIR")).join("dom_bottom_tab_avatar").join(name);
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
    assert!(js.contains("\"Home\", \"index\", RiHome5Line, RiHome5Fill)"), "{js}");
    // Profile: its glyphs, no badge, and the picture as a getter over the observable.
    assert!(
        js.contains(
            "barTab(\"Profile\", \"you\", RiAccountCircleLine, RiAccountCircleFill, undefined, $r(() => ({ url: me$observed().url, name: \"Nate\", loading: me$observed().loading })))"
        ),
        "{js}"
    );
}
