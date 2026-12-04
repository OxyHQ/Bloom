import { createContext, useContext, useLayoutEffect, useState } from 'react';
import type { BloomAppearance, BloomTone } from '../appearance/types';

export type PublishMenuTriggerTint = (tint?: string) => void;

// Only the button inside the trigger reports its resting paint. Portalled rows never report back.
const MenuTriggerTintContext = createContext<PublishMenuTriggerTint | undefined>(undefined);
export const MenuTriggerTintProvider = MenuTriggerTintContext.Provider;
export const MenuSurfaceTintContext = createContext<string | undefined>(undefined);

export function buttonMenuTint(
  appearance: BloomAppearance,
  tone: BloomTone,
  restBackground: string,
  customFill?: string,
) {
  return customFill ?? (appearance !== 'plain' && tone !== 'neutral' ? restBackground : undefined);
}

export function useMenuTriggerTint() {
  const [tint, publishTint] = useState<string>();
  return { tint, publishTint };
}

export function usePublishMenuTriggerTint(tint?: string) {
  const publish = useContext(MenuTriggerTintContext);
  useLayoutEffect(() => {
    if (!publish) return;
    publish(tint);
    return () => publish(undefined);
  }, [publish, tint]);
}

/** An explicit trigger colour also works on arbitrary controls that do not report a Button fill. */
export function useMenuTriggerTintPublisher(
  publish: PublishMenuTriggerTint | undefined,
  explicitTint: string | undefined,
) {
  useLayoutEffect(() => {
    if (explicitTint === undefined || !publish) return;
    publish(explicitTint);
    return () => publish(undefined);
  }, [explicitTint, publish]);
  return explicitTint === undefined ? publish : undefined;
}
