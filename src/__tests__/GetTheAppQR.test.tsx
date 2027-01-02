import { render, renderHook } from '@testing-library/react-native';
import { GetTheAppQR, getTheAppRoom, useGetTheAppRoom } from '../get-the-app';

it('keeps the download corner out of native layouts at every width', () => {
  const tree = render(
    <GetTheAppQR
      link="https://example.org/app"
      label="Scan to download"
      title="Get the app"
      actions={[{ id: 'install', label: 'Install', onPress: jest.fn() }]}
    />,
  );
  expect(tree.toJSON()).toBeNull();
  const { result } = renderHook(() => [useGetTheAppRoom(), useGetTheAppRoom(true)]);
  expect(result.current).toEqual([0, 0]);
  for (const width of [0, 767, 768, 1024, 1440]) {
    expect(getTheAppRoom(width)).toBe(0);
    expect(getTheAppRoom(width, true)).toBe(0);
  }
});
