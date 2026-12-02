/** Sliders on the web: Bloom's slider module loads with the first slider drawn, not with the page. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, hosts, mount, quietRenderer } from './support/mount';
import { RangeSlider, Slider } from '../controls/slider';
import { loadSliders } from '../controls/slider-hosts';
import { toElement } from '../render';

jest.mock('../controls/slider-hosts', () => jest.requireActual('../controls/slider-hosts.web'));

quietRenderer();

const set = () => {};

/** A number constant of a source file. */
function constant(source: string, name: string): number {
  const match = new RegExp(`const ${name} = (\\d+);`).exec(source);
  if (match === null) throw new Error(`${name} not found`);
  return Number(match[1]);
}

describe('sliders on the web', () => {
  it('draw their box until the chunk is in, then Bloom’s slider with the same props', async () => {
    const r = mount(toElement(Slider([0.4, set], 'Volume')));
    expect(hosts(r, 'Slider')).toHaveLength(0);
    const label = hosts(r, 'Text').find((text) => text.props.children === 'Volume');
    expect(label?.props.variant).toBe('body-medium');
    const track = hosts(r, 'View').find((view) => view.props.style?.height === 32);
    expect(track?.props.style).toEqual({ width: '100%', height: 32, marginTop: 32 });

    await act(() => loadSliders());
    const [slider] = hosts(r, 'Slider');
    expect(slider?.props).toMatchObject({ value: 0.4, onValueChange: set, label: 'Volume' });
  });

  it('draw at once once the chunk is in, a range slider too', async () => {
    await loadSliders();
    const r = mount(toElement(RangeSlider([[2, 8], set], 'Price').showsValue(false)));
    expect(hosts(r, 'RangeSlider')[0]?.props).toMatchObject({ value: [2, 8], showTooltip: false });
  });

  it('keep the box at Bloom’s slider sizes', () => {
    const bloom = readFileSync(join(__dirname, '../../../../src/slider/Slider.tsx'), 'utf8');
    const host = readFileSync(join(__dirname, '../controls/slider-hosts.web.tsx'), 'utf8');
    for (const name of ['TRACK_REGION', 'BUBBLE_SPACE'])
      expect(constant(host, name)).toBe(constant(bloom, name));
    expect(bloom).toMatch(/flexDirection: 'column',\s+gap: 8,/);
  });
});
