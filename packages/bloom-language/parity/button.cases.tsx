import { Badge } from '@oxy.so/bloom/badge';
import { Button } from '@oxy.so/bloom/button';
import { Fab } from '@oxy.so/bloom/fab';
import { Loading } from '@oxy.so/bloom/loading';
import { Surface } from '@oxy.so/bloom/surface';
import { RiAddLine, RiArrowRightLine, RiHeart3Line, RiMoreFill } from '@oxy.so/bloom/icons';

import { NODE_DENSITIES } from '../src/generated/spec.generated';
import { ENUMS } from '../src/generated/spec-enums.generated';
import { identity } from '../src/glass';
import * as L from '../src/primitives';
import { toElement } from '../src/render';
import { type ParityCase, Themed } from './support/cases';

const onPress = () => {};

const matrix: ParityCase[] = (['solid', 'subtle', 'outline', 'plain'] as const).flatMap((style) =>
  ENUMS.tone.map((tone) => ({
    name: `${style} ${tone}`,
    language: () => toElement(L.Button(L.Text('Save')).style(style).tint(tone).onPress(onPress)),
    bloom: () => (
      <Button appearance={style} tone={tone} onPress={onPress}>
        Save
      </Button>
    ),
  })),
);

const sizes: ParityCase[] = ENUMS.controlSize
  .filter((size) => size !== 'xl')
  .map((size) => ({
    name: `size ${size}`,
    language: () => toElement(L.Button(L.Icon(RiHeart3Line), L.Text('Like')).size(size)),
    bloom: () => (
      <Button size={size} leadingIcon={RiHeart3Line}>
        Like
      </Button>
    ),
  }));

