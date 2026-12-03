//! `bloom_lang::backend`: the checked program a native backend reads (ADR 0003), from the same
//! front end `compile` emits TypeScript from.

use bloom_lang::backend::{self, CallRes, Ty};
use bloom_lang::{Options, compile};

const SOURCE: &str = r#"
public struct Post { public let title: String; public var likes: Int = 0 }
extension Post { public func liked() -> Post { Post(title: self.title, likes: self.likes + 1) } }
public func total(_ posts: [Post]) -> Int { posts.map { $0.liked().likes }.reduce(0) { $0 + $1 } }
"#;

#[test]
fn the_checked_program_is_what_compile_emits_from() {
    let checked = backend::checked(SOURCE, "post.bloom", &Options::default());
    assert!(checked.diagnostics.is_empty(), "{:?}", checked.diagnostics);
    // Every expression the checker typed has a type a backend can read, and the extension
    // call resolved to its lowered function.
    assert!(checked.result.types.values().all(|ty| !matches!(ty, Ty::Unknown)));
    assert!(
        checked
            .result
            .calls
            .values()
            .any(|c| matches!(c, CallRes::Extension { func, .. } if &**func == "Post$liked"))
    );
    assert!(checked.result.defs.iter().any(|d| d.name == "Post"));
    assert_eq!(compile(SOURCE, "post.bloom", &Options::default()).diagnostics.len(), 0);
}

#[test]
fn its_errors_are_compiles() {
    let bad = "public func f() -> Int { \"x\" }\n";
    let checked = backend::checked(bad, "bad.bloom", &Options::default());
    let compiled = compile(bad, "bad.bloom", &Options::default());
    let codes = |ds: &[bloom_lang::Diagnostic]| ds.iter().map(|d| d.code).collect::<Vec<_>>();
    assert!(!checked.diagnostics.is_empty());
    assert_eq!(codes(&checked.diagnostics), codes(&compiled.diagnostics));
    assert!(!checked.diagnostics[0].rendered.is_empty());
}

/// The expression ids of a tree's type members' bodies (methods, computed properties, inits).
fn member_expr_ids(file: &bloom_lang::Ast) -> Vec<bloom_lang::backend::ExprId> {
    use bloom_lang::analysis::{Node, walk_stmt};
    use bloom_lang::ast::{ItemKind, TypeMember, TypeMemberKind};
    let mut ids = Vec::new();
    let mut members: Vec<&TypeMember> = Vec::new();
    for item in &file.items {
        match &item.kind {
            ItemKind::Struct(s) => members.extend(s.surface.iter().flat_map(|b| &b.members)),
            ItemKind::Class(c) => members.extend(&c.body.members),
            ItemKind::Enum(e) => members.extend(&e.members),
            _ => {}
        }
    }
    for member in members {
        let body = match &member.kind {
            TypeMemberKind::Func(f) => &f.body,
            TypeMemberKind::Computed { body, .. } => body,
            _ => continue,
        };
        for stmt in &body.stmts {
            walk_stmt(stmt, &mut |node| {
                if let Node::Expr(e) = node {
                    ids.push(e.id);
                }
            });
        }
    }
    ids
}

/// Every expression id in a tree, anywhere.
fn all_expr_ids(file: &bloom_lang::Ast) -> std::collections::HashSet<bloom_lang::backend::ExprId> {
    let mut ids = std::collections::HashSet::new();
    bloom_lang::analysis::walk_file(file, &mut |node| {
        if let bloom_lang::analysis::Node::Expr(e) = node {
            ids.insert(e.id);
        }
    });
    ids
}

const MEMBERS: &str = r#"
public struct Counter {
  public var count: Int = 0
  public var doubled: Int { count * 2 }
  public mutating func bump(by n: Int) { count += n }
}

public final class Feed {
  public var posts: [String] = []
  public init() {}
  public func add(_ title: String) { posts.append(title.uppercased()) }
  public var isEmpty: Bool { posts.isEmpty }
}

public enum Tab: String {
  case home, search
  public var title: String { self == .home ? "Home" : "Search" }
}

public struct Rows: View {
  let rows: [String]
  var body: some View {
    List {
      for row in rows {
        Text(row)
      }
    }
  }
}
"#;

