/** @jest-environment jsdom */
// `IconCircle`, `ButtonGroup` and `ListItem` on the DOM (Mention's G15).

import {
  $provide,
  $signal,
  Button,
  ButtonGroup,
  environmentValues,
  HStack,
  Icon,
  IconCircle,
  ListItem,
  m$active,
  m$axis,
  m$checkable,
  m$compactPadding,
  m$content,
  m$density,
  m$dividers,
  m$disabled,
  m$onPress,
  m$label,
  m$prefix,
  m$selecting,
  m$selectionLabel,
  m$separated,
  m$size,
  m$supporting,
  m$supportingLines,
  m$trailing,
  mount,
  Text,
} from '../index';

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

describe('IconCircle', () => {
  it('is the glyph on the disc, 52 across at lg', () => {
    const { host, dispose } = mounted(() => m$size(IconCircle('M0 0h24v24H0z'), 'lg'));
    const e = host.querySelector('.bl-icon-circle') as HTMLElement;
    expect(e.querySelector('svg')).not.toBeNull();
    expect(e.classList.contains('bl-icon-circle-lg')).toBe(true);
    dispose();
  });
});

describe('ButtonGroup', () => {
  it('takes the size of sibling controls across a view boundary, unless the group sets its own', () => {
    const share = () => Button(Icon('M0 0h24v24H0z'));
    const { host, dispose } = mounted(() =>
      HStack(
        ...$provide([[environmentValues.controlSize, 'lg']] as const, () => [
          Button('Play'),
          share(),
          ButtonGroup(Button('Info'), share()),
          m$size(ButtonGroup(Button('Save')), 'xl'),
        ]),
      ),
    );
    expect(host.querySelectorAll('.bl-h > .bl-button-lg')).toHaveLength(2);
    const [inherited, explicit] = host.querySelectorAll('.bl-button-group');
    expect(inherited!.classList.contains('bl-group-lg')).toBe(true);
    expect(explicit!.classList.contains('bl-group-xl')).toBe(true);
    expect(explicit!.classList.contains('bl-group-lg')).toBe(false);
    dispose();
  });

  it('is one capsule of glass holding its buttons, as a group', () => {
    const { host, dispose } = mounted(() =>
      ButtonGroup(Button(Text('Edit')), Button(Text('More'))),
    );
    const e = host.querySelector('.bl-button-group') as HTMLElement;
    expect(e.getAttribute('role')).toBe('group');
    expect(e.classList.contains('bl-glass')).toBe(true);
    expect(e.querySelectorAll(':scope > .bl-button')).toHaveLength(2);
    dispose();
  });

  it('stacks, loses its hairlines and separates its segments by its own modifiers', () => {
    const { host, dispose } = mounted(() =>
      m$separated(
        m$dividers(m$size(m$axis(ButtonGroup(Button(Text('a'))), 'vertical'), 'lg'), false),
      ),
    );
    const e = host.querySelector('.bl-button-group') as HTMLElement;
    expect(e.classList.contains('bl-group-vertical')).toBe(true);
    expect(e.classList.contains('bl-group-flush')).toBe(true);
    expect(e.classList.contains('bl-group-separated')).toBe(true);
    expect(e.classList.contains('bl-group-lg')).toBe(true);
    dispose();
  });
});

