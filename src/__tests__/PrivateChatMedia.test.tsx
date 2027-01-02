import { fireEvent, render } from '@testing-library/react-native';
import { ComposerAttachmentStrip, ComposerBanner } from '../chat-composer';
import { BloomImage } from '../image';
import { localPreviewPolicy } from '../image/local-preview-policy';
import { ImageResolverProvider } from '../image-resolver/context';
import { ImageMessage } from '../message-media';
import { MessageMediaHoldContext } from '../message-media/context';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

function renderPreviews(source: string) {
  const resolve = jest.fn((id: string, _variant?: string) => `https://files.example.test/${id}`);
  const onHold = jest.fn();
  const onOpen = jest.fn();
  const api = render(
    <BloomThemeProvider mode="light">
      <ImageResolverProvider value={resolve}>
        <ComposerAttachmentStrip attachments={[{ id: 'picked', name: 'Photo', source }]} />
        <ComposerBanner kind="reply" title="Reply" thumbnail={source} />
        <MessageMediaHoldContext.Provider value={onHold}>
          <ImageMessage source={source} onPress={onOpen} testID="photo" />
          <ImageMessage source={{ uri: source }} />
        </MessageMediaHoldContext.Provider>
      </ImageResolverProvider>
    </BloomThemeProvider>,
  );
  const images = api.UNSAFE_getAllByType(BloomImage).map((node) => node.props);
  return { api, images, resolve, onHold, onOpen };
}

it.each(['file:///local/media.jpg', 'blob:https://app.example.test/picked'])(
  'keeps %s local from composer through reply and photo, retaining the bubble hold action',
  (uri) => {
    const { api, images, resolve, onHold, onOpen } = renderPreviews(uri);
    expect(resolve).not.toHaveBeenCalled();
    expect(images).toHaveLength(4);
    for (const image of images) {
      expect(image.source).toEqual({ uri });
      expect(image.cachePolicy).toBe('none');
    }
    fireEvent(api.getByTestId('photo-frame'), 'longPress');
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.press(api.getByTestId('photo-frame'));
    expect(onOpen).toHaveBeenCalledWith(0);
  },
);

it.each([
  'https://images.example.test/photo.jpg',
  '/images/photo.jpg',
  'data:image/png;base64,AA==',
])('loads %s as a direct URL with the usual cache policy', (uri) => {
  const { images, resolve } = renderPreviews(uri);
  expect(resolve).not.toHaveBeenCalled();
  expect(images).toHaveLength(4);
  for (const image of images) {
    expect(image.source).toEqual({ uri });
    expect(image.cachePolicy).toBeUndefined();
  }
});

it('resolves opaque IDs with the thumb variant in composer and the full rendition in messages', () => {
  const { images, resolve } = renderPreviews('opaque-id');
  expect(resolve.mock.calls).toEqual([
    ['opaque-id', 'thumb'],
    ['opaque-id', 'thumb'],
    ['opaque-id', undefined],
  ]);
  expect(images.map((image) => image.source.uri)).toEqual([
    'https://files.example.test/opaque-id',
    'https://files.example.test/opaque-id',
    'https://files.example.test/opaque-id',
    'opaque-id',
  ]);
});

it('disables caching for a candidate set containing a local file and leaves bundled assets alone', () => {
  const remote = { uri: 'https://files.example.test/remote' };
  expect(localPreviewPolicy([remote, { uri: 'file:///private/chat.jpg' }] as const)).toBe('none');
  expect(localPreviewPolicy([remote])).toBeUndefined();
  expect(localPreviewPolicy(42)).toBeUndefined();
  expect(localPreviewPolicy({})).toBeUndefined();
});
