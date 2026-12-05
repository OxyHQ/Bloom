import { OVERLAY_CASES, OVERLAY_CASES_TOASTS } from './overlays.cases';
import { describeNativeParity } from './support/native';

describeNativeParity('AlertDialog, Dialog, Popover and ConnectionStatus', [
  ...OVERLAY_CASES,
  ...OVERLAY_CASES_TOASTS,
]);

// The toaster's overlay loads with the first toast; the cases compare rows, so start loaded.
// Loaded by path, not imported: an import would pull the library's whole `src` into this package's typecheck.
const { toasterOverlay } = jest.requireActual<{ toasterOverlay: { load: () => Promise<unknown> } }>(
  '../../../src/toast/load-toaster-overlay',
);
beforeAll(() => toasterOverlay.load());
