import { View } from 'react-native';
import { ScrollEdgeMask } from '../layout/ScrollEdgeMask';
import { ScrollEdgeMask as NativeMask } from '../layout/ScrollEdgeMask.native';

jest.mock('react-native', () => ({
  ...jest.requireActual('../../__mocks__/react-native'),
  UIManager: { hasViewManagerConfig: jest.fn((name: string) => name === 'RNCMaskedView') },
}));
jest.mock('@react-native-masked-view/masked-view', () => ({ default: 'NativeMask' }));

it('changes only the alpha on the web edges that overflow', () => {
  const getStyle = (start: boolean, end: boolean) => ScrollEdgeMask({ start, end }).props.style[1];
  expect(getStyle(false, false)).toBeUndefined();
  expect(getStyle(false, true)).toEqual({
    maskImage: 'linear-gradient(to right, black, black calc(100% - 24px), transparent)',
    WebkitMaskImage: 'linear-gradient(to right, black, black calc(100% - 24px), transparent)',
  });
  expect(getStyle(true, true).maskImage).toContain('transparent, black 24px');
  expect(getStyle(true, false).maskImage).not.toContain('calc(');
});

it('keeps the native host mounted as translucent edges appear and disappear', () => {
  const children = <View testID="categories" />;
  const start = NativeMask({ children, end: true });
  const end = NativeMask({ children, start: true });
  const closed = NativeMask({ children });
  expect(start.type).toBe('NativeMask');
  expect(start.type).toBe(end.type);
  expect(end.type).toBe(closed.type);
  expect(start.props.children).toBe(children);
  expect(start.props.maskElement.props.children[0]).toBeNull();
  expect(start.props.maskElement.props.children[2].props).toEqual({ end: true, width: 24 });
  expect(end.props.maskElement.props.children[0]).toBeTruthy();
  expect(end.props.maskElement.props.children[2]).toBeNull();
});

it('sizes the native and web alpha ramps for narrow captions without passing width to the host', () => {
  const props = { start: true, end: true, edgeWidth: 8 };
  const native = NativeMask(props);
  expect(native.props.maskElement.props.children[0].props.width).toBe(8);
  expect(native.props.maskElement.props.children[2].props.width).toBe(8);
  expect(native.props.edgeWidth).toBeUndefined();
  const web = ScrollEdgeMask(props);
  expect(web.props.style[1].maskImage).toContain(
    'transparent, black 8px, black calc(100% - 8px), transparent',
  );
  expect(web.props.edgeWidth).toBeUndefined();
});

it('keeps content usable if the JS package resolves but the installed app has no native mask', () => {
  jest.isolateModules(() => {
    const { UIManager } = require('react-native');
    UIManager.hasViewManagerConfig.mockReturnValue(false);
    const { ScrollEdgeMask: Unlinked } = require('../layout/ScrollEdgeMask.native');
    const child = <View testID="caption" />;
    const host = Unlinked({ children: child, start: true, end: true, edgeWidth: 8 });
    expect(UIManager.hasViewManagerConfig).toHaveBeenCalledWith('RNCMaskedView');
    expect(host.type).not.toBe('NativeMask');
    expect(host.props.children).toBe(child);
  });
});
