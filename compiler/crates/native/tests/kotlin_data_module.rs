//! The standard library's data module on Kotlin, as an app that reads a keyed query and makes a `Mutation` compiles it: Data.bloom's
//! Kotlin was never compiled before (kotlinc refused 45 places in it), so what it needs of the emitter is held here, and compile-apps.sh's
//! UIBench (a `@Query`, a `Mutation` and `QueryContent`) compiles it with kotlinc and the runtime's hooks (DataHooks.kt).

use std::path::PathBuf;

/// The Kotlin of an app whose one view reads a keyed query and makes a `Mutation`, and the Data module's own file (`Data.kt`).
fn emit(tag: &str) -> (String, String, Vec<String>) {
    let root: PathBuf = std::env::temp_dir().join(format!("bloom-native-data-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&root);
    let module = root.join("Sources/Bench");
    std::fs::create_dir_all(&module).expect("package");
    std::fs::write(
        root.join("Package.bloom"),
        "let package = Package(\n  name: \"Bench\",\n  platforms: [.android(26)],\n  app: App(id: \"so.bloom.bench\"),\n  targets: [.app(\"Bench\")]\n)\n",
    )
    .expect("manifest");
    std::fs::write(
        module.join("App.bloom"),
        "import Bloom\n\nstruct App: View {\n  @Query(key: [\"n\"]) private var n: Int = { signal in 3 }\n  @State private var save = Mutation(success: \"Saved\", failure: \"Failed\") { (x: Int) in x * 2 }\n  var body: some View {\n    Text(\"\\(n.value ?? 0)\").onPress { save.start(1) }\n  }\n}\n",
    )
    .expect("source");
    let program =
        bloom_native::load_with_std(&root, &["JSON"]).unwrap_or_else(|p| panic!("{}", p[0].message));
    let out = root.join("out");
    bloom_native::android::write_app_project(&out, &program, "so.bloom.bench", 26).expect("project");
    let mut runtime = Vec::new();
    for entry in std::fs::read_dir(out.join("app/src/main/kotlin/so/oxy/bloom/std")).expect("std").flatten() {
        runtime.push(entry.file_name().to_string_lossy().into_owned());
    }
    let (emitted, problems) = bloom_native::kotlin::emit_all(&program);
    assert!(problems.is_empty(), "{}", problems[0].render(None));
    let data = emitted
        .iter()
        .find(|f| f.path.ends_with("so/oxy/bloom/std/Data.kt"))
        .map(|f| f.text.clone())
        .expect("the app's keyed query links the data module");
    let app = emitted.iter().find(|f| f.path.ends_with("App.kt")).map(|f| f.text.clone()).expect("App.kt");
    let _ = std::fs::remove_dir_all(&root);
    (data, app, runtime)
}

#[test]
fn the_data_module_takes_toast_from_bloomui_and_its_hooks_from_the_runtime() {
    let (data, app, runtime) = emit("links");
    assert!(data.contains("import so.oxy.bloom.ui.toast\n"), "Mutation's toasts: {data}");
    assert!(runtime.iter().any(|f| f == "DataHooks.kt"), "{runtime:?}");
    assert!(runtime.iter().any(|f| f == "DataExterns.kt"), "{runtime:?}");
    assert!(app.contains("useKeyedQuery("), "{app}");
}

#[test]
fn a_class_member_takes_its_class_type_parameters_without_naming_them_again() {
    let (data, _, _) = emit("members");
    assert!(data.contains("class Mutation<Input, Output>("), "{data}");
    assert!(data.contains("  suspend fun Mutation_callAsFunction(input: Input): Output {"), "{data}");
    assert!(!data.contains("fun <Input, Output> Mutation_callAsFunction"), "{data}");
}

#[test]
fn a_generic_alias_and_a_generic_struct_init_name_their_type_parameters() {
    let (data, _, _) = emit("generics");
    assert!(data.contains("typealias ModelHandle<T> = Any?"), "{data}");
    assert!(data.contains("typealias MutationHandle<A, R> = Any?"), "{data}");
    assert!(data.contains("): QuerySpec<T> {"), "{data}");
    assert!(data.contains("var self: QuerySpec<T>\n"), "{data}");
}

#[test]
fn methods_told_apart_by_their_labels_are_members_named_by_them() {
    let (data, _, _) = emit("overloads");
    assert!(data.contains("fun invalidate_0___refetch(key: QueryKey"), "{data}");
    assert!(data.contains("fun invalidate_0_exactly_refetch(exactly: QueryKey"), "{data}");
    assert!(data.contains("fun invalidate_0_where_refetch(where: (QueryKey) -> Boolean"), "{data}");
}

#[test]
fn a_constrained_extension_of_a_generic_type_is_kotlin_extensions_with_its_bounds() {
    let (data, _, _) = emit("constrained");
    assert!(
        data.contains("interface PageOfItems<Self : PageOfItems<Self, Item>, Item>"),
        "the protocol's own associated type is its parameter: {data}"
    );
    assert!(
        data.contains(
            "fun <T : PageOfItems<T, T_Item>, T_Item> Paged<T>.mapItems(change: (T_Item) -> T_Item): Paged<T>"
        ),
        "{data}"
    );
    assert!(
        data.contains("val <T : PageOfItems<T, T_Item>, T_Item> Paged<T>.allItems: List<T_Item>"),
        "{data}"
    );
}

#[test]
fn a_switch_over_a_value_narrowed_present_types_its_subject() {
    let (data, _, _) = emit("narrowed");
    assert!(data.contains("when (val s1: QueryRetry = retry) {"), "{data}");
}

#[test]
fn a_hook_that_calls_a_hook_composes() {
    let (data, _, _) = emit("hooks");
    assert!(data.contains("@Composable fun <T> useKeyedQuery("), "{data}");
    assert!(data.contains("@Composable fun <T, V> useQuery("), "{data}");
}
