import Testing

/// The suites that install the one global secret store (`SecretVaultStorage.setBackend`), run one after another: `SecretVaultTests`
/// and `IsolatedKeyTests` each install their own memory backend, and run side by side one replaced the other's mid-test (four
/// `SecretVaultTests` expectations failed on macOS once `IsolatedKeyTests` compiled, 2026-12-18).
@Suite(.serialized) struct VaultBackendSuites {}
