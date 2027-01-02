import { render } from '@testing-library/react-native';
import { View } from 'react-native';
import { Button } from '../button';
import { ChatInfoPanel } from '../chat-screen';
import { RiArrowLeftSLine } from '../icons/remix/RiArrowLeftSLine';
import { RiChat3Line } from '../icons/remix/RiChat3Line';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { findHost, hostNodes } from './support/rendered-style';
import { createYogaHostRenderer } from './support/yoga-host-tree';

// Keep the real native button, lens host and placement styles. Only the final
// drawing surface is unavailable to Yoga.
jest.mock('../floating/lens/native-lens', () => ({
  ...jest.requireActual('../floating/lens/native-lens'),
  getNativeLens: () => ({ LensBase: jest.requireMock('react-native').View }),
}));

let yoga: ReturnType<typeof createYogaHostRenderer>;
beforeAll(() => {
  yoga = createYogaHostRenderer();
}, 120_000);
afterAll(() => yoga?.dispose());

function panel(count: number, mode: 'light' | 'dark' = 'light') {
  const actions = ['Mensaje', 'Audio', 'Vídeo', 'Favorito'].slice(0, count).map((label) => ({
    key: label,
    label,
    icon: RiChat3Line,
    onPress: jest.fn(),
  }));
  const screen = render(
    <BloomThemeProvider mode={mode} fonts={false}>
      <View testID="root" style={{ width: 411, height: 820 }}>
        <ChatInfoPanel
          name="Contacto"
          testID="panel"
          variant="screen"
          actions={actions}
          onClose={() => {}}
          headerActions={
            <Button
              appearance="plain"
              icon={RiArrowLeftSLine}
              accessibilityLabel="Back"
              onPress={() => {}}
              testID="back"
            />
          }
        />
      </View>
    </BloomThemeProvider>,
  );
  return { tree: screen.toJSON(), actions };
}

it.each([
  [1, 411],
  [4, 411],
  [4, 260],
])('centres each native icon over its caption (%i controls, %i dp)', (count, width) => {
  const { tree, actions } = panel(count);
  const row = findHost(tree, 'panel-actions');
  if (!row) throw new Error('Missing action row');
  for (const { label } of actions) {
    const text = hostNodes(row).find(
      (node) => node.type === 'Text' && node.children?.includes(label),
    );
    if (!text) throw new Error(`Missing caption ${label}`);
    text.props.testID = label;
  }
  const host = { type: 'View', props: { style: { width } }, children: [row] };
  for (const rtl of [false, true]) {
    const boxes = yoga.layout(host, rtl, 60, true);
    for (const { label } of actions) {
      const action = boxes.get(`chat-info-action-${label}`);
      const caption = boxes.get(label);
      if (!action || !caption) throw new Error('Missing action geometry');
      expect(action.width).toBe(52);
      expect(action.x + action.width / 2).toBeCloseTo(caption.x + caption.width / 2, 1);
    }
  }
});

it.each(['light', 'dark'] as const)(
  'uses the same neutral glass for plain Back and Close in %s',
  (mode) => {
    const { tree } = panel(1, mode);
    const config = (id: string) =>
      hostNodes(tree).find((node) => node.props.config && findHost(node, id))?.props.config;
    const close = config('panel-close');
    expect(close).toMatchObject({ tintOpacity: mode === 'dark' ? 0.12 : 0.72 });
    expect(config('back')).toEqual(close);
  },
);

it('keeps the specified opacity of an explicitly tinted lens', () => {
  const fill = 'rgba(31, 75, 163, 0.34)';
  const screen = render(
    <BloomThemeProvider mode="light" fonts={false}>
      <Button
        material="lens"
        fill={fill}
        icon={RiArrowLeftSLine}
        accessibilityLabel="Custom"
        testID="custom"
      />
    </BloomThemeProvider>,
  );
  const lens = hostNodes(screen.toJSON()).find(
    (node) => node.props.config && findHost(node, 'custom'),
  );
  expect(lens?.props.config).toMatchObject({ tintColor: fill, tintOpacity: 0.34 });
});
