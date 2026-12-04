import type { ComponentType } from 'react';

interface LensExpo {
  requireNativeView<P>(name: string): ComponentType<P>;
  requireOptionalNativeModule?: (name: string) => unknown;
}

// A literal require inside try lets Metro omit Expo in a React Native host.
export function getLensExpo(): LensExpo | null {
  try {
    return require('expo') as LensExpo;
  } catch {
    return null;
  }
}

export function requireNativeView<P>(name: string): ComponentType<P> {
  const expo = getLensExpo();
  if (!expo) throw new Error(`Bloom's Android view ${name} requires an Expo native host.`);
  return expo.requireNativeView<P>(name);
}