const content: ParityCase[] = [
  {
    name: 'a light painted by the control behind its label',
    language: () => toElement(L.Button(L.Text('Ask Alia')).decoration(L.Text('light'))),
    bloom: () => <Button decoration={toElement(L.Text('light'))}>Ask Alia</Button>,
  },
  {
    name: 'a trailing icon',
    language: () => toElement(L.Button(L.Text('Next'), L.Icon(RiArrowRightLine))),
    bloom: () => <Button trailingIcon={RiArrowRightLine}>Next</Button>,
  },
  {
    name: 'leading and trailing icons',
    language: () =>
      toElement(L.Button(L.Icon(RiHeart3Line), L.Text('Saved'), L.Icon(RiArrowRightLine))),
    bloom: () => (
      <Button leadingIcon={RiHeart3Line} trailingIcon={RiArrowRightLine}>
        Saved
      </Button>
    ),
  },
  {
    name: 'icon only, circle',
    language: () =>
      toElement(L.Button(L.Icon(RiMoreFill)).style('subtle').shape('circle').label('More')),
    bloom: () => (
      <Button appearance="subtle" leadingIcon={RiMoreFill} iconOnly accessibilityLabel="More" />
    ),
  },
  {
    name: 'icon only, pill',
    language: () => toElement(L.Button(L.Icon(RiMoreFill)).shape('pill').label('More')),
    bloom: () => <Button leadingIcon={RiMoreFill} iconOnly wide accessibilityLabel="More" />,
  },
  {
    name: 'a glyph in its own ink',
    language: () =>
      toElement(L.Button(L.Icon(RiHeart3Line).foreground('error')).shape('circle').label('Like')),
    bloom: () => (
      <Themed>
        {(c) => (
          <Button
            icon={<RiHeart3Line width={20} height={20} fill={c.error} />}
            accessibilityLabel="Like"
          />
        )}
      </Themed>
    ),
  },
  {
    // Mention's post menu: a 28pt glyph on a large icon button.
    name: 'a glyph of its own size',
    language: () =>
      toElement(
        L.Button(L.Icon(RiMoreFill))
          .style('plain')
          .size('lg')
          .shape('circle')
          .iconSize('xl')
          .label('More'),
      ),
    bloom: () => (
      <Button
        appearance="plain"
        size="lg"
        leadingIcon={RiMoreFill}
        iconOnly
        iconSize={28}
        accessibilityLabel="More"
      />
    ),
  },
  {
    name: 'a press that goes no further',
    language: () => toElement(L.Button(L.Text('Accept')).stopPropagation().onPress(onPress)),
    bloom: () => (
      <Button stopPropagation onPress={onPress}>
        Accept
      </Button>
    ),
  },
  {
    name: 'a trigger that says it is open',
    language: () =>
      toElement(
        L.Button(L.Icon(RiMoreFill))
          .shape('circle')
          .label('Menu')
          .accessibilityState({ expanded: true }),
      ),
    bloom: () => (
      <Button leadingIcon={RiMoreFill} iconOnly accessibilityLabel="Menu" aria-expanded />
    ),
  },
  {
    // Mention's composer toolbar: an ink of a role at rest and under the pointer, no spinner.
    name: 'an ink of its own at rest and under the pointer, and no spinner while loading',
    language: () =>
      toElement(
        L.Button(L.Icon(RiMoreFill))
          .style('plain')
          .shape('circle')
          .label('More')
          .foreground('error')
          .hoverForeground('error')
          .loading(true)
          .loadingIndicator(null),
      ),
    bloom: () => (
      <Themed>
        {(c) => (
          <Button
            appearance="plain"
            leadingIcon={RiMoreFill}
            iconOnly
            accessibilityLabel="More"
            color={c.error}
            hoverColor={c.error}
            loading
            loadingIndicator={null}
          />
        )}
      </Themed>
    ),
  },
  {
    name: 'a view before its label',
    language: () => toElement(L.Button(L.Badge(1), L.Text('Ask'))),
    bloom: () => <Button leading={<Badge content={1} />}>Ask</Button>,
  },
  // Content that is a view is the button's children as drawn (Mention's privacy rows).
  {
    name: 'a spinner as its content',
    language: () =>
      toElement(
        L.Button(L.Loading().style('inline').size('sm'))
          .size('sm')
          .style('subtle')
          .tint('neutral')
          .label('Ana'),
      ),
    bloom: () => (
      <Button size="sm" appearance="subtle" tone="neutral" accessibilityLabel="Ana">
        <Loading variant="inline" size="sm" />
      </Button>
    ),
  },
  {
    // Mention's compose toolbar: the location control while it locates, its spinner in Bloom's 36pt square.
    name: 'a circle around one view (a busy spinner) is an icon button',
    language: () =>
      toElement(
        L.Button(L.Group(L.Loading().style('inline').size('sm')))
          .style('plain')
          .tint('neutral')
          .shape('circle')
          .iconSize('md')
          .label('Location')
          .onPress(onPress),
      ),
    bloom: () => (
      <Button
        appearance="plain"
        tone="neutral"
        iconOnly
        iconSize={20}
        accessibilityLabel="Location"
        onPress={onPress}
      >
        {() => <Loading variant="inline" size="sm" />}
      </Button>
    ),
  },
  {
    name: 'a glyph as its content, in a group',
    language: () =>
      toElement(
        L.Button(L.Group(L.Icon(RiHeart3Line).size('22').foreground('primary')))
          .size('sm')
          .label('Add'),
      ),
    bloom: () => (
      <Themed>
        {(c) => (
          <Button size="sm" accessibilityLabel="Add">
            <RiHeart3Line width={22} height={22} fill={c.primary} />
          </Button>
        )}
      </Themed>
    ),
  },
];

/**
 * Mention's compose toolbar: a glyph as the button's content in the ink Bloom
 * hands its render function (`(color) => glyph`), at rest, active, invalid,
 * busy and disabled, as a circle of Bloom's 20pt glyph.
 */
const handed: ParityCase[] = (
  [
    ['rest', undefined, false, false],
    ['active', 'primary', false, false],
    ['invalid', 'error', false, false],
    ['busy', undefined, true, false],
    ['disabled', undefined, false, true],
  ] as const
).map(([state, ink, busy, disabled]) => ({
  name: `a glyph in the ink Bloom hands it (${state})`,
  language: () =>
    toElement(
      L.Button(L.Group(L.Icon(RiHeart3Line)))
        .style('plain')
        .tint('neutral')
        .shape('circle')
        .iconSize('md')
        .label('Link')
        .onPress(onPress)
        .disabled(disabled)
        .loading(busy)
        .loadingIndicator(null)
        .foreground(ink)
        .hoverForeground(ink),
    ),
  bloom: () => (
    <Themed>
      {(c) => (
        <Button
          appearance="plain"
          tone="neutral"
          iconOnly
          iconSize={20}
          accessibilityLabel="Link"
          onPress={onPress}
          disabled={disabled}
          loading={busy}
          loadingIndicator={null}
          color={ink === undefined ? undefined : c[ink]}
          hoverColor={ink === undefined ? undefined : c[ink]}
        >
          {(color: string) => <RiHeart3Line width={20} height={20} fill={color} />}
        </Button>
      )}
    </Themed>
  ),
}));

