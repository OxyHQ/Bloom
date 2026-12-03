export { AgentAvatar } from './AgentAvatar';
export { usePrepareAgentPortraits } from './use-prepare-agent-portraits';
export { AgentAvatarSelection } from './AgentAvatarSelection';
export type { AgentAvatarSelectionProps } from './AgentAvatarSelection';
export { AgentAvatarProvider } from './AgentAvatarProvider';
export { BLOOM_CHARACTER_RUNTIME_URL } from './context';
export { useAvatarRendererCapabilities } from './use-avatar-renderer-capabilities';
export type { AgentAvatarMood, AgentAvatarProps, AgentAvatarProviderProps } from './types';

// One model: a character. `resolveAvatarCharacter` fills it in, `parseAvatarCharacter`
// checks saved JSON, `characterFromLegacy` migrates an avatar saved before 10.
export {
  avatarBodyHex,
  avatarCharacterInColor,
  avatarCharacterOf,
  parseAvatarCharacter,
  resolveAvatarCharacter,
  updateAvatarCharacter,
} from './character';
export type { AvatarCharacter, ResolvedAvatarCharacter } from './character';
export { characterFromLegacy } from './legacy-character';
export {
  AVATAR_ACCESSORIES,
  AVATAR_COLORS,
  AVATAR_EYES,
  AVATAR_EYEWEAR,
  AVATAR_PRESETS,
  AVATAR_SHAPES,
} from './catalog-ids';
export type {
  AvatarAccessoryId,
  AvatarColorId,
  AvatarEyesId,
  AvatarEyewearId,
  AvatarPresetId,
  AvatarShapeId,
} from './catalog-ids';
export { isSvgEyes, isSvgShape, SVG_EYES, SVG_SHAPES } from './svg-catalog';
export type { SvgAvatarEyesId, SvgAvatarShapeId } from './svg-catalog';

// Which vector assets an app ships: `createVectorAssetLoader` plus the per-asset modules
// under `@oxy.so/bloom/agent-avatar/catalog/*` (docs/agent-avatar.mdx).
export { createVectorAssetLoader } from './vector-loader';
export type { VectorAssetImport, VectorAssetLoader, VectorAssetSources } from './vector-loader';

// Native canvas hosts ask for a character's first vector frame and its optional resting loop.
export { loadNativeAvatarRest } from './load-native-avatar-rest';
export type { NativeAvatarRest } from './native-avatar-rest';
export type { NativeVectorLoop } from './VectorNativeSurface';
