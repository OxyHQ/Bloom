// The native modules a store keeps its values in (`kv`: expo-sqlite, `secure`: expo-secure-store,
// `file`: expo-file-system), required where a store first needs one. On the web this module is
// `native-storage.web.ts`, which requires none, so a web bundle never carries them.
export function nativeStorageModule(kind: string): unknown {
  switch (kind) {
    case 'kv':
      return require('expo-sqlite');
    case 'secure':
      return require('expo-secure-store');
    case 'file':
      return require('expo-file-system');
  }
  return undefined;
}
