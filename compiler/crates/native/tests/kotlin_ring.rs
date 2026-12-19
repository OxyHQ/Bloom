//! `.ring` on Android as the web draws it: `.none` is no ring (never a `Colors.none` the theme has not), and the offset is passed
//! by name, so a view's `.corner(…)` (which the emitter adds as `corner =`) never collides with it (Homiio's chosen card and colour
//! swatch, which kotlinc refused).

use std::path::PathBuf;

const SOURCE: &str = r#"public struct Card: View {
  let chosen: Bool

  public var body: some View {
    VStack { Text("Home") }
      .ring(chosen ? .primary : .none, .thick, .xs)
      .corner(.full)
  }
}

public struct Plain: View {
  public var body: some View {
    Text("Swatch").ring(.foreground, .thin, "3")
  }
}
"#;

fn kotlin() -> String {
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-native-ring-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.ring\"),\n  targets: [.app(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    emitted
        .iter()
        .filter(|f| f.text.contains("fun Card(") || f.text.contains("fun Plain("))
        .map(|f| f.text.clone())
        .collect()
}

#[test]
fn a_ring_of_none_is_no_ring_and_its_offset_never_collides_with_the_corner() {
    let kt = kotlin();
    assert!(!kt.contains("Colors.none"), "{kt}");
    let rings: Vec<&str> = kt.lines().filter(|l| l.contains(".bloomRing(")).collect();
    assert!(!rings.is_empty(), "{kt}");
    let card = rings
        .iter()
        .find(|l| l.contains("Colors.primary"))
        .unwrap_or_else(|| panic!("the card's ring:\n{kt}"));
    assert!(card.contains("androidx.compose.ui.graphics.Color.Transparent"), "{card}");
    assert!(card.contains("offset = Space.xs"), "{card}");
    assert!(card.contains("corner = Corner.full"), "{card}");
    let plain = rings
        .iter()
        .find(|l| l.contains("Colors.foreground"))
        .unwrap_or_else(|| panic!("the plain ring:\n{kt}"));
    assert!(plain.contains("offset = Space._3"), "{plain}");
}
