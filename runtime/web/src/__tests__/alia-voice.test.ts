/** @jest-environment jsdom */
// `.aliaVoice()` on the DOM: Gemies' `AliaAquaSurface` geometry and `AliaAquaVoice` signal, number for number, and the layer
// it draws over its view.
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

test('draws its layer over the view, in the speaker’s accent, and takes it away with the view', () => {
  const host = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    (() => m$aliaVoice(Text('Alia is answering'), -1, true, 'user')) as never,
    host,
  );
  const layer = host.querySelector('svg.bl-alia-voice');
  expect(layer).not.toBeNull();
  expect(layer?.querySelector('stop')?.getAttribute('style') ?? '').toContain('var(--tertiary)');
  dispose();
  expect(host.querySelector('svg.bl-alia-voice')).toBeNull();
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
