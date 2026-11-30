/**
 * Registers the confirmation dialog's host (controls/draw.ts,
 * `confirmationHostOf`): what `@oxy.so/bloom-language/confirmation-dialog`
 * loads beside its nodes. A side effect by design, declared in package.json's
 * `sideEffects`, so a bundler keeps the bare import bloomc writes for
 * `.confirmationDialog()`.
 */
import { defineConfirmationHost } from '../controls/draw';
import { ConfirmationHost } from './confirmation-host';

defineConfirmationHost(ConfirmationHost as never);
