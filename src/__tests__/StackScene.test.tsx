import { Text } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import { stackSceneLayout } from '../panel-routing/expo-router';
import { resolvedStyle } from './support/rendered-style';
import { Screen, useScreen, useScreenEntered } from '../screen';

let mockFocused = true;
type StackState = { index: number; routes: { key: string }[] };
let mockStackState: StackState;
jest.mock('expo-router/react-navigation', () => ({
  useNavigationState: (selector: (state: StackState) => unknown) => selector(mockStackState),
}));
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));

it("paints the panel's fill and hides every scene but the top one from screen readers", () => {
  const ui = () => (
    <BloomThemeProvider fonts={false}>
      <SurfaceLevelProvider level={1} fill="#123456">
        {stackSceneLayout({ children: <Text>Post</Text> })}
      </SurfaceLevelProvider>
    </BloomThemeProvider>
  );
  const tree = render(ui());
  // The scene is the nearest host above the text that paints a fill.
  const scene = () => {
    let node = tree.getByText('Post', { includeHiddenElements: true }).parent;
    while (node && !resolvedStyle(node.props.style).backgroundColor) node = node.parent;
    return node!;
  };
  expect(resolvedStyle(scene().props.style).backgroundColor).toBe('#123456');
  expect(scene().props.accessibilityElementsHidden).toBe(false);
  mockFocused = false;
  tree.rerender(ui());
  expect(scene().props.accessibilityElementsHidden).toBe(true);
  expect(scene().props.importantForAccessibility).toBe('no-hide-descendants');
});

it('stays its own native parent whether it is covered or not', () => {
  // A painted view that is not a stacking context has its children mounted into
  // the view above it; the covered scene's accessibility props make it one. If
  // the scene could be flattened, covering it would move the whole screen into
  // it natively (a detach and an attach of every view), and uncovering it back.
  const ui = () => (
    <BloomThemeProvider fonts={false}>
      <SurfaceLevelProvider level={1} fill="#123456">
        {stackSceneLayout({ children: <Text>Post</Text> })}
      </SurfaceLevelProvider>
    </BloomThemeProvider>
  );
  mockFocused = true;
  const tree = render(ui());
  const scene = () => {
    let node = tree.getByText('Post', { includeHiddenElements: true }).parent;
    while (node && !resolvedStyle(node.props.style).backgroundColor) node = node.parent;
    return node!;
  };
  expect(scene().props.collapsable).toBe(false);
  mockFocused = false;
  tree.rerender(ui());
  expect(scene().props.collapsable).toBe(false);
});

it('makes the screens of a covered scene inactive', () => {
  let active: boolean | undefined;
  function Probe() {
    active = useScreen().active;
    return null;
  }
  const ui = () => (
    <BloomThemeProvider fonts={false}>
      {stackSceneLayout({
        children: (
          <Screen scroll="none">
            <Probe />
          </Screen>
        ),
      })}
    </BloomThemeProvider>
  );
  mockFocused = true;
  const tree = render(ui());
  expect(active).toBe(true);
  mockFocused = false;
  tree.rerender(ui());
  expect(active).toBe(false);
});

describe('a pushed scene', () => {
  function stack(routes: string[]): StackState {
    return { index: routes.length - 1, routes: routes.map((key) => ({ key })) };
  }
  function sceneNavigation(routes: string[]) {
    mockStackState = stack(routes);
    const listeners = new Set<(event: { data?: { closing?: boolean } }) => void>();
    return {
      navigation: {
        getState: jest.fn(() => stack(routes)),
        addListener: (
          _type: 'transitionEnd',
          listener: (event: { data?: { closing?: boolean } }) => void,
        ) => {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
      listeners,
      emit: (closing: boolean) => {
        for (const listener of listeners) listener({ data: { closing } });
      },
    };
  }
  let entered: boolean | undefined;
  const rendered: boolean[] = [];
  function Probe() {
    entered = useScreenEntered();
    rendered.push(entered);
    return null;
  }
  const ui = (navigation: ReturnType<typeof sceneNavigation>['navigation'], key: string) => (
    <BloomThemeProvider fonts={false}>
      {stackSceneLayout({ children: <Probe />, navigation, route: { key } })}
    </BloomThemeProvider>
  );

  beforeEach(() => {
    rendered.length = 0;
    mockFocused = true;
  });

  it('opens a deep link with no history on the first render with no imperative state read', () => {
    const { navigation, listeners } = sceneNavigation(['tabs', 'post']);
    // The stack in the current render replaced its old, committed history.
    mockStackState = stack(['post']);
    render(ui(navigation, 'post'));
    expect(rendered[0]).toBe(true);
    expect(navigation.getState).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it('waits on a deep link with a route underneath and removes its listener on unmount', () => {
    const { navigation, listeners } = sceneNavigation(['post']);
    mockStackState = stack(['tabs', 'post']);
    const tree = render(ui(navigation, 'post'));
    expect(rendered[0]).toBe(false);
    expect(navigation.getState).not.toHaveBeenCalled();
    expect(listeners.size).toBe(1);
    tree.unmount();
    expect(listeners.size).toBe(0);
  });

  it('does not restart its entry when covered or returned to', () => {
    const { navigation, listeners, emit } = sceneNavigation(['tabs', 'post']);
    const tree = render(ui(navigation, 'post'));
    act(() => emit(false));
    mockStackState = stack(['tabs', 'post', 'photo']);
    tree.rerender(ui(navigation, 'post'));
    mockStackState = stack(['tabs', 'post']);
    tree.rerender(ui(navigation, 'post'));
    expect(entered).toBe(true);
    expect(listeners.size).toBe(0);
  });

  it('has entered once its push transition ends, not before', () => {
    const { navigation, emit } = sceneNavigation(['tabs', 'post']);
    render(ui(navigation, 'post'));
    expect(entered).toBe(false);
    act(() => emit(true));
    expect(entered).toBe(false);
    act(() => emit(false));
    expect(entered).toBe(true);
  });

  it('waits for a preloaded route to enter the stack', () => {
    const { navigation, emit } = sceneNavigation(['tabs']);
    render(ui(navigation, 'post'));
    expect(entered).toBe(false);
    mockStackState = stack(['tabs', 'post']);
    act(() => emit(false));
    expect(entered).toBe(true);
  });

  it('is there from the start when no push brought it in', () => {
    render(ui(sceneNavigation(['tabs']).navigation, 'tabs'));
    expect(entered).toBe(true);
    render(ui(sceneNavigation(['tabs', 'post']).navigation, 'tabs'));
    expect(entered).toBe(true);
  });

  it('is there from the start outside a stack', () => {
    render(<Probe />);
    expect(entered).toBe(true);
  });
});
