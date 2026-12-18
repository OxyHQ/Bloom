//! `place op= value` on the Kotlin backend: `place = place op value`, with the value kept whole.
//! Swift's `op=` binds loosest, so its value is one operand; spliced bare after Kotlin's `op`, a
//! looser operator inside it (`?:`, or `-` after `-`) took the place as its own left side.

use std::path::PathBuf;

fn package(tag: &str, source: &str) -> PathBuf {
    let root = std::env::temp_dir().join(format!("bloom-native-compound-{tag}-{}", std::process::id()));
    let module = root.join("Sources/Sums");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Sums\",\n  platforms: [.android(26)],\n  targets: [.module(\"Sums\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(module.join("Sums.bloom"), source).expect("source");
    root
}

fn emit(tag: &str, source: &str) -> String {
    let root = package(tag, source);
    let app = bloom_native::load_modules(&root, &[], None).unwrap_or_else(|p| panic!("{}", p[0].message));
    let (files, problems) = bloom_native::kotlin::emit_all(&app);
    let _ = std::fs::remove_dir_all(&root);
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    files.iter().map(|f| f.text.clone()).collect()
}

/// Homiio's rent totals (`paid += payment.paidAmount ?? payment.amount`): `paid + (a ?: b)`.
/// Bare, Kotlin read `(paid + a) ?: b`, a `Double?` added to a `Double`, and the app did not build.
#[test]
fn a_default_is_one_operand() {
    let source = "public func paid(_ amounts: [Double?], _ due: Double) -> Double {\n  var paid = 0.0\n  for amount in amounts {\n    paid += amount ?? due\n  }\n  return paid\n}\n";
    let text = emit("default", source);
    assert!(text.contains("paid = paid + (amount ?: due)"), "{text}");
}

/// `x -= a - b` takes away the difference: `x - (a - b)`. Bare, `x - a - b` built and was wrong.
#[test]
fn a_difference_is_taken_away_whole() {
    let source = "public func left(_ owed: Double, _ a: Double, _ b: Double) -> Double {\n  var x = owed\n  x -= a - b\n  x *= a + b\n  return x\n}\n";
    let text = emit("difference", source);
    assert!(text.contains("x = x - (a - b)"), "{text}");
    assert!(text.contains("x = x * (a + b)"), "{text}");
}

/// A class's field takes the same path through its place: `self.total + (a ?: b)`.
#[test]
fn a_field_keeps_its_value_whole() {
    let source = "public final class Tally {\n  public var total = 0.0\n  public func add(_ a: Double?, _ b: Double) {\n    total += a ?? b\n  }\n}\n";
    let text = emit("field", source);
    assert!(text.contains("+ (a ?: b)"), "{text}");
}
