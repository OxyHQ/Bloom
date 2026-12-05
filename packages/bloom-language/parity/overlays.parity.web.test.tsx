import { toasterOverlay } from '../../../src/toast/load-toaster-overlay';
import { OVERLAY_CASES, OVERLAY_CASES_TOASTS } from './overlays.cases';
import { describeWebParity } from './support/web';

// The web loads Bloom's toast rows with the first toast (toast/load-toaster-overlay.ts):
// loaded first, a toast draws at once, as every toast after the page's first does.
beforeAll(() => toasterOverlay.load());

describeWebParity('AlertDialog, Dialog, Popover and ConnectionStatus', [
  ...OVERLAY_CASES,
  ...OVERLAY_CASES_TOASTS,
]);
