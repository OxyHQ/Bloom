//! Kotlin's precedence and lambdas where Bloom's read differs:
//!
//! - a dictionary write keyed by `??` (`ready[conversation ?? ""] = []`): `to` binds tighter than `?:`, so the key is its own
//!   operand, `ready + ((conversation ?: "") to listOf())`, never `conversation ?: ("" to listOf())`, which kotlinc refuses
//!   (Gemies' SDK, 2026-12-17);
//! - a closure's shorthand parameter called (`starLabel.map { $0(star) } ?? …`): `it(star)`, never `$0(star)`, which kotlinc
//!   refused in BloomUI's RatingInput (reading `$0` as no name of the lambda's).

use std::path::PathBuf;

const SOURCE: &str = r#"public final class Outcomes {
  var ready: [String: [String]] = [:]

  public init() {}

  public func drop(_ conversation: String?) { ready[conversation ?? ""] = [] }
}

public struct Stars: View {
  public var starLabel: ((Int) -> String)? = none

  public var body: some View {
    VStack {
      for star in 1...3 {
        Text(starLabel.map { $0(star) } ?? "\(star)")
      }
    }
  }
}
"#;

fn kotlin(tag: &str) -> String {
    let root: PathBuf =
        std::env::temp_dir().join(format!("bloom-native-kotlin-operands-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/App");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"App\",\n  platforms: [.android(26)],\n  app: App(id: \"so.oxy.operands\"),\n  targets: [.app(\"App\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("App.bloom"), SOURCE).expect("source");
    let program = bloom_native::load_with_std(&root, &[]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    let _ = std::fs::remove_dir_all(&root);
    emitted
        .iter()
        .filter(|f| f.text.contains("Outcomes") || f.text.contains("Stars"))
        .map(|f| f.text.as_str())
        .collect::<Vec<_>>()
        .join("\n")
}

#[test]
fn a_dictionary_write_keyed_by_a_default_keeps_the_key_whole() {
    let text = kotlin("key");
    assert!(text.contains("ready + ((conversation ?: \"\") to "), "{text}");
    assert!(!text.contains("conversation ?: \"\" to"), "{text}");
}

#[test]
fn a_shorthand_parameter_called_is_the_lambda_s_own() {
    let text = kotlin("shorthand");
    assert!(text.contains("starLabel?.let({ it(star) })"), "{text}");
    assert!(!text.contains("$0("), "{text}");
}
