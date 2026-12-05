// The standard library's dialogs (`Dialogs.bloom`): Bloom's surfaces, which stack over whatever
// is open and resolve when the person answers.
import { alert, confirm } from '@oxy.so/bloom/surfaces';

/** `confirm(title:message:confirmLabel:cancelLabel:destructive:)`: true only on confirm. */
export function dialogConfirm(
  title: string,
  message: string | null | undefined,
  confirmLabel: string | null | undefined,
  cancelLabel: string | null | undefined,
  destructive: boolean,
): Promise<boolean> {
  return confirm({
    title,
    description: message ?? undefined,
    confirmLabel: confirmLabel ?? undefined,
    cancelLabel: cancelLabel ?? undefined,
    destructive,
  });
}

/**
 * `alert(title:message:)`: resolves when the alert closes, the promise Bloom's `alert` returns
 * (an older Bloom's returns nothing, and the call resolves at once).
 */
export async function dialogAlert(
  title: string,
  message: string | null | undefined,
): Promise<void> {
  await (alert(title, message ?? undefined) as unknown as Promise<void> | undefined);
}