describe('ListItem', () => {
  it('draws the title and the supporting line, clamped to its lines', () => {
    const { host, dispose } = mounted(() =>
      m$supportingLines(m$supporting(ListItem('Nate'), '@nate'), 'adaptive'),
    );
    expect(host.querySelector('.bl-li-title')!.textContent).toBe('Nate');
    const sub = host.querySelector('.bl-li-supporting') as HTMLElement;
    expect(sub.textContent).toBe('@nate');
    expect(sub.style.getPropertyValue('--bl-li-lines')).toBe('3');
    dispose();
  });

  it('keeps a prefix and a trailing slot only when it has one, and the content in place of the text', () => {
    const bare = mounted(() => ListItem('x'));
    expect((bare.host.querySelector('.bl-li-prefix') as HTMLElement).hidden).toBe(true);
    expect((bare.host.querySelector('.bl-li-trailing') as HTMLElement).hidden).toBe(true);
    bare.dispose();
    const full = mounted(() =>
      m$content(m$trailing(m$prefix(ListItem('x'), Text('P')), Text('T')), Text('Own content')),
    );
    expect((full.host.querySelector('.bl-li-prefix') as HTMLElement).hidden).toBe(false);
    expect(full.host.querySelector('.bl-li-prefix')!.textContent).toBe('P');
    expect(full.host.querySelector('.bl-li-trailing')!.textContent).toBe('T');
    expect(full.host.querySelector('.bl-li-body')!.textContent).toBe('Own content');
    expect(full.host.querySelector('.bl-li-title')).toBeNull();
    full.dispose();
  });

  it('is a button when it has a press, named by its title, and takes none when disabled', () => {
    const press = jest.fn();
    const { host, dispose } = mounted(() => m$disabled(m$onPress(ListItem('Nate'), press), false));
    const e = host.querySelector('.bl-list-item') as HTMLElement;
    expect(e.getAttribute('role')).toBe('button');
    expect(e.getAttribute('aria-label')).toBe('Nate');
    e.click();
    expect(press).toHaveBeenCalledTimes(1);
    dispose();
    const off = mounted(() => m$disabled(m$onPress(ListItem('Nate'), press), true));
    (off.host.querySelector('.bl-list-item') as HTMLElement).click();
    expect(press).toHaveBeenCalledTimes(1);
    off.dispose();
  });

  describe('checkable', () => {
    const flush = () => new Promise<void>((done) => setTimeout(done, 0));
    const row = (host: HTMLElement) => host.querySelector('.bl-list-item') as HTMLElement;

    it('draws its checkbox in the leading box, and a press of the row toggles it when the row has no press of its own', async () => {
      const [picked, setPicked] = $signal(false);
      const { host, dispose } = mounted(() =>
        m$selectionLabel(m$checkable(ListItem('Ana'), [picked, setPicked] as const), 'Pick Ana'),
      );
      const e = row(host);
      const box = host.querySelector('.bl-li-prefix') as HTMLElement;
      expect(box.hidden).toBe(false);
      const mark = box.querySelector('.bl-li-check .bl-checkbox') as HTMLElement;
      expect(mark).not.toBeNull();
      // The row is the checkbox, named by its selection label; its box is drawn, never a second stop.
      expect(e.getAttribute('role')).toBe('checkbox');
      expect(e.getAttribute('aria-checked')).toBe('false');
      expect(e.getAttribute('aria-label')).toBe('Pick Ana');
      expect(e.tabIndex).toBe(0);
      expect(mark.getAttribute('aria-hidden')).toBe('true');
      expect(mark.tabIndex).toBe(-1);
      e.click();
      await flush();
      expect(picked()).toBe(true);
      expect(e.getAttribute('aria-checked')).toBe('true');
      expect(mark.getAttribute('aria-checked')).toBe('true');
      // A checked row takes the selected fill.
      expect(e.classList.contains('bl-li-checked')).toBe(true);
      // A press on the box is the box's alone: one toggle, not two.
      mark.click();
      await flush();
      expect(picked()).toBe(false);
      e.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      await flush();
      expect(picked()).toBe(true);
      dispose();
    });

    it("keeps the row's own press until the list is selecting, the box a control of its own", async () => {
      const [picked, setPicked] = $signal(false);
      const [selecting, setSelecting] = $signal(false);
      const open = jest.fn();
      const { host, dispose } = mounted(() =>
        m$selecting(
          m$onPress(
            m$prefix(m$checkable(ListItem('Ana'), [picked, setPicked] as const), Text('avatar')),
            open,
          ),
          selecting,
        ),
      );
      const e = row(host);
      const mark = host.querySelector('.bl-li-check .bl-checkbox') as HTMLElement;
      expect(e.getAttribute('role')).toBe('button');
      expect(e.getAttribute('aria-label')).toBe('Ana');
      expect(mark.getAttribute('aria-hidden')).toBeNull();
      expect(mark.getAttribute('aria-label')).toBe('Ana');
      // The prefix shows until the row is checked or the list selects (`nodes.css`); both are in the leading box.
      expect(host.querySelector('.bl-li-portrait')!.textContent).toBe('avatar');
      expect(e.classList.contains('bl-li-has-portrait')).toBe(true);
      expect(e.dataset.selecting).toBe('false');
      e.click();
      await flush();
      expect(open).toHaveBeenCalledTimes(1);
      expect(picked()).toBe(false);
      mark.click();
      await flush();
      expect(picked()).toBe(true);
      expect(open).toHaveBeenCalledTimes(1);
      setSelecting(true);
      await flush();
      expect(e.dataset.selecting).toBe('true');
      expect(e.getAttribute('role')).toBe('checkbox');
      e.click();
      await flush();
      expect(picked()).toBe(false);
      expect(open).toHaveBeenCalledTimes(1);
      dispose();
    });

    it('is named by its label when it has no selection label, and a row without it is as before', () => {
      const [picked, setPicked] = $signal(true);
      const named = mounted(() =>
        m$label(m$checkable(ListItem('Ana'), [picked, setPicked] as const), 'Ana Pérez'),
      );
      expect(row(named.host).getAttribute('aria-label')).toBe('Ana Pérez');
      expect(row(named.host).getAttribute('aria-checked')).toBe('true');
      named.dispose();
      const plain = mounted(() => ListItem('Ana'));
      expect(row(plain.host).getAttribute('role')).toBeNull();
      expect(plain.host.querySelector('.bl-li-check')).toBeNull();
      plain.dispose();
    });
  });

  it('updates the row density independently of the prefix and removes the previous class', async () => {
    const [density, setDensity] = $signal('spacious');
    const { host, dispose } = mounted(() => m$density(ListItem('x'), density));
    const row = host.querySelector('.bl-list-item')!;
    expect(row.classList.contains('bl-li-spacious')).toBe(true);
    setDensity('compact');
    await new Promise((done) => setTimeout(done, 0));
    expect(row.classList.contains('bl-li-spacious')).toBe(false);
    expect(row.classList.contains('bl-li-compact')).toBe(true);
    setDensity('comfortable');
    await new Promise((done) => setTimeout(done, 0));
    expect(row.classList.contains('bl-li-compact')).toBe(false);
    expect(row.classList.contains('bl-li-spacious')).toBe(false);
    dispose();
  });

  it('resolves space tokens as well as points in compact rows', () => {
    const { host, dispose } = mounted(() =>
      m$compactPadding(m$density(ListItem('x'), 'compact'), 'sm'),
    );
    const row = host.querySelector<HTMLElement>('.bl-list-item')!;
    expect(row.style.getPropertyValue('--bl-li-compact-pad')).toBe('8px');
    dispose();
  });

  it('is compact, active and tuned by its own modifiers', () => {
    const { host, dispose } = mounted(() =>
      m$compactPadding(m$active(m$density(ListItem('x'), 'compact')), 2),
    );
    const e = host.querySelector('.bl-list-item') as HTMLElement;
    expect(e.classList.contains('bl-li-compact')).toBe(true);
    expect(e.classList.contains('bl-li-active')).toBe(true);
    expect(e.getAttribute('aria-selected')).toBe('true');
    expect(e.style.getPropertyValue('--bl-li-compact-pad')).toBe('2px');
    dispose();
  });
});
