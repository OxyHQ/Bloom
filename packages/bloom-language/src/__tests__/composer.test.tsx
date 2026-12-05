import { Composer, ComposerPill } from '../controls/composer-panel';
import { toElement } from '../render';
import { mount, only, quietRenderer } from './support/mount';

quietRenderer();

describe('Composer', () => {
  it.each(['chat', 'pill'] as const)(
    'binds the draft and submits it once in %s layout',
    (layout) => {
      const draft = 'First line\nSecond line';
      const setDraft = jest.fn();
      const onSubmit = jest.fn();
      const host = only(
        mount(
          toElement(
            Composer([draft, setDraft], { layout, maxLines: 3, onSubmit, autoGrow: true }).autoGrow(
              false,
            ),
          ),
        ),
        'Composer',
      );
      expect(host.props).toMatchObject({ value: draft, maxLines: 3, layout, autoGrow: false });
      host.props.onValueChange('Updated');
      expect(setDraft.mock.calls).toEqual([['Updated']]);
      host.props.onSubmit(draft);
      expect(onSubmit.mock.calls).toEqual([[draft]]);
    },
  );

  it('leaves the default layout to each kit entry and accepts an explicit growth option', () => {
    const binding = ['', jest.fn()] as const;
    const current = only(mount(toElement(Composer(binding, { autoGrow: true }))), 'Composer');
    const previous = only(mount(toElement(ComposerPill(binding))), 'ComposerPill');
    expect(current.props.layout).toBeUndefined();
    expect(current.props.autoGrow).toBe(true);
    expect(previous.props.layout).toBeUndefined();
  });
});
