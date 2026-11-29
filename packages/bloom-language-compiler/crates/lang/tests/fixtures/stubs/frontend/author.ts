// An async function returning another's promise (Devin on #1017): its result is the string,
// not a promise of one.
async function loadName(): Promise<string> {
  return 'Ada';
}

export async function loadAuthor() {
  return loadName();
}
