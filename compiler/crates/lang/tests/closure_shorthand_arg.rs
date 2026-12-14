//! `f({ clearCachedData })` (mc11's soundness gap, 12-02): JS's object shorthand to the eye, a
//! closure (`() => clearCachedData`) to Bloom. Where TS takes the argument unchecked (a zustand
//! store's `getState()` is an intersection the bridge leaves `Foreign`), it compiled to the closure
//! silently; it is now B0201. Where the parameter's type is known it already was.
//! (Its own file, not `dom.rs`: tests appended to one shared file made every pair of PRs conflict.)

use std::path::PathBuf;

use bloom_lang::{Options, compile};

const LIB: &str = r#"interface PostsStoreState {
  resetViewerState: (options?: { clearCachedData?: boolean }) => void;
}
interface StoreApi<T> { getState: () => T }
type UseBoundStore<S> = { (): S; <U>(selector: (state: S) => U): U } & StoreApi<S>;
export declare const usePostsStore: UseBoundStore<PostsStoreState>;
export declare function each(f: () => boolean): void;
"#;

fn compiled(name: &str, source: &str) -> (Vec<(String, String)>, String) {
    let root: PathBuf =
        bloom_test_dir::run_dir(env!("CARGO_TARGET_TMPDIR")).join("closure_shorthand_arg").join(name);
    let _ = std::fs::remove_dir_all(&root);
    std::fs::create_dir_all(&root).unwrap();
    std::fs::write(root.join("lib.d.ts"), LIB).unwrap();
    let path = root.join("a.bloom");
    std::fs::write(&path, source).unwrap();
    let out = compile(source, &path.to_string_lossy(), &Options::default());
    let found = out.diagnostics.iter().map(|d| (d.code.to_string(), d.rendered.clone())).collect();
    (found, out.code)
}

#[test]
fn a_bare_name_closure_where_ts_checks_nothing_is_an_error() {
    let (found, _) = compiled(
        "error",
        r#"import { usePostsStore } from "./lib"

func reset(clearCachedData: Bool) {
  usePostsStore.getState().resetViewerState({ clearCachedData })
}
"#,
    );
    assert!(
        found.iter().any(|(code, text)| code == "B0201"
            && text.contains("`{ clearCachedData }` is a closure, not an object")
            && text.contains("{ clearCachedData: clearCachedData }")),
        "{found:?}"
    );
}

#[test]
fn the_object_and_the_closure_written_out_compile() {
    let (found, code) = compiled(
        "written",
        r#"import { usePostsStore, each } from "./lib"

func reset(clearCachedData: Bool) {
  usePostsStore.getState().resetViewerState({ clearCachedData: clearCachedData })
  usePostsStore.getState().resetViewerState({ () in clearCachedData })
  each({ clearCachedData })
}
"#,
    );
    let errors: Vec<_> = found.iter().filter(|(code, _)| code.starts_with("B0")).collect();
    assert!(errors.is_empty(), "{errors:?}");
    assert!(code.contains("resetViewerState({ clearCachedData: clearCachedData })"), "{code}");
    assert!(code.contains("resetViewerState(() => clearCachedData)"), "{code}");
    // Where TS's parameter is a function, the bare name is the closure it reads as.
    assert!(code.contains("each(() => clearCachedData)"), "{code}");
}

#[test]
fn a_trailing_block_of_one_name_is_not_an_argument() {
    let (found, _) = compiled(
        "trailing",
        r#"import { each } from "./lib"

func run(done: Bool) {
  each { done }
}
"#,
    );
    assert!(!found.iter().any(|(_, text)| text.contains("is a closure, not an object")), "{found:?}");
}
