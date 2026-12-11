/** @jest-environment jsdom */
/**
 * A field passed to a view as its content, bound to an observable model, keeps its input while it is typed into. oxy's sign-in
 * ("Email or username": `DialogScreen(content: steps())` → `SignInSteps { switch flow.stage { … } }` → `FlowField { TextField(…) }`)
 * kept only the first character on mention.org: the dialog observes every field of the flow, and its steps read the flow through the
 * dialog's getter, so each key typed built the steps again, a new input with them, and the browser's focus was gone.
 */

export {};

const { SlotField, SlotDialog, FieldFlow, DialogState } = require('./bloom/slot-field.bloom') as {
  SlotField: (props: { flow: unknown }) => Node;
  SlotDialog: (props: { state: unknown }) => Node;
  FieldFlow: new () => { identifier: string };
  DialogState: new () => unknown;
};

const settle = async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
};

/** The input the keyboard types into: the focused one, as a browser's (none once focus has left). */
function focused(): HTMLInputElement | null {
  const active = document.activeElement;
  return active instanceof HTMLInputElement ? active : null;
}

/** Writes `next` into the focused field as one input event (an email field has no selection: it is written whole). */
function write(next: string, init: InputEventInit = {}) {
  const field = focused();
  if (!field) return;
  field.value = next;
  field.dispatchEvent(new InputEvent('input', { bubbles: true, ...init }));
}

/** Types `text` a key at a time into the focused field. */
async function type(text: string) {
  for (const ch of text) {
    write((focused()?.value ?? '') + ch, { data: ch, inputType: 'insertText' });
    await settle();
  }
}

async function start(view: Node) {
  const host = document.createElement('div');
  document.body.append(host);
  host.append(view);
  await settle();
  const field = host.querySelector('input') as HTMLInputElement;
  expect(field).not.toBeNull();
  field.focus();
  return { host, field };
}

function expectKept(host: HTMLElement, field: HTMLInputElement, value: string) {
  const now = host.querySelector('input') as HTMLInputElement;
  expect(now).toBe(field);
  expect(document.activeElement).toBe(field);
  expect(now.value).toBe(value);
}

it('keeps the field of a content slot while its model changes', async () => {
  const flow = new FieldFlow();
  const { host, field } = await start(SlotField({ flow }));
  await type('test');
  expectKept(host, field, 'test');
  expect(flow.identifier).toBe('test');
  host.remove();
});

it('keeps the field of a dialog that observes the model its steps read', async () => {
  const { host, field } = await start(SlotDialog({ state: new DialogState() }));
  await type('test');
  expectKept(host, field, 'test');
  host.remove();
});

it('keeps the field through a composition (an Android keyboard composes the word)', async () => {
  const { host, field } = await start(SlotDialog({ state: new DialogState() }));
  field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true, data: '' }));
  for (const word of ['t', 'te', 'tes', 'test']) {
    write(word, { data: word, inputType: 'insertCompositionText', isComposing: true });
    await settle();
  }
  field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'test' }));
  await settle();
  expectKept(host, field, 'test');
  host.remove();
});

it('keeps the field when a paste writes the whole value', async () => {
  const { host, field } = await start(SlotDialog({ state: new DialogState() }));
  write('test', { inputType: 'insertFromPaste' });
  await settle();
  await type('er');
  expectKept(host, field, 'tester');
  host.remove();
});
