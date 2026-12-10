// `PhoneInput` on the DOM (ADR 0004): Bloom's phone number field without React. What it draws, as Bloom's web tree has it:
//
// - **The title** above the field (`TextFieldLabel`): body-medium in the field's text colour, the error's asterisk with
//   `.required()` and a 16 info glyph with `.showsInfo()`, 2 apart; 4 above the field. It names the number too.
// - **The field**: Bloom's `TextField` over the number (the phone keyboard, the `tel` autofill), its placeholder only what
//   `.placeholder()` says, and in its leading slot the country-code select: 4 in from the field's start, 2 before the input.
// - **The country select** (`CountryCodeSelect`): the select trigger's chrome at an 8 corner and 6 by 4 in, the country's
//   18 by 12 flag and `+dial` in the secondary text 8 apart, then the 18 chevron; its list is the select's, 220 wide, each
//   row the flag, the name and the calling code in the quieter text, with no check (the highlight marks the chosen row).
//   While it holds the keyboard's focus the field draws its focus ring, but not while its list is open.
// - **The caption** under it (`.description()`): caption-1-medium, 1 down, in the hint colour; an invalid field's in the
//   error's colour, said at once (`alert`).
//
// The binding holds the number as typed, without the calling code; `.country($iso)` holds the chosen country's ISO code
// (`US` until one is chosen), so the app composes the full number as its backend wants it.

import { bind, el } from './core';
import { type Listbox, openListbox } from './listbox';
import { type BloomElement, own } from './nodes';
import { $r, $signal, $v, effect, onCleanup, type Value } from './reactive';
import { TextField, type TextBinding } from './text-field';

/** A country of the list: ISO 3166-1 alpha-2 (`US`), its English name, its first calling code without `+` (`1`). */
export interface Country {
  readonly iso2: string;
  readonly name: string;
  readonly dial: string;
}

/** Wording of the app's own for the field's two names. */
export interface PhoneInputLabels {
  /** The number's name when there is no title (`Phone number`). */
  readonly phoneNumber?: string;
  /** The country select's name (`Country code`). */
  readonly countryCode?: string;
  /** The required asterisk's name (`required`). */
  readonly required?: string;
}

const WORDS = {
  phoneNumber: 'Phone number',
  countryCode: 'Country code',
  required: 'required',
} as const;

/** The flag's width (`w-[18px]`); it is 3:2, so 12 high. */
export const COUNTRY_FLAG_WIDTH = 18;
/** The country list's width (`w-[220px]`). */
const LIST_WIDTH = 220;
const SELECT_CHEVRON_SIZE = 18;
const CHEVRON_PATH = 'M4 7L7.29289 10.2929C7.68342 10.6834 8.31658 10.6834 8.70711 10.2929L12 7';
const INFO_PATH =
  'M12 22C6.47715 22 2 17.5228 2 12C2 6.47715 6.47715 2 12 2C17.5228 2 22 6.47715 22 12C22 17.5228 17.5228 22 12 22ZM11 11V17H13V11H11ZM11 7V9H13V7H11Z';
const SVG_NS = 'http://www.w3.org/2000/svg';
/** A flag's view box when it names none. */
const DEFAULT_FLAG_VIEWBOX = '0 0 513 342';

type FlagPaint = Readonly<Record<string, string | number>>;
type FlagShape = readonly [0 | 1 | 2, string, string | readonly number[], FlagPaint?];
type FlagArt = readonly [0 | string, readonly FlagShape[]];

let countryTable: readonly Country[] | undefined;
let flagTable: Readonly<Record<string, FlagArt>> | undefined;

/** The country tables (146 KB) load with the first field or flag that draws them, never with the page: a page with no phone field never asks. */
let tables: typeof import('./country-data') | undefined;
let loading: Promise<void> | undefined;
const [tablesLoaded, setTablesLoaded] = $signal(false);
export function loadCountryData(): Promise<void> {
  loading ??= import('./country-data').then((module) => {
    tables = module;
    setTablesLoaded(true);
  });
  return loading;
}

/** Every country Bloom carries, by name (parsed once, on the first field that needs it); none until its table has loaded, which the field's reads then follow. */
export function countries(): readonly Country[] {
  if (!tablesLoaded() || !tables) {
    void loadCountryData();
    return [];
  }
  countryTable ??= (JSON.parse(tables.COUNTRIES_JSON) as [string, string, string][]).map(
    ([iso2, name, dial]) => ({
      iso2,
      name,
      dial,
    }),
  );
  return countryTable;
}

/** The country with this ISO code (in any case) in `list`. */
export function findCountry(
  iso2: string,
  list: readonly Country[] = countries(),
): Country | undefined {
  const code = iso2.toUpperCase();
  return list.find((c) => c.iso2 === code);
}

