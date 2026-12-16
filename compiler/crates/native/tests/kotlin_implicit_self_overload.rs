//! A class's method overloaded by its labels, called from another of its methods without `self.` (Swift's implicit `self`): the
//! call names the overload the checker picked (`catchUp_0_from_to`), as `self.catchUp(from:to:)` does. It was emitted as the
//! method's written name (`catchUp(from = …, to = …)`), which no Kotlin member has: Allo's `AlloChat` failed with "Unresolved
//! reference" until the overload was renamed.

const LOG: &str = r#"struct StepError: Error {
  let code: String
}

final class Log {
  var head = 0

  func exclusive<T>(_ work: () async throws -> T) async throws -> T {
    await catchUp()
    return try await work()
  }

  func catchUp() async {
    head += 1
  }

  func audited<T>(_ work: () async throws -> T) async throws -> T {
    do {
      return try await work()
    } catch let behind as StepError {
      if behind.code != "behind" {
        throw behind
      }
      try await catchUp(from: head, to: head + 1)
      try await self.catchUp(from: head, to: head + 2)
      return try await work()
    }
  }

  func catchUp(from: Int, to: Int) async throws {
    head = to - from
  }
}
"#;

#[test]
fn an_overloaded_method_called_without_self_names_its_overload() {
    let root =
        std::env::temp_dir().join(format!("bloom-native-implicit-self-overload-{}", std::process::id()));
    for (path, text) in [
        (
            "Package.bloom",
            "let package = Package(\n  name: \"Logs\",\n  platforms: [.android(26)],\n  targets: [.module(\"Logs\")]\n)\n",
        ),
        ("Sources/Logs/Log.bloom", LOG),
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
    assert!(problems.is_empty(), "{:?}", problems.iter().map(|p| &p.message).collect::<Vec<_>>());
    let text = files.iter().find(|f| f.text.contains("class Log")).expect("Log's file").text.clone();
    assert!(text.contains("suspend fun catchUp_0() {"), "{text}");
    assert!(text.contains("suspend fun catchUp_0_from_to(from: Long, to: Long) {"), "{text}");
    // The bare calls, as the `self.` one.
    assert!(text.contains("    catchUp_0()\n    return work()"), "{text}");
    assert!(text.contains("          catchUp_0_from_to(head, Math.addExact(head, 1L))\n"), "{text}");
    assert!(text.contains("          this.catchUp_0_from_to(head, Math.addExact(head, 2L))\n"), "{text}");
    assert!(!text.contains("catchUp(from ="), "{text}");
    assert!(!text.contains(" catchUp()"), "{text}");
}
