//! What Homiio's Bloom app (Homiio#919, on Bloom main e2cb511710) wrote that `bloom check --platform android` passed and kotlinc
//! refused, each now Kotlin that compiles and draws what the DOM draws:
//!
//! - a view as a list row's title (`ListItem(Text(n.title).weight(.bold).lines(1))`): the runtime's `titleView`, never a lambda where
//!   `title: String` goes;
//! - an accent tone's `default` as a grouped icon's tint (`GroupedSectionIcon(glyph).tint(.default)`): the primary, as `rows.ts` draws
//!   it, never `Colors.default`, which the theme has not;
//! - `date + seconds` (`Calendar.current.startOfDay(Date() + 86400.0) + 36000.0`): a new `Date` that much later, never a `plus` Kotlin's
//!   `Date` has not;
//! - a dialog button's colour chosen by a condition (`color: reject ? "destructive" : "default"`): the spec string of each branch, never
//!   the token class the runtime's `DialogButton.color: String` does not take.

use std::path::PathBuf;

const SOURCE: &str = r#"public func disc(_ neutral: Bool) -> View {
  if neutral { return GroupedSectionIcon(.settings).tint(.default) }
  return GroupedSectionIcon(.settings).tint(.success)
}

public func tomorrowAtTen() -> Date {
  Calendar.current.startOfDay(Date() + 86400.0) + 36000.0
}

public func yesterday() -> Date { Date() - 86400.0 }

public struct Row: View {
  let title: String
  let read: Bool

  public var body: some View {
    ListItem(Text(title).weight(read ? .medium : .bold).lines(1))
      .supporting("A message")
      .prefix(disc(read))
      .label(title)
  }
}

public struct Decide: View {
  @State private var open = true
  @State private var reject = false

  public var body: some View {
    Text("Decide")
      .dialog(
        $open,
        Dialog { Text("Sure?") }
          .title("Decide")
          .buttons(
            [
              { label: "Confirm", color: reject ? "destructive" : "default", onPress: { open = false } },
              { label: "Cancel", color: "cancel", onPress: { open = false } },
            ],
          ),
      )
  }
}
"#;

fn kotlin(tag: &str) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-homiio-919-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.homiio919\"),\n  targets: [.app(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    emitted
        .iter()
        .filter(|f| {
            f.text.contains("fun Row(")
                || f.text.contains("fun tomorrowAtTen(")
                || f.text.contains("fun Decide(")
        })
        .map(|f| f.text.as_str())
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn a_view_as_a_list_row_s_title_is_its_title_view() {
    let text = kotlin("title");
    assert!(text.contains("titleView = {"), "{text}");
    assert!(!text.contains("ListItem({"), "{text}");
}

#[test]
fn an_accent_tone_s_default_tint_is_the_primary() {
    let text = kotlin("tint");
    assert!(text.contains("Colors.primary"), "{text}");
    assert!(!text.contains("Colors.default"), "{text}");
}

#[test]
fn a_date_plus_seconds_is_a_new_date() {
    let text = kotlin("date");
    assert!(text.contains(".milliseconds + (86400.0) * 1000.0)"), "{text}");
    assert!(text.contains(".milliseconds - (86400.0) * 1000.0)"), "{text}");
    assert!(!text.contains("Date() + "), "{text}");
}

#[test]
fn a_dialog_button_s_chosen_colour_is_its_spec_string() {
    let text = kotlin("dialog");
    assert!(text.contains("color = (if (reject) \"destructive\" else \"default\")"), "{text}");
    assert!(text.contains("color = \"cancel\""), "{text}");
    assert!(!text.contains("DialogActionColor("), "{text}");
}
