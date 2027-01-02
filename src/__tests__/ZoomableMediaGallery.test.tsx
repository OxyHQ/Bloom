/**
 * `ZoomableMediaGallery` is mounted ONCE near the app root and driven through
 * an imperative handle, which is the part a jest run can hold: it must render
 * nothing at all until `open()` is called, and `open()` must place its content
 * in the portal rather than in the tree position where the gallery was written.
 *
 * A gallery that rendered even an empty overlay while closed would sit over the
 * whole app collecting presses — invisible, and total.
 *
 * The gestures (pinch, pan-to-dismiss, the shared-element transition from the
 * measured thumb rect) are not testable here and belong to a device build.
 */
import type React from 'react';
import { createRef } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { PortalProvider, PortalOutlet } from '../portal';
import { ZoomableMediaGallery } from '../zoomable-media-gallery';
import type { ZoomableMediaGalleryHandle, GalleryImage } from '../zoomable-media-gallery';
import { Backdrop } from '../overlay';
import { ScrollView, Dimensions, Platform, Pressable, Share, Text, View } from 'react-native';
import { useTheme } from '../theme/use-theme';
import type { Theme } from '../theme/types';
import type { GalleryVideo, ZoomableMediaGalleryProps } from '../zoomable-media-gallery';
import { hostNodes, resolvedStyle } from './support/rendered-style';
import * as motion from '../hooks/use-prefers-reduced-motion';
import { holdAnimations } from './support/held-animations';
import { GestureDetector } from 'react-native-gesture-handler';
import type { SharedValue } from 'react-native-reanimated';
import * as Reanimated from 'react-native-reanimated';
import type { MockGesture } from '../../__mocks__/react-native-gesture-handler';

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Share: { share: jest.fn(), sharedAction: 'sharedAction' },
  UIManager: {
    getViewManagerConfig: (name: string) => (name === 'BloomPredictiveOverlayBack' ? {} : null),
  },
  requireNativeComponent: (name: string) => name,
}));

const BackdropComponent = (
  Backdrop as unknown as { type: React.ComponentType<React.ComponentProps<typeof Backdrop>> }
).type;

const IMAGES: GalleryImage[] = [
  { uri: 'https://cloud.oxy.so/a.jpg', alt: 'First' },
  { uri: 'https://cloud.oxy.so/b.jpg', alt: 'Second' },
];

function renderGallery(props: ZoomableMediaGalleryProps = {}, mode: 'light' | 'dark' = 'light') {
  let theme!: Theme;
  function Probe() {
    theme = useTheme();
    return null;
  }
  const ref = createRef<ZoomableMediaGalleryHandle>();
  const tree = (nextProps: ZoomableMediaGalleryProps) => (
    <BloomThemeProvider mode={mode} colorPreset="oxy">
      <Probe />
      <PortalProvider>
        <ZoomableMediaGallery ref={ref} {...nextProps} />
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>
  );
  const utils = render(tree(props));
  return {
    ...utils,
    ref,
    theme,
    updateProps: (nextProps: ZoomableMediaGalleryProps) => utils.rerender(tree(nextProps)),
  };
}

