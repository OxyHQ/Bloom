//! A class's `private var` that owns its array or dictionary (`bloom_lang::cow`'s `fields`) is
//! mutable storage on the Kotlin backend: an element write is one store (`grid[i] = v`), never
//! `grid = grid.replacing(i, v)`, which copied the whole list per write (the QR code's grid
//! wrote every module that way, eight times over: seconds of frames and hundreds of MB of
//! garbage). A read that escapes still copies.

fn emit(name: &str, source: &str) -> (String, Vec<String>) {
    let root = std::env::temp_dir().join(format!("bloom-native-owned-fields-{}-{name}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Owned\",\n  platforms: [.android(26)],\n  targets: [.module(\"Grid\")]\n)\n",
        ),
        ("Sources/Grid/Grid.bloom", source),
    ] {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().expect("dir")).expect("package");
        std::fs::write(path, text).expect("source");
    }
    let program = bloom_native::load(&root);
    let _ = std::fs::remove_dir_all(&root);
    let program =
        program.unwrap_or_else(|p| panic!("{:?}", p.iter().map(|p| &p.message).collect::<Vec<_>>()));
    let (files, problems) = bloom_native::kotlin::emit_all(&program);
    let text = files.iter().find(|f| f.text.contains("class Grid")).expect("Grid's file").text.clone();
    (text, problems.iter().map(|p| p.message.clone()).collect())
}

const GRID: &str = r#"final class Grid {
  let size: Int
  private var cells: [Bool]
  private var counts: [String: Int] = [:]
  private var log: [Int] = []

  init(size: Int) {
    self.size = size
    self.cells = Array(repeating: false, count: size * size)
  }

  func set(_ x: Int, _ y: Int, _ on: Bool) {
    self.cells[y * self.size + x] = on
    self.counts["set"] = (self.counts["set"] ?? 0) + 1
    self.log.append(x)
  }

  func flip(_ i: Int) {
    self.cells[i] = !self.cells[i]
  }

  func snapshot() -> [Bool] {
    self.cells
  }

  func clear() {
    self.cells = Array(repeating: false, count: self.size * self.size)
    self.log += [0]
  }
}

public func gridCount() -> Int {
  let grid = Grid(size: 3)
  grid.set(1, 1, true)
  grid.flip(0)
  return grid.snapshot().count
}
"#;

#[test]
fn an_owned_field_is_mutable_storage_written_in_place() {
    let (text, problems) = emit("grid", GRID);
    assert!(problems.is_empty(), "{problems:?}");
    // Declared as mutable storage of its own.
    assert!(text.contains("private var cells: MutableList<Boolean>"), "{text}");
    assert!(text.contains("private var counts: MutableMap<String, Long> = mutableMapOf"), "{text}");
    assert!(text.contains("private var log: MutableList<Long> = mutableListOf"), "{text}");
    // Element writes and mutating members are one store each, never a copy of the list.
    assert!(!text.contains("replacing("), "{text}");
    assert!(!text.contains(".copy("), "{text}");
    assert!(text.contains("this.cells[Math.addExact(Math.multiplyExact(y, this.size), x)] = on\n"), "{text}");
    assert!(text.contains("this.cells[i] = !this.cells[i]\n"), "{text}");
    assert!(text.contains("this.counts[\"set\"] = "), "{text}");
    assert!(text.contains("this.log.bloomAppend(x)\n"), "{text}");
    // Set again: fresh storage of its own; appended to in place.
    assert!(text.contains("this.cells = arrayRepeating(false, "), "{text}");
    assert!(text.contains("this.log.addAll(listOf(0L))\n"), "{text}");
}

#[test]
fn an_owned_field_read_that_escapes_is_a_copy() {
    let (text, _) = emit("escape", GRID);
    let snapshot = text.find("fun snapshot()").expect("snapshot");
    let body = &text[snapshot..snapshot + 120];
    assert!(body.contains("cells.toList()"), "{body}");
}

/// A field the class also names bare (`seen[k] = v`, Swift's implicit `self`) is not one the
/// analysis follows: it keeps its copies, every write the same.
#[test]
fn a_field_named_bare_keeps_its_copies() {
    let (text, problems) = emit(
        "bare",
        "final class Grid {\n  private var seen: [String: Int] = [:]\n\n  func mark(_ k: String) {\n    seen[k] = 1\n    self.seen[\"all\"] = 2\n  }\n}\n\npublic func marks() -> Int {\n  Grid().mark(\"a\")\n  return 1\n}\n",
    );
    assert!(problems.is_empty(), "{problems:?}");
    assert!(text.contains("private var seen: Map<String, Long>"), "{text}");
    assert!(!text.contains("MutableMap"), "{text}");
}
