// What a text field shows when its binding holds another text than the one in the input: a change from code (a recent search
// picked, an operator completed), or a binding that changed what was typed (a limit, a rule of its own). The input is written only
// when the text truly differs (writing the same text moves the caret to the end in every browser), and a focused input keeps its
// selection where it was in the text around it: the caret in the middle of the query stays in the middle. The caller never writes
// while an input method is composing (the browser owns the marked text until it commits).

/** Whether `s[i]` is the second half of a surrogate pair (a caret never stands between the halves). */
function lowSurrogate(s: string, i: number): boolean {
  const c = s.charCodeAt(i);
  return c >= 0xdc00 && c <= 0xdfff;
}

/**
 * Where the UTF-16 offset `at` in `before` stands in `after`: the same place in the text both share before the change, the same
 * place from the end in the text both share after it, else just after the changed text. A caret at the end stays at the end.
 */
export function mapOffset(before: string, after: string, at: number): number {
  if (before === after) return Math.min(at, after.length);
  if (at >= before.length) return after.length;
  const most = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < most && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix++;
  if (prefix > 0 && prefix < most && lowSurrogate(before, prefix)) prefix--;
  let suffix = 0;
  while (
    suffix < most - prefix &&
    before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
  )
    suffix++;
  if (suffix > 0 && lowSurrogate(after, after.length - suffix)) suffix--;
  if (at <= prefix) return at;
  if (at >= before.length - suffix) return at + after.length - before.length;
  return after.length - suffix;
}

/** Writes `text` into `input` when it differs from what it shows; a focused input keeps its selection (`mapOffset`). */
export function writeFieldText(input: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const before = input.value;
  if (before === text) return;
  const focused = input.ownerDocument.activeElement === input;
  let start: number | null = null;
  let end: number | null = null;
  let direction: 'forward' | 'backward' | 'none' | null = null;
  try {
    start = input.selectionStart;
    end = input.selectionEnd;
    direction = input.selectionDirection;
  } catch {
    // An input type without a selection (an email field).
  }
  input.value = text;
  if (!focused || start === null || end === null) return;
  try {
    input.setSelectionRange(
      mapOffset(before, text, start),
      mapOffset(before, text, end),
      direction ?? 'none',
    );
  } catch {
    // An input type without a selection: nothing to keep.
  }
}