describe('gallery predictive Back', () => {
  const originalPlatform = Platform.OS;
  beforeEach(() => {
    Platform.OS = 'android';
    jest.useFakeTimers();
    jest.spyOn(motion, 'usePrefersReducedMotion').mockReturnValue(false);
  });
  afterEach(() => {
    Platform.OS = originalPlatform;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function gallery(props: ZoomableMediaGalleryProps) {
    const api = renderGallery(props);
    const pager = () => api.UNSAFE_getByType(ScrollView);
    const back = (phase: 'start' | 'progress' | 'cancel' | 'commit', progress = 0) => {
      const hosts = hostNodes(api.toJSON()).filter(
        (node) => node.type === 'BloomPredictiveOverlayBack',
      );
      expect(hosts).toHaveLength(1);
      expect(hosts[0]?.props.ownsBack).toBe(true);
      const dispatch = hosts[0]?.props.onBloomOverlayBack;
      if (typeof dispatch !== 'function') throw new Error('Missing predictive Back handler');
      act(() => dispatch({ phase, progress, edge: 'left' }));
      // The Jest Reanimated mapper reads the shared values only on a render.
      api.updateProps(props);
    };
    const frame = (scale: number, dim: number) => {
      const style = resolvedStyle(pager().parent?.props.style);
      expect(style.transform).toContainEqual({ scale: expect.closeTo(scale) });
      expect(api.UNSAFE_getByType(BackdropComponent).props.progress.value).toBeCloseTo(dim);
    };
    return { api, pager, back, frame };
  }

  it('returns to the same zoom and thumbnail after cancellation, then allows paging', () => {
    const hidden = { value: -1 } as SharedValue<number>;
    const onOpenChange = jest.fn();
    const measureThumb = jest.fn(async () => null);
    const { api, pager, back, frame } = gallery({
      hiddenThumbIndex: hidden,
      onOpenChange,
      measureThumb,
    });
    act(() => api.ref.current?.open(IMAGES, 0));
    const doubleTap = () => {
      const gesture = api.UNSAFE_getAllByType(GestureDetector)[1]?.props.gesture as
        | MockGesture
        | undefined;
      const tap = gesture?.__members[0]?.__members[0]?.__handlers.onEnd;
      if (!tap) throw new Error('Missing zoom gesture');
      act(() => tap({ x: 40, y: 45 } as never));
    };
    doubleTap();
    expect(pager().props.scrollEnabled).toBe(false);
    back('start');
    back('progress', 0.5);
    frame(0.9, 0.8);
    back('progress', 1);
    frame(0.8, 0.6);
    back('cancel');
    frame(1, 1);
    expect(hidden.value).toBe(0);
    expect(onOpenChange.mock.calls).toEqual([[true]]);
    expect(measureThumb).not.toHaveBeenCalled();
    expect(pager().props.scrollEnabled).toBe(false);
    doubleTap();
    expect(pager().props.scrollEnabled).toBe(true);
    fireEvent(pager(), 'momentumScrollEnd', {
      nativeEvent: { contentOffset: { x: Dimensions.get('window').width, y: 0 } },
    });
    expect(hidden.value).toBe(1);
    expect(api.getByText('Second')).toBeTruthy();
  });

  it('takes over an interrupted cancellation without jumping to full size', () => {
    const { api, back, frame } = gallery({});
    act(() => api.ref.current?.open(IMAGES, 0));
    back('start', 1);
    const spring = jest.spyOn(Reanimated, 'withSpring').mockReturnValueOnce(0.86);
    back('cancel');
    expect(spring).toHaveBeenCalledWith(1, expect.objectContaining({ overshootClamping: true }));
    frame(0.86, 0.72);
    back('start');
    frame(0.86, 0.72);
    back('progress', 0.5);
    frame(0.83, 0.66);
    back('cancel');
    frame(1, 1);
  });

  it('keeps one live video until the committed flight lands and reopens at full scale', async () => {
    const flights = holdAnimations();
    try {
      const player = { playing: true, play: jest.fn(), pause: jest.fn() };
      const video: GalleryVideo = { kind: 'video', id: 'video', player, aspectRatio: 1 };
      const onOpenChange = jest.fn();
      const measureThumb = jest.fn(async () => ({ x: 0, y: 0, width: 72, height: 72 }));
      const { api, pager, back, frame } = gallery({ onOpenChange, measureThumb });
      act(() => api.ref.current?.open([...IMAGES, video], 0));
      act(() => flights.land());
      const { width } = Dimensions.get('window');
      fireEvent(pager(), 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { x: 2 * width, y: 0 } },
      });
      const view = () => api.UNSAFE_getByProps({ player, nativeControls: false });
      const first = view();
      back('start', 0.6);
      frame(0.88, 0.76);
      expect(view()).toBe(first);
      expect(measureThumb).not.toHaveBeenCalled();
      back('commit');
      back('commit');
      expect(measureThumb.mock.calls).toEqual([[2]]);
      await act(async () => {});
      expect(view()).toBe(first);
      expect(player.pause).not.toHaveBeenCalled();
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      expect(flights.held()).toBeGreaterThan(0);
      act(() => flights.land());
      expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
      act(() => api.ref.current?.open(IMAGES, 0));
      act(() => flights.land());
      frame(1, 1);
    } finally {
      flights.restore();
    }
  });

  it('only fades the backdrop with reduced motion', () => {
    jest.mocked(motion.usePrefersReducedMotion).mockReturnValue(true);
    const { api, back, frame } = gallery({ appearance: 'adaptive' });
    act(() => api.ref.current?.open(IMAGES, 0));
    back('start', 0.5);
    frame(1, 0.8);
    back('cancel');
    frame(1, 1);
  });

  it('can commit before the first picture without letting late paint start another flight', () => {
    const hidden = { value: -1 } as SharedValue<number>;
    const onOpenChange = jest.fn();
    const { api, back } = gallery({ hiddenThumbIndex: hidden, onOpenChange });
    const open = () =>
      api.ref.current?.open([{ uri: 'full.jpg', previewUri: 'thumbnail.jpg', aspectRatio: 1 }], 0);
    act(open);
    const preview = () => {
      const paint = hostNodes(api.toJSON()).find(
        (node) =>
          node.type === 'ExpoImage' &&
          (node.props.source as { uri: string }).uri === 'thumbnail.jpg',
      )?.props.onDisplay;
      if (typeof paint !== 'function') throw new Error('Missing preview');
      return () => paint();
    };
    const latePaint = preview();
    back('commit');
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    act(open);
    act(latePaint);
    expect(hidden.value).toBe(-1);
    act(preview());
    expect(hidden.value).toBe(0);
  });
});

