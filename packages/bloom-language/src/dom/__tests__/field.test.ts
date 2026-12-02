/**
 * @jest-environment jsdom
 */
// The DOM's Field against Bloom's (`field/Field.tsx`): its label, its hint, and the wiring a text
// field inside it takes (`field/context.ts`): its name, id, description, and its constraints.
import {
  Field,
  TextField,
  m$description,
  m$disabled,
  m$error,
  m$multiple,
  m$required,
} from '../index';
import { $signal } from '../reactive';

jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const text = () => $signal('');
const input = (f: HTMLElement) => f.querySelector('input') as HTMLInputElement;
const hint = (f: HTMLElement) => f.querySelector<HTMLElement>('.bl-field-hint');

describe("Field: Bloom's Field on the DOM", () => {
  test('its label names the text field inside, which takes its id; the placeholder stays its own', async () => {
    const f = Field('Email or username', TextField(text(), 'Your email'));
    await flush();
    const label = f.querySelector('.bl-field-label') as HTMLElement;
    expect(label.textContent).toBe('Email or username');
    expect(input(f).getAttribute('aria-label')).toBe('Email or username');
    expect(input(f).getAttribute('placeholder')).toBe('Your email');
    expect(input(f).id).toBe(label.id.replace(/-label$/, ''));
    expect(input(f).hasAttribute('aria-describedby')).toBe(false);
  });

  test('a description describes the control; an error replaces it, an alert, and makes it invalid', async () => {
    const [error, setError] = $signal<string | null>(null);
    const f = m$error(m$description(Field('Code', TextField(text(), 'Code')), 'Six digits'), error);
    await flush();
    expect(hint(f)?.textContent).toBe('Six digits');
    expect(hint(f)?.hasAttribute('role')).toBe(false);
    expect(input(f).getAttribute('aria-describedby')).toBe(hint(f)?.id);
    expect(input(f).hasAttribute('aria-invalid')).toBe(false);
    setError('Wrong code');
    await flush();
    expect(hint(f)?.textContent).toBe('Wrong code');
    expect(hint(f)?.getAttribute('role')).toBe('alert');
    expect(input(f).getAttribute('aria-describedby')).toBe(hint(f)?.id);
    expect(input(f).getAttribute('aria-invalid')).toBe('true');
    expect(f.querySelector('.bl-tf')?.classList.contains('bl-tf-invalid')).toBe(true);
    setError(null);
    await flush();
    expect(hint(f)?.textContent).toBe('Six digits');
    expect(input(f).hasAttribute('aria-invalid')).toBe(false);
  });

  test('required: the asterisk, named, and the control is required', async () => {
    const f = m$required(Field('Name', TextField(text(), 'Name')));
    await flush();
    const mark = f.querySelector('.bl-field-required') as HTMLElement;
    expect(mark.textContent).toBe('*');
    expect(mark.getAttribute('aria-label')).toBe('required');
    expect(input(f).getAttribute('aria-required')).toBe('true');
  });

  test('disabled: the control is disabled, the label and description quiet', async () => {
    const f = m$disabled(m$description(Field('Name', TextField(text(), 'Name')), 'Fixed'));
    await flush();
    expect(input(f).disabled).toBe(true);
    expect(f.querySelector('.bl-field-label')?.classList.contains('bl-field-quiet')).toBe(true);
    expect(hint(f)?.classList.contains('bl-field-quiet')).toBe(true);
  });

  test('multiple: a group its label names and its hint describes; its controls get no id', async () => {
    const f = m$description(
      m$multiple(Field('Date', TextField(text(), 'Day'), TextField(text(), 'Month'))),
      'Day and month',
    );
    await flush();
    expect(f.getAttribute('role')).toBe('group');
    expect(f.getAttribute('aria-labelledby')).toBe(f.querySelector('.bl-field-label')?.id);
    expect(f.getAttribute('aria-describedby')).toBe(hint(f)?.id);
    for (const i of f.querySelectorAll('input')) {
      expect(i.hasAttribute('id')).toBe(false);
      expect(i.hasAttribute('aria-describedby')).toBe(false);
    }
  });
});
