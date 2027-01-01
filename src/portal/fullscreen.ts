import { createContext, type ComponentRef, type Context, type RefObject } from 'react';
import type { View } from 'react-native';

type Anchor = RefObject<ComponentRef<typeof View> | null> | null;

/** Scope a player's menus to its fullscreen surface. Other overlays stay in the document. */
export const FullscreenAnchor: Context<Anchor> = createContext<Anchor>(null);
