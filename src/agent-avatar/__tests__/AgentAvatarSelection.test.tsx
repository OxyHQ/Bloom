import { act, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { Path } from 'react-native-svg';
import { RiCheckLine } from '../../icons/remix/RiCheckLine';
import { Border, Fill } from '../../shapes';
import { BloomThemeProvider } from '../../theme/BloomThemeProvider';
import { AgentAvatarSelection } from '../AgentAvatarSelection';
import type { AvatarCharacter } from '../character';
import { defaultVectorAssetLoader } from '../default-catalog';
import { loadVectorPortrait } from '../vector-portrait';
import type { VectorAssetLoader } from '../vector-types';

it.each<{ variant: string; character: AvatarCharacter; size: number }>([
  { variant: 'Clippo preset', character: { preset: 'clippo' }, size: 36 },
  { variant: 'shape override', character: { preset: 'blue_beret', shape: 'clippo' }, size: 48 },
  {
    variant: 'custom recipe',
    character: { shape: 'clippo', eyes: 'oval', accessory: 'none', eyewear: 'none', color: 'cyan' },
    size: 36,
  },
])('draws the circle without loading a portrait for the $variant', ({ character, size }) => {
  const catalog = {
    template: jest.fn(),
    shape: jest.fn(),
    eyes: jest.fn(),
    eyewear: jest.fn(),
    accessory: jest.fn(),
  } satisfies VectorAssetLoader;
  const selection = (checked: boolean) => (
    <BloomThemeProvider>
      <AgentAvatarSelection character={character} size={size} checked={checked} catalog={catalog} />
    </BloomThemeProvider>
  );
  const tree = render(selection(false));
  expect(tree.UNSAFE_getByType(Fill).props).toMatchObject({ shape: 'circle', size });
  expect(tree.UNSAFE_queryAllByType(Border)).toHaveLength(0);
  expect(tree.UNSAFE_queryAllByType(RiCheckLine)).toHaveLength(0);

  tree.rerender(selection(true));
  expect(tree.UNSAFE_getByType(Fill).props).toMatchObject({ shape: 'circle', size });
  expect(tree.UNSAFE_queryAllByType(Border)).toHaveLength(0);
  expect(tree.UNSAFE_getByType(RiCheckLine)).toBeDefined();
  for (const load of Object.values(catalog)) expect(load).not.toHaveBeenCalled();
});

it.each<[string, AvatarCharacter]>([
  ['a Clippo preset with a different body', { preset: 'clippo', shape: 'heart' }],
  ['another body with Clippo eyes', { preset: 'lime_frog', eyes: 'clippo' }],
])('uses a solid silhouette for %s', async (_variant, character) => {
  const selection = (checked: boolean) => (
    <BloomThemeProvider>
      <AgentAvatarSelection character={character} size={36} checked={checked} testID="silhouette" />
    </BloomThemeProvider>
  );
  const tree = render(selection(false));
  await act(async () => {
    await loadVectorPortrait(character, defaultVectorAssetLoader);
  });
  const silhouette = tree
    .UNSAFE_queryAllByType(Path)
    .find((path) => path.props.fillRule === 'nonzero');
  expect(silhouette?.props.d).toMatch(/^M/);
  expect(silhouette?.props.fillOpacity ?? 1).toBe(1);
  expect(silhouette?.props.stroke).toBeUndefined();
  const frame = tree.getByTestId('silhouette', { includeHiddenElements: true });
  expect(StyleSheet.flatten(frame.props.style)?.opacity ?? 1).toBe(1);
  expect(tree.UNSAFE_queryAllByType(Fill)).toHaveLength(0);
  expect(tree.UNSAFE_queryAllByType(RiCheckLine)).toHaveLength(0);

  tree.rerender(selection(true));
  expect(tree.UNSAFE_getByType(RiCheckLine)).toBeDefined();
});
