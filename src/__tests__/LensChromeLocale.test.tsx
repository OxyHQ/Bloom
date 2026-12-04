import { fireEvent, render } from '@testing-library/react-native';
import { GlassSearchFab } from '../lens/chrome/glass-search-fab';
import { IosTabBar } from '../lens/chrome/ios-tab-bar';
import { LocaleProvider } from '../locale/context';
import { loadBloomLocale } from '../locale/translations';

jest.mock('../lens/expo', () => ({
  requireNativeView: (name: string) => {
    const { createElement } = jest.requireActual('react');
    const { View } = jest.requireActual('react-native');
    return (props: object) => createElement(View, { ...props, testID: name });
  },
}));

it('passes translated chrome labels to the native views and respects a supplied placeholder', async () => {
  await loadBloomLocale('fr');
  const noop = () => {};
  const chrome = (placeholder?: string) => (
    <LocaleProvider locale="fr">
      <IosTabBar
        items={[]}
        selectedIndex={0}
        bottomInset={0}
        onSelect={noop}
        onCreate={noop}
        searchPlaceholder={placeholder}
      />
      <GlassSearchFab
        box={{ x: 0, y: 0, width: 390, height: 844 }}
        insetBottom={0}
        value=""
        onCreate={noop}
        onChangeText={noop}
        placeholder={placeholder}
      />
    </LocaleProvider>
  );
  const ui = render(chrome());
  const nodes = () => ui.getByTestId('GlassSurfaceNodes');
  expect(ui.getByTestId('GlassChrome').props.searchPlaceholder).toBe('Rechercher');
  expect(nodes().props.nodes).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: 'search', placeholder: 'Rechercher' })]),
  );
  fireEvent(nodes(), 'fieldFocus', { nativeEvent: { id: 'search', focused: true } });
  expect(nodes().props.nodes).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: 'cancel', text: 'Annuler' })]),
  );
  ui.rerender(chrome('Find a Gemie'));
  expect(ui.getByTestId('GlassChrome').props.searchPlaceholder).toBe('Find a Gemie');
  expect(nodes().props.nodes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: 'search', placeholder: 'Find a Gemie' }),
    ]),
  );
});
