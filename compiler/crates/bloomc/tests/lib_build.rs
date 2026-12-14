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
    copy_fixture("lib-package", name)
}

/// A copy of the package `tests/<fixture>` under the target's temp dir, named `name` (its
/// standard library cache left out: the build writes one beside the sources).
fn copy_fixture(fixture: &str, name: &str) -> std::path::PathBuf {
    let from = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests").join(fixture);
    let to = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join(name);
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
/// `dir/tsconfig.json`: strict ES modules (Node's resolution, ES2022), `extra` compiler options
/// as JSON members, and `files` only.
fn write_tsconfig(dir: &Path, extra: &str, files: &[&Path]) {
    let files: Vec<String> = files.iter().map(|f| format!("{:?}", f.to_string_lossy())).collect();
    let config = format!(
        r#"{{ "compilerOptions": {{ "strict": true, "module": "nodenext", "moduleResolution": "nodenext", "target": "es2022", "skipLibCheck": false, {extra} }}, "files": [{}] }}"#,
        files.join(", ")
    );
    std::fs::write(dir.join("tsconfig.json"), config).unwrap();
}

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
    let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lib-package-out");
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
console.log(JSON.stringify({{ lines, claims, path: gate.pathOf("https://oxy.so/a/b?c=1"), initials: gate.initials("ada lovelace"), handle: gate.isHandle("@ada"), bad: gate.isHandle("ada"), total: gate.total(1, 2, 3), posts: [gate.posts(1), gate.posts(2)] }}));
"#,
        gate = format!("file://{}", out.join("Sources/Lib/Gate.js").display()),
        session = format!("file://{}", out.join("Sources/Lib/Session.js").display()),
    );
    let node = Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
    let stdout = String::from_utf8_lossy(&node.stdout);
    assert!(node.status.success(), "{}", String::from_utf8_lossy(&node.stderr));
    assert_eq!(
        stdout.trim(),
        r#"{"lines":["token","token","refreshes 2"],"claims":{"subject":"u1","scopes":["read"]},"path":"/a/b","initials":"AL","handle":true,"bad":false,"total":6,"posts":["1 post","2 posts"]}"#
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
    // A project of its own (`-p`): a newer tsc refuses files named on its command line beside a
    // tsconfig.json it would not load (TS5112), as CI's does inside the repository.
    write_tsconfig(&out, r#""noEmit": true"#, &[&consumer]);
    let check = Command::new("node")
        .arg(&tsc)
        .args(["-p", "tsconfig.json"])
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
    let src = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lib-package-ts-src");
    let built = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lib-package-ts-built");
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
    let out_dir = format!(r#""declaration": true, "outDir": {:?}"#, built.to_string_lossy());
    write_tsconfig(&src, &out_dir, &[&src.join("Sources/Lib/Session.ts")]);
    let compile = Command::new("node")
        .arg(&tsc)
        .args(["-p", "tsconfig.json"])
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
        "const gate = await import('file://{}');\nconst session = await import('file://{}');\nconsole.log((await session.twice(gate.Gate$$init())).join(','), gate.posts(2));\n",
        gate.display(),
        session.display()
    );
    let node = Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
    assert!(node.status.success(), "{}", String::from_utf8_lossy(&node.stderr));
    assert_eq!(String::from_utf8_lossy(&node.stdout).trim(), "token,token,refreshes 2 2 posts");
}

/// Writes a package of `files` (path, source) under the target's temporary directory as `name`.
fn write_package(name: &str, files: &[(&str, &str)]) -> std::path::PathBuf {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join(name);
    let _ = std::fs::remove_dir_all(&root);
    for (path, source) in files {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, source).unwrap();
    }
    root
}

