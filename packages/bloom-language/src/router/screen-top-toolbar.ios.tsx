/**
 * iOS: a screen's top toolbar is the system navigation bar when the screen is one
 * of a native stack's (see platform/top-toolbar-host.ios.tsx); otherwise Bloom's
 * TopToolbar, in the page.
 *
 * NOT VERIFIED: written without an iOS build (no Mac on this machine).
 */
export { useSystemBar } from '../platform/top-toolbar-host.ios';