describe('ZoomableMediaGallery', () => {
  it('keeps private images out of the disk cache throughout an adaptive flight, strip and page change', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    const api = renderGallery({ appearance: 'adaptive', indicatorVariant: 'thumbnails' });
    const first: GalleryImage = {
      uri: 'file:///picked/photo.jpg',
      previewUri: 'file:///picked/thumb.jpg',
      cachePolicy: 'none',
      shareUrl: null,
    };
    const second: GalleryImage = {
      uri: 'blob:https://example.test/second',
      cachePolicy: 'none',
      shareUrl: null,
    };
    const images = () => hostNodes(api.toJSON()).filter((node) => node.type === 'ExpoImage');
    const expectPrivate = () => {
      const rendered = images();
      expect(rendered.length).toBeGreaterThan(0);
      for (const image of rendered) expect(image.props.cachePolicy).toBe('none');
      expect(api.queryByLabelText('Share media')).toBeNull();
    };
    try {
      act(() => api.ref.current?.open([first, second], 0, { x: 12, y: 20, width: 60, height: 48 }));
      expectPrivate();
      const preview = images().find(
        (node) => (node.props.source as { uri: string }).uri === first.previewUri,
      );
      const onDisplay = preview?.props.onDisplay;
      if (typeof onDisplay !== 'function') throw new Error('Expected the opening preview');
      act(() => onDisplay());
      expectPrivate();
      act(() => flights.land());
      expectPrivate();
      expect(images()).toHaveLength(5);
      const pager = api.getByTestId('bloom-media-gallery-pager');
      fireEvent(pager, 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { x: Dimensions.get('window').width, y: 0 } },
      });
      expect(api.getByText('2 / 2')).toBeTruthy();
      expectPrivate();
      expect(images()).toHaveLength(4);
      fireEvent.press(api.getByLabelText('Close media viewer'));
      expectPrivate();
      act(() => flights.land());
      expect(images()).toHaveLength(0);
    } finally {
      api.unmount();
      flights.restore();
      jest.useRealTimers();
    }
  });

  it('omits sharing throughout an adaptive gallery without any share targets', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const api = renderGallery({ appearance: 'adaptive' });
      act(() =>
        api.ref.current?.open([{ uri: 'https://private.invalid/avatar', shareUrl: null }], 0),
      );
      expect(api.getByLabelText('Close media viewer')).toBeTruthy();
      expect(api.queryByLabelText('Share media')).toBeNull();
      expect(flights.held()).toBeGreaterThan(0);
      act(() => flights.land());
      expect(api.queryByLabelText('Share media')).toBeNull();
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  it('mounts the adaptive share action with the header and enables it on landing', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const api = renderGallery({ appearance: 'adaptive' });
      act(() => api.ref.current?.open(IMAGES, 0, { x: 6, y: 8, width: 40, height: 40 }));
      const action = api.getByLabelText('Share media');
      expect(action).toBeDisabled();
      expect(flights.held()).toBeGreaterThan(0);
      act(() => flights.land());
      expect(api.getByLabelText('Share media')).toBe(action);
      expect(action).toBeEnabled();
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  it('toggles the adaptive toolbar without closing and updates controls for the active photo', async () => {
    jest.useFakeTimers();
    const onOpenChange = jest.fn();
    const measureThumb = jest.fn(async () => ({ x: 60, y: 90, width: 44, height: 44 }));
    const api = renderGallery({ appearance: 'adaptive', onOpenChange, measureThumb });
    try {
      act(() => api.ref.current?.open([IMAGES[0]!, { ...IMAGES[1]!, shareUrl: null }], 0));
      act(() => jest.advanceTimersByTime(1000));
      expect(api.getByLabelText('Media viewer').props).toMatchObject({
        role: 'toolbar',
        collapsable: false,
      });
      expect(api.getByTestId('bloom-media-gallery-header-scrim')).toBeTruthy();
      expect(api.getByText('First')).toBeTruthy();
      expect(api.getByText('1 / 2')).toBeTruthy();
      fireEvent.press(api.getByLabelText('Hide controls'));
      expect(api.queryByLabelText('Close media viewer')).toBeNull();
      expect(api.queryByTestId('bloom-media-gallery-header-scrim')).toBeNull();
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      fireEvent.press(api.getByLabelText('Show controls'));
      const pager = api.getByTestId('bloom-media-gallery-pager');
      fireEvent(pager, 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { x: Dimensions.get('window').width, y: 0 } },
      });
      expect(api.getByText('Second')).toBeTruthy();
      expect(api.getByText('2 / 2')).toBeTruthy();
      expect(api.getByLabelText('Share media')).toBeDisabled();
      await act(async () => fireEvent.press(api.getByLabelText('Close media viewer')));
      act(() => jest.advanceTimersByTime(1000));
      expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
      expect(api.queryByLabelText('Media viewer')).toBeNull();
    } finally {
      api.unmount();
      jest.useRealTimers();
    }
  });

  it('keeps a single adaptive caption, localised actions and a fresh toolbar on reopen', () => {
    jest.useFakeTimers();
    const api = renderGallery({
      appearance: 'adaptive',
      labels: {
        viewer: 'Visor multimedia',
        close: 'Cerrar visor',
        showControls: 'Mostrar controles',
        hideControls: 'Ocultar controles',
      },
    });
    try {
      const open = () => {
        act(() => api.ref.current?.open([IMAGES[0]!], 0));
        act(() => jest.advanceTimersByTime(1000));
      };
      open();
      expect(api.getByLabelText('Visor multimedia')).toBeTruthy();
      expect(api.getByText('First')).toBeTruthy();
      expect(api.queryByText('1 / 1')).toBeNull();
      fireEvent.press(api.getByLabelText('Ocultar controles'));
      expect(api.getByLabelText('Mostrar controles')).toBeTruthy();
      act(() => api.ref.current?.close?.());
      act(() => jest.advanceTimersByTime(1000));
      open();
      expect(api.getByLabelText('Cerrar visor')).toBeTruthy();
      expect(api.getByLabelText('Ocultar controles')).toBeTruthy();
    } finally {
      api.unmount();
      jest.useRealTimers();
    }
  });

  it('shares the explicit canonical URL and keeps the legacy URI fallback', async () => {
    jest.useFakeTimers();
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    try {
      const api = renderGallery();
      act(() =>
        api.ref.current?.open(
          [
            {
              uri: 'https://private.invalid/image?token=synthetic',
              shareUrl: 'https://public.invalid/post',
            },
            { uri: 'https://public.invalid/legacy' },
          ],
          0,
        ),
      );
      act(() => jest.advanceTimersByTime(1000));
      await act(async () => fireEvent.press(api.getByLabelText('Share media')));
      expect(share).toHaveBeenLastCalledWith({ url: 'https://public.invalid/post' });
      const pager = api.UNSAFE_getAllByType(ScrollView).find((node) => node.props.pagingEnabled);
      if (!pager) throw new Error('Expected the gallery pager');
      fireEvent(pager, 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { x: Dimensions.get('window').width, y: 0 } },
      });
      await act(async () => fireEvent.press(api.getByLabelText('Share media')));
      expect(share).toHaveBeenLastCalledWith({ url: 'https://public.invalid/legacy' });
      expect(share).toHaveBeenCalledTimes(2);
    } finally {
      share.mockRestore();
      jest.useRealTimers();
    }
  });

  it.each([null, '', '   '])(
    'disables the share action for explicit non-shareable value %p',
    (shareUrl) => {
      jest.useFakeTimers();
      const share = jest.spyOn(Share, 'share');
      try {
        const api = renderGallery();
        act(() =>
          api.ref.current?.open([{ uri: 'https://private.invalid/?token=synthetic', shareUrl }], 0),
        );
        act(() => jest.advanceTimersByTime(1000));
        const button = api.getByLabelText('Share media');
        expect(button.props.accessibilityState).toMatchObject({ disabled: true });
        fireEvent.press(button);
        expect(share).not.toHaveBeenCalled();
      } finally {
        share.mockRestore();
        jest.useRealTimers();
      }
    },
  );

  it('preserves video sharing and never shares the poster as a fallback', async () => {
    jest.useFakeTimers();
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    const player = { playing: false, play: jest.fn(), pause: jest.fn() };
    try {
      const api = renderGallery();
      act(() =>
        api.ref.current?.open(
          [
            { kind: 'video', id: 'one', player, poster: 'https://private.invalid/poster' },
            { kind: 'video', id: 'two', player, shareUrl: 'https://public.invalid/video' },
          ],
          0,
        ),
      );
      act(() => jest.advanceTimersByTime(1000));
      expect(api.getByLabelText('Share media')).toBeDisabled();
      await act(async () => fireEvent.press(api.getByLabelText('Share media')));
      expect(share).not.toHaveBeenCalled();
      const pager = api.UNSAFE_getAllByType(ScrollView).find((node) => node.props.pagingEnabled);
      if (!pager) throw new Error('Expected the gallery pager');
      fireEvent(pager, 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { x: Dimensions.get('window').width, y: 0 } },
      });
      await act(async () => fireEvent.press(api.getByLabelText('Share media')));
      expect(share).toHaveBeenCalledWith({ url: 'https://public.invalid/video' });
    } finally {
      share.mockRestore();
      jest.useRealTimers();
    }
  });

  it('never shares an earlier page or opening through a delayed callback', async () => {
    jest.useFakeTimers();
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
    try {
      const api = renderGallery();
      act(() =>
        api.ref.current?.open(
          [
            {
              uri: 'https://private.invalid/?token=synthetic',
              shareUrl: 'https://public.invalid/first',
            },
            { uri: 'https://private.invalid/second?token=synthetic', shareUrl: null },
          ],
          0,
        ),
      );
      act(() => jest.advanceTimersByTime(1000));
      const button = api
        .UNSAFE_getAllByProps({ accessibilityLabel: 'Share media' })
        .find((node) => typeof node.props.onPress === 'function');
      if (!button) throw new Error('Expected the share action');
      const callback = button.props.onPress;
      const pager = api.UNSAFE_getAllByType(ScrollView).find((node) => node.props.pagingEnabled);
      if (!pager) throw new Error('Expected the gallery pager');
      fireEvent(pager, 'momentumScrollEnd', {
        nativeEvent: { contentOffset: { x: Dimensions.get('window').width, y: 0 } },
      });
      await act(async () => callback());
      expect(share).not.toHaveBeenCalled();
      fireEvent.press(api.UNSAFE_getByType(BackdropComponent));
      await act(async () => callback());
      act(() => jest.advanceTimersByTime(1000));
      act(() => api.ref.current?.open([{ uri: 'https://public.invalid/later' }], 0));
      act(() => jest.advanceTimersByTime(1000));
      await act(async () => callback());
      expect(share).not.toHaveBeenCalled();
    } finally {
      share.mockRestore();
      jest.useRealTimers();
    }
  });

  it('uses the Web Share API with the canonical URL', async () => {
    jest.useFakeTimers();
    const priorPlatform = Platform.OS;
    const descriptor = Object.getOwnPropertyDescriptor(globalThis.navigator, 'share');
    const frameDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame');
    const cancelDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'cancelAnimationFrame');
    const share = jest.fn().mockResolvedValue(undefined);
    Platform.OS = 'web';
    Object.defineProperty(globalThis.navigator, 'share', { configurable: true, value: share });
    Object.defineProperty(globalThis, 'requestAnimationFrame', {
      configurable: true,
      value: (callback: FrameRequestCallback) => setTimeout(() => callback(0), 16),
    });
    Object.defineProperty(globalThis, 'cancelAnimationFrame', {
      configurable: true,
      value: (handle: ReturnType<typeof setTimeout>) => clearTimeout(handle),
    });
    try {
      const api = renderGallery();
      act(() =>
        api.ref.current?.open(
          [
            {
              uri: 'https://private.invalid/?token=synthetic',
              shareUrl: 'https://public.invalid/post',
            },
          ],
          0,
        ),
      );
      act(() => jest.advanceTimersByTime(1000));
      await act(async () => fireEvent.press(api.getByLabelText('Share media')));
      expect(share).toHaveBeenCalledWith({ url: 'https://public.invalid/post' });
    } finally {
      if (descriptor) Object.defineProperty(globalThis.navigator, 'share', descriptor);
      else Reflect.deleteProperty(globalThis.navigator, 'share');
      if (frameDescriptor)
        Object.defineProperty(globalThis, 'requestAnimationFrame', frameDescriptor);
      else Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
      if (cancelDescriptor)
        Object.defineProperty(globalThis, 'cancelAnimationFrame', cancelDescriptor);
      else Reflect.deleteProperty(globalThis, 'cancelAnimationFrame');
      Platform.OS = priorPlatform;
      jest.useRealTimers();
    }
  });

  it('renders current consumer status only over the active video without duplicating its player', () => {
    jest.useFakeTimers();
    try {
      const player = { playing: false, play: jest.fn(), pause: jest.fn() };
      const video: GalleryVideo = { kind: 'video', id: 'clip', player, aspectRatio: 1.5 };
      const retry = jest.fn();
      const first = jest.fn(() => <Text>Loading clip</Text>);
      const onOpenChange = jest.fn();
      const api = renderGallery({ renderVideoOverlay: first, onOpenChange });
      expect(first).not.toHaveBeenCalled();
      act(() => api.ref.current?.open([IMAGES[0]!, video], 0));
      act(() => jest.advanceTimersByTime(1000));
      expect(first).not.toHaveBeenCalled();
      const pager = api.UNSAFE_getAllByType(ScrollView).find((node) => node.props.pagingEnabled)!;
      const offset = (x: number) => ({ nativeEvent: { contentOffset: { x, y: 0 } } });
      fireEvent(pager, 'momentumScrollEnd', offset(Dimensions.get('window').width));
      expect(first).toHaveBeenLastCalledWith(video);
      expect(api.getByText('Loading clip')).toBeTruthy();
      const current = jest.fn(() => (
        <View>
          <Text>Clip unavailable</Text>
          <Pressable accessibilityRole="button" onPress={retry}>
            <Text>Retry clip</Text>
          </Pressable>
        </View>
      ));
      api.updateProps({ renderVideoOverlay: current, onOpenChange });
      expect(api.queryByText('Loading clip')).toBeNull();
      fireEvent.press(api.getByText('Retry clip'));
      act(() => jest.advanceTimersByTime(1000));
      expect(retry).toHaveBeenCalledTimes(1);
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      const views = hostNodes(api.toJSON()).filter((node) => node.type === 'ExpoVideoView');
      expect(views).toHaveLength(1);
      expect(views[0]!.props.player).toBe(player);
      expect(player.play).not.toHaveBeenCalled();
      expect(player.pause).not.toHaveBeenCalled();
      current.mockClear();
      fireEvent(pager, 'momentumScrollEnd', offset(0));
      expect(api.queryByText('Clip unavailable')).toBeNull();
      expect(current).not.toHaveBeenCalled();
      api.unmount();
      expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps overlay actions outside the native dismiss gesture tree', () => {
    jest.useFakeTimers();
    try {
      const video: GalleryVideo = {
        kind: 'video',
        id: 'clip',
        player: { playing: false, play() {}, pause() {} },
        aspectRatio: 1,
      };
      const api = renderGallery({
        renderVideoOverlay: () => (
          <Pressable testID="video-action">
            <Text>Retry</Text>
          </Pressable>
        ),
      });
      act(() => api.ref.current?.open([video], 0));
      const action = api.getByTestId('video-action');
      for (let parent = action.parent; parent; parent = parent.parent) {
        expect(parent.type).not.toBe(GestureDetector);
      }
      api.updateProps({ renderVideoOverlay: () => null });
      expect(api.queryByTestId('video-action')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps ownership during a cancelled native drag and reports a completed drag dismissal', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const onOpenChange = jest.fn();
      const api = renderGallery({ onOpenChange });
      act(() => api.ref.current?.open(IMAGES, 0));
      act(() => flights.land());
      const gesture = api.UNSAFE_getAllByType(GestureDetector)[0]!.props.gesture as MockGesture;
      act(() => gesture.__handlers.onEnd?.({ translationX: 0, translationY: 1 } as never));
      act(() => flights.land());
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      act(() =>
        gesture.__handlers.onEnd?.({
          translationX: 0,
          translationY: Dimensions.get('window').height,
        } as never),
      );
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      act(() => flights.land());
      expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  it('reports accepted opening and completed closing once, including repeated presses', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const onOpenChange = jest.fn();
      const api = renderGallery({ onOpenChange });
      expect(onOpenChange).not.toHaveBeenCalled();
      act(() => api.ref.current?.open([], 0));
      expect(onOpenChange).not.toHaveBeenCalled();
      act(() => {
        api.ref.current?.open(IMAGES, 0);
        api.ref.current?.open(IMAGES, 1);
      });
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      expect(api.getByText('First')).toBeTruthy();
      act(() => flights.land());
      const dismiss = api.UNSAFE_getByType(BackdropComponent).props.onPress;
      act(() => {
        dismiss();
        dismiss();
      });
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      act(() => flights.land());
      expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
      expect(hostNodes(api.toJSON()).filter((node) => node.type === 'ExpoImage')).toHaveLength(0);
      api.unmount();
      expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  it('closes from outside as a backdrop press does, and only while open', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const onOpenChange = jest.fn();
      const api = renderGallery({ onOpenChange });
      act(() => api.ref.current?.close?.());
      expect(onOpenChange).not.toHaveBeenCalled();
      act(() => api.ref.current?.open(IMAGES, 0));
      act(() => flights.land());
      act(() => {
        api.ref.current?.close?.();
        api.ref.current?.close?.();
      });
      expect(onOpenChange.mock.calls).toEqual([[true]]);
      act(() => flights.land());
      expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
      expect(hostNodes(api.toJSON()).filter((node) => node.type === 'ExpoImage')).toHaveLength(0);
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  it('uses the current callback when a deferred close completes, then permits reopening', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const first = jest.fn();
      const current = jest.fn();
      const api = renderGallery({ onOpenChange: first });
      act(() => api.ref.current?.open(IMAGES, 0));
      act(() => flights.land());
      fireEvent.press(api.UNSAFE_getByType(BackdropComponent));
      api.updateProps({ onOpenChange: current });
      expect(current).not.toHaveBeenCalled();
      act(() => flights.land());
      expect(first.mock.calls).toEqual([[true]]);
      expect(current.mock.calls).toEqual([[false]]);
      act(() => api.ref.current?.open(IMAGES, 1));
      expect(current.mock.calls).toEqual([[false], [true]]);
      api.unmount();
      expect(current.mock.calls).toEqual([[false], [true], [false]]);
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  it.each(['opening', 'closing'] as const)(
    'reports false when unmounted while %s without a delayed duplicate',
    (phase) => {
      jest.useFakeTimers();
      const flights = holdAnimations();
      try {
        const first = jest.fn();
        const current = jest.fn();
        const api = renderGallery({ onOpenChange: first });
        act(() => api.ref.current?.open(IMAGES, 0));
        if (phase === 'closing') {
          act(() => flights.land());
          fireEvent.press(api.UNSAFE_getByType(BackdropComponent));
        }
        api.updateProps({ onOpenChange: current });
        api.unmount();
        act(() => flights.land());
        expect(first.mock.calls).toEqual([[true]]);
        expect(current.mock.calls).toEqual([[false]]);
      } finally {
        flights.restore();
        jest.useRealTimers();
      }
    },
  );

  it.each(['light', 'dark'] as const)(
    'uses the %s page theme without changing the overlay default',
    (mode) => {
      const page = renderGallery({ appearance: 'page' }, mode);
      act(() => page.ref.current?.open(IMAGES, 0));
      const backdrop = page.UNSAFE_getByType(BackdropComponent);
      expect(backdrop.props.blurIntensity).toBe(0);
      expect(backdrop.props.dimOpacity).toBe(1);
      expect(backdrop.props.dimColor).toBe(page.theme.colors.background);
      const caption = page.getByText('First');
      expect(caption.props.style).toEqual(
        expect.arrayContaining([{ color: page.theme.colors.text }]),
      );
      page.unmount();
      const overlay = renderGallery();
      act(() => overlay.ref.current?.open(IMAGES, 0));
      expect(overlay.UNSAFE_getByType(BackdropComponent).props.dimColor).toBeUndefined();
    },
  );

  it('draws the overlay share button as scrim chrome in a light theme, never a blank disc', () => {
    // The dim under the overlay is dark in every theme. The button was the
    // light `surface` material with a hard-coded white glyph: invisible in a
    // light theme (Allo, Android).
    jest.useFakeTimers();
    try {
      const api = renderGallery({}, 'light');
      act(() => api.ref.current?.open(IMAGES, 0));
      act(() => jest.advanceTimersByTime(1000));
      const button = api
        .UNSAFE_getAllByProps({ accessibilityLabel: 'Share media' })
        .find((node) => node.props.colors !== undefined);
      expect(button?.props.material).toBe('flat');
      expect(button?.props.colors).toEqual({ background: 'rgba(0,0,0,0.55)', foreground: '#fff' });
      expect(button?.props.icon.props.fill).toBe('#fff');
    } finally {
      jest.useRealTimers();
    }
  });

  it('reports opening and changed pages once, preserving the current index on close', () => {
    jest.useFakeTimers();
    try {
      const onIndexChange = jest.fn();
      const api = renderGallery({ onIndexChange });
      act(() => api.ref.current?.open([], 0));
      expect(onIndexChange).not.toHaveBeenCalled();
      act(() => api.ref.current?.open(IMAGES, 0));
      expect(onIndexChange.mock.calls).toEqual([[0]]);
      act(() => jest.advanceTimersByTime(1));
      act(() => jest.advanceTimersByTime(1000));
      const pager = api.UNSAFE_getAllByType(ScrollView).find((node) => node.props.pagingEnabled)!;
      const width = Dimensions.get('window').width;
      fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: width, y: 0 } } });
      fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: width, y: 0 } } });
      expect(onIndexChange.mock.calls).toEqual([[0], [1]]);
      const queuedScroll = pager.props.onMomentumScrollEnd;
      fireEvent.press(api.UNSAFE_getByType(BackdropComponent));
      act(() => queuedScroll({ nativeEvent: { contentOffset: { x: 0, y: 0 } } }));
      act(() => jest.advanceTimersByTime(1000));
      act(() => queuedScroll({ nativeEvent: { contentOffset: { x: 0, y: 0 } } }));
      expect(onIndexChange.mock.calls).toEqual([[0], [1]]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('renders nothing while closed', () => {
    const { toJSON } = renderGallery();
    const images = hostNodes(toJSON()).filter((node) => node.type === 'ExpoImage');
    expect(images).toHaveLength(0);
  });

  it('exposes an imperative open() rather than an open prop', () => {
    const { ref } = renderGallery();
    expect(typeof ref.current?.open).toBe('function');
  });

  it('renders the media once opened', () => {
    const { ref, toJSON } = renderGallery();
    act(() => {
      ref.current?.open(IMAGES, 0);
    });
    const images = hostNodes(toJSON()).filter((node) => node.type === 'ExpoImage');
    expect(images.length).toBeGreaterThan(0);
  });

  it('opens at the index it was given, not always the first image', () => {
    // The ACTIVE image's alt is shown as the caption, so the caption is the
    // observable "which page is open" — and opening at 0 whatever the caller
    // asked for is the classic version of this bug.
    const second = renderGallery();
    act(() => {
      second.ref.current?.open(IMAGES, 1);
    });
    expect(second.getByText('Second')).toBeTruthy();
    expect(second.queryByText('First')).toBeNull();

    const first = renderGallery();
    act(() => {
      first.ref.current?.open(IMAGES, 0);
    });
    expect(first.getByText('First')).toBeTruthy();
  });

  /**
   * The transition used to be a timer chain (`0 ms` to start the springs, then
   * ~300 ms to swap the open surface for the pager, and a fixed 280 ms to
   * unmount on close). Each step guessed when an animation would be done, and a
   * gallery unmounted mid-transition left its timers holding the subtree — one
   * once fired inside the NEXT jest file. The open now starts from the commit
   * that mounts the overlay and both legs end in their animation's callback, so
   * there is no timer to leak.
   */
  it('schedules no timer for its transition', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const { ref, unmount } = renderGallery();
      const baseline = jest.getTimerCount();
      act(() => ref.current?.open(IMAGES, 0));
      expect(flights.held()).toBeGreaterThan(0);
      expect(jest.getTimerCount()).toBe(baseline);
      unmount();
      expect(jest.getTimerCount()).toBeLessThanOrEqual(baseline);
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  /**
   * The flash on close was a SWAP: dismissing replaced the pager's page with a
   * second "open surface", a new image view that showed its placeholder and
   * cross-faded to the full image while it flew. One view now paints the media
   * from the first frame of the open to the last frame of the close.
   */
  it('paints the media with one image view from open to landing', () => {
    jest.useFakeTimers();
    const flights = holdAnimations();
    try {
      const api = renderGallery();
      const image = () => {
        const nodes = api
          .UNSAFE_getAllByProps({ accessibilityLabel: 'First' })
          .filter((node) => String(node.type) === 'ExpoImage');
        expect(nodes).toHaveLength(1);
        return nodes[0];
      };
      act(() => api.ref.current?.open(IMAGES, 0));
      const opening = image();
      act(() => {
        flights.land();
        jest.advanceTimersByTime(1000);
      });
      expect(image()).toBe(opening);
      fireEvent.press(api.UNSAFE_getByType(BackdropComponent));
      expect(image()).toBe(opening);
      act(() => flights.land());
      expect(api.queryAllByText('First')).toHaveLength(0);
    } finally {
      flights.restore();
      jest.useRealTimers();
    }
  });

  it('hides the thumbnail it stands in for until the fly-back lands', () => {
    const flights = holdAnimations();
    try {
      const hidden = { value: -1 } as SharedValue<number>;
      const api = renderGallery({ hiddenThumbIndex: hidden });
      act(() => api.ref.current?.open(IMAGES, 0));
      expect(hidden.value).toBe(0);
      act(() => flights.land());
      const pager = api.UNSAFE_getAllByType(ScrollView).find((node) => node.props.pagingEnabled);
      if (!pager) throw new Error('Expected the gallery pager');
      const width = Dimensions.get('window').width;
      fireEvent(pager, 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: width, y: 0 } } });
      expect(hidden.value).toBe(1);
      fireEvent.press(api.UNSAFE_getByType(BackdropComponent));
      expect(hidden.value).toBe(1);
      act(() => flights.land());
      expect(hidden.value).toBe(-1);
    } finally {
      flights.restore();
    }
  });

  /**
   * With a preview (the thumbnail's own, already decoded URL) the open waits
   * for it to paint before it hides the thumbnail and moves. Started at the
   * commit instead, the avatar left a hole for a frame or two and the photo
   * first appeared already on its way (Pixel 8a recording).
   */
  it('hides the thumbnail and starts the flight once the preview has painted', () => {
    const flights = holdAnimations();
    try {
      const hidden = { value: -1 } as SharedValue<number>;
      const api = renderGallery({ hiddenThumbIndex: hidden });
      act(() =>
        api.ref.current?.open(
          [{ uri: 'https://cloud.oxy.so/full.jpg', previewUri: 'https://cloud.oxy.so/thumb.jpg' }],
          0,
        ),
      );
      expect(hidden.value).toBe(-1);
      expect(flights.held()).toBe(0);
      const preview = hostNodes(api.toJSON()).find(
        (node) =>
          node.type === 'ExpoImage' &&
          (node.props.source as { uri?: string } | undefined)?.uri ===
            'https://cloud.oxy.so/thumb.jpg',
      );
      expect(preview).toBeDefined();
      act(() => (preview?.props.onDisplay as () => void)());
      expect(hidden.value).toBe(0);
      expect(flights.held()).toBeGreaterThan(0);
    } finally {
      flights.restore();
    }
  });

  it('gives the thumbnail back when it unmounts mid-flight', () => {
    const flights = holdAnimations();
    try {
      const hidden = { value: -1 } as SharedValue<number>;
      const api = renderGallery({ hiddenThumbIndex: hidden });
      act(() => api.ref.current?.open(IMAGES, 1));
      expect(hidden.value).toBe(1);
      api.unmount();
      expect(hidden.value).toBe(-1);
    } finally {
      flights.restore();
    }
  });
});

/**
 * The pager mounts with the overlay, so it must be seated on the opened page
 * once it exists. `contentOffset` alone left the web pager on page 0 while the
 * counter read "2 / 2", and the arrows then paged from the wrong place.
 */
it('seats the pager on the opened page once the overlay is committed', () => {
  const scrollTo = jest.fn();
  const ref = createRef<ZoomableMediaGalleryHandle>();
  render(
    <BloomThemeProvider mode="light" colorPreset="oxy">
      <PortalProvider>
        <ZoomableMediaGallery ref={ref} />
        <PortalOutlet />
      </PortalProvider>
    </BloomThemeProvider>,
    {
      createNodeMock: (element) =>
        (element.props as { testID?: string }).testID === 'bloom-media-gallery-pager'
          ? { scrollTo }
          : null,
    },
  );
  act(() => ref.current?.open(IMAGES, 1));
  expect(scrollTo).toHaveBeenCalledWith({
    x: Dimensions.get('window').width,
    y: 0,
    animated: false,
  });
});
