import { act, render } from '@testing-library/react-native';
import { AppState, type AppStateStatus, View } from 'react-native';
import { Button } from '../button';
import {
  AttachmentMenu,
  type AttachmentCameraPhoto,
  type AttachmentCameraPreviewProps,
} from '../chat-composer';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

const labels = {
  back: 'Attachments',
  shutter: 'Take photo',
  options: 'Camera options',
  frontCamera: 'Front',
  backCamera: 'Rear',
  opening: 'Opening',
  denied: 'Allow access',
  unavailable: 'Unavailable',
  failed: 'Try again',
};
const items = ['Camera', 'Photos', 'Files'].map((label) => ({
  id: label.toLowerCase(),
  label,
  icon: RiAddLine,
}));

function Preview({ facing }: AttachmentCameraPreviewProps) {
  return <View testID={facing} />;
}

async function open() {
  const capture = jest.fn();
  const select = jest.fn();
  const ui = render(
    <BloomThemeProvider mode="dark" colorPreset="teal">
      <AttachmentMenu
        defaultOpen
        camera={{ Preview, labels, onCapture: capture }}
        items={items}
        onSelect={select}
      >
        <Button iconOnly icon={RiAddLine} accessibilityLabel="Attach" />
      </AttachmentMenu>
    </BloomThemeProvider>,
  );
  await act(async () => {});
  const button = (label: string) => {
    const found = ui.UNSAFE_getAllByType(Button).find((b) => b.props.accessibilityLabel === label);
    if (!found) throw Error(`Missing control ${label}`);
    return found.props;
  };
  const press = (label: string) =>
    act(async () => {
      button(label).onPress();
    });
  const camera = () => ui.UNSAFE_getByType(Preview).props as AttachmentCameraPreviewProps;
  return { ui, capture, select, button, press, camera };
}

function pending() {
  let resolve!: (photo: AttachmentCameraPhoto) => void;
  const waiting = new Promise<AttachmentCameraPhoto>((done) => {
    resolve = done;
  });
  const take = jest.fn(() => waiting);
  const photo = { uri: 'blob:test', release: jest.fn() };
  return { take, photo, finish: () => resolve(photo) };
}

afterEach(() => {
  jest.restoreAllMocks();
  AppState.currentState = 'active';
  AppState.isAvailable = true;
});

it('waits for Camera, guards duplicate presses and hands a single still to the draft', async () => {
  const { ui, press, button, camera, capture, select } = await open();
  const frame = pending();
  expect(ui.queryByTestId('back')).toBeNull();
  await press('Camera');
  expect(select).not.toHaveBeenCalled();
  expect(button(labels.shutter).disabled).toBe(true);
  const { onReady } = camera();
  act(() => onReady(frame.take));
  expect(frame.take).not.toHaveBeenCalled();
  const shoot = button(labels.shutter).onPress;
  act(() => {
    shoot();
    onReady(frame.take);
    shoot();
  });
  expect(frame.take).toHaveBeenCalledTimes(1);
  expect(button(labels.shutter).loading).toBe(true);
  await act(async () => frame.finish());
  expect(capture).toHaveBeenCalledTimes(1);
  expect(capture).toHaveBeenCalledWith(frame.photo);
  expect(frame.photo.release).not.toHaveBeenCalled();
  expect(ui.queryByTestId('back')).toBeNull();
  expect(ui.queryByText('Camera')).toBeNull();
});

it('uses the new lens only, handles capture failure, and retries only on a press', async () => {
  const { ui, press, button, camera, capture } = await open();
  await press('Camera');
  const old = camera();
  expect(button(labels.options).disabled).toBe(true);
  const frame = pending();
  act(() => old.onReady(frame.take));
  await press(labels.options);
  await press(labels.frontCamera);
  expect(camera().facing).toBe('front');
  // The chooser returns keyboard focus to More during a switch, before
  // the incoming lens is ready to take a photo.
  expect(button(labels.options).disabled).toBe(false);
  expect(button(labels.shutter).disabled).toBe(true);
  act(() => camera().onReady(frame.take));
  await press(labels.options);
  await press(labels.backCamera);
  act(() => {
    old.onReady(frame.take);
    old.onUnavailable('unavailable');
  });
  expect(camera().facing).toBe('back');
  expect(button(labels.shutter).disabled).toBe(true);
  const take = jest.fn().mockRejectedValueOnce(Error('lens')).mockResolvedValueOnce(frame.photo);
  act(() => camera().onReady(take));
  await press(labels.shutter);
  expect(ui.getByText(labels.failed)).toBeTruthy();
  expect(capture).not.toHaveBeenCalled();
  await press(labels.shutter);
  expect(capture).toHaveBeenCalledWith(frame.photo);
  expect(frame.take).not.toHaveBeenCalled();
});

it.each(['denied', 'unavailable'] as const)('returns to other sources on %s', async (reason) => {
  const { ui, press, button, camera, capture, select } = await open();
  await press('Camera');
  act(() => camera().onUnavailable(reason));
  expect(ui.getByText(labels[reason])).toBeTruthy();
  expect(button(labels.shutter).disabled).toBe(true);
  expect(ui.queryByTestId('back')).toBeNull();
  await press(labels.back);
  await press('Photos');
  expect(select).toHaveBeenCalledWith('photos', items[1]);
  expect(capture).not.toHaveBeenCalled();
});

it.each(['back', 'background', 'unmount'])(
  'releases a still that arrives after %s',
  async (reason) => {
    const listeners = new Set<(state: AppStateStatus) => void>();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_, fn) => {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    });
    const { ui, press, camera, capture } = await open();
    const frame = pending();
    await press('Camera');
    act(() => camera().onReady(frame.take));
    await press(labels.shutter);
    if (reason === 'unmount') ui.unmount();
    else if (reason === 'back') await press(labels.back);
    else
      await act(async () => {
        for (const notify of [...listeners]) notify('background');
      });
    await act(async () => frame.finish());
    expect(frame.photo.release).toHaveBeenCalledTimes(1);
    expect(capture).not.toHaveBeenCalled();
  },
);