/// A module imported by its platform alternatives' base name (`./Transport`, as the compiler
/// imports them for Metro) is the build's platform's file: Node resolves no platform suffix.
#[test]
fn a_platform_alternative_is_the_file_of_the_builds_platform() {
    let package = write_package(
        "lib-platforms",
        &[
            (
                "Package.bloom",
                "let package = Package(\n  name: \"Platforms\",\n  platforms: [.iOS(17), .android(26), .web],\n  targets: [.module(\"Lib\")]\n)\n",
            ),
            ("Sources/Lib/Client.bloom", "public func greet() -> String {\n  \"via \" + transport()\n}\n"),
            ("Sources/Lib/Transport.web.bloom", "public func transport() -> String { \"web\" }\n"),
            ("Sources/Lib/Transport.native.bloom", "public func transport() -> String { \"native\" }\n"),
        ],
    );
    let build = |platform: &str, emit: &str| {
        let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("lib-platforms-{platform}-{emit}"));
        let _ = std::fs::remove_dir_all(&out);
        let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
            .args(["build", &package.to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
            .args(["--platform", platform, "--emit", emit])
            .output()
            .expect("bloomc runs");
        assert!(run.status.success(), "{platform} {emit}: {}", String::from_utf8_lossy(&run.stderr));
        out
    };
    let ts = build("web", "ts");
    let client = std::fs::read_to_string(ts.join("Sources/Lib/Client.ts")).unwrap();
    assert!(client.contains("\"./Transport.web.js\""), "{client}");
    assert!(ts.join("Sources/Lib/Transport.web.ts").is_file());
    assert!(
        !ts.join("Sources/Lib/Transport.native.ts").exists(),
        "another platform's alternative is not the library's"
    );
    if !has("node") {
        eprintln!("skipped the Node run: no node");
        return;
    }
    for (platform, expected) in [("web", "via web"), ("ios", "via native"), ("android", "via native")] {
        let out = build(platform, "js");
        let client = format!("file://{}", out.join("Sources/Lib/Client.js").display());
        let script = format!("const client = await import({client:?});\nconsole.log(client.greet());\n");
        let node =
            Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
        assert!(node.status.success(), "{platform}: {}", String::from_utf8_lossy(&node.stderr));
        assert_eq!(String::from_utf8_lossy(&node.stdout).trim(), expected, "{platform}");
    }
}

/// A package named through `..` (`bloomc build ../Lib --out ../dist` from a sibling directory)
/// writes every module under `--out`, never beside its source.
#[test]
fn a_package_named_through_a_parent_directory_builds_under_its_out() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lib-dotdot");
    let _ = std::fs::remove_dir_all(&root);
    let package = copy_package("lib-dotdot/Lib");
    let sibling = root.join("sibling");
    std::fs::create_dir_all(&sibling).unwrap();
    let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
        .args(["build", "../Lib", "--out", "../dist", "--lib"])
        .current_dir(&sibling)
        .output()
        .expect("bloomc runs");
    assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
    assert!(root.join("dist/Sources/Lib/Gate.js").is_file());
    assert!(root.join("dist/std/Bloom/Concurrency.js").is_file());
    assert!(!package.join("Sources/Lib/Gate.js").exists(), "a module written beside its source");
    assert!(
        !package.join(".bloom/std/Bloom/Concurrency.js").exists(),
        "a standard library file written beside its source"
    );
}