/** Each shape's paint, as the SVG attribute it is. */
const PAINT_ATTRIBUTES: Readonly<Record<string, string>> = {
  stroke: 'stroke',
  strokeWidth: 'stroke-width',
  strokeMiterlimit: 'stroke-miterlimit',
  strokeLinejoin: 'stroke-linejoin',
  fillRule: 'fill-rule',
  clipRule: 'clip-rule',
  opacity: 'opacity',
};

/**
 * A country's (or a supported region's, `ES-CT`) 3:2 flag, `width` wide with a 2 corner, decorative (beside it the name or
 * the calling code says what it shows). An unknown code draws nothing.
 */
export function CountryFlag(iso2: string, width = COUNTRY_FLAG_WIDTH): HTMLElement | null {
  const box = el('span', 'bl-country-flag');
  box.setAttribute('aria-hidden', 'true');
  box.style.width = `${width}px`;
  box.style.height = `${(width * 2) / 3}px`;
  // Before its table has loaded the flag is its box, the size it will be, and is drawn in it once the table is there.
  if (!tables) {
    void loadCountryData().then(() => drawFlag(box, iso2, width));
    return box;
  }
  return drawFlag(box, iso2, width) ? box : null;
}

/** Draws the flag of `iso2` in `box`; false for a code with no flag. */
function drawFlag(box: HTMLElement, iso2: string, width: number): boolean {
  flagTable ??= JSON.parse(tables?.COUNTRY_FLAGS_JSON ?? '{}') as Record<string, FlagArt>;
  const art = flagTable[iso2.toUpperCase()];
  if (!art) return false;
  const [viewBox, shapes] = art;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String((width * 2) / 3));
  svg.setAttribute('viewBox', viewBox === 0 ? DEFAULT_FLAG_VIEWBOX : viewBox);
  for (const [kind, fill, geometry, paint] of shapes) {
    const shape = document.createElementNS(
      SVG_NS,
      kind === 0 ? 'path' : kind === 1 ? 'circle' : 'ellipse',
    );
    if (kind === 0) shape.setAttribute('d', geometry as string);
    else {
      const [cx, cy, a, b] = geometry as readonly number[];
      shape.setAttribute('cx', String(cx));
      shape.setAttribute('cy', String(cy));
      if (kind === 1) shape.setAttribute('r', String(a));
      else {
        shape.setAttribute('rx', String(a));
        shape.setAttribute('ry', String(b));
      }
    }
    shape.setAttribute('fill', fill);
    for (const [key, value] of Object.entries(paint ?? {})) {
      const name = PAINT_ATTRIBUTES[key];
      if (name) shape.setAttribute(name, String(value));
    }
    svg.appendChild(shape);
  }
  box.appendChild(svg);
  return true;
}

