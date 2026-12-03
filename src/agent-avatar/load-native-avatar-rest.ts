/** Loads the native renderer only for a host that requests a vector rest descriptor. */
export async function loadNativeAvatarRest(
  character: import('./character').AvatarCharacter,
  catalog?: import('./vector-types').VectorAssetLoader,
): Promise<import('./native-avatar-rest').NativeAvatarRest> {
  const renderer = await import('./native-avatar-rest');
  return renderer.loadNativeAvatarRest(character, catalog);
}
