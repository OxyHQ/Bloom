import { excludeFromPortalBridge } from '../../portal/context-bridge';
import { createContext, useContext } from 'react';

/** What a trigger's own surface looks like, so the menu can morph out of it. */
export interface LensOrigin {
  /** The trigger's fill (`#rrggbb` or `rgb(...)`). */
  tint?: string;
  /** The button's semantic colour, carried into the open menu. */
  menuTint?: string;
  /** The trigger's corner radius in dp. */
  radius: number;
}

interface LensTriggerSurface {
  report: (origin: LensOrigin | null) => void;
  /** This button's local material is already drawn by its native menu host. */
  ownsButtonPaint: boolean;
}
// A grouped control can share its glass, but two nested menu triggers each own their
// animation. An overflow button inside a long-press area must never absorb that area.
export const InsideMenuTrigger = excludeFromPortalBridge(createContext(false));

export const LensOriginContext = excludeFromPortalBridge(
  createContext<LensTriggerSurface | null>(null),
);

export function useLensTriggerSurface(): LensTriggerSurface | null {
  return useContext(LensOriginContext);
}
