/** @jest-environment jsdom */
// `.aliaVoice()` on the DOM: Gemies' `AliaAquaSurface` geometry and `AliaAquaVoice` signal, number for number, and the layer
// it draws as its view's own.
import { voiceColours, voiceImage } from '../alia-voice';
import { aquaSignal, crestGeometry, lipPath, m$aliaVoice, mount, Text } from '../index';

test('the signal breathes every 4.6 s and follows the level, its low end expanded', () => {
  expect(aquaSignal(0, -1, false)).toEqual({ breath: 0, voice: 0 });
  expect(aquaSignal(2300, -1, false).breath).toBeCloseTo(1);
  expect(aquaSignal(2300, 0.25, true).voice).toBeCloseTo(0.5);
  expect(aquaSignal(0, -1, true).voice).toBeCloseTo(0.48);
});

test('the lip and the crest are the original’s shapes', () => {
  const still = { breath: 0, voice: 0 };
  expect(lipPath(160, 44, still).startsWith(`M ${160 - 44 * 2.2} 0 C`)).toBe(true);
  expect(crestGeometry(160, 44, still)).toEqual({
    cx: 160 - 44 * 0.73,
    cy: 44 * 0.14,
    rx: 44 * 0.73,
    ry: 44 * 0.26,
    opacity: 0.31,
  });
});

test("is the view's own layer, in the speaker's accent, sized to its material, and goes with the view", () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get: () => 160,
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get: () => 44,
  });
  const host = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    (() => m$aliaVoice(Text('Alia is answering'), -1, true, 'user')) as never,
    host,
  );
  const view = host.firstElementChild as HTMLElement;
  expect(view.classList.contains('bl-alia-voiced')).toBe(true);
  // No node of its own: the light is the view's `::after`.
  expect(view.querySelector('svg')).toBeNull();
  expect(view.style.getPropertyValue('--bl-voice-accent')).toBe('var(--tertiary)');
  expect(view.style.getPropertyValue('--bl-voice-h')).toBe('44px');
  expect(view.style.getPropertyValue('--bl-voice-pad')).toBe(`${Math.ceil(44 * 0.48)}px`);
  expect(view.style.getPropertyValue('--bl-voice-image')).toMatch(/^url\("data:image\/svg\+xml,/);
  dispose();
  expect(view.classList.contains('bl-alia-voiced')).toBe(false);
  expect(view.style.getPropertyValue('--bl-voice-image')).toBe('');
  host.remove();
});

test("draws Gemies' surface: the pill's body, the blurred lip and the crest, past the edge by its reach", () => {
  const colours = voiceColours('rgb(0, 128, 255)', true);
  const url = voiceImage(160, 44, 22, colours, { breath: 0, voice: 0 });
  const markup = decodeURIComponent(url.slice('url("data:image/svg+xml,'.length, -2));
  const image = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
  expect(image.getAttribute('viewBox')).toBe('-22 -22 204 88');
  expect(image.querySelector('rect')?.getAttribute('rx')).toBe('22');
  expect(image.querySelector('path')?.getAttribute('d')).toBe(
    lipPath(160, 44, { breath: 0, voice: 0 }),
  );
  expect(image.querySelector('feGaussianBlur')?.getAttribute('stdDeviation')).toBe(
    String(44 * 0.072),
  );
  expect(image.querySelector('ellipse')?.getAttribute('opacity')).toBe('0.31');
  // The accent lit towards white for the crest's centre (69 % in the dark scheme), at its strength.
  expect(colours.crest[0][1]).toBe('rgba(79,167,255,0.68)');
});

test('a speaker written as `none` is no light', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const dispose = mount((() => m$aliaVoice(Text('Ask Alia'), -1, true, undefined)) as never, host);
  expect(host.querySelector('.bl-alia-voiced')).toBeNull();
  dispose();
  host.remove();
});

test("a spectral light written with no corner (`none`) draws nothing; an omitted one is the view's own outline", async () => {
  const { m$aliaLight } = await import('../index');
  const host = document.body.appendChild(document.createElement('div'));
  const dispose = mount((() => m$aliaLight(Text('Ask Alia'), undefined)) as never, host);
  expect(host.querySelector('.bl-alia-lit')).toBeNull();
  dispose();
  const again = mount((() => m$aliaLight(Text('Ask Alia'))) as never, host);
  expect(host.querySelector('.bl-alia-lit')).not.toBeNull();
  again();
  host.remove();
});
