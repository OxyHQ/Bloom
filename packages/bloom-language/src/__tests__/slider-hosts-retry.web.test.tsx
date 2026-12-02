/**
 * Sliders on the web when the slider chunk fails to load (offline, a deploy in between): the box
 * stays, nothing is left unhandled, and the next slider drawn loads it again. Its own file, so the
 * module starts unloaded.
 */
import { act, hosts, mount, quietRenderer } from './support/mount';
import { Slider } from '../controls/slider';
import { loadSliders } from '../controls/slider-hosts';
import { toElement } from '../render';

jest.mock('../controls/slider-hosts', () => jest.requireActual('../controls/slider-hosts.web'));

const mockChunk = { fails: 1 };
jest.mock('@oxy.so/bloom/slider', () => {
  if (mockChunk.fails > 0) {
    mockChunk.fails -= 1;
    throw new Error('the slider chunk failed to load');
  }
  return jest.requireActual('@oxy.so/bloom/slider');
});

quietRenderer();

const set = () => {};

describe('sliders on the web, when their chunk fails', () => {
  it('keep their box, leave no rejection unhandled, and load it again with the next slider', async () => {
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const first = mount(toElement(Slider([0.4, set], 'Volume')));
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(hosts(first, 'Slider')).toHaveLength(0);
      expect(hosts(first, 'View').some((view) => view.props.style?.height === 32)).toBe(true);
      expect(unhandled).not.toHaveBeenCalled();

      const next = mount(toElement(Slider([0.6, set], 'Balance')));
      await act(() => loadSliders());
      expect(hosts(next, 'Slider')[0]?.props).toMatchObject({ value: 0.6, label: 'Balance' });
      expect(mockChunk.fails).toBe(0);
    } finally {
      process.off('unhandledRejection', unhandled);
    }
  });
});
