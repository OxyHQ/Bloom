//! `bloomc build <package> --out <dir> --lib` (ADR 0004 G2): a view-free Bloom package as a
//! plain npm library, `.js` beside `.d.ts`, with the standard library it reaches compiled in and
//! every relative specifier naming a `.js` file. Node runs it with no Bloom plugin and no React,
//! React Native, Expo or `@oxy.so/bloom-language` installed, and tsc checks a TS consumer of it.
//!
//! Needs Node (and the repository's TypeScript for the consumer check): skipped without them.

use std::path::Path;
use std::process::Command;

/// `tests/lib-package` copied under the target's temporary directory as `name`.
fn copy_package(name: &str) -> std::path::PathBuf {
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/lib-package");
    let to = Path::new(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = std::fs::remove_dir_all(&to);
    let mut dirs = vec![from.clone()];
    while let Some(dir) = dirs.pop() {
        for entry in std::fs::read_dir(&dir).unwrap().flatten() {
            let path = entry.path();
            let rel = path.strip_prefix(&from).unwrap();
            if rel.starts_with(".bloom") {
                continue;
            }
            if path.is_dir() {
                dirs.push(path);
            } else {
                let target = to.join(rel);
                std::fs::create_dir_all(target.parent().unwrap()).unwrap();
                std::fs::copy(&path, target).unwrap();
            }
        }
    }
    to
}

/// The repository's TypeScript compiler.
fn tsc() -> Option<std::path::PathBuf> {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .map(|d| d.join("node_modules/typescript/bin/tsc"))
        .find(|p| p.is_file())
}

fn has(program: &str) -> bool {
    Command::new(program).arg("--version").output().is_ok_and(|o| o.status.success())
}

#[test]
fn a_view_free_package_builds_as_a_library_node_and_tsc_consume() {
    if !has("node") {
        eprintln!("skipped: no node");
        return;
    }
    // A copy: the build writes the package's standard library beside its sources.
    let package = copy_package("lib-package-js");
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
    let Some(tsc) = tsc() else {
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

/// `--lib --emit ts`: TypeScript with `.js` specifiers, the standard library as TypeScript too,
/// which a package's own tsc builds (core's CommonJS and ES builds) and Node then runs.
#[test]
fn a_view_free_package_builds_as_typescript_a_packages_tsc_compiles() {
    let Some(tsc) = tsc() else {
        eprintln!("skipped: no node_modules/typescript");
        return;
    };
    if !has("node") {
        eprintln!("skipped: no node");
        return;
    }
    let package = copy_package("lib-package-ts");
    let src = Path::new(env!("CARGO_TARGET_TMPDIR")).join("lib-package-ts-src");
    let built = Path::new(env!("CARGO_TARGET_TMPDIR")).join("lib-package-ts-built");
    let _ = std::fs::remove_dir_all(&src);
    let _ = std::fs::remove_dir_all(&built);
    let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
        .args(["build", &package.to_string_lossy(), "--out", &src.to_string_lossy(), "--lib", "--emit", "ts"])
        .output()
        .expect("bloomc runs");
    assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
    assert!(src.join("Sources/Lib/Gate.ts").is_file());
    assert!(src.join("std/Bloom/Concurrency.ts").is_file());
    let session = std::fs::read_to_string(src.join("Sources/Lib/Session.ts")).unwrap();
    assert!(session.contains("\"./Gate.js\""), "{session}");
    // The package's own tsc: strict, ES modules with declarations.
    let compile = Command::new("node")
        .arg(&tsc)
        .args([
            "--strict",
            "--module",
            "nodenext",
            "--moduleResolution",
            "nodenext",
            "--target",
            "es2022",
            "--declaration",
            "--skipLibCheck",
            "false",
            "--outDir",
        ])
        .arg(&built)
        .arg(src.join("Sources/Lib/Session.ts"))
        .current_dir(&src)
        .output()
        .expect("tsc runs");
    assert!(
        compile.status.success(),
        "{}{}",
        String::from_utf8_lossy(&compile.stdout),
        String::from_utf8_lossy(&compile.stderr)
    );
    std::fs::copy(src.join("package.json"), built.join("package.json")).unwrap();
    let session = built.join("Sources/Lib/Session.js");
    let gate = built.join("Sources/Lib/Gate.js");
    let script = format!(
        "const gate = await import('file://{}');\nconst session = await import('file://{}');\nconsole.log((await session.twice(gate.Gate$$init())).join(','));\n",
        gate.display(),
        session.display()
    );
    let node = Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
    assert!(node.status.success(), "{}", String::from_utf8_lossy(&node.stderr));
    assert_eq!(String::from_utf8_lossy(&node.stdout).trim(), "token,token,refreshes 2");
}
