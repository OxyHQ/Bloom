/**
 * @jest-environment jsdom
 */
// The DOM renderer's runtime (ADR 0004, `@oxy.so/bloom-language/dom`): signals and their timing,
// branches and keyed lists, mounting and disposal, the first nodes and modifiers.

import {
  BottomSheet,
  m$manualActivation,
  m$maxHeightRatio,
  m$maxWidth,
  m$presentationCornerRadius,
  m$scrollable,
  m$sizing,
  Button,
  contentInsets,
  defineEnvironment,
  $derive,
  Dialog,
  $each,
  $effect,
  $env,
  environmentValues,
  GroupedSection,
  GroupedSectionItem,
  HStack,
  Item,
  Menu,
  Section,
  Divider,
  EdgeScrim,
  m$checked,
  m$decoration,
  m$color,
  m$frame,
  m$aspectRatio,
  m$tracking,
  m$textCase,
  m$destructive,
  m$keepOpen,
  m$sheet,
  $switch,
  $provide,
  m$topToolbar,
  m$toolbar,
  TopToolbar,
  m$glassID,
  m$glassTransition,
  m$detached,
  m$onDismissAttempt,
  m$selection,
  m$tag,
  m$title,
  m$caption,
  Loading,
  m$anchor,
  m$background,
  m$border,
  m$corner,
  m$sticky,
  m$zIndex,
  m$disabled,
  m$font,
  m$leading,
  m$leadingView,
  m$lines,
  m$description,
  m$descriptionLines,
  m$value,
  m$chevron,
  m$weight,
  m$textAlign,
  m$monospacedDigit,
  m$dismissOnBackdrop,
  m$label,
  m$accessibilityHidden,
  m$onDismissed,
  m$dialog,
  m$presentAt,
  m$message,
  m$illustration,
  m$buttons,
  m$onPress,
  m$padding,
  m$presented,
  m$rotation,
  m$rotation3DEffect,
  m$offset,
  m$scale,
  m$size,
  m$trailing,
  m$wrapControl,
  m$separator,
  mount,
  $observe,
  $observed,
  Observable,
  $onChange,
  openURLAction,
  $r,
  safeAreaInsets,
  screenInsets,
  SettingsSelect,
  $signal,
  $task,
  Text,
  Toggle,
  VStack,
} from '../index';
import type { Observation } from '../index';
import { STYLESHEET } from '../styles.generated';
import type { BloomElement } from '../nodes';

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function host(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

describe('signals', () => {
  test('a write updates the text that reads it, once per flush', async () => {
    const [count, setCount] = $signal(0);
    let runs = 0;
    const root = host();
    mount(
      () =>
        Text(
          $r(() => {
            runs += 1;
            return `n=${count()}`;
          }),
        ),
      root,
    );
    expect(root.textContent).toBe('n=0');
    setCount(1);
    setCount(2);
    expect(root.textContent).toBe('n=0');
    await flush();
    expect(root.textContent).toBe('n=2');
    expect(runs).toBe(2);
  });

  test('a derived value is computed again only when what it reads changes', async () => {
    const [a, setA] = $signal(1);
    const [b, setB] = $signal(10);
    let computed = 0;
    const root = host();
    mount(() => {
      const sum = $derive(() => {
        computed += 1;
        return a() + 1;
      });
      return Text($r(() => `${sum()} ${b()}`));
    }, root);
    expect(root.textContent).toBe('2 10');
    setB(11);
    await flush();
    expect(root.textContent).toBe('2 11');
    expect(computed).toBe(1);
    setA(5);
    await flush();
    expect(root.textContent).toBe('6 11');
    expect(computed).toBe(2);
  });

  test('.onChange runs after a change by ==, with the old and new value, not on the first', async () => {
    const [value, setValue] = $signal({ n: 1 });
    const calls: [number, number][] = [];
    mount(() => {
      $onChange(
        () => value(),
        (x, y) => x.n === y.n,
        (old, next) => {
          calls.push([old.n, next.n]);
        },
      );
      return null;
    }, host());
    await flush();
    expect(calls).toEqual([]);
    setValue({ n: 1 });
    await flush();
    expect(calls).toEqual([]);
    setValue({ n: 2 });
    await flush();
    expect(calls).toEqual([[1, 2]]);
  });

  test('a .task starts after the view is drawn and is aborted when it goes away', async () => {
    const seen: { signal?: AbortSignal } = {};
    let drawn = false;
    const root = host();
    const dispose = mount(() => {
      $task(async (s) => {
        drawn = root.textContent === 'here';
        seen.signal = s;
      });
      return Text('here');
    }, root);
    await flush();
    expect(drawn).toBe(true);
    expect(seen.signal?.aborted).toBe(false);
    dispose();
    expect(seen.signal?.aborted).toBe(true);
    expect(root.textContent).toBe('');
  });

  test('an effect with deps runs again only when they change, its cleanup first', async () => {
    const [id, setId] = $signal('a');
    const [other, setOther] = $signal(0);
    const log: string[] = [];
    mount(() => {
      $effect(
        () => {
          log.push(`run ${id()} ${other()}`);
          return () => log.push('cleanup');
        },
        () => [id()],
      );
      return null;
    }, host());
    await flush();
    setOther(1);
    await flush();
    setId('b');
    await flush();
    expect(log).toEqual(['run a 0', 'cleanup', 'run b 1']);
  });
});

describe('branches and lists', () => {
  test('unmounts the active arm before children read a cleared selection', async () => {
    const [selection, select] = $signal<{ id: string } | undefined>({ id: 'first' });
    const parent = host();
    mount(() => {
      const item = $derive(selection);
      return $switch(
        () => (item() ? 0 : 1),
        [() => Text($r(() => item()!.id)), () => Text('empty')],
      );
    }, parent);
    select({ id: 'second' });
    await flush();
    expect(parent.textContent).toBe('second');
    select(undefined);
    await flush();
    expect(parent.textContent).toBe('empty');
  });

  test('a branch is built again only when its arm changes, and its effects go with it', async () => {
    const [n, setN] = $signal(1);
    const built: string[] = [];
    const disposed: string[] = [];
    const arm = (name: string) => () => {
      built.push(name);
      $task(async (s) => {
        s.addEventListener('abort', () => disposed.push(name));
      });
      return Text(name);
    };
    const root = host();
    mount(() => VStack($switch(() => (n() > 0 ? 0 : 1), [arm('positive'), arm('other')])), root);
    await flush();
    setN(2);
    await flush();
    expect(built).toEqual(['positive']);
    setN(-1);
    await flush();
    expect(built).toEqual(['positive', 'other']);
    expect(disposed).toEqual(['positive']);
    expect(root.textContent).toBe('other');
  });

  test('a keyed list keeps a row by its key, moves it, and gives it the item new value', async () => {
    type Row = { id: string; title: string };
    const [rows, setRows] = $signal<Row[]>([
      { id: 'a', title: 'A' },
      { id: 'b', title: 'B' },
      { id: 'c', title: 'C' },
    ]);
    let builds = 0;
    const root = host();
    mount(
      () =>
        VStack(
          $each(
            () => rows(),
            (row) => {
              builds += 1;
              return Text($r(() => row().title));
            },
            (row) => row().id,
          ),
        ),
      root,
    );
    const spans = () => [...root.querySelectorAll('span')];
    const [a, b, c] = spans();
    expect(root.textContent).toBe('ABC');
    setRows([
      { id: 'c', title: 'C' },
      { id: 'a', title: 'A2' },
      { id: 'd', title: 'D' },
    ]);
    await flush();
    expect(root.textContent).toBe('CA2D');
    expect(spans()[0]).toBe(c);
    expect(spans()[1]).toBe(a);
    expect(spans().includes(b as HTMLSpanElement)).toBe(false);
    expect(builds).toBe(4);
  });
});

describe('nodes and modifiers', () => {
  test('hides decorative text from assistive technology without hiding it from sight', async () => {
    const [hidden, setHidden] = $signal(true);
    const root = host();
    const dispose = mount(() => m$accessibilityHidden(Text('Decorative emoji'), hidden), root);
    const text = root.firstElementChild!;
    expect(text.getAttribute('aria-hidden')).toBe('true');
    expect(text.hasAttribute('hidden')).toBe(false);
    setHidden(false);
    await flush();
    expect(root.firstElementChild).toBe(text);
    expect(text.hasAttribute('aria-hidden')).toBe(false);
    dispose();
  });

  test('a toggle reads its binding where it is drawn and writes through its setter', async () => {
    const [on, setOn] = $signal(false);
    const root = host();
    mount(() => Toggle([on, setOn]), root);
    const button = root.querySelector('[role=switch]') as HTMLButtonElement;
    expect(button.getAttribute('aria-checked')).toBe('false');
    button.click();
    await flush();
    expect(on()).toBe(true);
    expect(button.getAttribute('aria-checked')).toBe('true');
  });

  test("a group's caption is the note under its rows, hidden when empty", async () => {
    const [note, setNote] = $signal<string | null>('Select the default quality.');
    const root = host();
    const dispose = mount(
      () => m$caption(m$title(GroupedSection(GroupedSectionItem('Standard')), 'Quality'), note),
      root,
    );
    const section = root.querySelector('.bl-section')!;
    const caption = section.querySelector('.bl-section-caption') as HTMLElement;
    expect(caption.textContent).toBe('Select the default quality.');
    expect(caption.hidden).toBe(false);
    expect(section.lastElementChild).toBe(caption);
    expect(caption.previousElementSibling?.classList.contains('bl-grouped')).toBe(true);
    setNote(null);
    await flush();
    expect(caption.hidden).toBe(true);
    dispose();
  });

  test('changing the group separator keeps its rows mounted', async () => {
    const [mode, setMode] = $signal<'line' | 'space' | 'none'>('line');
    const root = host();
    const dispose = mount(
      () =>
        m$separator(GroupedSection(GroupedSectionItem('First'), GroupedSectionItem('Last')), mode),
      root,
    );
    const group = root.querySelector('.bl-grouped')!;
    const last = group.lastElementChild;
    for (const value of ['line', 'none', 'space'] as const) {
      setMode(value);
      await flush();
      expect(group.getAttribute('data-bl-separator')).toBe(value);
      expect(group.lastElementChild).toBe(last);
    }
    dispose();
  });

  test('wrapping the control changes its layout and preserves its own hit target', async () => {
    const [on, setOn] = $signal(false);
    const [wraps, setWraps] = $signal(true);
    const root = host();
    mount(
      () => m$trailing(m$wrapControl(GroupedSectionItem('Likes'), wraps), Toggle([on, setOn])),
      root,
    );
    const row = root.firstElementChild as HTMLElement;
    expect(row.classList.contains('bl-item-wraps')).toBe(true);
    expect(row.hasAttribute('aria-label')).toBe(false);
    (root.querySelector('.bl-item-title') as HTMLElement).click();
    await flush();
    expect(on()).toBe(false);
    (row.querySelector('[role=switch]') as HTMLElement).click();
    setWraps(false);
    await flush();
    expect(on()).toBe(true);
    expect(row.classList.contains('bl-item-wraps')).toBe(false);
  });

  test('a settings row orders its slots and updates its name, value and line limits in place', async () => {
    const [title, setTitle] = $signal('Phone');
    const [value, setValue] = $signal('Android');
    const [lines, setLines] = $signal(2);
    const [explicitChevron, setChevron] = $signal(false);
    let presses = 0;
    const root = host();
    mount(() => {
      const row = m$onPress(GroupedSectionItem(title), () => {
        presses++;
      });
      m$trailing(row, Text('End'));
      m$value(row, value);
      m$leadingView(row, Text('Start'));
      m$description(row, 'System settings');
      m$lines(row, lines);
      m$descriptionLines(row, 0);
      return row;
    }, root);
    const row = root.firstElementChild as BloomElement;
    expect([...row.children].map((child) => child.classList.item(0))).toEqual([
      'bl-item-leading',
      'bl-item-text',
      'bl-item-value',
      'bl-item-trailing',
      'bl-item-chevron',
    ]);
    expect(row.getAttribute('role')).toBe('button');
    expect(row.getAttribute('aria-label')).toBe('Phone');
    expect(row.getAttribute('aria-valuetext')).toBe('Android');
    expect(row.style.getPropertyValue('--bl-item-title-lines')).toBe('2');
    expect(row.classList.contains('bl-item-description-unlimited')).toBe(true);
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(presses).toBe(1);
    setTitle('Updated');
    setValue('');
    setLines(0);
    await flush();
    expect(row.getAttribute('aria-label')).toBe('Updated');
    expect(row.hasAttribute('aria-valuetext')).toBe(false);
    expect((row.querySelector('.bl-item-value') as HTMLElement).hidden).toBe(true);
    expect(row.classList.contains('bl-item-title-unlimited')).toBe(true);
    const labelled = host();
    mount(
      () =>
        m$onPress(
          m$label(m$chevron(GroupedSectionItem(title), explicitChevron), 'Details'),
          () => {},
        ),
      labelled,
    );
    expect(labelled.firstElementChild?.getAttribute('aria-label')).toBe('Details');
    expect(labelled.querySelector('.bl-item-chevron')).toBeNull();
    setChevron(true);
    await flush();
    expect(labelled.querySelector('.bl-item-chevron')).toBeTruthy();
  });

  test('a padding after a paint is outside it: the painted element is wrapped', () => {
    const root = host();
    mount(() => m$padding(m$background(Text('x'), 'card'), 'md'), root);
    const outer = root.firstElementChild as HTMLElement;
    const inner = outer.firstElementChild as HTMLElement;
    expect(outer.style.paddingTop).toBe('12px');
    expect(inner.style.backgroundColor).toBe('var(--card)');
    expect(inner.style.paddingTop).toBe('');
  });

  test('the surface roles read what the surface publishes: its fill, the level above it', () => {
    const root = host();
    mount(
      () =>
        HStack(
          m$background(Text('fill'), 'surfaceFill'),
          m$background(Text('raised'), 'raisedFill'),
        ),
      root,
    );
    const [fill, raised] = Array.from(root.firstElementChild?.children ?? []) as HTMLElement[];
    // Unpublished, the page's: its background, and its card (as Bloom's Card fills one on the page).
    expect(fill?.style.backgroundColor).toBe('var(--bloom-surface, var(--bloom-page))');
    expect(raised?.style.backgroundColor).toBe('var(--bloom-surface-raised, var(--card))');
  });

  test('a turn is CSS’s rotate in degrees, a token’s or computed, about its anchor', async () => {
    const [angle, setAngle] = $signal(30);
    const root = host();
    mount(
      () =>
        VStack(
          m$rotation(Text('tail'), '45'),
          m$rotation(Text('chevron'), 'quarter'),
          m$anchor(m$rotation(Text('dial'), angle), 'top-leading'),
        ),
      root,
    );
    const [tail, chevron, dial] = Array.from(root.querySelectorAll('span, p, div')).filter(
      (e) => (e as HTMLElement).textContent && (e as HTMLElement).style.getPropertyValue('rotate'),
    ) as HTMLElement[];
    expect(tail?.style.getPropertyValue('rotate')).toBe('45deg');
    expect(chevron?.style.getPropertyValue('rotate')).toBe('90deg');
    expect(dial?.style.getPropertyValue('rotate')).toBe('30deg');
    expect(dial?.style.getPropertyValue('transform-origin')).toBe('top left');
    setAngle(-12.5);
    await flush();
    expect(dial?.style.getPropertyValue('rotate')).toBe('-12.5deg');
  });

  test('a turn in depth is a perspective and a rotate3d about its anchor, after the offset, and follows its values', async () => {
    const [turn, setTurn] = $signal(48);
    const [shift, setShift] = $signal(0);
    const root = host();
    mount(
      () =>
        VStack(
          m$rotation3DEffect(Text('flat'), 30, [1, 0, 0]),
          m$anchor(
            m$offset(
              m$rotation3DEffect(Text('drum'), turn, [0, 1, 0], 850) as never,
              $r(() => ({ x: shift(), y: 0 })) as never,
            ),
            'leading',
          ),
        ),
      root,
    );
    const [flat, drum] = Array.from(root.querySelectorAll('span, p, div')).filter(
      (e) => (e as HTMLElement).textContent && (e as HTMLElement).style.transform,
    ) as HTMLElement[];
    // No perspective: the turn is flat.
    expect(flat?.style.transform).toBe('rotate3d(1, 0, 0, 30deg)');
    expect(drum?.style.transform).toBe(
      'translate(0px, 0px) perspective(850px) rotate3d(0, 1, 0, 48deg)',
    );
    expect(drum?.style.getPropertyValue('transform-origin')).toBe('left');
    setTurn(-48);
    setShift(-120);
    await flush();
    // The offset stays first and the turn after it, each with its own functions, so a transition plays them pairwise.
    expect(drum?.style.transform).toBe(
      'translate(-120px, 0px) perspective(850px) rotate3d(0, 1, 0, -48deg)',
    );
  });

  test('a scale is CSS’s scale, a token’s or computed, composing with a turn', async () => {
    const [factor, setFactor] = $signal(1.5);
    const root = host();
    mount(
      () =>
        VStack(
          m$scale(Text('swell'), 'swell'),
          m$rotation(m$scale(Text('both'), 'pressed'), 'quarter'),
          m$scale(Text('live'), factor),
        ),
      root,
    );
    const scaled = Array.from(root.querySelectorAll('span, p, div')).filter(
      (e) => (e as HTMLElement).textContent && (e as HTMLElement).style.getPropertyValue('scale'),
    ) as HTMLElement[];
    const [swell, both, live] = scaled;
    expect(swell?.style.getPropertyValue('scale')).toBe('1.2');
    expect(both?.style.getPropertyValue('scale')).toBe('0.98');
    expect(both?.style.getPropertyValue('rotate')).toBe('90deg');
    expect(live?.style.getPropertyValue('scale')).toBe('1.5');
    setFactor(2);
    await flush();
    expect(live?.style.getPropertyValue('scale')).toBe('2');
  });

  test('a pressable that is not a native control is focusable and pressed by Enter', () => {
    let presses = 0;
    const root = host();
    mount(
      () =>
        m$onPress(VStack(Text('row')), () => {
          presses += 1;
        }),
      root,
    );
    const row = root.firstElementChild as HTMLElement;
    expect(row.tabIndex).toBe(0);
    expect(row.getAttribute('role')).toBe('button');
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(presses).toBe(1);
  });
});

let greetings = 0;
function Greeting(props: { name: string }) {
  greetings += 1;
  return Text($r(() => `Hello ${props.name}`));
}

describe('.corner', () => {
  test("`.infinite` is the view's infinite radius, as React's INFINITE_RADIUS; a token its points", () => {
    const root = host();
    const dispose = mount(
      () => VStack(m$corner(Text('chip'), 'infinite'), m$corner(Text('card'), 'lg')),
      root,
    );
    const [chip, card] = [...root.querySelectorAll('.bl-text')] as HTMLElement[];
    expect(chip!.style.borderRadius).toBe('calc(infinity * 1px)');
    expect(card!.style.borderRadius).toBe('16px');
    dispose();
  });
});

describe('.sticky and .zIndex', () => {
  test('a sticky view is marked with its edge, and the stylesheet holds it there (the top by default)', () => {
    const root = host();
    const dispose = mount(
      () => VStack(m$sticky(Text('bar')), m$sticky(Text('foot'), 'bottom')),
      root,
    );
    const [bar, foot] = [...root.querySelectorAll('.bl-text')] as HTMLElement[];
    // `[data-sticky="top"|"bottom"]` in `nodes.css` holds it where the chrome ends (`--bl-chrome-top`: the frame's gap and the top toolbar's own height, right under
    // the bar), else at the edge of the panel it is in (`--bl-frame-*`), at the window's own (0) where it is not in one: ONE rule, the list's pinned rows have it too.
    expect(bar!.getAttribute('data-sticky')).toBe('top');
    expect(foot!.getAttribute('data-sticky')).toBe('bottom');
    expect(bar!.style.position).toBe('');
    expect(foot!.style.position).toBe('');
    dispose();
  });

  test("a node's own `.sticky` (a shell's panel) takes it, with no inline position", () => {
    const root = host();
    const seen: unknown[] = [];
    const dispose = mount(() => {
      const panel = Text('panel') as BloomElement;
      panel.$own = { ...panel.$own, sticky: (edge: unknown) => seen.push(edge) };
      return VStack(m$sticky(panel, 'bottom'));
    }, root);
    const panel = root.querySelector('.bl-text') as HTMLElement;
    expect(seen).toEqual(['bottom']);
    expect(panel.style.position).toBe('');
    expect(panel.style.bottom).toBe('');
    dispose();
  });

  test("a z-index is a level of Bloom's scale by name, a number, or auto; it follows its value", async () => {
    const root = host();
    const [level, setLevel] = $signal<string | number>('floating');
    const dispose = mount(
      () =>
        VStack(
          m$zIndex(
            Text('raised'),
            $r(() => level()),
          ),
          m$zIndex(Text('under'), -1),
          m$zIndex(Text('auto'), 'auto'),
        ),
      root,
    );
    const [raised, under, auto] = [...root.querySelectorAll('.bl-text')] as HTMLElement[];
    expect(raised!.style.zIndex).toBe('10');
    expect(under!.style.zIndex).toBe('-1');
    expect(auto!.style.zIndex).toBe('auto');
    setLevel('dropdown');
    await flush();
    expect(raised!.style.zIndex).toBe('40');
    setLevel(3);
    await flush();
    expect(raised!.style.zIndex).toBe('3');
    dispose();
  });
});

describe('the environment', () => {
  test('a value set around what a chain holds reaches a view inside, and its writes', async () => {
    const Density = defineEnvironment('density', 'regular');
    const [compact, setCompact] = $signal(false);
    const label = () => {
      const density = $env(Density);
      return Text($r(() => `density ${density()}`));
    };
    const root = host();
    mount(
      () =>
        VStack(
          label(),
          VStack(
            ...$provide(
              [[Density, $r(() => (compact() ? 'compact' : 'comfortable'))]] as const,
              () => [label(), $switch(() => (compact() ? 0 : 1), [() => label(), () => null])],
            ),
          ),
        ),
      root,
    );
    expect(root.textContent).toBe('density regulardensity comfortable');
    setCompact(true);
    await flush();
    // A branch built again later is under the same environment.
    expect(root.textContent).toBe('density regulardensity compactdensity compact');
  });

  test('a built-in value is taken as if chained first: the chain of a node inside wins', async () => {
    const [off, setOff] = $signal(true);
    const entries = [
      [environmentValues.disabled, $r(() => off())],
      [environmentValues.controlSize, 'sm'],
      [environmentValues.buttonStyle, 'subtle'],
    ] as const;
    const root = host();
    mount(
      () =>
        m$disabled(
          HStack(
            ...$provide(entries, () => [
              Button('taken'),
              m$size(m$disabled(Button('own'), false), 'lg'),
              Loading(),
            ]),
          ),
          $r(() => off()),
        ),
      root,
    );
    const [taken, ownButton] = [...root.querySelectorAll('button')];
    const stack = root.querySelector('.bl-h') as HTMLElement;
    expect((taken as HTMLButtonElement).disabled).toBe(true);
    expect(taken!.className).toContain('bl-button-sm');
    expect(taken!.className).toContain('bl-button-subtle');
    // Bloom's button draws its own disabled paint: no fade over it, nor over the stack.
    expect(taken!.classList.contains('bl-disabled')).toBe(false);
    expect(stack.getAttribute('aria-disabled')).toBe('true');
    expect(stack.classList.contains('bl-disabled')).toBe(false);
    expect((ownButton as HTMLButtonElement).disabled).toBe(false);
    expect(ownButton!.className).toContain('bl-button-lg');
    // The spinner took the small rung: 20 across (`nodes.ts`, `LOADING_SIZES`).
    expect(root.querySelector('.bl-progress > .bl-spinner')!.getAttribute('width')).toBe('20');
    setOff(false);
    await flush();
    expect((taken as HTMLButtonElement).disabled).toBe(false);
    setOff(true);
    await flush();
    // What its own chain set stays: the value it took stopped there.
    expect((ownButton as HTMLButtonElement).disabled).toBe(false);
    expect((taken as HTMLButtonElement).disabled).toBe(true);
  });

  test("a control's own .disabled reaches it through a padding after a paint", () => {
    const root = host();
    mount(
      () =>
        VStack(
          ...$provide([[environmentValues.disabled, true]] as const, () => [
            m$disabled(m$padding(m$border(Button('Cancel')), 'md'), false),
          ]),
        ),
      root,
    );
    const button = root.querySelector('button') as HTMLButtonElement;
    expect(button.parentElement).not.toBe(root.querySelector('.bl-v'));
    expect(button.disabled).toBe(false);
  });

  test('a getter child (an optional view) is drawn under the values, again when it changes', async () => {
    const Density = defineEnvironment('density2', 'regular');
    const [show, setShow] = $signal(false);
    const label = () => {
      const density = $env(Density);
      return Text($r(() => density()));
    };
    const root = host();
    mount(
      () =>
        VStack(
          $provide([[Density, 'compact']] as const, () => $r(() => (show() ? label() : null))),
        ),
      root,
    );
    expect(root.textContent).toBe('');
    setShow(true);
    await flush();
    expect(root.textContent).toBe('compact');
  });

  test('outside any value, a read is the default, and a built-in name is not an app key', () => {
    let read: unknown;
    mount(() => {
      read = $env(environmentValues.controlSize)();
      return null;
    }, host());
    expect(read).toBeUndefined();
    expect(() => defineEnvironment('disabled', false)).toThrow(/built-in/);
  });
});

describe("A view's query on the DOM: $observe", () => {
  /** A stand-in for the std's `observeKeyedQuery`'s observation: its key, its data, its log. */
  interface Stand extends Observation<string> {
    key: string;
    arrive(data: string): void;
  }
  function observer(log: string[]) {
    let made = 0;
    return (key: string, onChange: () => void, prev?: Stand): Stand => {
      const reused = prev;
      if (reused && key.startsWith('same:')) {
        reused.key = key;
        log.push(`reuse ${key}`);
        return reused;
      }
      const id = ++made;
      let data = 'loading';
      const o: Stand = {
        key,
        state: () => `${o.key}=${data}#${id}`,
        dispose: () => log.push(`dispose #${id}`),
        arrive: (next) => {
          data = next;
          onChange();
        },
      };
      log.push(`make #${id} ${key}`);
      return o;
    };
  }

  test('made now; its arguments tracked; a new one replaces the old, which is disposed', async () => {
    const log: string[] = [];
    const observe = observer(log);
    const [key, setKey] = $signal('a');
    const root = host();
    let read: (() => string) | undefined;
    const dispose = mount(() => {
      const q = $observe((prev: Stand | undefined, onChange) => observe(key(), onChange, prev));
      read = q;
      return Text(q);
    }, root);
    expect(log).toEqual(['make #1 a']);
    expect(root.textContent).toBe('a=loading#1');
    setKey('b');
    await flush();
    expect(log).toEqual(['make #1 a', 'make #2 b', 'dispose #1']);
    expect(root.textContent).toBe('b=loading#2');
    dispose();
    expect(log[log.length - 1]).toBe('dispose #2');
    expect(read?.()).toBeUndefined();
  });

  test('onChange makes each reader read state() again; one updated in place (reusing) is kept', async () => {
    const log: string[] = [];
    const observe = observer(log);
    const [key, setKey] = $signal('same:a');
    const root = host();
    let current: Stand | undefined;
    const dispose = mount(() => {
      const q = $observe((prev: Stand | undefined, onChange) => {
        current = observe(key(), onChange, prev);
        return current;
      });
      return Text(q);
    }, root);
    current?.arrive('3 posts');
    await flush();
    expect(root.textContent).toBe('same:a=3 posts#1');
    setKey('same:b');
    await flush();
    expect(log).toEqual(['make #1 same:a', 'reuse same:b']);
    expect(root.textContent).toBe('same:b=3 posts#1');
    dispose();
    expect(log[log.length - 1]).toBe('dispose #1');
    // After its end, a late change reaches nothing and throws nothing.
    expect(() => current?.arrive('late')).not.toThrow();
    await flush();
  });
});

describe('@Observable on the DOM: $observed', () => {
  class Feed extends Observable {
    count = 0;
    title = 'a';
    other = 0;
  }

  test('a $set of a field the view reads draws it again; another field does not', async () => {
    const model = new Feed();
    let runs = 0;
    const root = host();
    const dispose = mount(() => {
      const feed = $observed(() => model, ['count', 'title']);
      return Text(
        $r(() => {
          runs += 1;
          return `${feed().title}:${feed().count}`;
        }),
      );
    }, root);
    expect(root.textContent).toBe('a:0');
    model.$set('count', 2);
    model.$set('title', 'b');
    await flush();
    expect(root.textContent).toBe('b:2');
    const after = runs;
    model.$set('other', 1);
    model.$set('count', 2); // the same value: no write
    await flush();
    expect(runs).toBe(after);
    dispose();
    // Unsubscribed with the view.
    model.$set('count', 3);
    await flush();
    expect(root.textContent).toBe('');
  });

  test('a constant follows the model identity and ignores changes to its siblings', async () => {
    const [model, setModel] = $signal(new Feed());
    const root = host();
    let builds = 0;
    const dispose = mount(() => {
      const feed = $observed(model, ['count']);
      return Text(
        $r(() => {
          builds++;
          return feed.identity().title;
        }),
      );
    }, root);
    expect(root.textContent).toBe('a');
    model().$set('count', 3);
    await flush();
    expect(builds).toBe(1);
    const replacement = new Feed();
    replacement.title = 'b';
    setModel(replacement);
    await flush();
    expect(root.textContent).toBe('b');
    expect(builds).toBe(2);
    dispose();
  });

  test('a new model (its state changed) is observed in place of the old one', async () => {
    const first = new Feed();
    const second = new Feed();
    second.$set('count', 9);
    const [model, setModel] = $signal<Feed>(first);
    const root = host();
    const dispose = mount(() => {
      const feed = $observed(() => model(), ['count']);
      return Text($r(() => String(feed().count)));
    }, root);
    expect(root.textContent).toBe('0');
    setModel(second);
    await flush();
    expect(root.textContent).toBe('9');
    first.$set('count', 5);
    await flush();
    expect(root.textContent).toBe('9');
    second.$set('count', 10);
    await flush();
    expect(root.textContent).toBe('10');
    dispose();
  });
});

describe('message preview typography and cover geometry', () => {
  test('the cover ratio and site label react to new traits and drop invalid constraints', async () => {
    const [ratio, setRatio] = $signal(2);
    const [tracking, setTracking] = $signal('wide');
    const root = host();
    const dispose = mount(
      () => m$aspectRatio(m$textCase(m$tracking(Text('Site'), tracking), 'uppercase'), ratio),
      root,
    );
    const label = root.firstElementChild as HTMLElement;
    expect(label.style.aspectRatio).toBe('2');
    expect(label.style.textTransform).toBe('uppercase');
    expect(label.style.letterSpacing).toBe('0.025em');
    setTracking('invalid');
    setRatio(0);
    await flush();
    expect(label.style.letterSpacing).toBe('');
    expect(label.style.aspectRatio).toBe('');
    dispose();
  });
});

describe("a stack's text traits", () => {
  test('semantic type and weight update independently of an explicit leading', async () => {
    const [role, setRole] = $signal<string>('title-3');
    const [weight, setWeight] = $signal<string>('medium');
    const root = host();
    const dispose = mount(
      () => m$font(m$leading(m$weight(VStack(Text('A')), weight), '30px'), role),
      root,
    );
    const stack = root.firstElementChild as HTMLElement;
    expect(stack.dataset.blFont).toBe('title-3');
    expect(stack.dataset.blWeight).toBe('medium');
    expect(stack.style.lineHeight).toBe('30px');
    setRole('caption-1');
    setWeight('regular');
    await flush();
    expect(stack.dataset.blFont).toBe('caption-1');
    expect(stack.style.getPropertyValue('--bl-text-weight')).toBe('400');
    setRole('sm');
    await flush();
    expect(stack.dataset.blFont).toBeUndefined();
    expect(stack.style.fontSize).toBe('13px');
    dispose();
  });

  test('a reactive named type step can yield to a numeric size without losing explicit leading', async () => {
    const [step, setStep] = $signal<string | number>('title-1');
    const root = host();
    const dispose = mount(
      () =>
        m$textAlign(m$monospacedDigit(m$leading(m$font(Text('Calling'), step), '28px')), 'center'),
      root,
    );
    const text = root.firstElementChild as HTMLElement;
    expect(text.dataset.blFont).toBe('title-1');
    setStep('body');
    await flush();
    expect(text.dataset.blFont).toBe('body');
    setStep(17);
    await flush();
    expect(text.dataset.blFont).toBeUndefined();
    expect(text.style.fontSize).toBe('17px');
    expect(text.style.lineHeight).toBe('28px');
    expect(text.style.textAlign).toBe('center');
    expect(text.style.fontVariantNumeric).toBe('tabular-nums');
    dispose();
  });

  test('.font and .leading on a stack hand their texts the size and leading (--bl-text-*)', async () => {
    const [size, setSize] = $signal<string | number>(17);
    const root = host();
    const dispose = mount(() => m$leading(m$font(VStack(Text('a')), size), 'relaxed'), root);
    const stack = root.firstElementChild as HTMLElement;
    expect(stack.style.getPropertyValue('--bl-text-size')).toBe('17px');
    expect(stack.style.getPropertyValue('font-size')).toBe('17px');
    expect(stack.style.getPropertyValue('--bl-text-leading')).toBe(
      stack.style.getPropertyValue('line-height'),
    );
    expect(stack.style.getPropertyValue('--bl-text-leading')).not.toBe('');
    setSize('not a size');
    await flush();
    expect(stack.style.getPropertyValue('--bl-text-size')).toBe('');
    dispose();
  });
});

describe('Dialog: presented by its binding, modal over the page', () => {
  function page(options: { dismissOnBackdrop?: boolean } = {}) {
    document.body.replaceChildren();
    const [open, setOpen] = $signal(false);
    const dismissed: number[] = [];
    const app = host();
    const opener = document.createElement('button');
    opener.textContent = 'Open';
    app.appendChild(opener);
    const dispose = mount(() => {
      let d = Dialog(
        VStack(
          Text('Body'),
          m$onPress(Button(Text('Add')), () => setOpen(false)),
        ),
      );
      d = m$label(d, 'Add panel');
      d = m$topToolbar(d, { title: 'Add panel' });
      if (options.dismissOnBackdrop === false) d = m$dismissOnBackdrop(d, false);
      d = m$onDismissed(d, () => dismissed.push(1));
      return m$presented(d, [open, (v: boolean) => setOpen(v)] as const);
    }, app);
    const dialog = () => document.querySelector<HTMLElement>('[role=dialog]');
    return { open, setOpen, opener, app, dispose, dialog, dismissed };
  }
  const key = (k: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key: k,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event;
  };

  test('closing a modal releases its controlled menu before restoring focus; reopening starts clean', async () => {
    jest.useFakeTimers();
    const [visible, setVisible] = $signal(false);
    const [options, setOptions] = $signal(false);
    const page = host();
    const opener = document.createElement('button');
    page.append(opener);
    const dispose = mount(
      () =>
        m$presented(
          Dialog(
            m$presented(Menu(Button(Text('Actions')), m$keepOpen(Item('Choice'))), [
              options,
              setOptions,
            ]),
          ),
          [visible, setVisible],
        ),
      page,
    );
    try {
      opener.focus();
      setVisible(true);
      await Promise.resolve();
      jest.runAllTicks();
      const trigger = document.querySelector<HTMLButtonElement>('[aria-haspopup=menu]')!;
      trigger.click();
      await Promise.resolve();
      jest.runAllTicks();
      document.querySelector<HTMLElement>('[role=menuitem]')!.focus();
      setVisible(false);
      await Promise.resolve();
      jest.runAllTicks();
      expect(options()).toBe(false);
      expect(document.querySelector('[role=menu]:not(.bl-floating-out)')).toBeNull();
      expect(document.activeElement).toBe(opener);

      // Reopen inside the old exit animation, and unmount with the new menu open.
      setVisible(true);
      await Promise.resolve();
      jest.runAllTicks();
      expect(trigger.getAttribute('aria-expanded')).toBe('false');
      trigger.click();
      await Promise.resolve();
      jest.runAllTicks();
      expect(document.querySelectorAll('[role=menu]')).toHaveLength(1);
      dispose();
      jest.runAllTimers();
      expect(document.querySelector('[role=dialog], [role=menu]')).toBeNull();
      expect(page.hasAttribute('inert')).toBe(false);
      expect(document.body.style.overflow).not.toBe('hidden');
    } finally {
      dispose();
      jest.runOnlyPendingTimers();
      jest.useRealTimers();
    }
  });

  test('an initially presented menu waits for its cached dialog to be mounted', async () => {
    const [dialog, setDialog] = $signal(false);
    const [menu, setMenu] = $signal(true);
    const dispose = mount(
      () =>
        m$presented(
          Dialog(m$presented(Menu(Button(Text('Actions')), Item('First')), [menu, setMenu])),
          [dialog, setDialog],
        ),
      host(),
    );
    try {
      await flush();
      expect(document.querySelector('[role=menu]')).toBeNull();
      setDialog(true);
      await flush();
      expect(document.querySelector('.bl-dialog-root > [role=menu]')).not.toBeNull();
      setDialog(false);
      await flush();
      expect(menu()).toBe(false);
      expect(document.querySelector('[role=menu]:not(.bl-floating-out)')).toBeNull();
    } finally {
      dispose();
    }
  });

  test('a sheet mounts content on demand and asks before user dismissal, preserving its trigger', async () => {
    const [open, setOpen] = $signal(false);
    const [title, setTitle] = $signal('Options');
    const onDismiss = jest.fn(() => setOpen(false));
    let builds = 0;
    let allowed = false;
    const app = host();
    const trigger = m$onPress(Button(Text('Open')), () => setOpen(true)) as HTMLButtonElement;
    const dispose = mount(
      () =>
        m$sheet(
          trigger,
          open,
          () => {
            builds++;
            return m$onDismissAttempt(
              m$detached(BottomSheet(Button(Text('Close')))),
              () => allowed,
            );
          },
          $r(() => ({ title: title(), onDismiss })),
        ),
      app,
    );
    try {
      expect(app.firstElementChild).toBe(trigger);
      expect(builds).toBe(0);
      trigger.focus();
      trigger.click();
      await flush();
      const panel = document.querySelector<HTMLElement>('[role=dialog]')!;
      expect(panel.getAttribute('aria-label')).toBe('Options');
      expect(panel.closest('.bl-bottom-sheet-root.bl-sheet-detached')).not.toBeNull();
      setTitle('Actions');
      await flush();
      expect(panel.querySelector('h2')).toBeNull();
      expect(panel.getAttribute('aria-label')).toBe('Actions');
      key('Escape');
      await flush();
      expect(open()).toBe(true);
      expect(onDismiss).not.toHaveBeenCalled();
      allowed = true;
      key('Escape');
      await flush();
      expect(open()).toBe(false);
      expect(onDismiss).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(trigger);
      expect(builds).toBe(1);
    } finally {
      dispose();
    }
  });

  test('a bottom sheet is at most its share of the window high and its own width wide, and takes a gesture mode', async () => {
    const [open, setOpen] = $signal(false);
    const app = host();
    const trigger = Button(Text('Ask')) as HTMLButtonElement;
    const dispose = mount(
      () =>
        m$sheet(
          trigger,
          open,
          () =>
            m$manualActivation(
              m$presentationCornerRadius(
                m$maxWidth(m$maxHeightRatio(BottomSheet(Text('Alia')), 0.83), 600),
                40,
              ),
            ),
          $r(() => ({ onDismiss: () => setOpen(false) })),
        ),
      app,
    );
    try {
      setOpen(true);
      await flush();
      const root = document.querySelector<HTMLElement>('.bl-bottom-sheet-root')!;
      expect(root.style.getPropertyValue('--bl-sheet-max-height')).toBe('83dvh');
      expect(root.style.getPropertyValue('--bl-sheet-max-width')).toBe('600px');
      expect(root.style.getPropertyValue('--bl-sheet-radius')).toBe('40px');
      expect(STYLESHEET).toContain(
        '.bl-sheet-root[style*=--bl-sheet-max-height]>.bl-dialog{max-height:min(100%,var(--bl-sheet-max-height))}',
      );
      expect(STYLESHEET).toContain(
        '.bl-sheet-root[style*=--bl-sheet-max-width]>.bl-dialog{max-width:min(100%,var(--bl-sheet-max-width))}',
      );
    } finally {
      dispose();
    }
  });

  test('a sheet that fills its room and owns its scroll gives its height to its content', async () => {
    const [open, setOpen] = $signal(false);
    const app = host();
    const dispose = mount(
      () =>
        m$sheet(
          Button(Text('Ask')),
          open,
          () =>
            m$scrollable(
              m$sizing(BottomSheet(m$frame(VStack(Text('Alia')), { height: 'full' })), 'fill'),
              false,
            ),
          $r(() => ({ onDismiss: () => setOpen(false) })),
        ),
      app,
    );
    try {
      setOpen(true);
      await flush();
      const root = document.querySelector<HTMLElement>('.bl-bottom-sheet-root')!;
      expect(root.classList.contains('bl-sheet-fill')).toBe(true);
      expect(root.classList.contains('bl-sheet-own-scroll')).toBe(true);
      // The chain the rules reach: the body, its content, the sheet's content, the view that fills the height.
      const view = root.querySelector(
        '.bl-dialog-body > .bl-dialog-content > .bl-sheet-content > .bl-v',
      )!;
      expect(view.classList.contains('bl-tall') || view.classList.contains('bl-fill-h')).toBe(true);
      // Each link is a column that can be less than its rows, and the view that fills the height takes the rest.
      expect(STYLESHEET).toContain(
        '.bl-sheet-own-scroll .bl-dialog-body{overflow-y:hidden;display:flex;flex-direction:column}',
      );
      expect(STYLESHEET).toContain(
        '.bl-sheet-own-scroll .bl-dialog-body>.bl-dialog-content,.bl-sheet-own-scroll .bl-sheet-content{flex:1 1 auto;min-height:0}',
      );
      expect(STYLESHEET).toContain(
        '.bl-sheet-own-scroll .bl-sheet-content{display:flex;flex-direction:column}',
      );
      expect(STYLESHEET).toContain(
        '.bl-sheet-own-scroll .bl-sheet-content>*{flex-shrink:1;min-height:0}',
      );
      expect(STYLESHEET).toContain(
        '.bl-sheet-own-scroll .bl-sheet-content>:is(.bl-fill-h,.bl-tall){flex-grow:1}',
      );
    } finally {
      dispose();
    }
  });

  test("a sheet hosts a screen as it is drawn anywhere: its body scrolls the screen and the screen's toolbar ends with the sheet's close", async () => {
    const [open, setOpen] = $signal(false);
    const app = host();
    const dispose = mount(
      () =>
        m$sheet(
          Button(Text('Ask')),
          open,
          () =>
            m$sizing(
              BottomSheet(
                m$topToolbar(
                  VStack(Text('Alia')),
                  m$toolbar(TopToolbar('Alia'), Button(Text('Recent'))),
                ),
              ),
              'fill',
            ),
          $r(() => ({ onDismiss: () => setOpen(false) })),
        ),
      app,
    );
    try {
      setOpen(true);
      await flush();
      const root = document.querySelector<HTMLElement>('.bl-bottom-sheet-root')!;
      // The screen is the sheet's content as it is anywhere else: no flag, no other toolbar.
      const toolbar = root.querySelector<HTMLElement>(
        '.bl-sheet-content > .bl-top-toolbar-screen > .bl-top-toolbar',
      )!;
      const trailing = [...toolbar.querySelectorAll('.bl-top-toolbar-trailing > button')];
      // The screen's own action first, then the host's close, the last control of the row.
      expect(trailing.map((b) => b.getAttribute('aria-label') ?? b.textContent)).toEqual([
        'Recent',
        'Close',
      ]);
      expect(trailing[1]!.classList.contains('bl-top-toolbar-close')).toBe(true);
      // The close is the host's: the toolbar still says it has content of its own (its title and action), and only that.
      expect(toolbar.parentElement!.dataset.toolbar).toBe('content');
      (trailing[1] as HTMLButtonElement).click();
      await flush();
      expect(open()).toBe(false);
      // The body is what scrolls the screen (a bounded host, as a Deck's part): frame gap 0, no padding of the sheet's, the screen at least the body's height.
      expect(STYLESHEET).toContain(
        '.bl-sheet-root{--bl-frame-top: 0px;--bl-frame-bottom: 0px;--bl-tab-bar: 0px}',
      );
      expect(STYLESHEET).toContain(
        '.bl-sheet-root:has(.bl-sheet-content :is(.bl-top-toolbar-screen,.bl-bottom-toolbar-screen)) .bl-dialog-body>.bl-dialog-content{flex:1 0 auto;padding:0}',
      );
    } finally {
      dispose();
    }
  });

  test('the page under an open sheet does not scroll: its root is locked (a body with no overflow of its own is left as it is), its offset kept, and the root comes back on close', async () => {
    const [open, setOpen] = $signal(false);
    const app = host();
    document.documentElement.style.overflow = 'clip';
    const dispose = mount(
      () =>
        m$sheet(
          Button(Text('Ask')),
          open,
          () => BottomSheet(Text('Alia')),
          $r(() => ({ onDismiss: () => setOpen(false) })),
        ),
      app,
    );
    try {
      setOpen(true);
      await flush();
      // The document's root is what scrolls a page on the document's flow: a hidden body alone does not stop it once the root has an overflow.
      expect(document.documentElement.style.overflow).toBe('hidden');
      // A body that is no scroller, hidden, clips the page to its box: the offset fell to 0 under a body of `height: 100%`.
      expect(document.body.style.overflow).toBe('');
      // The backdrop takes no gesture, and the sheet's scroller keeps its own.
      expect(STYLESHEET).toMatch(/\.bl-backdrop\{[^}]*touch-action:none/);
      expect(STYLESHEET).toContain('overscroll-behavior:contain');
      setOpen(false);
      await flush();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(document.documentElement.style.overflow).toBe('clip');
      expect(document.body.style.overflow).toBe('');
    } finally {
      dispose();
      document.documentElement.style.overflow = '';
    }
  });

  test('a screen a sheet draws later (a branch) still ends its toolbar with the close, and a sheet opened from a pushed screen has no Back of its stack', async () => {
    const [open, setOpen] = $signal(false);
    const app = host();
    const dispose = mount(
      () =>
        $provide([[environmentValues.navigationBack, () => {}]], () =>
          m$sheet(
            Button(Text('Ask')),
            open,
            () =>
              BottomSheet(
                $switch(
                  () => 0,
                  [
                    () =>
                      m$topToolbar(
                        VStack(Text('Alia')),
                        m$toolbar(TopToolbar('Alia'), Button(Text('Recent'))),
                      ),
                  ],
                ),
              ),
            $r(() => ({ onDismiss: () => setOpen(false) })),
          ),
        ),
      app,
    );
    try {
      setOpen(true);
      await flush();
      const toolbar = document.querySelector<HTMLElement>(
        '.bl-bottom-sheet-root .bl-sheet-content .bl-top-toolbar',
      )!;
      expect(toolbar.querySelector('.bl-top-toolbar-close')).not.toBeNull();
      expect(toolbar.querySelector('.bl-top-toolbar-back')).toBeNull();
    } finally {
      dispose();
    }
  });

  test('a top toolbar outside a sheet has no close of a sheet', () => {
    const app = host();
    const dispose = mount(() => m$toolbar(TopToolbar('Alia'), Button(Text('Recent'))), app);
    try {
      expect(app.querySelector('.bl-top-toolbar-close')).toBeNull();
    } finally {
      dispose();
    }
  });

  test('the shorthand can dismiss a sheet without an animation implementation; explicit ownership takes precedence', async () => {
    for (const controlled of [false, true]) {
      const [open, setOpen] = $signal(false);
      const namespace = {};
      const owner = jest.fn();
      const write = jest.fn(() => setOpen(false));
      const app = host();
      const dispose = mount(() => {
        const trigger = m$glassID(
          m$onPress(Button('Ask'), () => setOpen(true)),
          'ask',
          namespace,
        );
        return m$sheet(
          trigger,
          open,
          () => [
            m$glassTransition(
              m$glassID(BottomSheet(Text('Answer')), 'ask', namespace),
              'matchedGeometry',
            ),
          ],
          controlled ? { onDismiss: owner } : undefined,
          write,
        );
      }, app);
      try {
        app.querySelector('button')!.click();
        await flush();
        const panel = document.querySelector('.bl-bottom-sheet-root [role=dialog]');
        expect(panel?.textContent).toContain('Answer');
        (document.querySelector('.bl-dialog-backdrop') as HTMLButtonElement).click();
        await flush();
        expect(open()).toBe(controlled);
        expect(write).toHaveBeenCalledTimes(controlled ? 0 : 1);
        expect(owner).toHaveBeenCalledTimes(controlled ? 1 : 0);
      } finally {
        dispose();
      }
    }
  });

  test('in the flow it is nothing; presented, a layer at the end of the body with the page inert', async () => {
    const { setOpen, app, dialog, opener, dispose } = page();
    expect(dialog()).toBeNull();
    expect(app.querySelector('.bl-dialog-anchor')).not.toBeNull();
    opener.focus();
    setOpen(true);
    await flush();
    const panel = dialog()!;
    expect(panel.getAttribute('aria-modal')).toBe('true');
    expect(panel.getAttribute('aria-labelledby')).toBeTruthy();
    expect(document.getElementById(panel.getAttribute('aria-labelledby')!)?.textContent).toBe(
      'Add panel',
    );
    expect(panel.closest('.bl-dialog-root')?.parentElement).toBe(document.body);
    expect(app.hasAttribute('inert')).toBe(true);
    expect(app.getAttribute('aria-hidden')).toBe('true');
    expect(document.documentElement.style.overflow).toBe('hidden');
    // Focus is in the panel: its first control in view (jsdom lays nothing out: the close button).
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.querySelector('.bl-dialog-backdrop')?.getAttribute('aria-label')).toBe(
      'Dismiss Add panel',
    );
    dispose();
  });

  test('opened without a keyboard it focuses its panel, which draws no ring; opened from a key, its first control', async () => {
    // A pointer was the last input (or none at all: an address that opens it on load): no control is focused, so none shows a focus ring.
    document.dispatchEvent(new Event('pointerdown'));
    const quiet = page();
    quiet.setOpen(true);
    await flush();
    expect(document.activeElement).toBe(quiet.dialog());
    // The first Tab goes into the panel's first control.
    expect(key('Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(quiet.dialog()!.querySelector('button'));
    quiet.dispose();
    // A key opened it: focus is on its first control, shown.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    const keyed = page();
    keyed.setOpen(true);
    await flush();
    const panel = keyed.dialog()!;
    expect(document.activeElement).not.toBe(panel);
    expect(panel.contains(document.activeElement)).toBe(true);
    keyed.dispose();
  });

  test('Escape closes it, never during an IME composition; focus and the page come back', async () => {
    jest.useFakeTimers();
    try {
      const { setOpen, open, app, dialog, opener, dismissed, dispose } = page();
      opener.focus();
      setOpen(true);
      await Promise.resolve();
      jest.runOnlyPendingTimers();
      expect(dialog()).not.toBeNull();
      key('Escape', { isComposing: true });
      key('Escape', { keyCode: 229 } as KeyboardEventInit);
      await Promise.resolve();
      expect(open()).toBe(true);
      const event = key('Escape');
      expect(event.defaultPrevented).toBe(true);
      expect(open()).toBe(false);
      await Promise.resolve();
      jest.runOnlyPendingTimers();
      // Restored before the exit animation ends: the page is live and focus is back on the opener.
      expect(app.hasAttribute('inert')).toBe(false);
      expect(app.hasAttribute('aria-hidden')).toBe(false);
      expect(document.body.style.overflow).toBe('');
      expect(document.activeElement).toBe(opener);
      jest.advanceTimersByTime(200);
      expect(dialog()).toBeNull();
      expect(dismissed).toEqual([1]);
      dispose();
    } finally {
      jest.useRealTimers();
    }
  });

  test('a press on the backdrop closes it, unless dismissOnBackdrop(false); a control may close it', async () => {
    const one = page();
    one.setOpen(true);
    await flush();
    document.querySelector<HTMLElement>('.bl-dialog-backdrop')!.click();
    expect(one.open()).toBe(false);
    one.dispose();
    const two = page({ dismissOnBackdrop: false });
    two.setOpen(true);
    await flush();
    const backdrop = document.querySelector<HTMLButtonElement>('.bl-dialog-backdrop')!;
    expect(backdrop.disabled).toBe(true);
    backdrop.click();
    expect(two.open()).toBe(true);
    [...document.querySelectorAll<HTMLElement>('[role=dialog] button')]
      .find((b) => b.textContent === 'Add')!
      .click();
    expect(two.open()).toBe(false);
    two.dispose();
  });

  test('Tab stays inside the panel; the close button closes it', async () => {
    const { setOpen, open, dialog, dispose } = page();
    setOpen(true);
    await flush();
    const buttons = [...dialog()!.querySelectorAll<HTMLElement>('button')];
    buttons[buttons.length - 1]!.focus();
    expect(key('Tab').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(buttons[0]);
    expect(key('Tab', { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(buttons[buttons.length - 1]);
    dialog()!.querySelector<HTMLElement>('[aria-label=Close]')!.click();
    expect(open()).toBe(false);
    dispose();
  });

  test('a view that goes away takes its open dialog with it, and gives the page back', async () => {
    const { setOpen, open, app, dialog, dismissed, dispose } = page();
    setOpen(true);
    await flush();
    expect(dialog()).not.toBeNull();
    dispose();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(dialog()).toBeNull();
    expect(app.hasAttribute('inert')).toBe(false);
    expect(document.body.style.overflow).toBe('');
    // No dismissal: its binding never turned false, so `onDismissed` is not called.
    expect(open()).toBe(true);
    expect(dismissed).toEqual([]);
  });

  test("in a React app it stacks with Bloom's overlays by open order, in their portal root", async () => {
    type Registry = { sequence: number; live: Set<number> };
    const global = globalThis as unknown as { __oxy_so_bloom_overlay_stack__?: Registry };
    delete global.__oxy_so_bloom_overlay_stack__;
    const { setOpen, open, app, dialog, dispose } = page();
    // A React dialog already open: Bloom's portal root (z 999999) holding a surface at rank 1.
    const portal = document.createElement('div');
    portal.id = 'bloom-portal-root';
    portal.style.pointerEvents = 'none';
    const react = document.createElement('div');
    react.style.zIndex = '1010';
    portal.appendChild(react);
    document.body.appendChild(portal);
    global.__oxy_so_bloom_overlay_stack__ = { sequence: 1, live: new Set([1]) };
    setOpen(true);
    await flush();
    const root = dialog()!.closest<HTMLElement>('.bl-dialog-root')!;
    expect(root.parentElement).toBe(portal);
    expect(root.style.zIndex).toBe('1020');
    expect(root.style.pointerEvents).toBe('auto');
    expect([...global.__oxy_so_bloom_overlay_stack__!.live]).toEqual([1, 2]);
    // The portal root holds the dialog: it stays live; the React surface under it is inert.
    expect(portal.hasAttribute('inert')).toBe(false);
    expect(react.hasAttribute('inert')).toBe(true);
    expect(app.hasAttribute('inert')).toBe(true);
    // A React menu opened after it (rank 3) holds Escape: the dialog stands aside.
    global.__oxy_so_bloom_overlay_stack__!.live.add(3);
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(open()).toBe(true);
    global.__oxy_so_bloom_overlay_stack__!.live.delete(3);
    setOpen(false);
    await flush();
    expect([...global.__oxy_so_bloom_overlay_stack__!.live]).toEqual([1]);
    expect(react.hasAttribute('inert')).toBe(false);
    // Leaving, it takes no input (over the inline `auto`).
    expect(root.style.pointerEvents).toBe('none');
    dispose();
    portal.remove();
    delete global.__oxy_so_bloom_overlay_stack__;
  });
});

describe("Dialog's declarative chrome: .title, .message and .buttons (DialogContent)", () => {
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  function confirm() {
    const [open, setOpen] = $signal(false);
    const log: string[] = [];
    const root = host();
    const dispose = mount(() => {
      let d = Dialog(Text('Removed from every device.'));
      d = m$title(d, 'Delete this draft?');
      d = m$message(d, "This can't be undone.");
      d = m$buttons(d, [
        { label: 'Delete', color: 'destructive', onPress: () => log.push('delete') },
        { label: 'Keep editing', color: 'cancel' },
        { label: 'Save a copy', shouldCloseOnPress: false, onPress: () => log.push('copy') },
      ]);
      d = m$onDismissed(d, () => log.push('dismissed'));
      return m$presented(d, [open, (v: boolean) => setOpen(v)] as const);
    }, root);
    const button = (name: string) =>
      document.querySelector(`.bl-dialog [aria-label="${name}"]`) as HTMLButtonElement;
    return { open, setOpen, log, button, dispose };
  }

  test('the title names the panel, the message describes it; the backdrop is "Dismiss dialog"', async () => {
    const { setOpen, dispose } = confirm();
    setOpen(true);
    await flush();
    const panel = document.querySelector('.bl-dialog') as HTMLElement;
    const by = (attr: string) =>
      document.getElementById(panel.getAttribute(attr) ?? '')?.textContent;
    expect(by('aria-labelledby')).toBe('Delete this draft?');
    expect(by('aria-describedby')).toBe("This can't be undone.");
    const order = [...panel.querySelectorAll('.bl-dialog-content > *')].map((e) => e.className);
    // The title over a message that is shown is closer to it (`dialog.css`), a class the dialog sets.
    expect(order[0]).toBe('bl-dialog-chrome-title bl-dialog-title-over-message');
    expect(order[1]).toBe('bl-dialog-message');
    expect(order[order.length - 1]).toBe('bl-dialog-actions-row');
    expect(document.querySelector('.bl-dialog-backdrop')?.getAttribute('aria-label')).toBe(
      'Dismiss dialog',
    );
    dispose();
  });

  test("each action is Bloom's Button in its colour's recipe, full width at lg", async () => {
    const { setOpen, button, dispose } = confirm();
    setOpen(true);
    await flush();
    const classes = (name: string) => [...button(name).classList];
    expect(classes('Delete')).toEqual(
      expect.arrayContaining(['bl-button-solid', 'bl-tone-danger', 'bl-button-lg']),
    );
    expect(classes('Keep editing')).toEqual(
      expect.arrayContaining(['bl-button-subtle', 'bl-tone-neutral']),
    );
    expect(classes('Save a copy')).toEqual(
      expect.arrayContaining(['bl-button-solid', 'bl-tone-accent']),
    );
    dispose();
  });

  test('.illustration is the first row of the body, before the title and the message, whatever the order of the chain', async () => {
    const [open, setOpen] = $signal(false);
    const root = host();
    const dispose = mount(() => {
      let d = Dialog(Text('The body.'));
      d = m$title(d, 'Leave the group?');
      d = m$message(d, 'Someone else will own it.');
      d = m$illustration(d, Text('art'));
      d = m$buttons(d, [{ label: 'Appoint another admin', color: 'secondary' }]);
      return m$presented(d, [open, (v: boolean) => setOpen(v)] as const);
    }, root);
    setOpen(true);
    await flush();
    const panel = document.querySelector('.bl-dialog') as HTMLElement;
    const order = [...panel.querySelectorAll('.bl-dialog-content > *')].map((e) => e.className);
    expect(order[0]).toBe('bl-dialog-art');
    expect(order[1]).toBe('bl-dialog-chrome-title bl-dialog-title-over-message');
    expect(order[2]).toBe('bl-dialog-message');
    expect(panel.querySelector('.bl-dialog-art')?.textContent).toBe('art');
    // `secondary` is the toolbar's glass Button in the neutral tone.
    const secondary = panel.querySelector('[aria-label="Appoint another admin"]') as HTMLElement;
    expect([...secondary.classList]).toEqual(
      expect.arrayContaining(['bl-surface', 'bl-tone-neutral', 'bl-button-lg']),
    );
    dispose();
  });

  test('a closing action dismisses, and runs once the dialog has closed, after onDismissed', async () => {
    const { open, setOpen, log, button, dispose } = confirm();
    setOpen(true);
    await flush();
    button('Save a copy').click();
    expect(log).toEqual(['copy']);
    expect(open()).toBe(true);
    button('Delete').click();
    await flush();
    expect(open()).toBe(false);
    expect(log).toEqual(['copy']);
    await wait(200);
    expect(log).toEqual(['copy', 'dismissed', 'delete']);
    setOpen(true);
    await flush();
    button('Keep editing').click();
    await wait(200);
    expect(log).toEqual(['copy', 'dismissed', 'delete', 'dismissed']);
    dispose();
  });

  test('a dialog never presented is never dismissed', async () => {
    const { log, dispose } = confirm();
    await wait(200);
    expect(log).toEqual([]);
    dispose();
  });
});

describe('.onDismissed: once a presentation has gone, its exit finished, however it was closed', () => {
  const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  const key = (k: string) =>
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }),
    );

  test('a dialog a view presents (`.dialog($open, Dialog(…))`, from the bottom) runs it after its exit, once', async () => {
    const [open, setOpen] = $signal(false);
    const log: string[] = [];
    const trigger = Button(Text('Delete')) as HTMLButtonElement;
    const dispose = mount(() => {
      let d = m$presentAt(Dialog(Text('Gone for good.')), 'bottom');
      d = m$onDismissed(d, () => log.push('dismissed'));
      return m$dialog(trigger, [open, (v: boolean) => setOpen(v)] as const, d);
    }, host());
    try {
      setOpen(true);
      await flush();
      document.querySelector<HTMLButtonElement>('.bl-dialog-backdrop')!.click();
      await flush();
      expect(open()).toBe(false);
      // Asked to close, it is still leaving: nothing has run yet.
      expect(log).toEqual([]);
      expect(document.querySelector('.bl-dialog-root')).not.toBeNull();
      await wait(200);
      expect(document.querySelector('.bl-dialog-root')).toBeNull();
      expect(log).toEqual(['dismissed']);
      await wait(200);
      expect(log).toEqual(['dismissed']);
    } finally {
      dispose();
    }
  });

  test("a sheet's BottomSheet runs it once the sheet has gone: Escape, the binding set false; never when the view goes", async () => {
    const [open, setOpen] = $signal(false);
    const log: string[] = [];
    const trigger = Button(Text('Open')) as HTMLButtonElement;
    const view = () =>
      m$sheet(
        trigger,
        open,
        () => m$onDismissed(BottomSheet(Text('Options')), () => log.push('dismissed')),
        $r(() => ({ onDismiss: () => setOpen(false) })),
      );
    const dispose = mount(view, host());
    try {
      setOpen(true);
      await flush();
      key('Escape');
      await flush();
      expect(open()).toBe(false);
      expect(log).toEqual([]);
      expect(document.querySelector('.bl-sheet-root')).not.toBeNull();
      await wait(200);
      expect(document.querySelector('.bl-sheet-root')).toBeNull();
      expect(log).toEqual(['dismissed']);
      // The app closing it (its binding set false) is a dismissal too.
      setOpen(true);
      await flush();
      setOpen(false);
      await flush();
      expect(log).toEqual(['dismissed']);
      await wait(200);
      expect(log).toEqual(['dismissed', 'dismissed']);
      // Reopened while it leaves, it never finished closing: nothing runs.
      setOpen(true);
      await flush();
      setOpen(false);
      await flush();
      setOpen(true);
      await wait(200);
      expect(log).toEqual(['dismissed', 'dismissed']);
    } finally {
      dispose();
    }
    // The view going away while it is open is no dismissal.
    await wait(200);
    expect(log).toEqual(['dismissed', 'dismissed']);
  });
});

describe("SettingsSelect: a trigger and its list (Bloom's web Select)", () => {
  const OPTIONS = [
    { value: 'best', label: 'Best' },
    { value: 'new', label: 'Newest' },
    { value: 'old', label: 'Oldest' },
  ];
  const listbox = () => document.querySelector('[role=listbox]');
  const key = (target: Element, k: string) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  test('the trigger is a button that toggles a listbox of options, the chosen one marked', async () => {
    const [value, setValue] = $signal('best');
    const root = host();
    const dispose = mount(() => SettingsSelect('Sort replies', [value, setValue], OPTIONS), root);
    const trigger = root.querySelector('button') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-label')).toBe('Sort replies');
    expect(trigger.getAttribute('aria-haspopup')).toBe('listbox');
    expect(trigger.textContent).toBe('Best');
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const options = [...(listbox()?.querySelectorAll('[role=option]') ?? [])];
    expect(options.map((o) => o.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
    (options[2] as HTMLElement).click();
    await flush();
    expect(value()).toBe('old');
    expect(trigger.textContent).toBe('Oldest');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    dispose();
  });

  test('keys: ArrowDown opens on the chosen option; arrows step; Enter chooses; focus goes back', async () => {
    const [value, setValue] = $signal('new');
    const root = host();
    mount(() => SettingsSelect('Sort', [value, setValue], OPTIONS), root);
    const trigger = root.querySelector('button') as HTMLButtonElement;
    trigger.focus();
    key(trigger, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Newest');
    key(document.activeElement as Element, 'ArrowDown');
    key(document.activeElement as Element, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Oldest');
    key(document.activeElement as Element, 'Home');
    expect(document.activeElement?.textContent).toBe('Best');
    key(document.activeElement as Element, 'Enter');
    await flush();
    expect(value()).toBe('best');
    expect(document.activeElement).toBe(trigger);
  });

  test('Tab right after a press opened it (focus still on the trigger) closes it there', () => {
    const [value, setValue] = $signal('best');
    const root = host();
    const dispose = mount(() => SettingsSelect('Sort replies', [value, setValue], OPTIONS), root);
    const trigger = root.querySelector('button') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(trigger);
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    trigger.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    dispose();
  });

  test('Escape, Tab and a press outside close it; the press outside goes no further', () => {
    const [value, setValue] = $signal('best');
    const root = host();
    let pressed = 0;
    const behind = document.createElement('button');
    behind.addEventListener('click', () => (pressed += 1));
    document.body.appendChild(behind);
    mount(() => SettingsSelect('Sort', [value, setValue], OPTIONS), root);
    const trigger = root.querySelector('button') as HTMLButtonElement;
    trigger.click();
    key(document.activeElement ?? document.body, 'Escape');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    trigger.focus();
    key(trigger, 'ArrowDown');
    key(document.activeElement as Element, 'Tab');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    // A press outside (nothing is laid over the page): it closes the list, and its click reaches nothing.
    behind.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    behind.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(pressed).toBe(0);
    behind.remove();
  });
});

describe("@Environment(\\.openURL): openURLAction, as react-native-web's Linking opens a link", () => {
  test('a link opens in a new tab, resolved against the page; the completion is told after', async () => {
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const told: boolean[] = [];
    openURLAction({ absoluteString: 'https://mention.org/help' });
    openURLAction({ absoluteString: '/settings?tab=1' }, (accepted) => told.push(accepted));
    expect(open.mock.calls).toEqual([
      ['https://mention.org/help', '_blank', 'noopener'],
      [new URL('/settings?tab=1', window.location.href).toString(), '_blank', 'noopener'],
    ]);
    // As SwiftUI's completion and the React path's (a promise) are: never during the call.
    expect(told).toEqual([]);
    await flush();
    expect(told).toEqual([true]);
    open.mockRestore();
  });

  test('a link that is not a URL opens nothing and is told false', async () => {
    const open = jest.spyOn(window, 'open').mockReturnValue(null);
    const told: boolean[] = [];
    openURLAction({ absoluteString: 'http://[' }, (accepted) => told.push(accepted));
    await flush();
    expect(open).not.toHaveBeenCalled();
    expect(told).toEqual([false]);
    open.mockRestore();
  });
});

describe("@Environment(\\.safeAreaInsets) and @Environment(\\.contentInsets): the safe area, and a screen's chrome", () => {
  test("the safe area is the probe's env() padding, read whole, again on a resize", async () => {
    const real = window.getComputedStyle;
    let top = '0px';
    const computed = jest.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) =>
      el.getAttribute('aria-hidden') === 'true' && (el as HTMLElement).style.position === 'fixed'
        ? ({
            paddingTop: top,
            paddingBottom: '20.6px',
            paddingLeft: '',
            paddingRight: '0px',
          } as CSSStyleDeclaration)
        : real(el, pseudo),
    );
    const insets = safeAreaInsets();
    // One probe for the page, whatever reads it.
    expect(safeAreaInsets()).toBe(insets);
    expect(insets()).toEqual({ top: 0, leading: 0, bottom: 20, trailing: 0 });
    const root = host();
    mount(() => Text($r(() => `top ${insets().top} bottom ${insets().bottom}`)), root);
    expect(root.textContent).toBe('top 0 bottom 20');
    // The same object while it holds: a resize that changes nothing draws nothing again.
    const before = insets();
    window.dispatchEvent(new Event('resize'));
    expect(insets()).toBe(before);
    top = '47px';
    window.dispatchEvent(new Event('resize'));
    await flush();
    expect(root.textContent).toBe('top 47 bottom 20');
    // The page's real safe area again (none here) for what follows.
    computed.mockRestore();
    window.dispatchEvent(new Event('resize'));
    expect(insets()).toEqual({ top: 0, leading: 0, bottom: 0, trailing: 0 });
  });

  test("the content's insets are the safe area outside a screen, and its chrome inside one", async () => {
    const [chrome, setChrome] = $signal({ top: 64, bottom: 78 });
    const root = host();
    mount(
      () =>
        VStack(
          ...$provide([[screenInsets, $r(() => chrome())]] as const, () => {
            const content = contentInsets();
            return [Text($r(() => `${content().top} ${content().leading} ${content().bottom}`))];
          }),
        ),
      root,
    );
    expect(contentInsets()()).toBe(safeAreaInsets()());
    expect(root.textContent).toBe('64 0 78');
    setChrome({ top: 0, bottom: 0 });
    await flush();
    expect(root.textContent).toBe('0 0 0');
  });
});

describe("Menu: a trigger and its rows (Bloom's web DropdownMenu)", () => {
  // The open menu (a closing one leaves after its exit).
  const menu = () => document.querySelector('[role=menu]:not(.bl-floating-out)');
  const key = (target: Element, k: string) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const named = (name: string) =>
    [...(menu()?.querySelectorAll('.bl-menu-item') ?? [])].find(
      (r) => r.textContent === name,
    ) as HTMLElement;

  function build() {
    const [last, setLast] = $signal('none');
    const [pinned, setPinned] = $signal(false);
    const [sort, setSort] = $signal('best');
    const root = host();
    const dispose = mount(
      () =>
        Menu(
          m$label(Button(Text('More')), 'More'),
          m$onPress(Item('Copy link'), () => setLast('copy')),
          m$onPress(
            m$checked(
              Item('Pinned'),
              $r(() => pinned()),
            ),
            () => setPinned(!pinned()),
          ),
          m$onPress(m$disabled(Item('Archived')), () => setLast('archived')),
          Divider(),
          m$selection(
            m$title(
              Section(m$tag(Item('Best'), 'best'), m$tag(Item('Newest'), 'newest')),
              'Sort by',
            ),
            [sort, setSort] as const,
          ),
          Section(
            m$onPress(m$keepOpen(Item('Keep open')), () => setLast('kept')),
            m$onPress(m$destructive(Item('Delete')), () => setLast('delete')),
          ),
        ),
      root,
    );
    const trigger = root.querySelector('button') as HTMLButtonElement;
    return { last, pinned, sort, trigger, dispose };
  }

  test('the trigger toggles a menu of rows with their roles and states', async () => {
    const { trigger, dispose } = build();
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(menu()).toBeNull();
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(menu()?.getAttribute('aria-label')).toBe('Menu');
    const rows = [...(menu()?.querySelectorAll('.bl-menu-item') ?? [])].map(
      (r) => `${r.textContent}:${r.getAttribute('role')}:${r.getAttribute('aria-checked') ?? ''}`,
    );
    expect(rows).toEqual([
      'Copy link:menuitem:',
      'Pinned:menuitemcheckbox:false',
      'Archived:menuitem:',
      'Best:menuitemradio:true',
      'Newest:menuitemradio:false',
      'Keep open:menuitem:',
      'Delete:menuitem:',
    ]);
    expect(named('Archived').getAttribute('aria-disabled')).toBe('true');
    expect(menu()?.querySelector('.bl-menu-label')?.textContent).toBe('Sort by');
    trigger.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    dispose();
  });

  test('choosing runs the row and closes, unless it keeps the menu open; a disabled row does nothing', async () => {
    const { last, pinned, sort, trigger, dispose } = build();
    trigger.click();
    named('Copy link').click();
    await flush();
    expect(last()).toBe('copy');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    trigger.click();
    named('Pinned').click();
    await flush();
    expect(pinned()).toBe(true);
    trigger.click();
    expect(named('Pinned').getAttribute('aria-checked')).toBe('true');
    named('Newest').click();
    await flush();
    expect(sort()).toBe('newest');
    trigger.click();
    expect(named('Newest').getAttribute('aria-checked')).toBe('true');
    expect(named('Best').getAttribute('aria-checked')).toBe('false');
    named('Archived').click();
    expect(last()).toBe('copy');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    named('Keep open').click();
    expect(last()).toBe('kept');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    dispose();
    expect(menu()).toBeNull();
  });

  test('keys: arrows open it into the first or last row, move past a disabled row and wrap', () => {
    const { last, trigger, dispose } = build();
    trigger.focus();
    key(trigger, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Copy link');
    key(document.activeElement as Element, 'ArrowDown');
    key(document.activeElement as Element, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Best');
    key(document.activeElement as Element, 'End');
    expect(document.activeElement?.textContent).toBe('Delete');
    key(document.activeElement as Element, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Copy link');
    key(document.activeElement as Element, 'ArrowUp');
    expect(document.activeElement?.textContent).toBe('Delete');
    key(document.activeElement as Element, 'Enter');
    expect(last()).toBe('delete');
    expect(document.activeElement).toBe(trigger);
    key(trigger, 'ArrowUp');
    expect(document.activeElement?.textContent).toBe('Delete');
    key(document.activeElement as Element, 'Escape');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    dispose();
  });

  test('a press opens it with focus left on the trigger; Tab and a press outside close it', () => {
    const { trigger, dispose } = build();
    let pressed = 0;
    const behind = document.createElement('button');
    behind.addEventListener('click', () => (pressed += 1));
    document.body.appendChild(behind);
    trigger.focus();
    trigger.click();
    expect(document.activeElement).toBe(trigger);
    key(trigger, 'Tab');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
    trigger.click();
    // A press outside (nothing is laid over the page): it closes the list, and its click reaches nothing.
    behind.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    behind.click();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(pressed).toBe(0);
    behind.remove();
    dispose();
  });

  test('the portalled panel follows its trigger paint and releases it on a neutral trigger', async () => {
    const { trigger, dispose } = build();
    trigger.style.setProperty('--bl-trigger-menu-surface', 'rgb(40, 70, 90)');
    trigger.focus();
    key(trigger, 'ArrowDown');
    const panel = menu() as HTMLElement;
    expect(panel.style.getPropertyValue('--bl-fill')).toBe('rgb(40, 70, 90)');
    expect(panel.contains(document.activeElement)).toBe(true);
    trigger.classList.replace('bl-tone-accent', 'bl-tone-neutral');
    trigger.style.removeProperty('--bl-trigger-menu-surface');
    await flush();
    expect(panel.style.getPropertyValue('--bl-fill')).toBe('');
    key(panel, 'Escape');
    expect(document.activeElement).toBe(trigger);
    dispose();
  });

  test('.presented binds whether it is open', async () => {
    const [open, setOpen] = $signal(false);
    const root = host();
    const dispose = mount(
      () => m$presented(Menu(Button(Text('More')), Item('One')), [open, setOpen] as const),
      root,
    );
    expect(menu()).toBeNull();
    setOpen(true);
    await flush();
    expect(menu()).not.toBeNull();
    (root.querySelector('button') as HTMLButtonElement).click();
    expect(open()).toBe(false);
    await flush();
    expect(menu()).toBeNull();
    dispose();
  });
});

describe("EdgeScrim: Bloom's scrim, an SVG gradient over its box", () => {
  const stops = (e: Element) => [...e.querySelectorAll('stop')];

  test('solid at its edge, along the smoothstep ramp, from the surface fill', async () => {
    const root = host();
    const [edge, setEdge] = $signal('bottom');
    const dispose = mount(() => m$frame(EdgeScrim(edge), { height: 96 }), root);
    const e = root.firstElementChild as HTMLElement;
    expect(e.style.height).toBe('96px');
    expect(e.style.pointerEvents).toBe('none');
    const gradient = e.querySelector('linearGradient') as Element;
    expect([gradient.getAttribute('y1'), gradient.getAttribute('y2')]).toEqual(['1', '0']);
    const drawn = stops(e);
    expect(drawn).toHaveLength(17);
    expect(drawn.map((s) => s.getAttribute('stop-opacity'))).toEqual([
      '1',
      '0.9888',
      '0.957',
      '0.9077',
      '0.8438',
      '0.7681',
      '0.6836',
      '0.5933',
      '0.5',
      '0.4067',
      '0.3164',
      '0.2319',
      '0.1563',
      '0.0923',
      '0.043',
      '0.0112',
      '0',
    ]);
    expect(drawn[0]?.style.getPropertyValue('stop-color')).toBe(
      'var(--bloom-surface, var(--bloom-page))',
    );
    expect(e.querySelector('rect')?.getAttribute('fill')).toBe(`url(#${gradient.id})`);
    setEdge('top');
    await flush();
    expect([gradient.getAttribute('y1'), gradient.getAttribute('y2')]).toEqual(['0', '1']);
    dispose();
  });

  test('.color names its colour, a role at an opacity', () => {
    const root = host();
    const dispose = mount(
      () => VStack(m$color(EdgeScrim('top'), 'primary'), m$color(EdgeScrim('top'), 'error/60')),
      root,
    );
    const [first, second] = [...root.querySelectorAll('linearGradient')];
    expect(stops(first as Element)[0]?.style.getPropertyValue('stop-color')).toBe('var(--primary)');
    // A role at an opacity: the role, its opacity under each stop's (an rgba() stop's alpha).
    const faded = stops(second as Element);
    expect(faded[0]?.style.getPropertyValue('stop-color')).toBe('var(--error)');
    expect(faded.map((s) => s.getAttribute('stop-opacity')).slice(0, 2)).toEqual([
      '0.6',
      String(0.9888 * 0.6),
    ]);
    expect(first?.id).not.toBe(second?.id);
    dispose();
  });
});

test('a decoration is inert, inside the original control and beneath its label', () => {
  const onPress = jest.fn();
  const control = m$onPress(m$decoration(Button(Text('Ask Alia')), Text('Light')), onPress);
  const light = control.firstElementChild as HTMLElement;
  expect(light.className).toBe('bl-button-decoration');
  expect(STYLESHEET).toMatch(
    /:where\(\.bl-button:has\(>\s*\.bl-button-decoration\)\)\s*\{\s*position:\s*relative/,
  );
  expect(light.inert).toBe(true);
  expect(light.getAttribute('aria-hidden')).toBe('true');
  expect(light.nextElementSibling?.textContent).toBe('Ask Alia');
  m$decoration(control, Text('Second'));
  expect(control.querySelectorAll('.bl-button-decoration')).toHaveLength(1);
  expect(light.textContent).toBe('Second');
  control.click();
  expect(onPress).toHaveBeenCalledTimes(1);
});
