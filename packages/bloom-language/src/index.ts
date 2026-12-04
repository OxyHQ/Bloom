/**
 * `@oxy.so/bloom-language`: the language. Its core (`/core`: views,
 * modifiers, values and renderer) and its chrome, each chrome family an entry
 * of its own (`/command`, `/settings-modal`, `/sidebar`, `/rail`,
 * `/bottom-toolbar`, `/layout`), its strings (`/text`) and what plays (`/motion`). The root re-exports them all, so it names
 * every view an app writes. The compiler imports each name from its own entry
 * (generate-entries.mjs, `module_of`), so a compiled module carries only the
 * chrome it draws, on native too.
 */
export * from './entries/core';
export * from './entries/text';
export * from './entries/motion';
// What a view presents (`.alert()`, `.dialog()`, `.popover()`, `.fullScreenCover()`,
// `.confirmationDialog()`): the families draw it, and the root loads them, as it always did.
import './controls/overlays';
import './platform/confirmation-feature';
export * from './entries/command';
export * from './entries/settings-modal';
export * from './entries/sidebar';
export * from './entries/rail';
export * from './entries/bottom-toolbar';
export * from './entries/layout';
