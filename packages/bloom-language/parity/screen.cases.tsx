import { type ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, View } from 'react-native';
import { EdgeScrim, TopToolbar, SCRIM_TAIL_RATIO } from '@oxy.so/bloom/top-toolbar';
import { CallScreen } from '@oxy.so/bloom/call-ui';
import { Screen, ScreenScrollView, type ScreenScrollViewProps } from '@oxy.so/bloom/screen';
import { tokens, useSurfaceFill } from '@oxy.so/bloom/styles';
import { BloomColorScope, withAlpha } from '@oxy.so/bloom/theme';
import { Text } from '@oxy.so/bloom/typography';
import { defineTokens } from '../src/tokens';

import { ENUMS } from '../src/generated/spec-enums.generated';
import type { Child, ScrollViewNode } from '../src/node';
import { CallScreen as LCallScreen } from '../src/controls/call-ui';
import * as L from '../src/primitives';
import { toElement } from '../src/render';
import { drawScreen, ScreenHost } from '../src/router/screen-host';
import { type ParityCase, Themed, ThemedRgb } from './support/cases';

/** An app's own black, as Mention's player paints its header's scrim. */
const SCRIM = defineTokens({ color: { black: '#000000' } });

/** An app's own colours, as Mention's reel paints its screen. */
const REEL = defineTokens({ color: { black: '#000000' } });

const { space } = tokens;
const noop = () => {};

const DISMISS_MODE = {
  never: 'none',
  immediately: 'on-drag',
  interactively: 'interactive',
} as const;

/** A scroll view is the screen's: both sides in a Bloom `Screen`. */
function inScreen(cases: ParityCase[]): ParityCase[] {
  return cases.map((c) => ({
    name: c.name,
    language: () => <Screen>{c.language()}</Screen>,
    bloom: () => <Screen>{c.bloom()}</Screen>,
  }));
}

