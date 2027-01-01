import type { ComponentRef } from 'react';
import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../typography';
import type { Meta, StoryObj } from '@storybook/react-vite';

import { Button } from '../button';
import { BloomImage } from '../image';
import { Card } from '../card';
import { ZoomableMediaGallery } from './ZoomableMediaGallery';
import type {
  GalleryImage,
  GalleryMedia,
  MeasuredRect,
  ZoomableMediaGalleryHandle,
  ZoomableMediaGalleryProps,
} from './types';

/**
 * There was no story for this component, which is exactly why its four frozen
 * web mappers (`useAnimatedStyle` with no dependency array — see the CRITICAL note
 * in `ZoomableMediaGallery.tsx`) were found by static analysis instead of by the
 * web gate. These stories make the animated paths observable in a browser:
 *
 *  - **open**: the tapped thumbnail flies to the fitted centre and the backdrop fades in
 *  - **drag to dismiss**: dragging the open image follows the pointer, fades, and snaps
 *    back or closes
 *  - **zoom**: pinch, or double-tap, then pan the zoomed image
 *
 * All three are driven by shared values read inside those mappers, so if a
 * dependency array is ever dropped again these stories freeze visibly.
 */
const meta: Meta = {
  component: ZoomableMediaGallery,
  id: 'base-zoomable-media-gallery',
  title: 'Components/Media/Zoomable Media Gallery',
};

export default meta;

type Story = StoryObj;

const FOREST: GalleryImage = {
  uri: 'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?w=1200',
  alt: 'Sunlight through a forest canopy',
  aspectRatio: 1.5,
};

const RIDGE: GalleryImage = {
  uri: 'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200',
  alt: 'A mountain ridge above the clouds',
  aspectRatio: 1.5,
};

const VALLEY: GalleryImage = {
  uri: 'https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=1200',
  alt: 'Fog rolling through a valley of pines',
  aspectRatio: 1.5,
};

const IMAGES: GalleryImage[] = [FOREST, RIDGE, VALLEY];

/**
 * A video page WITHOUT expo-video installed — which is the shape a browser
 * story can actually show, and the one worth showing. Bloom does not create
 * players, so a story cannot conjure one; what it can demonstrate is the
 * documented degradation: the page falls back to the poster, keeps its aspect
 * ratio, still pages, still zooms and still flies back to its thumbnail.
 *
 * `player` is the structural minimum `VideoPlayerLike` asks for. Handing the
 * real thing is a consumer's job (`useVideoPlayer`), and the whole point of the
 * type being structural is that this stub is the only stand-in a story needs.
 */
const INERT_PLAYER = { playing: false, play: () => {}, pause: () => {} };

const CLIP: GalleryMedia = {
  kind: 'video',
  id: 'story-clip',
  player: INERT_PLAYER,
  poster: 'https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=1200',
  alt: 'A video page, degraded to its poster because expo-video is absent',
  aspectRatio: 1.5,
};

const MIXED: GalleryMedia[] = [FOREST, CLIP, VALLEY];

const THUMB = 96;

/**
 * Mirrors how a consumer wires this up: thumbnails measure themselves so the
 * open/close transition can fly to and from the tapped tile.
 */
function GalleryDemo({ items, ...props }: ZoomableMediaGalleryProps & { items: GalleryMedia[] }) {
  const galleryRef = React.useRef<ZoomableMediaGalleryHandle>(null);
  const thumbRefs = React.useRef<Array<ComponentRef<typeof View> | null>>([]);

  const measureRect = React.useCallback(
    (index: number) =>
      new Promise<MeasuredRect | null>((resolve) => {
        const node = thumbRefs.current[index];
        if (!node) {
          resolve(null);
          return;
        }
        node.measureInWindow((x, y, width, height) => {
          resolve({ x, y, width, height });
        });
      }),
    [],
  );

  const openAt = React.useCallback(
    async (index: number) => {
      const rect = await measureRect(index);
      galleryRef.current?.open(items, index, rect ?? undefined);
    },
    [items, measureRect],
  );

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {items.map((item, index) => {
          const poster = item.kind === 'video' ? item.poster : item.uri;
          return (
            <Pressable
              key={item.kind === 'video' ? item.id : item.uri}
              ref={(node) => {
                thumbRefs.current[index] = node;
              }}
              testID={`gallery-open-${index}`}
              onPress={() => {
                void openAt(index);
              }}
            >
              <BloomImage
                source={poster === undefined ? undefined : { uri: poster }}
                alt={item.alt}
                style={{ width: THUMB, height: THUMB, borderRadius: 8 }}
              />
            </Pressable>
          );
        })}
      </View>
      <ZoomableMediaGallery ref={galleryRef} measureThumb={measureRect} {...props} />
    </View>
  );
}

export const SingleImage: Story = {
  parameters: { controls: { disable: true } },
  render: () => <GalleryDemo items={[FOREST]} />,
};

export const MultipleImages: Story = {
  parameters: { controls: { disable: true } },
  render: () => <GalleryDemo items={IMAGES} />,
};

export const AdaptivePhotos: Story = {
  parameters: { controls: { disable: true } },
  render: () => <GalleryDemo appearance="adaptive" items={IMAGES} />,
};

export const AdaptivePortrait: Story = {
  parameters: { controls: { disable: true } },
  render: () => <GalleryDemo appearance="adaptive" items={[RIDGE]} />,
};