#[test]
fn the_native_tree_keeps_members_in_place_with_the_ids_the_checker_typed() {
    let tree = backend::native_tree(MEMBERS, "members.bloom", &Options::default());
    assert!(tree.diagnostics.is_empty(), "{:?}", tree.diagnostics);
    let in_place = member_expr_ids(&tree.file);
    assert!(in_place.len() > 10, "{in_place:?}");
    // Each member expression of the tree as written is one the checker typed, in its tree.
    let lowered = all_expr_ids(&tree.lowered);
    let missing: Vec<_> = in_place.iter().filter(|id| !lowered.contains(id)).collect();
    assert!(missing.is_empty(), "member expressions not in the checker's tree: {missing:?}");
    // The view stays as written: no TS runtime rewrite of its `List`.
    let names: Vec<String> = tree
        .lowered
        .items
        .iter()
        .filter_map(|i| match &i.kind {
            bloom_lang::ast::ItemKind::Fn(f) => Some(f.name.name.clone()),
            _ => None,
        })
        .collect();
    assert!(names.iter().any(|n| n == "Counter$bump"), "{names:?}");
}

/// Every emit fixture checks as a native tree with the findings `checked` reports, and every
/// member expression of its tree as written is in the checker's.
#[test]
fn every_emit_fixture_checks_as_a_native_tree() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/emit");
    let mut differ = Vec::new();
    for entry in std::fs::read_dir(&dir).unwrap().flatten() {
        let path = entry.path();
        if path.extension().is_none_or(|e| e != "bloom") {
            continue;
        }
        let source = std::fs::read_to_string(&path).unwrap();
        let name = path.file_name().unwrap().to_string_lossy().to_string();
        let options = Options { root: Some(dir.parent().unwrap().to_path_buf()), ..Options::default() };
        let tree = backend::native_tree(&source, &name, &options);
        let checked = backend::checked(&source, &name, &options);
        let codes = |ds: &[bloom_lang::Diagnostic]| ds.iter().map(|d| d.code).collect::<Vec<_>>();
        if codes(&tree.diagnostics) != codes(&checked.diagnostics) {
            differ.push(format!(
                "{name}: {:?} vs {:?}",
                codes(&tree.diagnostics),
                codes(&checked.diagnostics)
            ));
        }
    }
    assert!(differ.is_empty(), "{}", differ.join("\n"));
}

/// The forms a rewrite takes apart before the walk reaches them are recorded too: a `Button`'s
/// `Label` content and each icon member in it (both arms of a ternary), and a `Toggle`'s
/// `.description(d)`, which folds into the `Toggle` call.
#[test]
fn the_nested_bloomui_forms_a_rewrite_takes_apart_are_recorded() {
    let root = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("native-tree-ui-nested");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/App")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shop\",\n  platforms: [.iOS(17), .android(26), .web],\n  targets: [.app(\"App\")]\n)\n",
    )
    .unwrap();
    let source = r#"public struct Row: View {
  let likes: Int
  let isLiked: Bool
  @State private var on = false
  var body: some View {
    VStack {
      Button { like() } label: {
        Label("\(likes)", icon: isLiked ? .heartFill : .heart)
      }
      Toggle("Alerts", isOn: $on).description("When someone replies")
    }
  }
  func like() {}
}
"#;
    let path = root.join("Sources/App/Row.bloom");
    std::fs::write(&path, source).unwrap();
    let tree = backend::native_tree(source, &path.to_string_lossy(), &Options::default());
    assert!(tree.diagnostics.is_empty(), "{:?}", tree.diagnostics);
    let forms = &tree.result.ui_forms;
    assert!(forms.values().any(|f| f.written == "Label"), "{forms:?}");
    assert!(forms.values().any(|f| f.written == ".description"), "{forms:?}");
    let glyphs: std::collections::BTreeSet<&str> =
        forms.values().filter(|f| f.written == "icon").filter_map(|f| f.detail.as_deref()).collect();
    assert_eq!(glyphs, ["RiHeartFill", "RiHeartLine"].into_iter().collect(), "{forms:?}");
    let file_ids = all_expr_ids(&tree.file);
    assert!(forms.keys().all(|id| file_ids.contains(id)), "{forms:?}");
}

