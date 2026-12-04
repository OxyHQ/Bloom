import { createContext, use, useContext, useLayoutEffect, useState } from 'react';
import { ThemeScopeContext } from '../theme/color-scope/context';
import { DEFAULT_TOKEN_VARS } from '../theme/default-token-vars';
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

// Resolve at the trigger: a portal can be mounted outside the button’s colour scope.
// Concrete native colours and buttons outside menus do not subscribe to a palette.
function useResolvedTriggerTint(tint?: string) {
  const token = tint?.match(/^var\(\s*(--[\w-]+)\s*\)$/)?.[1];
  if (!token) return tint;
  const vars: Readonly<Record<string, string>> = use(ThemeScopeContext)?.vars ?? DEFAULT_TOKEN_VARS;
  return vars[token] ?? tint;
}

export function usePublishMenuTriggerTint(tint?: string) {
  const publish = useContext(MenuTriggerTintContext);
  const resolved = useResolvedTriggerTint(publish ? tint : undefined);
  useLayoutEffect(() => {
    if (!publish) return;
    publish(resolved);
    return () => publish(undefined);
  }, [publish, resolved]);
}

/** An explicit trigger colour also works on arbitrary controls that do not report a Button fill. */
export function useMenuTriggerTintPublisher(
  publish: PublishMenuTriggerTint | undefined,
  explicitTint: string | undefined,
) {
  const resolved = useResolvedTriggerTint(publish ? explicitTint : undefined);
  useLayoutEffect(() => {
    if (resolved === undefined || !publish) return;
    publish(resolved);
    return () => publish(undefined);
  }, [resolved, publish]);
  return explicitTint === undefined ? publish : undefined;
}