/** Explicit sharing is independent of the URL used to paint an image. */
export const SharePolicy: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <GalleryDemo
      indicatorVariant="thumbnails"
      items={[
        { ...FOREST, shareUrl: 'https://example.test/post/first' },
        { ...VALLEY, shareUrl: null },
        { ...FOREST, uri: 'https://example.test/empty.jpg', shareUrl: '' },
        { ...FOREST, uri: 'https://example.test/blank.jpg', shareUrl: '   ' },
        { ...FOREST, uri: 'https://example.test/legacy.jpg' },
      ]}
    />
  ),
};

export const ShareFocusFirst: Story = {
  parameters: { controls: { disable: true } },
  render: () => (
    <GalleryDemo
      items={[
        { ...FOREST, shareUrl: null },
        { ...VALLEY, shareUrl: 'https://example.test/post' },
      ]}
    />
  ),
};

function RatioLifetimeDemo() {
  const galleryRef = React.useRef<ZoomableMediaGalleryHandle>(null);
  return (
    <View>
      <Button
        testID="ratio-open-old"
        onPress={() =>
          galleryRef.current?.open([{ uri: '/gallery-ratio-old.svg', alt: 'old image' }], 0)
        }
      >
        <Text>Open old image</Text>
      </Button>
      <Button
        testID="ratio-open-current"
        onPress={() =>
          galleryRef.current?.open([{ uri: '/gallery-ratio-current.svg', alt: 'current image' }], 0)
        }
      >
        <Text>Open current image</Text>
      </Button>
      <ZoomableMediaGallery ref={galleryRef} />
    </View>
  );
}

export const RatioLifetime: Story = { render: () => <RatioLifetimeDemo /> };

export const ThumbnailIndicator: Story = {
  parameters: { controls: { disable: true } },
  render: () => <GalleryDemo items={IMAGES} indicatorVariant="thumbnails" />,
};

export const SquareCorners: Story = {
  parameters: { controls: { disable: true } },
  render: () => <GalleryDemo items={IMAGES} cornerRadius={0} />,
};

/**
 * An image, a video and an image in one pager — the mixed case, where the
 * indicator, the paging and the fly-back all have to treat the video page as
 * just another page.
 */
export const MixedMedia: Story = {
  parameters: { controls: { disable: true } },
  render: () => <GalleryDemo items={MIXED} indicatorVariant="thumbnails" />,
};

export const Playground: StoryObj<typeof ZoomableMediaGallery> = {
  args: { cornerRadius: 12, indicatorVariant: 'dots' },
  parameters: { controls: { disable: false, include: ['cornerRadius', 'indicatorVariant'] } },
  argTypes: {
    cornerRadius: { control: { type: 'range', min: 0, max: 40 } },
    indicatorVariant: { control: 'select', options: ['dots', 'thumbnails'] },
  },
  render: function Playground(args) {
    return (
      <View style={{ width: 520, maxWidth: '100%' }}>
        <GalleryDemo {...args} items={IMAGES} />
      </View>
    );
  },
};

function PageGalleryDemo() {
  const [index, setIndex] = React.useState(-1);
  const [events, setEvents] = React.useState<number[]>([]);
  return (
    <>
      <Text testID="gallery-index">{index}</Text>
      <Text testID="gallery-events">{JSON.stringify(events)}</Text>
      <GalleryDemo
        items={IMAGES}
        appearance="page"
        indicatorVariant="thumbnails"
        onIndexChange={(next) => {
          setIndex(next);
          setEvents((old) => [...old, next]);
        }}
      />
    </>
  );
}
export const Page: Story = { render: () => <PageGalleryDemo /> };

function LifecycleDemo({ unmountOnOpen = false }: { unmountOnOpen?: boolean }) {
  const [mounted, setMounted] = React.useState(true);
  const [callback, setCallback] = React.useState(0);
  const [events, setEvents] = React.useState<Array<{ open: boolean; callback: number }>>([]);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <View>
      <Text testID="gallery-lifecycle-events">{JSON.stringify(events)}</Text>
      {mounted && (
        <GalleryDemo
          items={IMAGES}
          appearance="page"
          onOpenChange={(open) => {
            setEvents((previous) => [...previous, { open, callback }]);
            if (open) {
              setCallback((value) => value + 1);
              if (unmountOnOpen) timer.current = setTimeout(() => setMounted(false), 30);
            }
          }}
        />
      )}
    </View>
  );
}
export const Lifecycle: Story = { render: () => <LifecycleDemo /> };
export const UnmountDuringOpening: Story = { render: () => <LifecycleDemo unmountOnOpen /> };

function VideoStatusDemo() {
  const [status, setStatus] = React.useState('loading');
  const [attempts, setAttempts] = React.useState(0);
  const [mounted, setMounted] = React.useState(true);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setStatus('error'), 1500);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <View>
      <Text testID="video-viewer-open">{String(open)}</Text>
      <Text testID="video-retry-count">{attempts}</Text>
      {mounted && (
        <GalleryDemo
          items={MIXED}
          onOpenChange={setOpen}
          renderVideoOverlay={(media) => (
            <View
              testID="video-status-overlay"
              style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
              pointerEvents="box-none"
            >
              <Card style={{ padding: 24, gap: 12 }}>
                <Text>
                  {media.id}: {status}
                </Text>
                <Button
                  onPress={() => {
                    setAttempts((count) => count + 1);
                    setStatus('retrying');
                  }}
                >
                  Retry video
                </Button>
                <Button onPress={() => setMounted(false)}>Return to inline video</Button>
              </Card>
            </View>
          )}
        />
      )}
    </View>
  );
}
export const VideoStatus: Story = { render: () => <VideoStatusDemo /> };
