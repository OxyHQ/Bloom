// `BottomAccessory` (BottomAccessory.bloom) on the DOM: the views the app's bottom toolbar keeps above its island on every screen,
// written from anywhere (a call minimised: CallUI's `CallDock`). `BottomBar` (`bottom-bar.ts`) draws the one in front, the one shown
// last, in its `.bl-bottom-accessory` in place of its own `.accessory`. Each bar builds the view itself, inside its own reactive scope,
// so the view's effects end with the bar, and two bars (the stack's, a panel's) never share one element.

import { $signal, type Getter } from './reactive';

/** A view as the compiler hands it to an extern: built when it is called, or already built. */
export type AccessoryView = unknown;

/** One view shown under its id. */
export interface ShellAccessory {
  readonly id: string;
  readonly view: AccessoryView;
}

const [shown, setShown] = $signal<readonly ShellAccessory[]>([]);

/** The views shown, oldest first. */
export const shellAccessories: Getter<readonly ShellAccessory[]> = shown;

/** The view the bar draws: the one shown last, or none. */
export function frontShellAccessory(): ShellAccessory | undefined {
  const all = shown();
  return all[all.length - 1];
}

/** `BottomAccessory.show(id, view)`: in front of those shown before; shown again under `id`, its view replaced in its place. */
export function bottomAccessoryShow(id: string, view: AccessoryView): void {
  const all = shown();
  const at = all.findIndex((entry) => entry.id === id);
  if (at < 0) {
    setShown([...all, { id, view }]);
    return;
  }
  const next = all.slice();
  next[at] = { id, view };
  setShown(next);
}

/** `BottomAccessory.hide(id)`: the view under `id` taken away; nothing shown under it changes nothing. */
export function bottomAccessoryHide(id: string): void {
  const all = shown();
  if (!all.some((entry) => entry.id === id)) return;
  setShown(all.filter((entry) => entry.id !== id));
}

/** The view built for one bar: a builder called, a built node as it is. */
export function buildShellAccessory(view: AccessoryView): unknown {
  return typeof view === 'function' ? (view as () => unknown)() : view;
}

/** Every view taken away (a test's fresh start). */
export function resetShellAccessories(): void {
  setShown([]);
}
