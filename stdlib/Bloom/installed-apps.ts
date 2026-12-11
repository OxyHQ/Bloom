// `InstalledApps.bloom` on the web (`extern module "./installed-apps"`), and in Bun or Node for `bloom test`: a page cannot see
// the device's apps, so no other app is installed here.

/** Always false: a browser does not say which apps the device has. */
export function installedAppsHas(_android: string, _ios: string): boolean {
  return false;
}
