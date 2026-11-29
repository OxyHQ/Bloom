// The web's: no native store module (the web keeps values in `localStorage`), so a web bundle
// carries none of expo-sqlite, expo-secure-store or expo-file-system.
export function nativeStorageModule(_kind: string): unknown {
  return undefined;
}
