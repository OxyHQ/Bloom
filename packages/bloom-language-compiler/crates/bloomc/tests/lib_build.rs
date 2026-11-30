//! `bloomc build <package> --out <dir> --lib` (ADR 0004 G2): a view-free Bloom package as a
//! plain npm library, `.js` beside `.d.ts`, with the standard library it reaches compiled in and
//! every relative specifier naming a `.js` file. Node runs it with no Bloom plugin and no React,
//! React Native, Expo or `@oxy.so/bloom-language` installed, and tsc checks a TS consumer of it.
//!
//! Needs Node (and the repository's TypeScript for the consumer check): skipped without them.

use std::path::Path;
use std::process::Command;

fn has(program: &str) -> bool {
    Command::new(program).arg("--version").output().is_ok_and(|o| o.status.success())
}

#[test]
fn a_view_free_package_builds_as_a_library_node_and_tsc_consume() {
    if !has("node") {
        eprintln!("skipped: no node");
        return;
    }
    let package = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/lib-package");
    let out = Path::new(env!("CARGO_TARGET_TMPDIR")).join("lib-package-out");
    let _ = std::fs::remove_dir_all(&out);
    let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
        .args(["build", &package.to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
        .output()
        .expect("bloomc runs");
    let stderr = String::from_utf8_lossy(&run.stderr);
    assert!(run.status.success(), "{stderr}");

    // Every file is JavaScript, its specifiers `.js`, and nothing reaches the UI.
    let mut files = Vec::new();
    let mut dirs = vec![out.clone()];
    while let Some(dir) = dirs.pop() {
        for entry in std::fs::read_dir(&dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                dirs.push(path);
            } else {
                files.push(path);
            }
        }
    }
    let js: Vec<_> = files.iter().filter(|p| p.extension().is_some_and(|e| e == "js")).collect();
    assert!(js.iter().any(|p| p.ends_with("Sources/Lib/Gate.js")), "{files:?}");
    assert!(js.iter().any(|p| p.ends_with("std/Bloom/Concurrency.js")), "{files:?}");
    assert!(files.iter().any(|p| p.ends_with("Sources/Lib/Gate.d.ts")), "{files:?}");
    assert!(!files.iter().any(|p| p.to_string_lossy().ends_with(".d.bloom.ts")), "{files:?}");
    for file in &files {
        let text = std::fs::read_to_string(file).unwrap();
        for line in text
            .lines()
            .filter(|l| l.starts_with("import ") || l.starts_with("export ") && l.contains(" from "))
        {
            let Some(end) = line.rfind(['"', '\'']) else { continue };
            let Some(start) = line[..end].rfind(['"', '\'']) else { continue };
            let specifier = &line[start + 1..end];
            let ui = ["react", "react-native", "@oxy.so/bloom-language", "@oxy.so/bloom"]
                .iter()
                .any(|p| specifier == *p || specifier.starts_with(&format!("{p}/")))
                || specifier.starts_with("expo");
            assert!(!ui, "{}: {line}", file.display());
            let relative = specifier.starts_with("./") || specifier.starts_with("../");
            assert!(!relative || specifier.ends_with(".js"), "{}: {line}", file.display());
        }
    }

    // Node runs it, as any ES module package.
    let script = format!(
        r#"
const gate = await import({gate:?});
const session = await import({session:?});
const g = gate.Gate$$init();
const lines = await session.twice(g);
const claims = gate.claims('{{"subject":"u1","scopes":["read"]}}');
console.log(JSON.stringify({{ lines, claims, path: gate.pathOf("https://oxy.so/a/b?c=1"), initials: gate.initials("ada lovelace"), handle: gate.isHandle("@ada"), bad: gate.isHandle("ada") }}));
"#,
        gate = format!("file://{}", out.join("Sources/Lib/Gate.js").display()),
        session = format!("file://{}", out.join("Sources/Lib/Session.js").display()),
    );
    let node = Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
    let stdout = String::from_utf8_lossy(&node.stdout);
    assert!(node.status.success(), "{}", String::from_utf8_lossy(&node.stderr));
    assert_eq!(
        stdout.trim(),
        r#"{"lines":["token","token","refreshes 2"],"claims":{"subject":"u1","scopes":["read"]},"path":"/a/b","initials":"AL","handle":true,"bad":false}"#
    );

    // tsc reads the declarations as a package's.
    let Some(tsc) =
        package.ancestors().map(|d| d.join("node_modules/typescript/bin/tsc")).find(|p| p.is_file())
    else {
        eprintln!("skipped the tsc check: no node_modules/typescript");
        return;
    };
    let consumer = out.join("consumer.ts");
    std::fs::write(
        &consumer,
        "import { Gate$$init, claims, pathOf } from './Sources/Lib/Gate.js';\nimport { twice } from './Sources/Lib/Session.js';\nconst g = Gate$$init();\nconst lines: Promise<readonly string[]> = twice(g);\nconst path: string = pathOf('x');\nconst who: string | undefined = claims('{}')?.subject;\nvoid lines; void path; void who;\n",
    )
    .unwrap();
    let check = Command::new("node")
        .arg(&tsc)
        .args([
            "--noEmit",
            "--strict",
            "--module",
            "nodenext",
            "--moduleResolution",
            "nodenext",
            "--target",
            "es2022",
            "--skipLibCheck",
            "false",
        ])
        .arg(&consumer)
        .current_dir(&out)
        .output()
        .expect("tsc runs");
    assert!(
        check.status.success(),
        "{}{}",
        String::from_utf8_lossy(&check.stdout),
        String::from_utf8_lossy(&check.stderr)
    );
}
