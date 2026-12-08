// An async function returning another's promise (Devin on #1017): its result is the string,
// not a promise of one.
async function loadName(): Promise<string> {
  return 'Ada';
}

export async function loadAuthor() {
  return loadName();
}

// A body that returns a value on one path and may reach its end: `string | undefined`.
export function title(ready: boolean) {
  if (ready) return 'Ready';
}
