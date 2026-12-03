import { fireEvent, render, screen } from '@testing-library/react-native';
import { MessageMediaHoldContext } from '../message-media/context';
import { HoldPressable } from '../message-media/parts';

jest.mock('../styles/platform', () => ({
  ...jest.requireActual('../styles/platform'),
  IS_WEB: true,
}));

it('consumes only the touch release which opened the message menu', () => {
  const hold = jest.fn();
  const end = jest.fn();
  render(
    <MessageMediaHoldContext.Provider value={hold}>
      <HoldPressable testID="media" onTouchEnd={end} />
    </MessageMediaHoldContext.Provider>,
  );
  const media = screen.getByTestId('media');
  const press = { nativeEvent: {} };
  const tap = { preventDefault: jest.fn() };
  const release = { preventDefault: jest.fn() };
  fireEvent(media, 'touchStart', press);
  fireEvent(media, 'longPress', press);
  fireEvent(media, 'touchEnd', release);
  fireEvent(media, 'touchStart', press);
  fireEvent(media, 'touchEnd', tap);
  expect(hold).toHaveBeenCalledTimes(1);
  expect(release.preventDefault).toHaveBeenCalledTimes(1);
  expect(tap.preventDefault).not.toHaveBeenCalled();
  expect(end).toHaveBeenCalledTimes(2);
});
