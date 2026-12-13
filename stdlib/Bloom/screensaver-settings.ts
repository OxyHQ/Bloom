// `ScreensaverSettings.bloom`'s externs on the web: the DOM runtime's setting (`screensaver.ts`), which the page's screensaver host reads,
// imported from the runtime's entry so the app carries one copy.
import {
  onScreensaverEnabledChange,
  screensaverEnabled as enabled,
  setScreensaverEnabled,
} from '@oxy.so/bloom-language/dom';

export const screensaverEnabled = (): boolean => enabled();
export const screensaverSetEnabled = (on: boolean): void => setScreensaverEnabled(on);
export function observeScreensaverSettings(onChange: () => void): void {
  onScreensaverEnabledChange(onChange);
}
