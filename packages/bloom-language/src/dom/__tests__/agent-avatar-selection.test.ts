/** @jest-environment jsdom */
// `AgentAvatarSelection` on the DOM: the character that is also a checkbox. Its role and state, what shows when
// (the character at rest; its silhouette, and its tick once on, when selecting or revealed), and whose a press is.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { inflateRawSync } from 'node:zlib';
import {
  $r,
  $signal,
  AgentAvatarSelection,
  m$onToggle,
  m$revealOnHover,
  m$selecting,
  m$size,
  mount,
} from '../index';
import { setBavInflater } from '../agent-avatar-bav';

beforeAll(() => setBavInflater((bytes) => new Uint8Array(inflateRawSync(bytes))));
const settle = async () => {
  for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0));
};
const hosts: (() => void)[] = [];
function host(build: () => unknown) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  const dispose = mount(build as never, el);
  hosts.push(() => (dispose(), el.remove()));
  return el;
}
afterEach(() => hosts.splice(0).forEach((f) => f()));

const mira = { preset: 'purple_heart', color: 'pink' };

describe('AgentAvatarSelection', () => {
  it('is a checkbox named by its label, with the state of its binding', async () => {
    const [on, setOn] = $signal(false);
    const el = host(() => AgentAvatarSelection(mira, [on, setOn], 'Select Mira'));
    await settle();
    const box = el.querySelector('[role=checkbox]') as HTMLElement;
    expect(box.getAttribute('aria-label')).toBe('Select Mira');
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(box.tabIndex).toBe(0);
    setOn(true);
    await settle();
    expect(box.getAttribute('aria-checked')).toBe('true');
    expect(box.dataset.on).toBe('true');
  });

  it('draws the character at rest and the silhouette of the same character as its mark', async () => {
    const el = host(() => m$size(AgentAvatarSelection(mira, [false, () => {}], 'Select Mira'), 36));
    await settle();
    expect(el.querySelector('.bl-aas-portrait .bl-agent-avatar svg path')).not.toBeNull();
    const silhouette = el.querySelector('.bl-aas-sil') as SVGPathElement;
    // One outline per drawn path of the still: the character's own geometry, not a circle.
    expect(silhouette.getAttribute('d')!.length).toBeGreaterThan(500);
    const body = el.querySelector('.bl-agent-avatar svg > path')!.getAttribute('d')!;
    expect(silhouette.getAttribute('d')!.startsWith(body.slice(0, 40))).toBe(true);
    expect((el.firstElementChild as HTMLElement).style.getPropertyValue('--bl-aas')).toBe('36px');
  });

  it('draws Clippo’s wire as a circle', async () => {
    const el = host(() => AgentAvatarSelection({ preset: 'clippo' }, [false, () => {}], 'x'));
    await settle();
    expect((el.querySelector('.bl-aas-sil') as SVGPathElement).getAttribute('d')).toContain(
      'a108 108',
    );
  });

  it('shows its mark while selecting or on, and not at rest', async () => {
    const [on, setOn] = $signal(false);
    const [selecting, setSelecting] = $signal(false);
    const el = host(() =>
      m$selecting(
        AgentAvatarSelection(mira, [on, setOn], 'Select Mira'),
        $r(() => selecting()),
      ),
    );
    await settle();
    const box = el.querySelector('.bl-aas') as HTMLElement;
    expect(box.dataset.selecting).toBe('false');
    setSelecting(true);
    await settle();
    expect(box.dataset.selecting).toBe('true');
    expect(box.dataset.on).toBe('false');
  });

  it('toggles on a press when the mark is shown, runs onToggle after the binding, and takes the press', async () => {
    const order: string[] = [];
    const [on, setOn] = $signal(false);
    const row = jest.fn();
    const el = host(() =>
      m$onToggle(
        m$selecting(
          AgentAvatarSelection(
            mira,
            [on, (v: boolean) => (order.push(`set ${v}`), setOn(v))],
            'Select Mira',
          ),
          true,
        ),
        (next: boolean) => order.push(`toggle ${next}`),
      ),
    );
    el.addEventListener('click', row);
    await settle();
    (el.querySelector('.bl-aas') as HTMLElement).click();
    await settle();
    expect(order).toEqual(['set true', 'toggle true']);
    expect((el.querySelector('.bl-aas') as HTMLElement).getAttribute('aria-checked')).toBe('true');
    // The checkbox took the press: the row behind it did not get it.
    expect(row).not.toHaveBeenCalled();
    (el.querySelector('.bl-aas') as HTMLElement).click();
    expect(order.slice(2)).toEqual(['set false', 'toggle false']);
  });

  it('leaves a press to the row while the mark is hidden', async () => {
    const set = jest.fn();
    const row = jest.fn();
    const el = host(() =>
      m$revealOnHover(AgentAvatarSelection(mira, [false, set], 'Select Mira'), true),
    );
    el.addEventListener('click', row);
    await settle();
    (el.querySelector('.bl-aas') as HTMLElement).click();
    expect(set).not.toHaveBeenCalled();
    expect(row).toHaveBeenCalledTimes(1);
  });

  it('reveals its mark under a pointer only when asked to', async () => {
    (globalThis as { matchMedia?: unknown }).matchMedia = (q: string) => ({
      matches: q.includes('any-hover'),
      addEventListener() {},
      removeEventListener() {},
    });
    const set = jest.fn();
    const el = host(() =>
      m$revealOnHover(AgentAvatarSelection(mira, [false, set], 'Select Mira'), true),
    );
    const plain = host(() => AgentAvatarSelection(mira, [false, set], 'Select Mira'));
    await settle();
    const box = el.querySelector('.bl-aas') as HTMLElement;
    expect(box.dataset.reveal).toBe('true');
    box.dispatchEvent(new Event('pointerenter'));
    box.click();
    expect(set).toHaveBeenCalledWith(true);
    set.mockClear();
    const other = plain.querySelector('.bl-aas') as HTMLElement;
    other.dispatchEvent(new Event('pointerenter'));
    other.click();
    expect(set).not.toHaveBeenCalled();
  });

  it('toggles from the keyboard with Space and Enter', async () => {
    const set = jest.fn();
    const el = host(() => AgentAvatarSelection(mira, [false, set], 'Select Mira'));
    await settle();
    const box = el.querySelector('.bl-aas') as HTMLElement;
    box.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(set).toHaveBeenCalledTimes(2);
  });
});
