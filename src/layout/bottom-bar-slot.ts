import { createContext, type Provider, type ReactNode } from 'react';

/** Bottom safe area already supplied by the measured app-shell slot. */
export const BottomBarSlotContext = createContext<number | undefined>(undefined);

/** Decorative content supplied by the navigation's owner, mounted behind the whole bar. */
export const BottomBarBackdropContext = createContext<ReactNode>(null);
export const BottomBarBackdropProvider: Provider<ReactNode> = BottomBarBackdropContext.Provider;
