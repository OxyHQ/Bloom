/**
 * `@oxy.so/bloom/lens`: the lens engine (`android/lens-engine/`, the upstream app's Kotlin with
 * `scripts/lens/patches/bloom.patch`), the upstream app's menu component (`src/lens/menu`, verbatim with
 * `scripts/lens/patches/menu/bloom.patch`), and the lens base Bloom's controls and menus share (`base.tsx`).
 * Android 13+ only; Bloom resolves this module lazily and keeps its own material where it is absent.
 */
export { Menu } from './menu';
export type { IMenuHandle, TMenuConfig, TMenuRect, TMenuTriggerConfig } from './menu';
export type { LensRow } from './rows';
export {
  LensBase,
  LensBaseContext,
  LensCover,
  LensPresentationSurface,
  useInLensBase,
  useLensBaseMenu,
  type LensBaseProps,
  type LensCoverProps,
  type LensGroupMember,
  type LensMenu,
  type LensMenuHandle,
} from './base';