function glyph(path: string, size: number, stroke: boolean): SVGSVGElement {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', String(size));
  s.setAttribute('height', String(size));
  s.setAttribute('viewBox', stroke ? '0 0 16 16' : '0 0 24 24');
  s.setAttribute('fill', 'none');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', path);
  if (stroke) {
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linecap', 'round');
  } else p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

/** `PhoneInput($number, "Phone")`: the number, its country's calling code chosen beside it. */
export function PhoneInput(
  binding: TextBinding,
  title?: Value<string | null | undefined>,
): BloomElement {
  const e: BloomElement = el('div', 'bl-phone-input');
  const [words, setWords] = $signal<PhoneInputLabels>({});
  const [titleText, setTitle] = $signal<string | null | undefined>(undefined);
  if (title !== undefined) bind(title, setTitle);
  const word = (key: keyof PhoneInputLabels) => words()[key] ?? WORDS[key];

  // The title row.
  const head = el('div', 'bl-phone-title');
  const titleRun = el('span', 'bl-phone-title-text');
  const asterisk = el('span', 'bl-phone-required');
  asterisk.textContent = '*';
  asterisk.hidden = true;
  const info = el('span', 'bl-phone-info');
  info.appendChild(glyph(INFO_PATH, 16, false));
  info.hidden = true;
  head.append(titleRun, asterisk, info);
  effect(() => {
    const t = titleText();
    titleRun.textContent = t ?? '';
    head.hidden = !t;
    asterisk.setAttribute('aria-label', word('required'));
  });

  // The number.
  const field = TextField(
    binding,
    $r(() => titleText() || word('phoneNumber')),
  );
  const fieldOwn = (name: string, ...args: unknown[]) =>
    (field.$own?.[name] as ((...a: unknown[]) => void) | undefined)?.(...args);
  fieldOwn('placeholder', null);
  fieldOwn('keyboard', 'phone-pad');
  fieldOwn('contentType', 'tel');

  // The country.
  const [list, setList] = $signal<readonly Country[] | undefined>(undefined);
  const [localIso, setLocalIso] = $signal('US');
  let countryBinding:
    | readonly [Value<string | null | undefined>, (iso: string) => unknown]
    | undefined;
  const [bound, setBound] = $signal(false);
  const iso = () => {
    bound();
    return (countryBinding ? $v(countryBinding[0]) : localIso()) || 'US';
  };
  const choose = (next: string) => {
    if (countryBinding) void countryBinding[1](next);
    else setLocalIso(next);
  };
  const choosable = () => list() ?? countries();

  const trigger = el('button', 'bl-select bl-phone-country') as HTMLButtonElement;
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  const chrome = el('span', 'bl-select-field bl-material');
  const value = el('span', 'bl-phone-country-value');
  const flagSlot = el('span', 'bl-phone-country-flag');
  const dial = el('span', 'bl-select-value');
  value.append(flagSlot, dial);
  chrome.append(value, glyph(CHEVRON_PATH, SELECT_CHEVRON_SIZE, true));
  trigger.append(chrome);
  effect(() => {
    const selected = findCountry(iso(), choosable());
    flagSlot.replaceChildren(
      ...(selected ? [CountryFlag(selected.iso2)].filter((n): n is HTMLElement => !!n) : []),
    );
    dial.textContent = selected ? `+${selected.dial}` : '';
    trigger.setAttribute('aria-label', word('countryCode'));
  });

  // While the select holds the keyboard's focus the field draws its ring; while its list is open it does not.
  let triggerFocused = false;
  const ring = () =>
    field.classList.toggle(
      'bl-tf-addon-focused',
      triggerFocused && trigger.getAttribute('aria-expanded') !== 'true',
    );
  trigger.addEventListener('focus', () => {
    triggerFocused = true;
    ring();
  });
  trigger.addEventListener('blur', () => {
    triggerFocused = false;
    ring();
  });

  let open: Listbox | null = null;
  let keyboard = false;
  const close = () => {
    open?.close();
    open = null;
    trigger.setAttribute('aria-expanded', 'false');
    ring();
  };
  const openList = (fromKeyboard: boolean) => {
    if (open || trigger.disabled) return;
    const chosen = findCountry(iso(), choosable());
    open = openListbox({
      anchor: trigger,
      label: word('countryCode'),
      options: choosable().map((c) => ({
        value: c.iso2,
        label: c.name,
        detail: `+${c.dial}`,
        leading: () => CountryFlag(c.iso2) ?? el('span', 'bl-country-flag'),
      })),
      selected: chosen?.iso2 ?? iso(),
      keyboard: fromKeyboard,
      choose,
      dismiss: close,
      width: LIST_WIDTH,
      className: 'bl-phone-country-list',
      checks: false,
    });
    trigger.setAttribute('aria-expanded', 'true');
    ring();
  };
  trigger.addEventListener('click', () => {
    const fromKeyboard = keyboard;
    keyboard = false;
    if (open) close();
    else openList(fromKeyboard);
  });
  trigger.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Enter' || event.key === ' ') {
      if (!open) keyboard = true;
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (open) open.focus();
    else openList(true);
  });
  onCleanup(close);
  fieldOwn('leadingAddon', trigger);

  // The caption.
  const hint = el('div', 'bl-phone-hint');
  hint.hidden = true;
  let invalid = false;
  let caption: string | null | undefined;
  const showHint = () => {
    hint.textContent = caption ?? '';
    hint.hidden = !caption;
    hint.classList.toggle('bl-phone-hint-invalid', invalid);
    if (invalid) hint.setAttribute('role', 'alert');
    else hint.removeAttribute('role');
  };

  e.append(head, field, hint);
  return own(
    e,
    {
      country: (b: readonly [Value<string | null | undefined>, (iso: string) => unknown]) => {
        countryBinding = b;
        setBound(true);
      },
      countries: (v: Value<readonly Country[] | null | undefined>) =>
        bind(v, (l) => setList(l ?? undefined)),
      placeholder: (v: Value<string | null | undefined>) => fieldOwn('placeholder', v),
      description: (v: Value<string | null | undefined>) =>
        bind(v, (text) => {
          caption = text;
          showHint();
        }),
      required: (v: Value<boolean> = true) =>
        bind(v, (on) => {
          asterisk.hidden = !on;
        }),
      showsInfo: (v: Value<boolean> = true) =>
        bind(v, (on) => {
          info.hidden = !on;
        }),
      size: (v: Value<string | null | undefined>) => fieldOwn('size', v),
      invalid: (v: Value<boolean> = true) => {
        fieldOwn('invalid', v);
        bind(v, (on) => {
          invalid = !!on;
          showHint();
        });
      },
      disabled: (v: Value<boolean> = true) => {
        fieldOwn('disabled', v);
        bind(v, (on) => {
          trigger.disabled = !!on;
          if (on) close();
        });
      },
      trailingIcon: (path: Value<unknown>) => fieldOwn('trailingIcon', path),
      labels: (v: Value<PhoneInputLabels | null | undefined>) => bind(v, (l) => setWords(l ?? {})),
    },
    'phoneInput',
  );
}
