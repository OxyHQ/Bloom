import { toasterOverlay } from '../../../src/toast/load-toaster-overlay';
import { OVERLAY_CASES, OVERLAY_CASES_TOASTS } from './overlays.cases';
import { describeWebParity } from './support/web';

describeWebParity('AlertDialog, Dialog, Popover and ConnectionStatus', [
  ...OVERLAY_CASES,
  ...OVERLAY_CASES_TOASTS,
]);

// The toaster's overlay loads with the first toast; the cases compare rows, so start loaded.
beforeAll(() => toasterOverlay.load());
