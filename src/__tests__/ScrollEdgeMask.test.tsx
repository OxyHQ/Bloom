import { View } from 'react-native';
import { ScrollEdgeMask } from '../layout/ScrollEdgeMask';
import { ScrollEdgeMask as NativeMask } from '../layout/ScrollEdgeMask.native';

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
  expect(start.props.maskElement.props.children[2].props.end).toBe(true);
  expect(end.props.maskElement.props.children[0]).toBeTruthy();
  expect(end.props.maskElement.props.children[2]).toBeNull();
});
