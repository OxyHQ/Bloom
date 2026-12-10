/** @jest-environment jsdom */
// `PhoneInput` on the DOM: the number in Bloom's text field with the country-code select in its leading slot, the title above
// it and the caption under it; the country is its binding's, chosen from the select's list of flag, name and calling code.

import {
  $signal,
  CountryFlag,
  m$countries,
  m$country,
  m$description,
  m$disabled,
  m$invalid,
  m$labels,
  m$required,
  m$showsInfo,
  mount,
  PhoneInput,
} from '../index';
import { countries, findCountry, loadCountryData } from '../phone-input';

// The country tables load with the first field that draws them; here they are loaded first, as a field would have them.
beforeAll(() => loadCountryData());
import { STYLESHEET } from '../styles.generated';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.querySelector('.bl-phone-input') as HTMLElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
  for (const panel of document.querySelectorAll('.bl-listbox')) panel.remove();
});

describe('PhoneInput', () => {
  it('is the number in a text field with the country select first, named by its title', () => {
    const [number, setNumber] = $signal('');
    const e = draw(() => PhoneInput([number, setNumber], 'Phone'));
    const field = e.querySelector('.bl-tf') as HTMLElement;
    expect(field.classList.contains('bl-tf-addon')).toBe(true);
    const slot = field.firstElementChild as HTMLElement;
    expect(slot.classList.contains('bl-tf-addon-slot')).toBe(true);
    const trigger = slot.querySelector('button.bl-phone-country') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-label')).toBe('Country code');
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    // `US` until one is chosen: its flag and calling code.
    expect(trigger.querySelector('.bl-country-flag svg')).not.toBeNull();
    expect(trigger.querySelector('.bl-select-value')!.textContent).toBe('+1');
    const input = field.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('aria-label')).toBe('Phone');
    expect(input.getAttribute('type')).toBe('tel');
    expect(input.getAttribute('autocomplete')).toBe('tel');
    // No placeholder unless it names one (the title is not one).
    expect(input.hasAttribute('placeholder')).toBe(false);
    expect(e.querySelector('.bl-phone-title-text')!.textContent).toBe('Phone');
    input.value = '600123456';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(number()).toBe('600123456');
  });

  it('shows the binding’s country and chooses another from its list of flag, name and calling code', async () => {
    const [number, setNumber] = $signal('');
    const [iso, setIso] = $signal('ES');
    const e = draw(() => m$country(PhoneInput([number, setNumber]), [iso, setIso]));
    await settle();
    const trigger = e.querySelector('button.bl-phone-country') as HTMLButtonElement;
    expect(trigger.querySelector('.bl-select-value')!.textContent).toBe('+34');
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const panel = document.querySelector('.bl-listbox.bl-phone-country-list') as HTMLElement;
    expect(panel.style.width).toBe('220px');
    const rows = [...panel.querySelectorAll<HTMLElement>('.bl-option')];
    expect(rows).toHaveLength(countries().length);
    const spain = rows.find((r) => r.getAttribute('aria-label') === 'Spain')!;
    expect(spain.getAttribute('aria-selected')).toBe('true');
    expect(spain.classList.contains('bl-option-plain')).toBe(true);
    expect(spain.querySelector('.bl-option-check')).toBeNull();
    expect(spain.querySelector('.bl-country-flag')).not.toBeNull();
    expect(spain.querySelector('.bl-option-detail')!.textContent).toBe('+34');
    rows.find((r) => r.getAttribute('aria-label') === 'United Kingdom')!.click();
    await settle();
    expect(iso()).toBe('GB');
    expect(trigger.querySelector('.bl-select-value')!.textContent).toBe('+44');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('offers only the countries it is given', () => {
    const [number, setNumber] = $signal('');
    const e = draw(() =>
      m$countries(PhoneInput([number, setNumber]), [
        { iso2: 'US', name: 'United States', dial: '1' },
        { iso2: 'GB', name: 'United Kingdom', dial: '44' },
      ]),
    );
    (e.querySelector('button.bl-phone-country') as HTMLButtonElement).click();
    expect(document.querySelectorAll('.bl-phone-country-list .bl-option')).toHaveLength(2);
  });

  it('draws the asterisk, the info glyph and the caption, the error’s when invalid', () => {
    const [number, setNumber] = $signal('');
    const e = draw(() =>
      m$invalid(
        m$description(
          m$showsInfo(m$required(PhoneInput([number, setNumber], 'Phone'))),
          'We text you a code',
        ),
        true,
      ),
    );
    expect((e.querySelector('.bl-phone-required') as HTMLElement).hidden).toBe(false);
    expect(e.querySelector('.bl-phone-required')!.getAttribute('aria-label')).toBe('required');
    expect((e.querySelector('.bl-phone-info') as HTMLElement).hidden).toBe(false);
    const hint = e.querySelector('.bl-phone-hint') as HTMLElement;
    expect(hint.textContent).toBe('We text you a code');
    expect(hint.classList.contains('bl-phone-hint-invalid')).toBe(true);
    expect(hint.getAttribute('role')).toBe('alert');
    expect(e.querySelector('.bl-tf')!.classList.contains('bl-tf-invalid')).toBe(true);
  });

  it('takes the app’s wording and disables both halves', async () => {
    const [number, setNumber] = $signal('');
    const e = draw(() =>
      m$disabled(
        m$labels(PhoneInput([number, setNumber]), {
          phoneNumber: 'Teléfono',
          countryCode: 'Prefijo',
        }),
        true,
      ),
    );
    await settle();
    expect(e.querySelector('input')!.getAttribute('aria-label')).toBe('Teléfono');
    const trigger = e.querySelector('button.bl-phone-country') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-label')).toBe('Prefijo');
    expect(trigger.disabled).toBe(true);
    expect(e.querySelector('input')!.disabled).toBe(true);
  });

  it('draws a region’s flag, 3:2, and nothing for an unknown code', () => {
    const flag = CountryFlag('es-ct')!;
    expect(flag.style.width).toBe('18px');
    expect(flag.style.height).toBe('12px');
    expect(flag.getAttribute('aria-hidden')).toBe('true');
    expect(CountryFlag('ZZ')).toBeNull();
    expect(findCountry('gb')?.dial).toBe('44');
  });

  it('has a part with the field’s 4 start, the select’s 8 corner and 6 by 4 in, and the 220 list', () => {
    const part = STYLESHEET.split('/*needs:bl-phone-input*/')[1]!.split('/*end*/')[0]!;
    expect(part).toContain('.bl-tf.bl-tf-addon{padding-inline-start:4px}');
    expect(part).toContain('padding:4px 6px');
    expect(part).toContain('border-radius:8px');
    expect(part).toContain(
      '.bl-country-flag{display:flex;flex-shrink:0;overflow:hidden;border-radius:2px}',
    );
  });
});