const states: ParityCase[] = [
  {
    name: 'loading',
    language: () => toElement(L.Button(L.Text('Send')).loading()),
    bloom: () => <Button loading>Send</Button>,
  },
  {
    name: 'disabled',
    language: () => toElement(L.Button(L.Text('Send')).disabled().onPress(onPress)),
    bloom: () => (
      <Button disabled onPress={onPress}>
        Send
      </Button>
    ),
  },
  ...[true, false].map((pressed) => ({
    name: `a toggle, ${pressed ? 'on' : 'off'}`,
    language: () =>
      toElement(L.Button(L.Text('Bold')).style('subtle').pressed(pressed).onPress(onPress)),
    bloom: () => (
      <Button appearance="subtle" pressed={pressed} onPress={onPress}>
        Bold
      </Button>
    ),
  })),
  {
    name: 'a link',
    language: () => toElement(L.Button(L.Text('Docs')).style('plain').link('https://oxy.so/docs')),
    bloom: () => (
      <Button appearance="plain" href="https://oxy.so/docs">
        Docs
      </Button>
    ),
  },
  {
    name: 'one line, underlined',
    language: () =>
      toElement(L.Button(L.Text('A label long enough to cut')).style('plain').lines(1).underline()),
    bloom: () => (
      <Button appearance="plain" numberOfLines={1} underline="rest">
        A label long enough to cut
      </Button>
    ),
  },
  {
    name: 'named, with a hint and an id',
    language: () =>
      toElement(
        L.Button(L.Text('Delete'))
          .tint('danger')
          .label('Delete the post')
          .hint('It cannot be undone')
          .testID('delete')
          .onPress(onPress),
      ),
    bloom: () => (
      <Button
        tone="danger"
        accessibilityLabel="Delete the post"
        accessibilityHint="It cannot be undone"
        testID="delete"
        onPress={onPress}
      >
        Delete
      </Button>
    ),
  },
];

const leftovers: ParityCase[] = [
  {
    name: 'a paired fill and label from roles',
    language: () =>
      toElement(L.Button(L.Text('Continue')).colors('primary', 'onPrimary').onPress(onPress)),
    bloom: () => (
      <Themed>
        {(colors) => (
          <Button
            colors={{ background: colors.primary, foreground: colors.primaryForeground }}
            onPress={onPress}
          >
            Continue
          </Button>
        )}
      </Themed>
    ),
  },
  ...ENUMS.linkTone.map((tone) => ({
    name: `link tone ${tone}`,
    language: () =>
      toElement(L.Button(L.Text('Terms')).style('plain').linkTone(tone).onPress(onPress)),
    bloom: () => (
      <Button appearance="plain" linkTone={tone} onPress={onPress}>
        Terms
      </Button>
    ),
  })),
  {
    name: 'inverted',
    language: () => toElement(L.Button(L.Text('Join')).inverted().onPress(onPress)),
    bloom: () => (
      <Button inverted onPress={onPress}>
        Join
      </Button>
    ),
  },
  ...NODE_DENSITIES.button.map((density) => ({
    name: `density ${density}`,
    language: () => toElement(L.Button(L.Text('Edit')).density(density)),
    bloom: () => <Button density={density}>Edit</Button>,
  })),
  {
    name: 'an icon button that fits its content',
    language: () => toElement(L.Button(L.Icon(RiMoreFill)).shape('fit').label('More')),
    bloom: () => <Button leadingIcon={RiMoreFill} grow accessibilityLabel="More" />,
  },
  {
    name: 'a group, vertical, separated, at a size',
    language: () =>
      toElement(
        L.ButtonGroup(L.Button(L.Text('Day')), L.Button(L.Text('Week')))
          .axis('vertical')
          .separated()
          .size('sm')
          .label('Range'),
      ),
    bloom: () => (
      <Button.Group orientation="vertical" separated size="sm" accessibilityLabel="Range">
        <Button>Day</Button>
        <Button>Week</Button>
      </Button.Group>
    ),
  },
  {
    name: 'a group without dividers',
    language: () =>
      toElement(
        L.ButtonGroup(L.Button(L.Text('Bold')), L.Button(L.Text('Italic'))).dividers(false),
      ),
    bloom: () => (
      <Button.Group dividers={false}>
        <Button>Bold</Button>
        <Button>Italic</Button>
      </Button.Group>
    ),
  },
  {
    name: 'a group on glass: the lens group',
    language: () =>
      toElement(L.ButtonGroup(L.Button(L.Text('Back')), L.Button(L.Text('Next'))).glass()),
    bloom: () => (
      <Button.Group material="lens">
        <Button>Back</Button>
        <Button>Next</Button>
      </Button.Group>
    ),
  },
];

