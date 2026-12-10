// `Dialogs.bloom`'s alert and confirmation on the DOM, with no React: a card over a dimmed page, drawn
// from the theme's variables, that resolves when the person answers. Focus goes to the safe button and back to where it was,
// Escape and the backdrop cancel, Tab stays inside, and a second dialog stacks over the first.

const STYLE = `
.bl-system-dialog { position: fixed; inset: 0; z-index: 2147483000; display: flex; align-items: center; justify-content: center; padding: 20px; box-sizing: border-box; font-family: var(--bl-font, Inter, system-ui, sans-serif); animation: bl-system-dialog-fade 200ms cubic-bezier(.33, 1, .68, 1) backwards }
.bl-system-dialog-backdrop { position: absolute; inset: 0; border: 0; padding: 0; margin: 0; background: rgb(25 25 25 / 62%); backdrop-filter: saturate(1.8) blur(16px); -webkit-backdrop-filter: saturate(1.8) blur(16px); cursor: pointer }
.bl-system-dialog-card { position: relative; box-sizing: border-box; width: 100%; max-width: 360px; padding: 20px; border-radius: 28px; background: var(--popover, var(--background)); color: var(--foreground); border: 1px solid var(--border); box-shadow: 0 4px 12px rgb(0 0 0 / 8%), 0 2px 6px rgb(0 0 0 / 12%); outline: none; animation: bl-system-dialog-zoom 200ms cubic-bezier(.33, 1, .68, 1) backwards }
.bl-system-dialog-title { margin: 0; padding-bottom: 16px; font-size: 22px; line-height: 30px; font-weight: 600 }
.bl-system-dialog-title:has(+ .bl-system-dialog-message) { padding-bottom: 4px }
.bl-system-dialog-message { margin: 0; padding-bottom: 16px; font-size: 16px; line-height: 22px; color: var(--muted-foreground) }
.bl-system-dialog-actions { display: flex; flex-direction: column; gap: 8px }
.bl-system-dialog-action { box-sizing: border-box; width: 100%; min-height: 48px; border-radius: 9999px; border: 1px solid var(--border); background: transparent; color: var(--foreground); font: inherit; font-size: 16px; font-weight: 500; cursor: pointer }
.bl-system-dialog-action:hover { background: var(--muted) }
.bl-system-dialog-action:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px }
.bl-system-dialog-action[data-primary] { border-color: transparent; background: var(--primary); color: var(--primary-foreground) }
.bl-system-dialog-action[data-primary]:hover { background: color-mix(in srgb, var(--primary) 88%, var(--foreground)) }
.bl-system-dialog-action[data-destructive] { border-color: transparent; background: var(--error, var(--destructive)); color: var(--error-foreground, #fff) }
@keyframes bl-system-dialog-fade { from { opacity: 0 } }
@keyframes bl-system-dialog-zoom { from { opacity: 0; transform: scale(.96) } }
@media (prefers-reduced-motion: reduce) { .bl-system-dialog, .bl-system-dialog-card { animation-duration: 1ms } }
`;

interface Action<T> {
  readonly label: string;
  readonly result: T;
  readonly primary?: boolean;
  readonly destructive?: boolean;
}

