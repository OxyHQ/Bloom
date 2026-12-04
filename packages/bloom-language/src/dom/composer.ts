import { el, insert } from './core';
import type { BloomElement } from './nodes';
import { PortableComposer, type PortableComposerProps } from './portable-composer.generated';
import { $signal, $v, type Value } from './reactive';

type Options = Partial<Omit<PortableComposerProps, 'draft' | 'sendLabel' | 'stopLabel'>>;

/** Bind a public Composer to the standalone view. Only the option that changes invalidates its
 * consumers. The editable textarea keeps its native selection when text and options are updated. */
export function Composer(
  draft: PortableComposerProps['draft'],
  options?: Value<Options>,
): BloomElement {
  const root: BloomElement = el('div', 'bl-composer');
  type Overrides = { [K in keyof Options]: Value<Options[K]> };
  const [overrides, setOverrides] = $signal<Overrides>({});
  function read<K extends keyof Options>(key: K): Options[K] {
    const fromModifier = overrides()[key] as Value<Options[K]> | undefined;
    return fromModifier === undefined ? $v(options)?.[key] : $v<Options[K]>(fromModifier);
  }
  const override = <K extends keyof Options>(key: K, value: Value<Options[K]>) => {
    setOverrides({ ...overrides(), [key]: value });
  };
  root.$own = {
    layout: (v: Value<string>) => override('layout', v),
    maxLines: (v: Value<number>) => override('maxLines', v),
    autoGrow: (v: Value<boolean>) => override('autoGrow', v),
    disabled: (v: Value<boolean> = true) => override('disabled', v),
    placeholder: (v: Value<string>) => override('placeholder', v),
    onSubmit: (send: (text: string) => void) => override('onSubmit', send),
  };
  insert(
    root,
    PortableComposer({
      draft,
      get layout() {
        return read('layout') ?? 'chat';
      },
      get maxLines() {
        return read('maxLines') ?? 8;
      },
      get autoGrow() {
        return read('autoGrow') ?? true;
      },
      get placeholder() {
        return read('placeholder') ?? 'Message';
      },
      sendLabel: 'Send message',
      stopLabel: 'Stop generating',
      get disabled() {
        return read('disabled') ?? false;
      },
      get busy() {
        return read('busy') ?? false;
      },
      get onSubmit() {
        return read('onSubmit');
      },
      get onStop() {
        return read('onStop');
      },
    }),
  );
  return root;
}
