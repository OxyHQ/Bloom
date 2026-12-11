/** @jest-environment jsdom */
// `InputGroup` on the DOM: one text field's shell (its paint, outline and ring) around a control and its addons. The field inside
// draws bare, an addon before the control leads and one after it trails, the ring follows the focus of anything in the group, and
// the group's size, invalid and disabled states are the field's classes.

import {
  $signal,
  InputGroup,
  InputGroupAddon,
  m$disabled,
  m$divider,
  m$flush,
  m$invalid,
  m$size,
  mount,
  TextField,
} from '../index';
import { STYLESHEET } from '../styles.generated';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
let dispose: (() => void) | undefined;
let host: HTMLElement;

function draw(build: () => unknown): HTMLElement {
  host = document.createElement('div');
  document.body.appendChild(host);
  dispose = mount(build as never, host);
  return host.querySelector('.bl-input-group') as HTMLElement;
}

afterEach(() => {
  dispose?.();
  dispose = undefined;
  host?.remove();
});

describe('InputGroup', () => {
  it("is a field's shell around its addons and the control, each addon on its side", () => {
    const [domain, setDomain] = $signal('');
    const e = draw(() =>
      InputGroup(
        InputGroupAddon('https://'),
        TextField([domain, setDomain], 'Domain'),
        InputGroupAddon('.so'),
      ),
    );
    expect(e.classList.contains('bl-tf')).toBe(true);
    expect(e.classList.contains('bl-tf-md')).toBe(true);
    expect(e.getAttribute('role')).toBe('group');
    // The field's chrome, the group's own: fill, outline and ring.
    for (const layer of ['bl-tf-paint', 'bl-tf-rest', 'bl-tf-ring'])
      expect(e.querySelector(`:scope > .${layer}`)).not.toBeNull();
    const addons = Array.from(e.querySelectorAll(':scope > .bl-input-group-addon'));
    expect(addons.map((a) => a.getAttribute('data-edge'))).toEqual(['leading', 'trailing']);
    expect(addons.map((a) => a.textContent)).toEqual(['https://', '.so']);
    expect(addons[0]!.querySelector('.bl-input-group-words')).not.toBeNull();
    // The control is the text field, inside the group, named by its label.
    const input = e.querySelector('input') as HTMLInputElement;
    expect(input.getAttribute('aria-label')).toBe('Domain');
  });

  it('lights its ring while anything in it holds the focus', () => {
    const [value, setValue] = $signal('');
    const e = draw(() => InputGroup(TextField([value, setValue], 'Invite')));
    const input = e.querySelector('input') as HTMLInputElement;
    input.focus();
    expect(e.classList.contains('bl-tf-focused')).toBe(true);
    input.blur();
    expect(e.classList.contains('bl-tf-focused')).toBe(false);
  });

  it("takes the field's size, its invalid paint and its disabled state", async () => {
    const [value, setValue] = $signal('');
    const [bad, setBad] = $signal(true);
    const e = draw(() =>
      m$disabled(m$invalid(m$size(InputGroup(TextField([value, setValue], 'Email')), 'sm'), bad)),
    );
    expect(e.classList.contains('bl-tf-sm')).toBe(true);
    expect(e.classList.contains('bl-tf-md')).toBe(false);
    expect(e.classList.contains('bl-tf-invalid')).toBe(true);
    expect(e.querySelector('input')!.getAttribute('aria-invalid')).toBe('true');
    setBad(false);
    await settle();
    expect(e.classList.contains('bl-tf-invalid')).toBe(false);
    expect(e.querySelector('input')!.hasAttribute('aria-invalid')).toBe(false);
    expect(e.classList.contains('bl-tf-disabled')).toBe(true);
    expect(e.getAttribute('aria-disabled')).toBe('true');
  });

  it("draws an addon's divider and its reach to the shell's edge as classes its CSS reads", () => {
    const [value, setValue] = $signal('');
    const e = draw(() =>
      InputGroup(
        TextField([value, setValue], 'Invite'),
        m$flush(m$divider(InputGroupAddon('Send'))),
      ),
    );
    const addon = e.querySelector('.bl-input-group-addon') as HTMLElement;
    expect(addon.getAttribute('data-edge')).toBe('trailing');
    expect(addon.classList.contains('bl-input-group-divider')).toBe(true);
    expect(addon.classList.contains('bl-input-group-flush')).toBe(true);
  });

  it('keeps its rules in the stylesheet: the bare field, the sides, the divider, the heights', () => {
    for (const rule of [
      '.bl-input-group.bl-tf-md{min-height:36px;--bl-ig-rung: 36px}',
      '.bl-input-group .bl-tf:not(.bl-input-group)>:is(.bl-tf-paint,.bl-tf-rest,.bl-tf-ring){display:none}',
      '.bl-input-group-addon[data-edge=leading]{padding-inline-end:2px}',
      '.bl-input-group-addon[data-edge=trailing]{padding-inline-start:8px}',
      '.bl-input-group:has(>.bl-input-group-flush[data-edge=leading]){padding-inline-start:4px}',
    ])
      expect(STYLESHEET).toContain(rule);
    // Flow only: no offsets, no margins.
    const part = STYLESHEET.slice(STYLESHEET.indexOf('/*needs:bl-input-group*/'));
    const own = part.slice(0, part.indexOf('/*end*/'));
    expect(own).not.toMatch(/margin|inset:|top:|left:/);
  });
});
