/** @jest-environment jsdom */
// `Slider` on the DOM (Mention's feed settings): the thumb is a slider a screen reader reads, at the value's share of the track, its value
// written by `.valueFormat` over it; the keys move it on its steps within its bounds and commit at once; a drag writes as it moves and
// commits where it comes to rest; disabled it takes neither. And `SettingsValue`: a settings row's value field, muted while not set.

import {
  $signal,
  m$bounds,
  m$disabled,
  m$icon,
  m$muted,
  m$onCommit,
  m$showsValue,
  m$step,
  m$valueFormat,
  mount,
  SettingsValue,
  Slider,
} from '../index';
import { sliderQuantize } from '../slider';

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

const key = (target: Element, name: string) =>
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
  );

describe('Slider', () => {
  it('names its thumb, reads its value as its words, and sits at its share of the track', async () => {
    const [hours, setHours] = $signal(24);
    const { host, dispose } = mounted(() =>
      m$valueFormat(
        m$step(m$bounds(Slider([hours, setHours] as never, 'Half-life'), 6, 72), 1),
        (v: number) => `${v} h`,
      ),
    );
    const slider = host.querySelector('.bl-slider') as HTMLElement;
    const thumb = host.querySelector('.bl-slider-thumb') as HTMLElement;
    expect(thumb.getAttribute('role')).toBe('slider');
    expect(thumb.getAttribute('aria-label')).toBe('Half-life');
    expect(thumb.getAttribute('aria-valuemin')).toBe('6');
    expect(thumb.getAttribute('aria-valuemax')).toBe('72');
    expect(thumb.getAttribute('aria-valuenow')).toBe('24');
    expect(thumb.getAttribute('aria-valuetext')).toBe('24 h');
    expect(host.querySelector('.bl-slider-bubble-text')?.textContent).toBe('24 h');
    expect(host.querySelector('.bl-slider-label')?.getAttribute('aria-hidden')).toBe('true');
    expect(Number(slider.style.getPropertyValue('--bl-slider-at'))).toBeCloseTo((24 - 6) / 66);
    setHours(72);
    await Promise.resolve();
    expect(slider.style.getPropertyValue('--bl-slider-at')).toBe('1');
    dispose();
  });

  it('moves on its steps by the keys, within its bounds, and commits each move', () => {
    const [value, setValue] = $signal(0.5);
    const written: number[] = [];
    const committed: number[] = [];
    const { host, dispose } = mounted(() =>
      m$onCommit(
        m$step(
          m$bounds(
            Slider([
              value,
              (v: number) => {
                written.push(v);
                setValue(v);
              },
            ] as never),
            0.5,
            1,
          ),
          0.01,
        ),
        (v: number) => committed.push(v),
      ),
    );
    const thumb = host.querySelector('.bl-slider-thumb') as HTMLElement;
    key(thumb, 'ArrowRight');
    key(thumb, 'ArrowUp');
    expect(written).toEqual([0.51, 0.52]);
    expect(committed).toEqual([0.51, 0.52]);
    key(thumb, 'End');
    key(thumb, 'ArrowRight');
    expect(committed).toEqual([0.51, 0.52, 1]);
    key(thumb, 'Home');
    expect(committed.at(-1)).toBe(0.5);
    dispose();
  });

  it('writes as a drag moves and commits where it rests', () => {
    const [value, setValue] = $signal(0);
    const committed: number[] = [];
    const { host, dispose } = mounted(() =>
      m$onCommit(m$step(m$bounds(Slider([value, setValue] as never), 0, 100), 10), (v: number) =>
        committed.push(v),
      ),
    );
    const track = host.querySelector('.bl-slider-track') as HTMLElement;
    track.getBoundingClientRect = () =>
      ({
        left: 0,
        width: 200,
        top: 0,
        height: 64,
        right: 200,
        bottom: 64,
        x: 0,
        y: 0,
        toJSON() {},
      }) as DOMRect;
    const pointer = (type: string, x: number) => {
      const event = new MouseEvent(type, { clientX: x, bubbles: true, cancelable: true });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      track.dispatchEvent(event);
    };
    pointer('pointerdown', 50);
    expect(value()).toBe(30);
    expect(host.querySelector('.bl-slider')?.hasAttribute('data-dragging')).toBe(true);
    pointer('pointermove', 151);
    expect(value()).toBe(80);
    expect(committed).toEqual([]);
    pointer('pointerup', 151);
    expect(committed).toEqual([80]);
    expect(host.querySelector('.bl-slider')?.hasAttribute('data-dragging')).toBe(false);
    dispose();
  });

  it('takes no key while disabled, and hides its value when told', () => {
    const [value, setValue] = $signal(5);
    const { host, dispose } = mounted(() =>
      m$showsValue(m$disabled(Slider([value, setValue] as never)), false),
    );
    const slider = host.querySelector('.bl-slider') as HTMLElement;
    const thumb = host.querySelector('.bl-slider-thumb') as HTMLElement;
    expect(slider.getAttribute('aria-disabled')).toBe('true');
    expect(thumb.tabIndex).toBe(-1);
    key(thumb, 'ArrowRight');
    expect(value()).toBe(5);
    expect(slider.hasAttribute('data-no-value')).toBe(true);
    dispose();
  });

  it('snaps to its steps without floating-point drift', () => {
    expect(sliderQuantize(0.7300000001, 0.5, 1, 0.01)).toBe(0.73);
    expect(sliderQuantize(100, 24, 336, 24)).toBe(96);
    expect(sliderQuantize(400, 24, 336, 24)).toBe(336);
    expect(sliderQuantize(3.3, 0, 10, 0)).toBe(3.3);
  });
});

describe('SettingsValue', () => {
  it("is the row's value field: its text, muted while not set, and its glyph before it", async () => {
    const [unset, setUnset] = $signal(true);
    const { host, dispose } = mounted(() =>
      m$icon(m$muted(SettingsValue('Not set'), unset), 'M0 0h24v24H0z'),
    );
    const field = host.querySelector('.bl-settings-value') as HTMLElement;
    expect(field.querySelector('.bl-settings-value-text')?.textContent).toBe('Not set');
    expect(field.classList.contains('bl-settings-value-muted')).toBe(true);
    expect(field.firstElementChild?.classList.contains('bl-settings-value-icon')).toBe(true);
    setUnset(false);
    await Promise.resolve();
    expect(field.classList.contains('bl-settings-value-muted')).toBe(false);
    dispose();
  });
});