/// The output is ES modules: a manifest already in `--out` that reads `.js` as CommonJS is
/// refused before anything is written, not left for Node to reject at import.
#[test]
fn an_out_whose_manifest_is_commonjs_is_refused() {
    let package = copy_package("lib-commonjs");
    let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lib-commonjs-out");
    let _ = std::fs::remove_dir_all(&out);
    std::fs::create_dir_all(&out).unwrap();
    std::fs::write(out.join("package.json"), "{ \"name\": \"x\", \"type\": \"commonjs\" }\n").unwrap();
    let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
        .args(["build", &package.to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
        .output()
        .expect("bloomc runs");
    let stderr = String::from_utf8_lossy(&run.stderr);
    assert!(!run.status.success(), "{stderr}");
    assert!(stderr.contains("\"type\": \"module\""), "{stderr}");
    assert!(!out.join("Sources").exists() && !out.join("std").exists(), "artifacts written: {stderr}");
    // `"type": "module"` builds, the manifest kept as it is.
    std::fs::write(out.join("package.json"), "{ \"name\": \"x\", \"type\": \"module\" }\n").unwrap();
    let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
        .args(["build", &package.to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
        .output()
        .expect("bloomc runs");
    assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
    assert!(out.join("Sources/Lib/Gate.js").is_file());
}

/// oxy-core-bloom-1's acceptance package (@oxy.so/core's client lane in Bloom, OxyHQ/oxy #2411 and
/// #2413): `bloomc build --lib` of it, run by Node as core's published package runs it, prints the
/// 52 conformance lines every backend must print (`expected.txt`).
#[test]
fn oxy_cores_client_lane_builds_as_a_library_and_prints_its_conformance() {
    if !has("node") {
        eprintln!("skipped: no node");
        return;
    }
    let package = copy_fixture("oxy-core-package", "oxy-core-package");
    let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("oxy-core-out");
    let _ = std::fs::remove_dir_all(&out);
    let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
        .args(["build", &package.to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
        .output()
        .expect("bloomc runs");
    assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
    std::fs::copy(package.join("run.mjs"), out.join("run.mjs")).unwrap();
    let node = Command::new("node").arg("run.mjs").current_dir(&out).output().expect("node runs");
    assert!(node.status.success(), "{}", String::from_utf8_lossy(&node.stderr));
    let expected = std::fs::read_to_string(package.join("expected.txt")).unwrap();
    assert_eq!(String::from_utf8_lossy(&node.stdout).trim_end(), expected.trim_end());
}

/// An `@Observable` class in a library (oxy-services-bloom-1's sign-in models): its store is the
/// library's own copy of the React-free `Observable` (`std/Bloom/language/observable.js`), never
/// a renderer's entry (`@oxy.so/bloom-language/core` is React's), under either renderer and
/// either emit; Node runs it and a write notifies its readers.
#[test]
fn an_observable_class_in_a_library_brings_its_own_store() {
    let package = write_package(
        "lib-observable",
        &[
            (
                "Package.bloom",
                "let package = Package(\n  name: \"Models\",\n  platforms: [.web],\n  targets: [.module(\"Lib\")]\n)\n",
            ),
            (
                "Sources/Lib/Counter.bloom",
                "@Observable\npublic final class Counter {\n  public private(set) var n = 0\n\n  public init() {}\n\n  public func bump() { n += 1 }\n}\n",
            ),
        ],
    );
    for renderer in ["dom"] {
        for emit in ["js", "ts"] {
            let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
                .join(format!("lib-observable-{renderer}-{emit}"));
            let _ = std::fs::remove_dir_all(&out);
            let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
                .args(["build", &package.to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
                .args(["--emit", emit])
                .output()
                .expect("bloomc runs");
            assert!(run.status.success(), "{renderer} {emit}: {}", String::from_utf8_lossy(&run.stderr));
            let counter = std::fs::read_to_string(out.join(format!("Sources/Lib/Counter.{emit}"))).unwrap();
            assert!(
                counter.contains("import { Observable } from \"../../std/Bloom/language/observable.js\";"),
                "{renderer} {emit}: {counter}"
            );
            assert!(!counter.contains("@oxy.so/bloom-language"), "{renderer} {emit}: {counter}");
            let store = out.join(format!("std/Bloom/language/observable.{emit}"));
            assert!(store.is_file(), "{renderer} {emit}: no {}", store.display());
            if emit == "js" {
                let types = std::fs::read_to_string(out.join("Sources/Lib/Counter.d.ts")).unwrap();
                assert!(!types.contains("@oxy.so/bloom-language"), "{renderer}: {types}");
            }
        }
    }
    if !has("node") {
        eprintln!("skipped the Node run: no node");
        return;
    }
    let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lib-observable-dom-js");
    let counter = format!("file://{}", out.join("Sources/Lib/Counter.js").display());
    let script = format!(
        "const m = await import({counter:?});\nconst c = m.Counter$$init();\nlet heard = 0;\nc.$subscribe(['n'], () => {{ heard += 1; }});\nm.Counter$bump(c);\nm.Counter$bump(c);\nconsole.log(`${{c.n}} ${{heard}}`);\n"
    );
    let node = Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
    assert!(node.status.success(), "{}", String::from_utf8_lossy(&node.stderr));
    assert_eq!(String::from_utf8_lossy(&node.stdout).trim(), "2 2");
}

/// A library that imports a module of a package it depends on by `path:` (#1509's follow-up, oxy's
/// OxyAccountUI over OxyCore): the dependency's modules are compiled in under `deps/<name>/`, or, when the
/// dependency is also an npm package (`npm:`), imported from its compiled entry (`<npm>/bloom`) and not
/// compiled in. It stopped with "outside the package: a library's modules are its own".
#[test]
fn a_library_imports_a_module_of_a_path_dependency() {
    let root = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("lib-path-dependency");
    let _ = std::fs::remove_dir_all(&root);
    let write = |path: &str, text: &str| {
        let path = root.join(path);
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, text).unwrap();
    };
    write(
        "core/Package.bloom",
        "let package = Package(\n  name: \"Core\",\n  platforms: [.web],\n  targets: [.module(\"Core\")]\n)\n",
    );
    write(
        "core/Sources/Core/Failure.bloom",
        "public struct Failure: Equatable {\n  public let code: String\n}\n\npublic func failure(_ code: String) -> Failure { Failure(code: code) }\n",
    );
    let ui = |npm: &str| {
        format!(
            "let package = Package(\n  name: \"UI\",\n  platforms: [.web],\n  dependencies: [.package(\"Core\", path: \"../core\"{npm})],\n  targets: [.module(\"AccountUI\", dependencies: [\"Core\"])]\n)\n"
        )
    };
    write("ui/Package.bloom", &ui(""));
    write(
        "ui/Sources/AccountUI/Message.bloom",
        "import Core\n\npublic func message(_ code: String) -> String {\n  \"failed: \" + failure(code).code\n}\n",
    );
    let build = |emit: &str, name: &str| {
        let out = root.join(name);
        let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
            .args(["build", &root.join("ui").to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
            .args(["--platform", "web", "--emit", emit])
            .output()
            .expect("bloomc runs");
        assert!(run.status.success(), "{emit}: {}", String::from_utf8_lossy(&run.stderr));
        out
    };
    let ts = build("ts", "out-ts");
    let message = std::fs::read_to_string(ts.join("Sources/AccountUI/Message.ts")).unwrap();
    assert!(message.contains("../../deps/Core/Sources/Core/Failure.js"), "{message}");
    assert!(ts.join("deps/Core/Sources/Core/Failure.ts").is_file());
    assert!(!ts.join("deps/Core/.bloom").exists(), "the dependency's standard library is the library's own");
    if has("node") {
        let js = build("js", "out-js");
        let module = format!("file://{}", js.join("Sources/AccountUI/Message.js").display());
        let script = format!("const m = await import({module:?});\nconsole.log(m.message(\"E1\"));\n");
        let node =
            Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
        assert!(node.status.success(), "{}", String::from_utf8_lossy(&node.stderr));
        assert_eq!(String::from_utf8_lossy(&node.stdout).trim(), "failed: E1");
    }
    // Also an npm package: its compiled entry, and nothing of it compiled in.
    write("ui/Package.bloom", &ui(", npm: \"@acme/core\""));
    let npm = build("ts", "out-npm");
    let message = std::fs::read_to_string(npm.join("Sources/AccountUI/Message.ts")).unwrap();
    assert!(message.contains("\"@acme/core/bloom\""), "{message}");
    assert!(!npm.join("deps").exists());
}

/// A library ships no tests: a `bloom.json` package's `*.test.bloom` files beside their modules, and
/// a `Package.bloom` package's test target, stay out of `--lib`'s output (they were compiled in).
#[test]
fn a_librarys_tests_stay_out_of_it() {
    let layout = write_package(
        "lib-tests-layout",
        &[
            ("bloom.json", "{ \"name\": \"Kit\" }\n"),
            ("lib/Core/Greeting.bloom", "public func greet() -> String { \"hi\" }\n"),
            (
                "lib/Core/Greeting.test.bloom",
                "import Core\n\ntest(\"greet\") {\n  #expect(greet() == \"hi\")\n}\n",
            ),
        ],
    );
    let manifest = write_package(
        "lib-tests-manifest",
        &[
            (
                "Package.bloom",
                "let package = Package(\n  name: \"Kit\",\n  targets: [.module(\"Core\"), .tests(\"CoreTests\", dependencies: [\"Core\"])]\n)\n",
            ),
            ("Sources/Core/Greeting.bloom", "public func greet() -> String { \"hi\" }\n"),
            (
                "Tests/CoreTests/GreetingTests.bloom",
                "import Core\n\ntest(\"greet\") {\n  #expect(greet() == \"hi\")\n}\n",
            ),
        ],
    );
    for (package, module, test) in [
        (&layout, "lib/Core/Greeting.js", "lib/Core/Greeting.test.js"),
        (&manifest, "Sources/Core/Greeting.js", "Tests/CoreTests/GreetingTests.js"),
    ] {
        let out = package.with_file_name(format!("{}-out", package.file_name().unwrap().to_string_lossy()));
        let _ = std::fs::remove_dir_all(&out);
        let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
            .args([
                "build",
                &package.to_string_lossy(),
                "--out",
                &out.to_string_lossy(),
                "--lib",
                "--no-cache",
            ])
            .output()
            .expect("bloomc runs");
        assert!(run.status.success(), "{}", String::from_utf8_lossy(&run.stderr));
        assert!(out.join(module).is_file(), "{}", out.display());
        assert!(!out.join(test).exists(), "a test in the library: {test}");
    }
}

/// A `bloom.json` library built whole (oxy's OxyCore: modules by folder, tests beside them, an
/// Android `extern native` module, platform files and its own `platforms`): the tests stay out of the
/// library, each module's alternative for the build's platform replaces its default file, the native
/// module's bridge is a stub that says it is not linked, an enum case is no use of the standard
/// library's name, and a platform the library does not list is refused.
#[test]
fn a_whole_bloom_json_library_builds_without_its_tests_and_with_a_native_modules_stub() {
    let package = write_package(
        "lib-layout",
        &[
            (
                "bloom.json",
                "{\n  // A library that builds for Android and the web.\n  \"name\": \"Kit\",\n  \"platforms\": [\"android\", \"web\"],\n}\n",
            ),
            (
                "lib/Core/Greeting.bloom",
                "public func greet() -> String {\n  \"hi \" + backend()\n}\n\npublic enum Step {\n  case confirm(String)\n  case done\n}\n\npublic func describe(_ step: Step) -> String {\n  switch step {\n  case .confirm(let code): return \"confirm \" + code\n  case .done: return \"done\"\n  }\n}\n",
            ),
            (
                "lib/Core/Greeting.test.bloom",
                "import Core\n\ntest(\"greet\") {\n  #expect(greet() == \"hi web\")\n}\n",
            ),
            ("lib/Core/Backend.bloom", "func backend() -> String { \"web\" }\n"),
            (
                "lib/Core/Backend.native.bloom",
                "import Platform\n\nfunc backend() -> String { \"native\" }\n\npublic func presence() async throws -> String {\n  try await providerPresence(\"so.oxy.commons\")\n}\n",
            ),
            (
                "modules/Platform/Platform.bloom",
                "extern native \"Platform\" {\n  @extern(\"providerPresence\") public func providerPresence(_ authority: String) async throws -> String\n  @extern(\"providerCall\") public func providerCall(_ authority: String, _ extras: [String: String]) async throws -> [String: String]\n}\n",
            ),
            ("modules/Platform/android/Platform.kt", "// The module's Kotlin.\n"),
        ],
    );
    let build = |platform: &str, emit: &str| {
        let out = bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR"))
            .join(format!("lib-layout-{platform}-{emit}"));
        let _ = std::fs::remove_dir_all(&out);
        let run = Command::new(env!("CARGO_BIN_EXE_bloomc"))
            .args(["build", &package.to_string_lossy(), "--out", &out.to_string_lossy(), "--lib"])
            .args(["--platform", platform, "--emit", emit, "--no-cache"])
            .output()
            .expect("bloomc runs");
        (out, run)
    };
    for emit in ["js", "ts"] {
        for platform in ["web", "android"] {
            let (out, run) = build(platform, emit);
            let stderr = String::from_utf8_lossy(&run.stderr);
            assert!(run.status.success(), "{platform} {emit}: {stderr}");
            assert!(!stderr.contains("warning["), "{platform} {emit}: {stderr}");
            let core = out.join("lib/Core");
            assert!(core.join(format!("Greeting.{emit}")).is_file(), "{platform} {emit}");
            assert!(
                !core.join(format!("Greeting.test.{emit}")).exists(),
                "{platform} {emit}: a test in the library"
            );
            let greeting = std::fs::read_to_string(core.join(format!("Greeting.{emit}"))).unwrap();
            assert!(
                !greeting.contains("Dialogs"),
                "{platform} {emit}: an enum case imported a name\n{greeting}"
            );
            let (own, other) =
                if platform == "web" { ("Backend", "Backend.native") } else { ("Backend.native", "Backend") };
            assert!(core.join(format!("{own}.{emit}")).is_file(), "{platform} {emit}: no {own}");
            assert!(
                !core.join(format!("{other}.{emit}")).exists(),
                "{platform} {emit}: {other} in the library"
            );
            // The native module is the library's on every platform, its bridge a stub.
            let bridge = out.join(format!("modules/Platform/NativePlatformBridge.{emit}"));
            assert!(bridge.is_file(), "{platform} {emit}: {}", bridge.display());
        }
    }
    // A platform the library does not list.
    let (_, run) = build("ios", "js");
    let stderr = String::from_utf8_lossy(&run.stderr);
    assert!(!run.status.success(), "{stderr}");
    assert!(stderr.contains("builds for android, web"), "{stderr}");
    if !has("node") {
        eprintln!("skipped the Node run: no node");
        return;
    }
    for (platform, expected) in
        [("web", "hi web|confirm 1"), ("android", "hi native|confirm 1|false|Platform")]
    {
        let out =
            bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join(format!("lib-layout-{platform}-js"));
        let module = |path: &str| format!("file://{}", out.join(path).display());
        let mut script = format!(
            "const g = await import({:?});\nconst lines = [g.greet(), g.describe({{ kind: 'confirm', _0: '1' }})];\n",
            module("lib/Core/Greeting.js")
        );
        if platform == "android" {
            script.push_str(&format!(
                "const b = await import({:?});\nconst p = await import({:?});\nlines.push(String(p.isAvailable()));\ntry {{ await b.presence(); lines.push('linked'); }} catch (e) {{ lines.push(/native module Platform/.test(e.message) ? 'Platform' : e.message); }}\n",
                module("lib/Core/Backend.native.js"),
                module("modules/Platform/NativePlatformBridge.js")
            ));
        }
        script.push_str("console.log(lines.join('|'));\n");
        let node =
            Command::new("node").args(["--input-type=module", "-e", &script]).output().expect("node runs");
        assert!(node.status.success(), "{platform}: {}", String::from_utf8_lossy(&node.stderr));
        assert_eq!(String::from_utf8_lossy(&node.stdout).trim(), expected, "{platform}");
    }
}
