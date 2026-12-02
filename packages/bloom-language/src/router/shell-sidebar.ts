/**
 * `@Environment(\.sidebar)`: the app shell's sidebar as a view below it sees it, Bloom's
 * `useAppShell()`. `isAvailable` is whether the sidebar is a drawer right now (a menu button has
 * something to open), `isOpen` whether it is open; `toggle`, `open` and `close` move it. Outside a
 * shell it is unavailable and its actions do nothing (Bloom's context default).
 */
import { useMemo } from 'react';
import { useAppShell } from '@oxy.so/bloom/app-shell';

/** `@Environment(\.sidebar)`'s value. */
export interface ShellSidebar {
  readonly isAvailable: boolean;
  readonly isOpen: boolean;
  toggle(): void;
  open(): void;
  close(): void;
}

export function useShellSidebar(): ShellSidebar {
  const { drawerAvailable, drawerOpen, toggleDrawer, openDrawer, closeDrawer } = useAppShell();
  return useMemo(
    () => ({
      isAvailable: drawerAvailable,
      isOpen: drawerOpen,
      toggle: toggleDrawer,
      open: openDrawer,
      close: closeDrawer,
    }),
    [drawerAvailable, drawerOpen, toggleDrawer, openDrawer, closeDrawer],
  );
}
