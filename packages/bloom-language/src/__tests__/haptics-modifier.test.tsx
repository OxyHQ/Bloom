import { toElement } from '../render';
import { Text, VStack } from '../primitives';
import { hosts, mount, quietRenderer } from './support/mount';

quietRenderer();

/** `.haptics(enabled)`: an environment value, drawn as Bloom's haptics provider around the view. */
describe('.haptics()', () => {
  it('turns the haptics of what is inside off', () => {
    const renderer = mount(toElement(VStack(Text('hola')).haptics(false)));
    const providers = hosts(renderer, 'bloom-haptics');
    expect(providers).toHaveLength(1);
    expect(providers[0]?.props.enabled).toBe(false);
  });

  it('leaves the person in charge with true, and lets a view inside say otherwise', () => {
    const renderer = mount(
      toElement(VStack(VStack(Text('inside')).haptics(false)).haptics(true)),
    );
    expect(hosts(renderer, 'bloom-haptics').map((provider) => provider.props.enabled)).toEqual([
      true,
      false,
    ]);
  });

  it('draws no provider where nothing sets it', () => {
    expect(hosts(mount(toElement(VStack(Text('hola')))), 'bloom-haptics')).toHaveLength(0);
  });
});
