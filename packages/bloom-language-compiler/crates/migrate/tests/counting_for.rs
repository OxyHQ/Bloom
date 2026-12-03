//! A C-style `for` in a migrated module: a `while` over its counter, in a scope of its own.

use bloom_migrate::{Status, migrate};

fn migrated(body: &str) -> bloom_migrate::Migration {
    let ts = format!(
        "import {{ Text, view }} from '@oxy.so/bloom-language';\n\n\
         function total(start: number, end: number): number {{\n  let sum = start - start;\n{body}\n  return sum;\n}}\n\n\
         export const Total = view(function Total({{ n }}: {{ n: number }}) {{\n  return Text(String(total(0, n)));\n}});\n"
    );
    migrate(&ts, "Total.tsx", &bloom_lang::Options { allow_ts_imports: true, ..Default::default() })
}

#[test]
fn a_counting_for_is_a_range_loop() {
    let m = migrated("  for (let i = start; i < end; i++) {\n    sum += i;\n  }");
    assert_eq!(m.status, Status::Migrated, "{:?}", m.reasons);
    let bloom = m.bloom.unwrap_or_default();
    assert!(
        bloom.contains("var i = start") && bloom.contains("while i < end {") && bloom.contains("i += 1"),
        "{bloom}"
    );
}

#[test]
fn its_test_is_read_each_turn() {
    let m = migrated(
        "  for (let i = Math.max(0, start - 2); i <= Math.min(end - 1, start + 2); i += 1) {\n    sum += i;\n  }",
    );
    assert_eq!(m.status, Status::Migrated, "{:?}", m.reasons);
    let bloom = m.bloom.unwrap_or_default();
    assert!(bloom.contains("while i <= "), "{bloom}");
}

#[test]
fn a_body_with_continue_keeps_the_refusal() {
    let m = migrated("  for (let i = start; i < end; i++) {\n    if (i === 2) continue;\n    sum += i;\n  }");
    assert_eq!(m.status, Status::Refused);
    assert!(m.reasons.iter().any(|r| r.code == "statement:for"), "{:?}", m.reasons);
}

#[test]
fn a_counter_the_body_moves_is_moved_as_in_js() {
    let m = migrated("  for (let i = start; i < end; i++) {\n    sum += i;\n    i += 1;\n  }");
    assert_eq!(m.status, Status::Migrated, "{:?}", m.reasons);
}