/// A package file's BloomUI forms (`List`, `ForEach`, `Label`, an icon member, `.lineLimit`,
/// `.refreshable`): rewritten before checking, each recorded by its written id (`ui_forms`), so
/// a native backend draws it as written from `file`, its parts typed.
#[test]
fn the_bloomui_forms_a_lowering_rewrote_are_recorded_by_their_written_ids() {
    let root = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("native-tree-ui");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/App")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shop\",\n  platforms: [.iOS(17), .android(26), .web],\n  targets: [.app(\"App\")]\n)\n",
    )
    .unwrap();
    let source = r#"public struct Shop: View {
  let items: [String]
  @State private var liked = false
  var body: some View {
    VStack {
      List(items) { item in
        Text(item).lineLimit(1)
      }
      .refreshable { await reload() }
      ForEach(items) { item in
        Label(item, icon: .heart)
      }
      Toggle("Liked", isOn: $liked)
    }
  }
  func reload() async {}
}
"#;
    let path = root.join("Sources/App/Shop.bloom");
    std::fs::write(&path, source).unwrap();
    let tree = backend::native_tree(source, &path.to_string_lossy(), &Options::default());
    assert!(tree.diagnostics.is_empty(), "{:?}", tree.diagnostics);
    let written: std::collections::BTreeSet<&str> =
        tree.result.ui_forms.values().map(|f| f.written.as_str()).collect();
    for form in ["List", "ForEach", "Label", "Toggle", "icon", ".lineLimit", ".refreshable"] {
        assert!(written.contains(form), "{form} not recorded: {written:?}");
    }
    let refresh = tree.result.ui_forms.values().find(|f| f.written == ".refreshable").unwrap();
    assert_eq!(refresh.detail.as_deref(), Some("__refreshing0"));
    // Each recorded form is a node of the tree as written, and its row's `Text` is typed.
    let file_ids = all_expr_ids(&tree.file);
    assert!(tree.result.ui_forms.keys().all(|id| file_ids.contains(id)), "{:?}", tree.result.ui_forms);
    let mut texts = Vec::new();
    bloomlang_walk(&tree.file, &mut |e| {
        if let bloom_lang::ast::ExprKind::Call(c) = &e.kind
            && matches!(&c.callee.kind, bloom_lang::ast::ExprKind::Name(n) if n == "Text")
        {
            texts.push(e.id);
        }
    });
    assert!(!texts.is_empty());
    assert!(texts.iter().all(|id| tree.result.calls.contains_key(id)), "{texts:?}");
}

fn bloomlang_walk(file: &bloom_lang::Ast, f: &mut dyn FnMut(&bloom_lang::ast::Expr)) {
    bloom_lang::analysis::walk_file(file, &mut |node| {
        if let bloom_lang::analysis::Node::Expr(e) = node {
            f(e);
        }
    });
}

/// `.rotationEffect(_:anchor:)` (SwiftUI's) in a package file: the language's `.rotation` in
/// degrees, a token when written out as one, and the chain's `.anchor`; degrees written out that
/// are no token are an error, as any number written where a token goes.
#[test]
fn rotation_effect_is_the_rotation_in_degrees() {
    let root = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("rotation-effect");
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(root.join("Sources/App")).unwrap();
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Shop\",\n  platforms: [.iOS(17), .android(26), .web],\n  targets: [.app(\"App\")]\n)\n",
    )
    .unwrap();
    let source = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../native/tests/golden/rotation_effect.bloom"),
    )
    .unwrap();
    let path = root.join("Sources/App/Turns.bloom");
    std::fs::write(&path, &source).unwrap();
    let out = bloom_lang::compile(&source, &path.to_string_lossy(), &Options::default());
    assert!(out.diagnostics.is_empty(), "{:#?}", out.diagnostics);
    let ts = out.code;
    assert!(ts.contains(r#".rotation("45")"#), "{ts}");
    assert!(ts.contains(".rotation(angle)"), "{ts}");
    assert!(ts.contains(r#".rotation(angle * 57.29577951308232).anchor("top-leading")"#), "{ts}");
    assert!(ts.contains(r#".rotation(open ? ("quarter") : ("none"))"#), "{ts}");
    assert!(ts.contains(r#".rotation("none")"#), "{ts}");

    let bad = source.replace(".degrees(45)", ".degrees(30)");
    std::fs::write(&path, &bad).unwrap();
    let out = bloom_lang::compile(&bad, &path.to_string_lossy(), &Options::default());
    let message: Vec<String> = out.diagnostics.iter().map(|d| d.message.clone()).collect();
    assert!(message.iter().any(|m| m.contains("rotation") && m.contains("30")), "{message:?}");
}
