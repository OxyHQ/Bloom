import { createContext, type ReactNode } from 'react';
import type { MaskedAvatarCircle } from '../avatar/MaskedAvatarCircle';
import type { VectorAssetLoader } from './vector-types';

export type AvatarSnapshot = Readonly<{ uri: string }>;
export type CaptureAvatarSnapshot = () => Promise<AvatarSnapshot | null>;
/** Registers an on-demand capture; no pixel reads occur during animation. */
export const AvatarSnapshotObserver = createContext<
  ((capture: CaptureAvatarSnapshot | null) => void) | null
>(null);
/** @deprecated Characters use bundled SVG assets. No hosted runtime is loaded. */
export const BLOOM_CHARACTER_RUNTIME_URL = '';

export type CharacterCapabilities = {
  key: string;
  available: Record<string, boolean>;
  selected: Record<string, string>;
};
/** SVG renderer capability reporting, independent of the compatibility URL props. */
export const CharacterRuntimeContext = createContext<{
  followPointer?: boolean;
  reportCapabilities?: (value: CharacterCapabilities) => void;
}>({});

/** Only editors subscribe to catalog updates; renderer input stays stable. */
export const CharacterCapabilitiesContext = createContext<{
  capabilities?: CharacterCapabilities;
  capabilitiesByKey?: ReadonlyMap<string, CharacterCapabilities>;
}>({});

/** The vector assets an app ships, set by `AgentAvatarProvider catalog`. Unset: Bloom's own full catalog. */
export const VectorCatalogContext = createContext<VectorAssetLoader | undefined>(undefined);

/** A web avatar group can reuse the live drawing's outline as an SVG mask for the layers below. */
export const AvatarSilhouetteContext = createContext<{
  outlineId?: string;
  maskId?: string;
  maskDefinition?: ReactNode;
  Circle?: typeof MaskedAvatarCircle;
} | null>(null);
