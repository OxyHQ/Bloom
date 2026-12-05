import { toElement } from '../render';
import { Text, VStack } from '../primitives';
import { hosts, mount, quietRenderer } from './support/mount';

quietRenderer();

/** `.aliaLight(corner, paused)`: drawn by the Kotlin and DOM backends; the React host draws the view as it is. */
describe('.aliaLight()', () => {
  it('is taken by every view and draws nothing of its own on the React host', () => {
    const lit = mount(toElement(VStack(Text('hola')).aliaLight()));
    const plain = mount(toElement(VStack(Text('hola'))));
    expect(JSON.stringify(lit.toJSON())).toBe(JSON.stringify(plain.toJSON()));
    expect(hosts(lit, 'bloom-haptics')).toHaveLength(0);
  });

  it('takes the outline as a corner token and the pause as a flag', () => {
    const modifiers = (
      VStack(Text('hola')).aliaLight('xl', true) as unknown as {
        modifiers: { kind: string; value: unknown }[];
      }
    ).modifiers;
    expect(modifiers.find((m) => m.kind === 'aliaLight')?.value).toEqual({
      corner: 'xl',
      paused: true,
    });
    const plain = (
      VStack(Text('hola')).aliaLight() as unknown as {
        modifiers: { kind: string; value: unknown }[];
      }
    ).modifiers;
    expect(plain.find((m) => m.kind === 'aliaLight')?.value).toEqual({
      corner: 'full',
      paused: false,
    });
  });
});
