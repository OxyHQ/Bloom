// The native modules a store would keep its values in: none. The web keeps them in `localStorage` (`stores.ts`), and
// Android's stores are the Kotlin runtime's, so no JavaScript build carries expo-sqlite, expo-secure-store or
// expo-file-system (the React Native build that required them is gone).
export function nativeStorageModule(_kind: string): unknown {
  return undefined;
}
