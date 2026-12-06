//! `bloomc migrate --from 0.x` and `bloomc fmt --fix` rewrite the names the toolbar rename retired
//! (B0952): `.header(Header(…))` is `.topToolbar(TopToolbar(…))`, `.footer` is `.bottomToolbar`.

use std::path::PathBuf;
use std::process::Command;

const OLD: &str = "public struct Bar: View {
  var body: some View {
    ZStack { Text(\"x\") }
    .headerPlacement(.overlay)
    .header(Header(Text(\"Title\")).onBack {})
    .footer { Text(\"f\") }
  }
}
";

const NEW: &str = "public struct Bar: View {
  var body: some View {
    ZStack { Text(\"x\") }
    .topToolbarPlacement(.overlay)
    .topToolbar(TopToolbar(Text(\"Title\")).onBack {})
    .bottomToolbar { Text(\"f\") }
  }
}
";

fn project(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("bloomc-retired-{}-{name}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(dir.join("Bar.bloom"), OLD).unwrap();
    dir
}

fn bloomc(dir: &PathBuf, args: &[&str]) -> (bool, String) {
    let run =
        Command::new(env!("CARGO_BIN_EXE_bloomc")).args(args).current_dir(dir).output().expect("bloomc runs");
    (run.status.success(), String::from_utf8_lossy(&run.stdout).into_owned())
}

#[test]
fn check_says_the_new_name() {
    let dir = project("check");
    let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
        .args(["check", "Bar.bloom"])
        .current_dir(&dir)
        .output()
        .unwrap();
    let text = String::from_utf8_lossy(&run.stderr).into_owned() + &String::from_utf8_lossy(&run.stdout);
    assert!(!run.status.success(), "{text}");
    assert!(text.contains("error[B0952]") && text.contains("write `topToolbar`"), "{text}");
    assert!(text.contains("bloomc migrate --from 0.x"), "{text}");
}

#[test]
fn migrate_from_0x_rewrites_the_retired_names() {
    let dir = project("migrate");
    let (_, out) = bloomc(&dir, &["migrate", "--from", "0.x", "Bar.bloom"]);
    assert!(out.contains("migrated Bar.bloom"), "{out}");
    assert_eq!(std::fs::read_to_string(dir.join("Bar.bloom")).unwrap(), NEW);
    let (ok, _) = bloomc(&dir, &["check", "Bar.bloom"]);
    assert!(ok);
    // Run again: nothing left to rewrite.
    let (_, again) = bloomc(&dir, &["migrate", "--from", "0.x", "Bar.bloom"]);
    assert!(!again.contains("migrated"), "{again}");
}

#[test]
fn migrate_check_lists_the_file_and_leaves_it() {
    let dir = project("check-mode");
    let (ok, out) = bloomc(&dir, &["migrate", "--from", "0.x", "--check", "Bar.bloom"]);
    assert!(!ok && out.contains("would migrate Bar.bloom"), "{out}");
    assert_eq!(std::fs::read_to_string(dir.join("Bar.bloom")).unwrap(), OLD);
}

#[test]
fn fmt_fix_rewrites_them_too() {
    let dir = project("fmt");
    bloomc(&dir, &["fmt", "--fix", "Bar.bloom"]);
    let text = std::fs::read_to_string(dir.join("Bar.bloom")).unwrap();
    assert!(text.contains(".topToolbar(TopToolbar(") && text.contains(".bottomToolbar {"), "{text}");
}