/** A button's box as an app's `style` writes it: Bloom's `style` is the button's outer box. */
const boxed: ParityCase[] = [
  {
    name: 'a style placing the button: self alignment and a margin',
    language: () =>
      toElement(L.Button(L.Text('Follow')).alignSelf('start').margin('top', 'sm').onPress(onPress)),
    bloom: () => (
      <Button style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={onPress}>
        Follow
      </Button>
    ),
  },
  {
    name: 'a style sizing the button: full width and a height',
    language: () =>
      toElement(L.Button(L.Text('Sign in')).frame({ width: 'full', height: '48' }).corner('full')),
    // `full` is 9999, which rounds a button as an app's 999 does.
    bloom: () => <Button style={{ width: '100%', height: 48, borderRadius: 9999 }}>Sign in</Button>,
  },
];

/**
 * `FAB`: Bloom's `Fab`, its glyph an `Icon` child and its extended label a
 * `Text` one. By default on glass, tinted with the accent (the theme's
 * primary, Apple's `glassProminent`), in its shape: the glass takes the corner
 * of its silhouette at its diameter (a 50pt `md` FAB here). With no glass
 * (`identity`), Bloom's own solid FAB, as an app's `<Fab>` draws it.
 */
const fabs: ParityCase[] = [
  {
    // A squircle by default, Bloom `Fab`'s own: its glass takes the 28% corner.
    name: 'a FAB: a squircle on glass tinted with the accent',
    language: () => toElement(L.FAB(L.Icon(RiAddLine)).label('Create').onPress(onPress)),
    bloom: () => (
      <Themed>
        {(c) => (
          <Surface fill={c.primary} radius={14} cornerCurve="smooth">
            <Fab icon={RiAddLine} accessibilityLabel="Create" material="shared" onPress={onPress} />
          </Surface>
        )}
      </Themed>
    ),
  },
  {
    name: 'a circle FAB: its glass is the capsule',
    language: () =>
      toElement(L.FAB(L.Icon(RiAddLine)).shape('circle').label('Create').onPress(onPress)),
    bloom: () => (
      <Themed>
        {(c) => (
          <Surface fill={c.primary}>
            <Fab
              icon={RiAddLine}
              shape="circle"
              accessibilityLabel="Create"
              material="shared"
              onPress={onPress}
            />
          </Surface>
        )}
      </Themed>
    ),
  },
  ...(['rounded', 'squircle'] as const).map((shape) => ({
    name: `a ${shape} FAB: its glass takes its corner`,
    language: () =>
      toElement(L.FAB(L.Icon(RiAddLine)).shape(shape).label('Create').onPress(onPress)),
    bloom: () => (
      <Themed>
        {(c) => (
          <Surface
            fill={c.primary}
            radius={14}
            cornerCurve={shape === 'squircle' ? 'smooth' : 'round'}
          >
            <Fab
              icon={RiAddLine}
              shape={shape}
              accessibilityLabel="Create"
              material="shared"
              onPress={onPress}
            />
          </Surface>
        )}
      </Themed>
    ),
  })),
  {
    // Mention's feeds and saved pages: the page's own action.
    name: 'a FAB with its glyph and name',
    language: () =>
      toElement(
        L.FAB(L.Icon(RiAddLine)).size('md').label('Create feed').onPress(onPress).glass(identity),
      ),
    bloom: () => (
      <Fab size="md" icon={RiAddLine} accessibilityLabel="Create feed" onPress={onPress} />
    ),
  },
  {
    name: 'an extended FAB, collapsed',
    language: () =>
      toElement(
        L.FAB(L.Icon(RiAddLine), L.Text('Compose'))
          .collapsed(true)
          .onPress(onPress)
          .glass(identity),
      ),
    bloom: () => <Fab icon={RiAddLine} label="Compose" collapsed onPress={onPress} />,
  },
];

export const BUTTON_CASES: ParityCase[] = [
  ...fabs,
  ...boxed,
  ...matrix,
  ...sizes,
  ...content,
  ...states,
  ...handed,
  ...leftovers,
];
