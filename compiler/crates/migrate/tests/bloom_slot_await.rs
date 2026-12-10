//! An async closure handed to a `.bloom` module's function is Bloom's (its slot typed
//! `async throws`): its `await`s are `try await`, not the TS-callback form `await x?` (B0214).

use bloom_migrate::{Status, migrate};

#[test]
fn an_await_in_a_bloom_slot_is_try_await() {
    let root = std::env::temp_dir().join(format!("bloom-migrate-slot-await-{}", std::process::id()));
    std::fs::create_dir_all(root.join("components")).expect("a temporary app");
    std::fs::write(
        root.join("components/Retry.bloom"),
        "public struct Retry: View {\n  var onRetry: (() async throws -> Void)? = none\n  \
         var body: some View { Text(\"Retry\") }\n}\n",
    )
    .expect("a .bloom module");
    let ts = "import { toElement } from '@oxy.so/bloom-language/core';\n\
              import { Retry } from './Retry.bloom';\n\n\
              export function Failed({ reload }: { reload: () => Promise<void> }) {\n  \
              return toElement(Retry({ onRetry: async () => {\n    await reload();\n  } }));\n}\n";
    let options =
        bloom_lang::Options { root: Some(root.clone()), allow_ts_imports: true, ..Default::default() };
    let m = migrate(ts, "components/Failed.tsx", &options);
    let _ = std::fs::remove_dir_all(&root);
    let bloom = m.bloom.clone().unwrap_or_default();
    assert!(bloom.contains("try await reload()"), "{bloom}\n{:?}", m.reasons);
    assert!(!bloom.contains("await reload()?"), "{bloom}");
    assert_ne!(m.status, Status::Refused, "{bloom}\n{:?}", m.reasons);
}