const scrollViews: ParityCase[] = inScreen([
  {
    name: 'a scroll view of two texts',
    language: () => toElement(L.ScrollView(L.Text('a'), L.Text('b'))),
    bloom: () => (
      <ScreenScrollView>
        <Text>a</Text>
        <Text>b</Text>
      </ScreenScrollView>
    ),
  },
  ...([[0], undefined] as const).map((indices) => ({
    name: `a scroll view with sticky rows ${indices === undefined ? 'none' : indices.join(',')}`,
    language: () => toElement(L.ScrollView(L.Text('tabs'), L.Text('b')).stickyIndices(indices)),
    bloom: () => (
      <ScreenScrollView stickyHeaderIndices={indices === undefined ? undefined : [...indices]}>
        <Text>tabs</Text>
        <Text>b</Text>
      </ScreenScrollView>
    ),
  })),
  {
    name: 'content margins and spacing',
    language: () =>
      toElement(
        L.ScrollView(L.Text('a'), L.Text('b'))
          .contentMargins('horizontal', 'lg')
          .contentMargins('top', 'sm')
          .contentMargins('leading', '2xl')
          .spacing('md'),
      ),
    bloom: () => (
      <ScreenScrollView
        contentContainerStyle={{
          paddingHorizontal: space.lg,
          paddingTop: space.sm,
          paddingStart: space._2xl,
          gap: space.md,
        }}
      >
        <Text>a</Text>
        <Text>b</Text>
      </ScreenScrollView>
    ),
  },
  {
    name: 'physical left and right margins',
    language: () =>
      toElement(
        L.ScrollView(L.Text('a')).contentMargins('left', 'sm').contentMargins('right', 'lg'),
      ),
    bloom: () => (
      <ScreenScrollView contentContainerStyle={{ paddingLeft: space.sm, paddingRight: space.lg }}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  {
    // Mention's pokes: `contentContainerStyle={{ flexGrow: 1, paddingBottom: … }}`.
    name: 'content that grows to the scroll, with a bottom margin',
    language: () =>
      toElement(L.ScrollView(L.Text('a')).contentGrows().contentMargins('bottom', '2xl')),
    bloom: () => (
      <ScreenScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: space._2xl }}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  {
    name: 'margins on every edge',
    language: () => toElement(L.ScrollView(L.Text('a')).contentMargins('xl')),
    bloom: () => (
      <ScreenScrollView contentContainerStyle={{ padding: space.xl }}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  ...(['visible', 'hidden'] as const).map((shown) => ({
    name: `scroll indicators ${shown}`,
    language: () => toElement(L.ScrollView(L.Text('a')).scrollIndicators(shown)),
    bloom: () => (
      <ScreenScrollView
        showsVerticalScrollIndicator={shown === 'visible'}
        showsHorizontalScrollIndicator={shown === 'visible'}
      >
        <Text>a</Text>
      </ScreenScrollView>
    ),
  })),
  ...ENUMS.keyboardDismiss.map((dismiss) => ({
    name: `keyboard dismissal ${dismiss}`,
    language: () => toElement(L.ScrollView(L.Text('a')).scrollDismissesKeyboard(dismiss)),
    bloom: () => (
      <ScreenScrollView keyboardDismissMode={DISMISS_MODE[dismiss]}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  })),
  ...ENUMS.keyboardTaps.map((taps) => ({
    name: `keyboard taps ${taps}`,
    language: () => toElement(L.ScrollView(L.Text('a')).keyboardTaps(taps)),
    bloom: () => (
      <ScreenScrollView keyboardShouldPersistTaps={taps}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  })),
  {
    name: 'the end reached, three viewports early',
    language: () => toElement(L.ScrollView(L.Text('a')).onEndReached(noop, 3).testID('feed')),
    bloom: () => (
      <ScreenScrollView onEndReached={noop} onEndReachedThreshold={3} testID="feed">
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  {
    name: 'the end reached with nothing more to load',
    language: () => toElement(L.ScrollView(L.Text('a')).onEndReached(undefined).testID('feed')),
    bloom: () => (
      <ScreenScrollView onEndReached={undefined} testID="feed">
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  {
    name: 'vertical scroll indicator hidden',
    language: () => toElement(L.ScrollView(L.Text('a')).scrollIndicators('hidden', 'vertical')),
    bloom: () => (
      <ScreenScrollView showsVerticalScrollIndicator={false}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  {
    name: 'horizontal scroll indicator visible, vertical hidden',
    language: () =>
      toElement(
        L.ScrollView(L.Text('a'))
          .scrollIndicators('hidden')
          .scrollIndicators('visible', 'horizontal'),
      ),
    bloom: () => (
      <ScreenScrollView showsVerticalScrollIndicator={false} showsHorizontalScrollIndicator>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  {
    name: 'pull to refresh',
    language: () => toElement(L.ScrollView(L.Text('a')).refreshable([false, noop])),
    bloom: () => (
      <ScreenScrollView refreshControl={<RefreshControl refreshing={false} onRefresh={noop} />}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  {
    // A query's isRefetching and refetch: the value ends the refresh, nothing is written back.
    name: 'pull to refresh driven by its query',
    language: () =>
      toElement(L.ScrollView(L.Text('a')).refreshable({ refreshing: true, onRefresh: noop })),
    bloom: () => (
      <ScreenScrollView refreshControl={<RefreshControl refreshing onRefresh={noop} />}>
        <Text>a</Text>
      </ScreenScrollView>
    ),
  },
  ...(['primary', 'muted/70'] as const).map((tint) => ({
    name: `pull to refresh tinted ${tint}`,
    language: () => toElement(L.ScrollView(L.Text('a')).refreshable([true, noop], tint)),
    bloom: () => (
      <Themed>
        {(c) => {
          const color = tint === 'primary' ? c.primary : withAlpha(c.textSecondary, 0.7);
          return (
            <ScreenScrollView
              refreshControl={
                <RefreshControl refreshing onRefresh={noop} tintColor={color} colors={[color]} />
              }
            >
              <Text>a</Text>
            </ScreenScrollView>
          );
        }}
      </Themed>
    ),
  })),
  {
    // Mention's lists: the theme's colour on iOS's spinner only, Android's keeping its look.
    name: 'pull to refresh tinted on iOS only',
    language: () =>
      toElement(L.ScrollView(L.Text('a')).refreshable([true, noop], { ios: 'primary' })),
    bloom: () => (
      <Themed>
        {(c) => (
          <ScreenScrollView
            refreshControl={<RefreshControl refreshing onRefresh={noop} tintColor={c.primary} />}
          >
            <Text>a</Text>
          </ScreenScrollView>
        )}
      </Themed>
    ),
  },
  {
    name: 'pull to refresh tinted on Android only',
    language: () =>
      toElement(L.ScrollView(L.Text('a')).refreshable([true, noop], { android: 'primary' })),
    bloom: () => (
      <Themed>
        {(c) => (
          <ScreenScrollView
            refreshControl={<RefreshControl refreshing onRefresh={noop} colors={[c.primary]} />}
          >
            <Text>a</Text>
          </ScreenScrollView>
        )}
      </Themed>
    ),
  },
]);

/**
 * A content view is Bloom's `ScreenScrollView contentView`: the content laid
 * out in a view of its own inside the content container, styled by
 * `contentContainerStyle` (the codemod's corpus draws an app's content class,
 * as NativeWind drew it, against it).
 */
const contentViews: ParityCase[] = (
  [
    {
      name: 'a content view of paddings and spacing',
      language: L.ScrollView(L.Text('a'), L.Text('b')).contentView((v) =>
        v.padding('horizontal', 'lg').padding('bottom', '2xl').spacing('lg'),
      ),
      bloom: {
        contentContainerStyle: {
          paddingStart: space.lg,
          paddingEnd: space.lg,
          paddingBottom: space._2xl,
          gap: space.lg,
        },
      },
    },
    {
      name: 'a content view that fills the viewport and centres its content',
      language: L.ScrollView(L.Text('a'), L.Text('b')).contentView((v) =>
        v.flex('1').align('center').justify('center').spacing('md'),
      ),
      bloom: {
        contentContainerStyle: {
          flexGrow: 1,
          flexShrink: 1,
          flexBasis: '0%',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.md,
        },
      },
    },
    {
      name: 'a content view in a row, centred at a width',
      language: L.ScrollView(L.Text('a'), L.Text('b')).contentView((v) =>
        v.axis('horizontal').frame({ width: 'full', maxWidth: '672' }).alignSelf('center'),
      ),
      bloom: {
        contentContainerStyle: {
          flexDirection: 'row',
          width: '100%',
          maxWidth: 672,
          alignSelf: 'center',
        },
      },
    },
    {
      name: 'a content view with the content margins and spacing after its own',
      language: L.ScrollView(L.Text('a'), L.Text('b'))
        .contentMargins('lg')
        .spacing('sm')
        .contentView((v) => v.padding('horizontal', 'md').align('start')),
      bloom: {
        contentContainerStyle: [
          { paddingStart: space.md, paddingEnd: space.md, alignItems: 'flex-start' },
          { padding: space.lg, gap: space.sm },
        ],
      },
    },
    {
      name: 'an empty content view',
      language: L.ScrollView(L.Text('a'), L.Text('b')).contentView((v) => v),
      bloom: {},
    },
  ] as {
    name: string;
    language: ScrollViewNode;
    bloom: Pick<ScreenScrollViewProps, 'contentContainerStyle'>;
  }[]
).flatMap(({ name, language, bloom }) =>
  [false, true].map((documentScroll) => ({
    name: `${name}${documentScroll ? ', the document scrolling' : ''}`,
    language: () => <Screen documentScroll={documentScroll}>{toElement(language)}</Screen>,
    bloom: () => (
      <Screen documentScroll={documentScroll}>
        <ScreenScrollView contentView {...bloom}>
          <Text>a</Text>
          <Text>b</Text>
        </ScreenScrollView>
      </Screen>
    ),
  })),
);

/** A `Header` as Bloom's `TopToolbar`, each prop an app gives it that the header maps. */
const topToolbars: ParityCase[] = [
  {
    name: 'a header',
    language: () => toElement(L.TopToolbar('Home')),
    bloom: () => <TopToolbar title="Home" />,
  },
  {
    name: 'a header in the page',
    language: () => toElement(L.TopToolbar('Home').inPage()),
    bloom: () => <TopToolbar title="Home" />,
  },
  ...[true, false].map((safeArea) => ({
    name: `a header's safe area ${safeArea}`,
    language: () => toElement(L.TopToolbar('Home').safeArea(safeArea)),
    bloom: () => <TopToolbar title="Home" safeArea={safeArea} />,
  })),
  ...ENUMS.titleAlign.map((align) => ({
    name: `a header's title aligned ${align}`,
    language: () => toElement(L.TopToolbar('Home').titleAlign(align)),
    bloom: () => <TopToolbar title="Home" titleAlign={align} />,
  })),
  {
    name: 'a header titled by a view',
    language: () => toElement(L.TopToolbar(L.Text('Home'))),
    bloom: () => <TopToolbar title={<Text>Home</Text>} />,
  },
  {
    name: 'a header whose subtitle is a view',
    language: () => toElement(L.TopToolbar('Home').subtitle(L.Text('3 new'))),
    bloom: () => <TopToolbar title="Home" subtitle={<Text>3 new</Text>} />,
  },
  {
    name: 'a header with a text subtitle',
    language: () => toElement(L.TopToolbar('Home').subtitle('3 new')),
    bloom: () => <TopToolbar title="Home" subtitle="3 new" />,
  },
  {
    name: 'a header with an accessory',
    language: () => toElement(L.TopToolbar('Home').accessory(L.Text('Tabs'))),
    bloom: () => <TopToolbar title="Home" accessory={<Text>Tabs</Text>} />,
  },
  ...ENUMS.topToolbarTone.map((tone) => ({
    name: `a header's tone ${tone}`,
    language: () => toElement(L.TopToolbar('Home').tone(tone)),
    bloom: () => <TopToolbar title="Home" tone={tone} />,
  })),
  {
    name: 'a header’s scrim colour',
    language: () => toElement(L.TopToolbar('Home').scrollEdge('always').scrimColor('surface')),
    bloom: () => (
      <Themed>
        {(c) => <TopToolbar title="Home" scrim="always" scrimColor={c.backgroundSecondary} />}
      </Themed>
    ),
  },
  {
    // Mention's videos: a black scrim over the player, the same in both schemes.
    name: 'a header’s scrim in an app colour',
    language: () =>
      toElement(L.TopToolbar('Videos').scrollEdge('always').scrimColor(SCRIM.color.black)),
    bloom: () => <TopToolbar title="Videos" scrim="always" scrimColor="#000000" />,
  },
  ...ENUMS.scrimFalloff.map((falloff) => ({
    name: `a header's scrim falloff ${falloff}`,
    language: () => toElement(L.TopToolbar('Home').scrollEdge('always').scrimFalloff(falloff)),
    bloom: () => <TopToolbar title="Home" scrim="always" scrimFalloff={falloff} />,
  })),
  // A back chosen at render, as an app writes it: Bloom's own (`undefined`), none
  // (`null`) or the app's handler.
  ...([undefined, null, () => {}] as const).map((back, index) => ({
    name: `a header's back chosen at render: ${['Bloom’s own', 'none', 'a handler'][index]}`,
    language: () => toElement(L.TopToolbar('Home').onBack(back).presentation('floating')),
    bloom: () => <TopToolbar title="Home" onBack={back} presentation="floating" />,
  })),
  ...ENUMS.titleReveal.map((reveal) => ({
    name: `a header's title reveal ${reveal}`,
    language: () => toElement(L.TopToolbar('Home').titleReveal(reveal)),
    bloom: () => <TopToolbar title="Home" titleReveal={reveal} />,
  })),
];

const screens: ParityCase[] = [
  {
    name: 'a screen without a header',
    language: () => <ScreenHost root={L.Text('a').topToolbar(false)} />,
    bloom: () => (
      <Screen>
        <Text>a</Text>
      </Screen>
    ),
  },
  {
    name: 'a titled screen: the floating TopToolbar',
    language: () => <ScreenHost root={L.Text('a').title('Home')} />,
    bloom: () => (
      <Screen topToolbar={<TopToolbar title="Home" presentation="floating" />}>
        <Text>a</Text>
      </Screen>
    ),
  },
  {
    name: 'a header in the page: the Screen’s own TopToolbar',
    language: () => <ScreenHost root={L.Text('a').topToolbar(L.TopToolbar('Home').inPage())} />,
    bloom: () => (
      <Screen topToolbar={<TopToolbar title="Home" />}>
        <Text>a</Text>
      </Screen>
    ),
  },
  ...ENUMS.scrollEdge.map((edge) => ({
    name: `the header's scroll edge ${edge}`,
    language: () => <ScreenHost root={L.Text('a').title('Home').scrollEdge(edge)} />,
    bloom: () => (
      <Screen topToolbar={<TopToolbar title="Home" presentation="floating" scrim={edge} />}>
        <Text>a</Text>
      </Screen>
    ),
  })),
  ...ENUMS.screenKind.map((kind) => ({
    name: `a ${kind} screen`,
    language: () => <ScreenHost root={L.Text('a').topToolbar(false).screenKind(kind)} />,
    bloom: () => (
      <Screen kind={kind}>
        <Text>a</Text>
      </Screen>
    ),
  })),
  ...ENUMS.screenScroll.map((scroll) => ({
    name: `scrolled by ${scroll}`,
    language: () => (
      <ScreenHost root={L.ScrollView(L.Text('a')).topToolbar(false).screenScroll(scroll)} />
    ),
    bloom: () => (
      <Screen scroll={scroll}>
        <ScreenScrollView>
          <Text>a</Text>
        </ScreenScrollView>
      </Screen>
    ),
  })),
  {
    name: 'document scroll, an overlaid top toolbar, the content’s clearance and an isolated scope',
    language: () => (
      <ScreenHost
        root={L.Text('a')
          .title('Home')
          .documentScroll()
          .topToolbarPlacement('overlay')
          .contentClearance('2xl')
          .navigationScope('isolated')}
      />
    ),
    bloom: () => (
      <Screen
        documentScroll
        topToolbar={<TopToolbar title="Home" presentation="floating" />}
        topToolbarPlacement="overlay"
        contentClearance={space._2xl}
        navigationScope="isolated"
      >
        <Text>a</Text>
      </Screen>
    ),
  },
  {
    name: 'an underlay behind the screen',
    language: () => (
      <ScreenHost root={L.Text('a').topToolbar(false).underlay(L.Text('wallpaper'))} />
    ),
    bloom: () => (
      <Screen underlay={<Text>wallpaper</Text>}>
        <Text>a</Text>
      </Screen>
    ),
  },
  ...ENUMS.actionPlacement.map((placement) => ({
    name: `the screen's floating action, ${placement}`,
    language: () => (
      <ScreenHost
        root={L.Text('a').topToolbar(false).floatingAction(L.Text('new'), {
          placement,
          visibility: 'alone',
        })}
      />
    ),
    bloom: () => (
      <Screen
        primaryAction={<Text>new</Text>}
        primaryActionPlacement={placement}
        primaryActionVisibility="alone"
      >
        <Text>a</Text>
      </Screen>
    ),
  })),
  ...(['inset', 'overlay'] as const).map((placement) => ({
    name: `a footer, ${placement}, visible with the keyboard`,
    language: () => (
      <ScreenHost
        root={L.Text('a')
          .topToolbar(false)
          .bottomToolbar(L.Text('reply'), { placement, keyboard: 'visible' })}
      />
    ),
    bloom: () => (
      <Screen
        bottomBar={<Text>reply</Text>}
        bottomBarPlacement={placement}
        bottomBarKeyboardBehavior="visible"
      >
        <Text>a</Text>
      </Screen>
    ),
  })),
  // Every preset: a screen's recipe themes its content (and the panel and shell around it).
  ...ENUMS.colorPreset.map((preset) => ({
    name: `a ${preset} screen`,
    language: () => (
      <ScreenHost root={L.Text('a').topToolbar(false).colorPreset(preset).testID('tinted')} />
    ),
    bloom: () => (
      <Screen colorPreset={preset} testID="tinted">
        <Text>a</Text>
      </Screen>
    ),
  })),
  {
    name: 'a screen seeded by a colour, over a preset',
    language: () => (
      <ScreenHost root={L.Text('a').topToolbar(false).colorPreset('teal').seed('#8e5137')} />
    ),
    bloom: () => (
      <Screen colorPreset="teal" seed="#8e5137">
        <Text>a</Text>
      </Screen>
    ),
  },
  {
    name: 'a screen filled with an app colour (a reel’s black)',
    language: () => (
      <ScreenHost root={L.Text('a').topToolbar(false).screenBackground(REEL.color.black)} />
    ),
    bloom: () => (
      <Screen style={{ backgroundColor: '#000000' }}>
        <Text>a</Text>
      </Screen>
    ),
  },
  {
    name: 'a screen filled with a role, as the theme gives it',
    language: () => (
      <ScreenHost root={L.Text('a').topToolbar(false).screenBackground('background')} />
    ),
    bloom: () => (
      <ThemedRgb>
        {(colors) => (
          <Screen style={{ backgroundColor: colors.background }}>
            <Text>a</Text>
          </Screen>
        )}
      </ThemedRgb>
    ),
  },
  {
    name: 'a retained screen, with its starting chrome heights',
    language: () => (
      <ScreenHost
        root={L.ScrollView(L.Text('a'))
          .title('Home')
          .bottomToolbar(L.Text('reply'))
          .screenScroll('content')
          .screenActive(false)
          .initialTopToolbarHeight('64')
          .initialBottomToolbarHeight('96')}
      />
    ),
    bloom: () => (
      <Screen
        scroll="content"
        active={false}
        topToolbar={<TopToolbar title="Home" presentation="floating" />}
        bottomBar={<Text>reply</Text>}
        topToolbarHeight={64}
        bottomBarHeight={96}
      >
        <ScreenScrollView>
          <Text>a</Text>
        </ScreenScrollView>
      </Screen>
    ),
  },
];

/**
 * A scroll with a view pinned at its edge, as an app writes it with Bloom: a
 * box the scroll fills, the view absolute at the edge and measured, the
 * content padded by its height (and a gap), a bar with Bloom's scrim under it.
 */
function Pinned({
  edge,
  gap = 0,
  bar = false,
  view,
  children,
}: {
  edge: 'top' | 'bottom';
  gap?: number;
  bar?: boolean;
  view: ReactNode;
  children: ReactNode;
}) {
  const [height, setHeight] = useState(0);
  const fill = useSurfaceFill();
  const room = height + gap;
  const at = edge === 'top' ? { top: 0 } : { bottom: 0 };
  const pinned = { position: 'absolute', left: 0, right: 0, ...at } as const;
  return (
    <View style={{ flex: 1 }}>
      <ScreenScrollView
        contentContainerStyle={
          room === 0
            ? undefined
            : { paddingTop: edge === 'top' ? room : 0, paddingBottom: edge === 'bottom' ? room : 0 }
        }
      >
        {children}
      </ScreenScrollView>
      {bar && height > 0 ? (
        <View pointerEvents="none" style={[pinned, { height: height * (1 + SCRIM_TAIL_RATIO) }]}>
          <EdgeScrim color={fill} edge={edge} opaqueFraction={1 / (1 + SCRIM_TAIL_RATIO)} />
        </View>
      ) : null}
      <View style={pinned} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
        {view}
      </View>
    </View>
  );
}

const insets: ParityCase[] = inScreen([
  {
    name: 'a view pinned at the top of a scroll, with a gap',
    language: () =>
      toElement(
        L.ScrollView(L.Text('a'), L.Text('b')).safeAreaInset('top', L.Text('Filters'), 'sm'),
      ),
    bloom: () => (
      <Pinned edge="top" gap={space.sm} view={<Text>Filters</Text>}>
        <Text>a</Text>
        <Text>b</Text>
      </Pinned>
    ),
  },
  {
    name: 'a bar pinned at the bottom of a scroll, with its scrim',
    language: () =>
      toElement(L.ScrollView(L.Text('a')).safeAreaBar('bottom', L.Text('Composer').padding('md'))),
    bloom: () => (
      <Pinned
        edge="bottom"
        bar
        view={
          <Text
            style={{
              paddingTop: space.md,
              paddingBottom: space.md,
              paddingStart: space.md,
              paddingEnd: space.md,
            }}
          >
            Composer
          </Text>
        }
      >
        <Text>a</Text>
      </Pinned>
    ),
  },
]);

/** A screen of several views: the body's root a `Group`, each child one of the Screen's. */
const groups: ParityCase[] = [
  {
    name: 'a screen of two views, titled',
    language: () => (
      <ScreenHost root={L.Group(L.Text('a'), L.VStack(L.Text('b')).padding('lg')).title('Home')} />
    ),
    bloom: () => (
      <Screen topToolbar={<TopToolbar title="Home" presentation="floating" />}>
        <Text>a</Text>
        <View
          style={{
            paddingTop: space.lg,
            paddingBottom: space.lg,
            paddingStart: space.lg,
            paddingEnd: space.lg,
          }}
        >
          <Text>b</Text>
        </View>
      </Screen>
    ),
  },
  ...([false, true] as const).map((shown) => ({
    name: `a screen of a view and one ${shown ? 'shown' : 'hidden'}, with a footer`,
    language: () => (
      <ScreenHost
        root={L.Group(L.Text('a'), shown ? L.Text('b') : null)
          .topToolbar(false)
          .bottomToolbar(L.Text('reply'), { placement: 'overlay', keyboard: 'follow' })
          .testID('thread')}
      />
    ),
    bloom: () => (
      <Screen
        testID="thread"
        bottomBar={<Text>reply</Text>}
        bottomBarPlacement="overlay"
        bottomBarKeyboardBehavior="follow"
      >
        <Text>a</Text>
        {shown ? <Text>b</Text> : null}
      </Screen>
    ),
  })),
  {
    name: 'a screen of a scroll view and a view under it',
    language: () => (
      <ScreenHost
        root={L.Group(L.ScrollView(L.Text('a')), L.Text('b'))
          .topToolbar(false)
          .screenScroll('content')}
      />
    ),
    bloom: () => (
      <Screen scroll="content">
        <ScreenScrollView>
          <Text>a</Text>
        </ScreenScrollView>
        <Text>b</Text>
      </Screen>
    ),
  },
  {
    name: 'a group in a stack: its views the stack’s own children',
    language: () =>
      toElement(L.HStack(L.Text('a'), L.Group(L.Text('b'), L.Text('c'))).spacing('sm')),
    bloom: () => (
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Text>a</Text>
        <Text>b</Text>
        <Text>c</Text>
      </View>
    ),
  },
];

/** An app's own provider of children, as Mention's header dock is. */
function Dock({ children }: { children?: ReactNode }) {
  return <View testID="dock">{children}</View>;
}
const KEYBOARD_BEHAVIOR = Platform.OS === 'ios' ? 'padding' : 'height';

/** What a screen's root draws around its Screen: a colour scope, the keyboard's room, an app's provider. */
const wrappers: ParityCase[] = [
  ...(['dark', 'light', undefined] as const).map((mode) => ({
    name: `a screen in its own scheme (${mode ?? 'the app’s'})`,
    language: () => <ScreenHost root={L.Text('a').topToolbar(false).colorScope(mode)} />,
    bloom: () => (
      <BloomColorScope mode={mode} asChild>
        <Screen>
          <Text>a</Text>
        </Screen>
      </BloomColorScope>
    ),
  })),
  {
    name: 'a screen kept above the keyboard',
    language: () => <ScreenHost root={L.Text('a').topToolbar(false).keyboardAvoiding()} />,
    bloom: () => (
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={KEYBOARD_BEHAVIOR}>
        <Screen>
          <Text>a</Text>
        </Screen>
      </KeyboardAvoidingView>
    ),
  },
  {
    name: 'a screen kept above the keyboard, filled by Tailwind’s flex-1',
    language: () => <ScreenHost root={L.Text('a').topToolbar(false).keyboardAvoiding('1')} />,
    bloom: () => (
      <KeyboardAvoidingView
        style={{ flexGrow: 1, flexShrink: 1, flexBasis: '0%' }}
        behavior={KEYBOARD_BEHAVIOR}
      >
        <Screen>
          <Text>a</Text>
        </Screen>
      </KeyboardAvoidingView>
    ),
  },
  {
    name: 'a titled screen inside an app’s provider',
    language: () => <ScreenHost root={L.Text('a').title('Saved').provider(Dock)} />,
    bloom: () => (
      <Dock>
        <Screen topToolbar={<TopToolbar title="Saved" presentation="floating" />}>
          <Text>a</Text>
        </Screen>
      </Dock>
    ),
  },
  {
    // In chain order: the provider is outermost, the scope inside it.
    name: 'a dark screen inside an app’s provider, wrapped in chain order',
    language: () => (
      <ScreenHost root={L.Text('a').topToolbar(false).colorScope('dark').provider(Dock)} />
    ),
    bloom: () => (
      <Dock>
        <BloomColorScope mode="dark" asChild>
          <Screen>
            <Text>a</Text>
          </Screen>
        </BloomColorScope>
      </Dock>
    ),
  },
];

/** A `screen()` body's branch, as the route draws it. */
function Branch({ root }: { root: Child }) {
  return drawScreen(root);
}

/** An app's provider that takes props besides its children (Allo's ask provider). */
function Asking({ context, children }: { context: string; children?: ReactNode }) {
  return (
    <View testID="asking" accessibilityLabel={context}>
      {children}
    </View>
  );
}

const CALL_CONTROLS = { muted: true, onMutedChange: noop, onEndCall: noop };

/** A branch that is not a Screen: a surface of its own, and providers with props or none. */
const branches: ParityCase[] = [
  {
    name: 'a branch that is a surface of its own: a call screen with no Screen around it',
    language: () => (
      <Branch
        root={LCallScreen('Ana Restrepo', 'active', { controls: { onEndCall: noop } })
          .muted([true, noop])
          .title('Ignored')
          .ownScreen()}
      />
    ),
    bloom: () => <CallScreen name="Ana Restrepo" status="active" controls={CALL_CONTROLS} />,
  },
  {
    name: 'a surface of its own in a dark scope inside an app’s provider',
    language: () => (
      <Branch
        root={LCallScreen('Ana Restrepo', 'ringing', { controls: { onEndCall: noop } })
          .muted([true, noop])
          .colorScope('dark')
          .provider(Dock)
          .ownScreen()}
      />
    ),
    bloom: () => (
      <Dock>
        <BloomColorScope mode="dark" asChild>
          <CallScreen name="Ana Restrepo" status="ringing" controls={CALL_CONTROLS} />
        </BloomColorScope>
      </Dock>
    ),
  },
  {
    name: 'a branch that is a Screen beside it',
    language: () => <Branch root={L.Text('nobody').title('Call').ownScreen(false)} />,
    bloom: () => (
      <Screen topToolbar={<TopToolbar title="Call" presentation="floating" />}>
        <Text>nobody</Text>
      </Screen>
    ),
  },
  {
    name: 'a screen inside a provider with its props',
    language: () => (
      <ScreenHost root={L.Text('a').topToolbar(false).provider(Asking, { context: '2 unread' })} />
    ),
    bloom: () => (
      <Asking context="2 unread">
        <Screen>
          <Text>a</Text>
        </Screen>
      </Asking>
    ),
  },
  {
    name: 'a screen whose provider is undefined: none drawn',
    language: () => <ScreenHost root={L.Text('a').topToolbar(false).provider(undefined)} />,
    bloom: () => (
      <Screen>
        <Text>a</Text>
      </Screen>
    ),
  },
];

export const SCREEN_CASES: ParityCase[] = [
  ...branches,
  ...wrappers,
  ...scrollViews,
  ...insets,
  ...contentViews,
  ...topToolbars,
  ...screens,
  ...groups,
];