function ask<T>(
  title: string,
  message: string | null | undefined,
  actions: readonly Action<T>[],
  cancelResult: T,
  safe: number,
): Promise<T> {
  const doc = globalThis.document;
  if (!doc.head.querySelector('style[data-bloom-system-dialog]')) {
    const style = doc.createElement('style');
    style.dataset.bloomSystemDialog = '';
    style.textContent = STYLE;
    doc.head.appendChild(style);
  }
  return new Promise((resolve) => {
    const opener = doc.activeElement as HTMLElement | null;
    const root = doc.createElement('div');
    root.className = 'bl-system-dialog';
    const backdrop = doc.createElement('button');
    backdrop.type = 'button';
    backdrop.className = 'bl-system-dialog-backdrop';
    backdrop.tabIndex = -1;
    backdrop.setAttribute('aria-label', 'Dismiss');
    const card = doc.createElement('div');
    card.className = 'bl-system-dialog-card';
    card.setAttribute('role', 'alertdialog');
    card.setAttribute('aria-modal', 'true');
    card.tabIndex = -1;
    const heading = doc.createElement('h2');
    heading.className = 'bl-system-dialog-title';
    heading.id = `bl-system-dialog-${Math.random().toString(36).slice(2)}`;
    heading.textContent = title;
    card.setAttribute('aria-labelledby', heading.id);
    card.appendChild(heading);
    if (message) {
      const text = doc.createElement('p');
      text.className = 'bl-system-dialog-message';
      text.textContent = message;
      card.appendChild(text);
    }
    const row = doc.createElement('div');
    row.className = 'bl-system-dialog-actions';
    const buttons = actions.map((action) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'bl-system-dialog-action';
      button.textContent = action.label;
      if (action.primary) button.dataset.primary = '';
      if (action.destructive) button.dataset.destructive = '';
      button.addEventListener('click', () => close(action.result));
      row.appendChild(button);
      return button;
    });
    card.appendChild(row);
    root.append(backdrop, card);

    let closed = false;
    const close = (result: T) => {
      if (closed) return;
      closed = true;
      root.removeEventListener('keydown', keys);
      root.remove();
      opener?.focus?.({ preventScroll: true });
      resolve(result);
    };
    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(cancelResult);
      } else if (event.key === 'Tab') {
        const at = buttons.indexOf(doc.activeElement as HTMLButtonElement);
        const next = event.shiftKey ? at - 1 : at + 1;
        event.preventDefault();
        buttons[(next + buttons.length) % buttons.length]?.focus();
      }
    };
    backdrop.addEventListener('click', () => close(cancelResult));
    root.addEventListener('keydown', keys);
    doc.body.appendChild(root);
    (buttons[safe] ?? card).focus({ preventScroll: true });
  });
}

/** `confirm(title:message:confirmLabel:cancelLabel:destructive:)`: true only on confirm. */
export function dialogConfirm(
  title: string,
  message: string | null | undefined,
  confirmLabel: string | null | undefined,
  cancelLabel: string | null | undefined,
  destructive: boolean,
): Promise<boolean> {
  return ask(
    title,
    message,
    [
      { label: confirmLabel ?? 'Confirm', result: true, primary: !destructive, destructive },
      { label: cancelLabel ?? 'Cancel', result: false },
    ],
    false,
    // A destructive question opens on Cancel: Enter must not delete.
    destructive ? 1 : 0,
  );
}

/** `alert(title:message:)`: resolves when the alert closes. */
export async function dialogAlert(
  title: string,
  message: string | null | undefined,
): Promise<void> {
  await ask(title, message, [{ label: 'OK', result: true, primary: true }], true, 0);
}

/**
 * `choose(title:message:confirmLabel:alternateLabel:cancelLabel:destructiveAlternate:destructiveConfirm:)`: `confirm`, `alternate`
 * or `cancel` (the cancel button, Escape, the backdrop). A destructive confirm or alternate opens on cancel: Enter must not discard.
 */
export function dialogChoose(
  title: string,
  message: string | null | undefined,
  confirmLabel: string,
  alternateLabel: string,
  cancelLabel: string | null | undefined,
  destructiveAlternate: boolean,
  destructiveConfirm = false,
): Promise<string> {
  return ask<string>(
    title,
    message,
    [
      {
        label: confirmLabel,
        result: 'confirm',
        primary: !destructiveConfirm,
        destructive: destructiveConfirm,
      },
      { label: alternateLabel, result: 'alternate', destructive: destructiveAlternate },
      { label: cancelLabel ?? 'Cancel', result: 'cancel' },
    ],
    'cancel',
    destructiveAlternate || destructiveConfirm ? 2 : 0,
  );
}
