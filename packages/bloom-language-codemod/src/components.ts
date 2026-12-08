/**
 * Bloom components the language draws as a node of its own, mapped prop by
 * prop as the language's parity cases pair them
 * (`packages/bloom-language/parity/*.cases.tsx`). A prop not listed, or a
 * value in a form its rule does not take, keeps the element JSX. A rule
 * applies only where the language exports its node.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MODULE_OF } from './entries';
import { type Arg, LANGUAGE_PACKAGE } from './table';

/**
 * The forms a prop's value takes in a rule:
 * - `string`: a static string, or any expression that is no JSX (a hole);
 * - `token`: a static string only, written as it is (or through the rule's map);
 * - `flag`: bare (`.m()`), a literal (`.m(false)`) or an expression (`.m(x)`);
 * - `boolean`: as a flag, for a modifier whose value is required (bare is `.m(true)`);
 * - `mark`: bare or `{true}` only (`.m()`, a modifier that takes no value);
 * - `number`: a static number, or an expression (a hole);
 * - `handler`: a function, carried as it is;
 * - `view`: an element, converted when it can be, else embedded;
 * - `icon`: a Bloom icon component, by name;
 * - `literal`: a boolean literal (bare is `true`), through the rule's map (`'true'`, `'false'`);
 * - `refresh`: React Native's `RefreshControl` element, as a pull to refresh's
 *   value, action and tint (`.refreshable({ refreshing, onRefresh }, tint)`);
 * - `contentStyle`: a static content container style of paddings and a gap, as
 *   `.contentMargins(edge, token)` and `.spacing(token)`;
 * - `items`: an array of data (any expression but an element or a string), carried as it is;
 * - `element`: a JSX element, as a view; a fragment or a `const` holding an element, embedded
 *   (any other name may be a component);
 * - `row`: FlashList's `renderItem` as the node's row, which Bloom hands the
 *   same `{ item, index }`: an arrow of one parameter returning an expression (the
 *   parameter as written; an element its view, any other expression embedded), or a named function, carried
 *   as it is (`VirtualList(posts, renderPost)`), its identity kept;
 * - `empty`: an empty object literal (`screen={{}}`), as the bare modifier;
 * - `style`: a static style (an object literal, a module StyleSheet's style, or
 *   a list of them) as the node's box, each declaration through the className
 *   table as a View's, for a component that draws `style` on its outer view
 *   (the modifier name is unused);
 * - `className`: a static className laid out in a view of its own, as the
 *   modifiers of that view's build function (`.contentView((v) => v.padding('lg'))`),
 *   each class through the className table;
 * - `textStyle`: a part's label style of a `fontSize`, `lineHeight` and
 *   `fontWeight` (a weight chosen by a plain condition included), as `.font()`,
 *   `.leading()` and `.weight()` (the modifier name is unused);
 * - `content`: a text (as `string`), or an element as a view (as `view`): a
 *   top toolbar's title or subtitle;
 * - `placement`: Bloom's responsive placement, a static token
 *   (`placement="bottom"`) or an object of them (`{ base: 'bottom', md: 'center' }`),
 *   as `.presentAt(base, tiers)`.
 */
export type Form =
  | 'string'
  | 'token'
  | 'flag'
  | 'boolean'
  | 'mark'
  | 'number'
  | 'handler'
  | 'view'
  | 'icon'
  | 'literal'
  | 'refresh'
  | 'contentStyle'
  | 'items'
  | 'element'
  | 'row'
  | 'placement'
  | 'empty'
  | 'className'
  | 'style'
  | 'textStyle'
  | 'content'
  /** A style that is its fill alone (`{ backgroundColor }`): a role or an app colour. */
  | 'fill'
  /** A colour value (`theme.colors.background`): a role or an app colour. */
  | 'ink'
  /** A style that is its corner radius alone (`{ borderRadius: 12 }`): the radius token. */
  | 'radius'
  /** A style of frame lengths alone (`{ maxWidth: 540 }`): an object of their space tokens. */
  | 'frame'
  /** Bloom Screen's `reselect` handler: `.onReselect(refresh)` and `.reselectTop(isAtTop, scrollToTop)`. */
  | 'reselect'
  /** A list header container style that keeps the header to its content (`{ flexGrow: 0, flexShrink: 0, alignSelf: 'stretch' }`): the bare modifier. */
  | 'headerStyle';

/** A prop as a modifier: its name and form, and for a token, Bloom's value to the language's. */
export interface PropRule {
  readonly modifier: string;
  readonly form: Form;
  readonly map?: Readonly<Record<string, string>>;
  /**
   * A Bloom component (`module#export`) the node is drawn only inside when this
   * prop is given (a list bound to its screen, in a `Screen`): its parity draws both sides in one.
   */
  readonly within?: string;
  /**
   * A second prop that is the modifier's next argument (`onEndReachedThreshold`
   * to `.onEndReached(action, threshold)`); given without this prop, it is a reason.
   */
  readonly with?: readonly [prop: string, form: Form];
  /**
   * A token or a handler whose modifier takes `undefined` as no value of its own
   * (a Chip's `.tint()`, a list's `.onEndReached()`): a value or none chosen by a
   * plain condition is that choice.
   */
  readonly unset?: boolean;
  /** Fixed arguments after the value (`showsVerticalScrollIndicator` to `.scrollIndicators(value, 'vertical')`). */
  readonly args?: readonly Arg[];
  /**
   * A `mark` named by a static string (`type="tabs"`): each value the prop
   * takes, as the bare modifier (`true`) or none (`false`).
   */
  readonly marks?: Readonly<Record<string, boolean>>;
  /**
   * The modifier's one object argument's key (`maxWidth` to
   * `.frame({ maxWidth })`): the props of one modifier join one object.
   */
  readonly key?: string;
  /**
   * The close handler Bloom calls with no arguments when the reader dismisses
   * (`onClose`): the prop's value and it are one binding, `[open, () => onClose()]`,
   * a modifier that ends the chain (`.presented()`). Either alone is a reason.
   */
  readonly closedBy?: string;
  /** A modifier that ends the chain (`.control()`), drawn after every other. */
  readonly last?: boolean;
  /**
   * Props that are the modifier's options object after its value
   * (`bottomBarPlacement` to `.bottomToolbar(view, { placement })`), each by its key
   * and form; given without this prop, each is a reason.
   */
  readonly options?: Readonly<
    Record<string, readonly [key: string, form: Form, map?: Readonly<Record<string, string>>]>
  >;
}

/**
 * A constructor argument, in order:
 * - a prop (`optional` ones are `undefined` when absent);
 * - a binding: a value prop and its setter, `[value, setValue]`;
 * - the element's text children, as one string (or, naming a component
 *   `module#export`, the text children of its one child, that component with no props);
 * - an options object: each prop given, under its own name or the key named
 *   beside its form (none given, no argument);
 * - the label and glyphs of a chip or a button: its text children as a `Text`,
 *   the props naming its glyphs as an `Icon` before and after it.
 */
export type Param =
  | { readonly prop: string; readonly form: Form; readonly optional?: boolean }
  | {
      /** The value prop and its setter (or the setters Bloom takes for it, the first winning). */
      readonly binding: readonly [value: string, set: string | readonly string[]];
      readonly hole: 'boolean' | 'string' | 'number';
    }
  | { readonly text: true | string }
  | { readonly options: Readonly<Record<string, Form | readonly [key: string, form: Form]>> }
  | {
      /**
       * Its label from its text, with a glyph before or after it (an icon prop),
       * or a view there (an element prop, each of the names given: Bloom reads
       * either into the same slot).
       */
      readonly label: {
        readonly leading?: string;
        readonly trailing?: string;
        readonly leadingViews?: readonly string[];
        readonly trailingViews?: readonly string[];
      };
    };

export interface ComponentRule {
  /** The language constructor. */
  readonly node: string;
  readonly params?: readonly Param[];
  readonly props?: Readonly<Record<string, PropRule>>;
  /** The element's children as the constructor's rest arguments, each a view. */
  readonly children?: boolean;
  /** Modifiers with no argument the node always takes (a `TopToolbar` drawn as Bloom's TopToolbar: `.inPage()`). */
  readonly always?: readonly string[];
  /**
   * A Bloom component (`module#export`) it is drawn only inside (a screen's
   * scroll view in a `Screen`): its parity draws both sides in one.
   */
  readonly within?: string;
  /**
   * Components (`module#export`) whose context the Bloom component reads and
   * the language's node does not: inside one (in the file), the element stays JSX.
   */
  readonly outside?: readonly string[];
  /**
   * A shell around one input, drawn by the input's node: its children are the
   * input (`module#export`, by its own rule) between glyphs (`TextFieldIcon`),
   * which are the node's `icon` and `trailingIcon`; its own props join the input's.
   */
  readonly shell?: { readonly input: string; readonly icon: string };
  /**
   * Props gathered into one modifier's object, each given one under its own
   * name, its value carried as it is (`overscan={n}` into `.tuning({ overscan: n })`).
   */
  readonly gather?: { readonly modifier: string; readonly props: Readonly<Record<string, Form>> };
  /**
   * The style keys the Bloom component writes on its own views (Loading's containers: alignment,
   * padding, a row, the top bar's box). A `style` that sets other keys only, each to `undefined`
   * (`style={{ flex: undefined }}`), is no style: React Native's `[own, style]` keeps every one
   * of its own and draws nothing for an undefined key it never had.
   */
  readonly ownStyleKeys?: readonly string[];
  /** Props the Bloom component draws in a way no modifier of the node does, and how: each is the reason it stays JSX. */
  readonly differs?: Readonly<Record<string, string>>;
  /**
   * The parts (`module#export`, each by its own rule) its children are, converted
   * with it as one node: each child is one of them, a comment, or a `.map()` whose
   * function returns one. The language keys a part itself (by its value).
   */
  readonly parts?: readonly string[];
  /** The compound component (`module#export`) this is a part of: alone, it stays JSX. */
  readonly partOf?: string;
  /** A fragment among its children is its children, each one of them (React draws them so). */
  readonly fragments?: true;
}

const spec = JSON.parse(readFileSync(join(LANGUAGE_PACKAGE, 'spec/language.json'), 'utf8')) as {
  scales: {
    corner: Record<string, number>;
    space: Record<string, number>;
    avatarSize: Record<string, number>;
    iconSize: Record<string, number>;
  };
  enums: Record<string, readonly string[]>;
  nodes: Record<string, { densities?: readonly string[] }>;
};

/** The enums the toolbar rename gave new names, by the name a language before it has (vocabulary.ts). */
const LEGACY_ENUMS: Readonly<Record<string, string>> = {
  topToolbarPresentation: 'headerPresentation',
  topToolbarTone: 'headerTone',
  bottomToolbarPinning: 'footerPinning',
};

/** A spec enum as a token map: a value outside it is no token of the modifier's. */
function tokens(name: string): Readonly<Record<string, string>> {
  const values = spec.enums[name] ?? spec.enums[LEGACY_ENUMS[name] ?? ''];
  if (!values) throw new Error(`bloom-language-codemod: no enum ${name} in the spec`);
  return Object.fromEntries(values.map((value) => [value, value]));
}

/** Bloom Card's `radius` (`radius-16`) as the language's corner rung (`lg`): `resolveCardRadius` turned round. */
const CARD_RADIUS: Readonly<Record<string, string>> = Object.fromEntries([
  ...Object.entries(spec.scales.corner)
    .filter(([name]) => !name.startsWith('$'))
    .map(([name, value]) => [`radius-${value}`, name]),
  ['radius-max', 'full'],
  ['panel', 'panel'],
  ['concentric', 'concentric'],
]);

/** A node's densities, as the spec checks them per node. */
function densities(kind: string): Readonly<Record<string, string>> {
  const values = spec.nodes[kind]?.densities;
  if (!values) throw new Error(`bloom-language-codemod: no densities for ${kind} in the spec`);
  return Object.fromEntries(values.map((value) => [value, value]));
}

const p = (modifier: string, form: Form, map?: Readonly<Record<string, string>>): PropRule => ({
  modifier,
  form,
  map,
});

/** React Native's `keyboardDismissMode` as the language's `.scrollDismissesKeyboard()`. */
const DISMISS_MODE: Readonly<Record<string, string>> = {
  none: 'never',
  'on-drag': 'immediately',
  interactive: 'interactively',
};

/** A scroll indicator's boolean prop as `.scrollIndicators()` on its axis. */
const INDICATOR = { true: 'visible', false: 'hidden' } as const;
const indicator = (axis: 'vertical' | 'horizontal'): PropRule => ({
  ...p('scrollIndicators', 'literal', INDICATOR),
  args: [axis],
});

/** Bloom's dialog placements (`bottom`, `center`…), the language's `.presentAt()` tokens. */
export const DIALOG_PLACEMENT = tokens('dialogPlacement');
/** The breakpoints a responsive placement names over its `base`, `.presentAt()`'s tiers. */
export const PLACEMENT_TIERS: readonly string[] = ['sm', 'md', 'lg', 'xl'];

/** Bloom's spacing in points (`12`) as the language's space token (`md`), the spec's scale turned round. */
export const SPACE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(spec.scales.space)
    .filter(([name]) => !name.startsWith('$'))
    .map(([name, value]) => [String(value), name]),
);
/** An avatar's diameter in points as its rung. */
const AVATAR_SIZE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(spec.scales.avatarSize)
    .filter(([name]) => !name.startsWith('$'))
    .map(([name, value]) => [String(value), name]),
);
/** An icon's size in points as its rung. */
const ICON_SIZE: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(spec.scales.iconSize)
    .filter(([name]) => !name.startsWith('$'))
    .flatMap(([name, value]) => [
      [String(value), name],
      [name, name],
    ]),
);

/** The text input modifiers every field takes (`textInputProps` in the language's inputs). */
const TEXT_INPUT = {
  keyboardType: p('keyboard', 'token', tokens('keyboard')),
  autoCapitalize: p('autocapitalize', 'token', tokens('autocapitalize')),
  autoCorrect: p('autocorrect', 'boolean'),
  autoComplete: p('contentType', 'token', tokens('contentType')),
  returnKeyType: p('submitLabel', 'token', tokens('submitLabel')),
  onSubmitEditing: p('onSubmit', 'handler'),
  autoFocus: p('autoFocus', 'mark'),
  maxLength: p('maxLength', 'number'),
  inputMode: p('inputMode', 'token', tokens('inputMode')),
  // React Native's own event, handed on as it is.
  onSelectionChange: p('onSelectionChange', 'handler'),
} as const;

/** Bloom's accent tones as the Bloom tones they paint in (`appearance/colors.ts`, `PALETTE` read backwards). */
const ACCENT_TONE: Readonly<Record<string, string>> = {
  default: 'neutral',
  primary: 'accent',
  vivid: 'vivid',
  secondary: 'support',
  tertiary: 'action',
  success: 'success',
  warning: 'warning',
  error: 'danger',
  info: 'info',
};

/** The props a node takes from its press and name (`d.props()`). */
const NAMED = {
  accessibilityLabel: p('label', 'string'),
  accessibilityHint: p('hint', 'string'),
  testID: p('testID', 'string'),
} as const;

/** parity/settings.cases.tsx, SettingsSelect: its label, the selection and its choices. */
const SETTINGS_SELECT: ComponentRule = {
  node: 'SettingsSelect',
  params: [
    { prop: 'label', form: 'string' },
    { binding: ['value', 'onChange'], hole: 'string' },
    { prop: 'items', form: 'items' },
  ],
  props: {
    compact: p('compact', 'flag'),
    size: p('size', 'token', tokens('controlSize')),
    disabled: p('disabled', 'flag'),
    testID: p('testID', 'string'),
  },
};

/** `module#export` to its rule. */
const CURRENT_COMPONENT_RULES: Readonly<Record<string, ComponentRule>> = {
  // parity/overlays.cases.tsx, a presented dialog: its `open` and `onClose` one binding.
  '@oxy.so/bloom/dialog#Dialog': {
    node: 'Dialog',
    children: true,
    props: {
      open: { ...p('presented', 'boolean'), closedBy: 'onClose' },
      onDismissed: p('onDismissed', 'handler'),
      title: p('title', 'string'),
      description: p('message', 'string'),
      label: p('label', 'string'),
      actions: p('buttons', 'items'),
      placement: p('presentAt', 'placement'),
      header: p('topToolbar', 'items'),
      footer: p('bottomToolbar', 'view'),
      width: { ...p('frame', 'token', SPACE), key: 'width' },
      maxWidth: { ...p('frame', 'token', SPACE), key: 'maxWidth' },
      contentPadding: p('padding', 'token', SPACE),
      minSideGutter: p('sideGutter', 'token', SPACE),
      maxHeightRatio: p('maxHeightRatio', 'number'),
      dismissOnBackdrop: p('dismissOnBackdrop', 'boolean'),
      scrollable: p('scrollable', 'flag'),
      detached: p('detached', 'flag'),
      panelStyle: p('panelFrame', 'frame'),
      // Bloom's dialog control (`useDialogControl()`): presented by it, the chain's end as `.presented()` is.
      control: { ...p('control', 'handler'), last: true },
      testID: p('testID', 'string'),
    },
  },
  // parity/inputs.cases.tsx, Toggle (Switch).
  '@oxy.so/bloom/switch#Switch': {
    node: 'Toggle',
    params: [{ binding: ['checked', 'onCheckedChange'], hole: 'boolean' }],
    props: {
      size: p('size', 'token', tokens('controlSize')),
      tone: p('tint', 'token', tokens('tone')),
      disabled: p('disabled', 'flag'),
      accessibilityLabel: p('label', 'string'),
      testID: p('testID', 'string'),
    },
  },
  // parity/containers.cases.tsx, GroupedSection.
  '@oxy.so/bloom/grouped-section#GroupedSection': {
    node: 'GroupedSection',
    children: true,
    props: {
      title: p('title', 'string'),
      footer: p('caption', 'string'),
      variant: p('style', 'token', tokens('groupedSectionStyle')),
      separator: p('separator', 'token', tokens('groupedSeparator')),
      radius: p('radius', 'token', CARD_RADIUS),
      density: p('density', 'token', densities('groupedSection')),
      testID: p('testID', 'string'),
    },
  },
  '@oxy.so/bloom/grouped-section#GroupedSectionItem': {
    node: 'GroupedSectionItem',
    params: [{ prop: 'title', form: 'string' }],
    props: {
      icon: p('leadingView', 'view'),
      description: p('description', 'string'),
      value: p('value', 'string'),
      rightElement: p('trailing', 'view'),
      showChevron: p('chevron', 'flag'),
      titleNumberOfLines: p('lines', 'number'),
      descriptionLines: p('descriptionLines', 'number'),
      wrapControl: p('wrapControl', 'flag'),
      destructive: p('destructive', 'mark'),
      disabled: p('disabled', 'flag'),
      onPress: p('onPress', 'handler'),
      ...NAMED,
    },
  },
  // parity/screen.cases.tsx: a scroll view is the screen's.
  '@oxy.so/bloom/screen#ScreenScrollView': {
    node: 'ScrollView',
    children: true,
    within: '@oxy.so/bloom/screen#Screen',
    props: {
      keyboardShouldPersistTaps: p('keyboardTaps', 'token', tokens('keyboardTaps')),
      onEndReached: {
        ...p('onEndReached', 'handler'),
        with: ['onEndReachedThreshold', 'number'],
        unset: true,
      },
      refreshControl: p('refreshable', 'refresh'),
      showsVerticalScrollIndicator: indicator('vertical'),
      showsHorizontalScrollIndicator: indicator('horizontal'),
      contentContainerStyle: p('contentMargins', 'contentStyle'),
      contentContainerClassName: p('contentView', 'className'),
      stickyHeaderIndices: p('stickyIndices', 'items'),
      testID: p('testID', 'string'),
    },
  },
  // React Native's ScrollView outside a Screen (a sheet's content): the language's ScrollView
  // is React Native's own there, given only what its chain sets (#1255). Each region's own
  // parity (the corpus, NativeWind's ScrollView on its before side) proves it draws the same.
  'react-native#ScrollView': {
    node: 'ScrollView',
    children: true,
    props: {
      keyboardShouldPersistTaps: p('keyboardTaps', 'token', tokens('keyboardTaps')),
      showsVerticalScrollIndicator: indicator('vertical'),
      showsHorizontalScrollIndicator: indicator('horizontal'),
      contentContainerStyle: p('contentMargins', 'contentStyle'),
      contentContainerClassName: p('contentView', 'className'),
      testID: p('testID', 'string'),
    },
  },
  // parity/navigation.cases.tsx: the page's bottom toolbar, its actions its toolbar.
  '@oxy.so/bloom/bottom-toolbar#BottomToolbar': {
    node: 'BottomToolbar',
    children: true,
    props: {
      actions: p('toolbar', 'view'),
      position: p('pinning', 'token', tokens('bottomToolbarPinning')),
      scrim: p('scrollEdge', 'token', tokens('scrollEdge')),
      testID: p('testID', 'string'),
    },
  },
  // parity/settings.cases.tsx.
  '@oxy.so/bloom/settings-modal#SettingsSection': {
    node: 'SettingsSection',
    params: [{ prop: 'label', form: 'string', optional: true }],
    children: true,
    props: {
      description: p('description', 'string'),
      action: p('trailing', 'view'),
      testID: p('testID', 'string'),
    },
  },
  '@oxy.so/bloom/settings-modal#SettingsValueField': {
    node: 'SettingsValue',
    params: [{ text: true }],
    props: {
      icon: p('icon', 'icon'),
      muted: p('muted', 'flag'),
      testID: p('testID', 'string'),
    },
  },
  // parity/inputs.cases.tsx, TextField: a bare TextFieldInput draws the TextField shell itself.
  '@oxy.so/bloom/text-field#TextFieldInput': {
    node: 'TextField',
    params: [
      { binding: ['value', ['onValueChange', 'onChangeText']], hole: 'string' },
      { prop: 'label', form: 'string' },
    ],
    // A bare input draws its own shell, with the enclosing Field's state; the node draws its shell as it is.
    outside: ['@oxy.so/bloom/text-field#TextField', '@oxy.so/bloom/field#Field'],
    props: {
      placeholder: p('placeholder', 'string'),
      size: p('size', 'token', tokens('controlSize')),
      invalid: p('invalid', 'flag'),
      disabled: p('disabled', 'flag'),
      floatingLabel: p('floatingLabel', 'mark'),
      multiline: p('multiline', 'flag'),
      editable: p('editable', 'boolean'),
      ...TEXT_INPUT,
      inputRef: p('inputRef', 'handler'),
      textContentType: p('textContentType', 'token', tokens('textContentType')),
      accessibilityHint: p('hint', 'string'),
      testID: p('testID', 'string'),
    },
  },
  // parity/inputs.cases.tsx, TextField: the shell an app writes around its input.
  '@oxy.so/bloom/text-field#TextField': {
    node: 'TextField',
    shell: {
      input: '@oxy.so/bloom/text-field#TextFieldInput',
      icon: '@oxy.so/bloom/text-field#TextFieldIcon',
    },
    props: {
      size: p('size', 'token', tokens('controlSize')),
      invalid: p('invalid', 'flag'),
      // Measured: a shell's disabled draws what the node's .disabled() draws.
      disabled: p('disabled', 'flag'),
    },
  },
  // parity/containers.cases.tsx, Card.
  '@oxy.so/bloom/card#Card': {
    node: 'Card',
    children: true,
    props: {
      appearance: p('style', 'token', tokens('appearance')),
      tone: p('tint', 'token', tokens('tone')),
      radius: p('radius', 'token', CARD_RADIUS),
      elevation: p('elevation', 'token', tokens('cardElevation')),
      border: p('outline', 'token', tokens('cardBorder')),
      clipContent: p('clipped', 'mark'),
      disabled: p('disabled', 'flag'),
      onPress: p('onPress', 'handler'),
      style: p('box', 'style'),
      ...NAMED,
    },
  },
  // parity/chat.cases.tsx, ChatEmptyState.
  '@oxy.so/bloom/chat-screen#ChatEmptyState': {
    node: 'ChatEmptyState',
    params: [
      {
        options: {
          title: 'string',
          description: 'string',
          notice: 'string',
          illustration: 'view',
          action: 'view',
        },
      },
    ],
    props: { testID: p('testID', 'string') },
  },
  // parity/list.cases.tsx, Row (Bloom Item).
  '@oxy.so/bloom/item#Item': {
    node: 'Row',
    params: [{ prop: 'title', form: 'string', optional: true }],
    props: {
      subtitle: p('subtitle', 'string'),
      leading: p('leadingView', 'view'),
      trailing: p('trailing', 'view'),
      size: p('size', 'token', tokens('controlSize')),
      titleNumberOfLines: p('lines', 'number'),
      disabled: p('disabled', 'flag'),
      destructive: p('destructive', 'mark'),
      selected: p('selected', 'flag'),
      active: p('active', 'boolean'),
      highlighted: p('highlighted', 'flag'),
      contentDensity: p('density', 'token', densities('row')),
      // A web role (Item's `role`): an option of a listbox is the language's `.role('option')`.
      role: p('role', 'token', { option: 'option' }),
      // A press or none chosen by a plain condition (`full ? undefined : add`): no press, no button.
      onPress: { ...p('onPress', 'handler'), unset: true },
      onLongPress: p('onLongPress', 'handler'),
      ...NAMED,
    },
  },
  // parity/inputs.cases.tsx, Field.
  '@oxy.so/bloom/field#Field': {
    node: 'Field',
    params: [{ prop: 'label', form: 'string', optional: true }],
    children: true,
    props: {
      description: p('description', 'string'),
      error: p('error', 'string'),
      required: p('required', 'flag'),
      disabled: p('disabled', 'flag'),
      multiple: p('multiple', 'flag'),
      // Bloom's Field draws its `style` on its outer view, the node's box (`{ flex: 1 }` is `.grow()`).
      style: p('box', 'style'),
      testID: p('testID', 'string'),
    },
  },
  // parity/inputs.cases.tsx, TextEditor (Textarea).
  '@oxy.so/bloom/textarea#Textarea': {
    node: 'TextEditor',
    params: [
      { binding: ['value', ['onValueChange', 'onChangeText']], hole: 'string' },
      { prop: 'label', form: 'string', optional: true },
    ],
    // Inside a Field, Bloom's Textarea takes the field's state.
    outside: ['@oxy.so/bloom/field#Field'],
    props: {
      placeholder: p('placeholder', 'string'),
      hint: p('description', 'string'),
      size: p('size', 'token', tokens('controlSize')),
      disabled: p('disabled', 'flag'),
      invalid: p('invalid', 'flag'),
      required: p('required', 'flag'),
      rows: p('rows', 'number'),
      autoResize: { ...p('autoResize', 'mark'), with: ['maxRows', 'number'] },
      resize: p('resize', 'token', tokens('textareaResize')),
      showCount: p('showCount', 'mark'),
      ...TEXT_INPUT,
      // The ref of its TextInput, written as it is.
      inputRef: p('inputRef', 'handler'),
      accessibilityLabel: p('label', 'string'),
      accessibilityHint: p('hint', 'string'),
      testID: p('testID', 'string'),
    },
  },
  // parity/inputs.cases.tsx, Search.
  '@oxy.so/bloom/search#Search': {
    node: 'Search',
    params: [{ binding: ['value', ['onValueChange', 'onChangeText']], hole: 'string' }],
    outside: ['@oxy.so/bloom/field#Field'],
    props: {
      label: p('label', 'string'),
      placeholder: p('placeholder', 'string'),
      size: p('size', 'token', tokens('controlSize')),
      disabled: p('disabled', 'flag'),
      onClearText: p('onClearText', 'handler'),
      ...TEXT_INPUT,
      // Bloom's Search hands its `ref` to its TextInput: the language's `.inputRef()`.
      ref: p('inputRef', 'handler'),
      editable: p('editable', 'boolean'),
      testID: p('testID', 'string'),
    },
  },
  // parity/inputs.cases.tsx, Checkbox.
  '@oxy.so/bloom/checkbox#Checkbox': {
    node: 'Checkbox',
    params: [
      { binding: ['checked', 'onCheckedChange'], hole: 'boolean' },
      { prop: 'label', form: 'string', optional: true },
    ],
    props: {
      description: p('description', 'string'),
      size: p('size', 'token', tokens('controlSize')),
      tone: p('tint', 'token', tokens('tone')),
      disabled: p('disabled', 'flag'),
      readOnly: p('readOnly', 'mark'),
      indeterminate: p('indeterminate', 'flag'),
      accessibilityLabel: p('label', 'string'),
      testID: p('testID', 'string'),
    },
  },
  // parity/pieces.cases.tsx and material.cases.tsx: the small pieces.
  '@oxy.so/bloom/divider#Divider': {
    node: 'Divider',
    props: {
      variant: p('lineStyle', 'token', tokens('dividerStyle')),
      spacing: p('spacing', 'token', SPACE),
      ...NAMED,
    },
  },
  '@oxy.so/bloom/loading#Loading': {
    node: 'Loading',
    // src/loading/LoadingBase.tsx's `styles` (container, topContainer, topLoadingView, inlineContainer).
    ownStyleKeys: [
      'alignItems',
      'justifyContent',
      'padding',
      'width',
      'height',
      'position',
      'overflow',
      'top',
      'left',
      'flexDirection',
    ],
    props: {
      variant: p('style', 'token', tokens('loadingStyle')),
      size: p('size', 'token', tokens('controlSize')),
      tone: p('tint', 'token', tokens('tone')),
      // An app's own colour (`#fff` over a photo): the tint, as written.
      color: p('tint', 'ink'),
      ...NAMED,
    },
  },
  '@oxy.so/bloom/badge#Badge': {
    node: 'Badge',
    params: [{ prop: 'content', form: 'string', optional: true }],
    props: {
      variant: p('style', 'token', tokens('badgeStyle')),
      tone: p('tint', 'token', tokens('tone')),
      size: p('size', 'token', tokens('badgeSize')),
      icon: p('icon', 'icon'),
      dot: p('dot', 'mark'),
      max: p('max', 'number'),
      placement: p('placement', 'token', tokens('badgePlacement')),
      color: p('color', 'token', tokens('accentTone')),
      ...NAMED,
    },
  },
  '@oxy.so/bloom/icon-circle#IconCircle': {
    node: 'IconCircle',
    params: [{ prop: 'icon', form: 'icon' }],
    props: { size: p('size', 'token', ICON_SIZE), ...NAMED },
  },
  // parity/avatar.cases.tsx.
  '@oxy.so/bloom/avatar#Avatar': {
    node: 'Avatar',
    params: [
      { prop: 'source', form: 'string', optional: true },
      { options: { variant: 'string', name: 'string', initials: 'string' } },
    ],
    props: {
      size: p('size', 'token', AVATAR_SIZE),
      shape: p('shape', 'token', tokens('shapeName')),
      motion: p('motion', 'token', tokens('avatarMotion')),
      verified: p('verified', 'flag'),
      live: p('live', 'flag'),
      alt: p('label', 'string'),
      style: p('cornerRadius', 'radius'),
      testID: p('testID', 'string'),
    },
  },
  // parity/material.cases.tsx, Grid (ResponsiveGrid).
  '@oxy.so/bloom/grid#ResponsiveGrid': {
    node: 'Grid',
    children: true,
    props: {
      maxColumns: p('columns', 'number'),
      minItemWidth: p('minCellWidth', 'token', SPACE),
      gap: p('spacing', 'token', SPACE),
      flow: p('flow', 'token', tokens('gridFlow')),
      stretchItems: p('stretchItems', 'flag'),
      ...NAMED,
    },
  },
  // parity/engagement.cases.tsx, Action (EngagementAction).
  '@oxy.so/bloom/engagement-bar#EngagementAction': {
    node: 'Action',
    within: '@oxy.so/bloom/engagement-bar#EngagementBar',
    params: [
      { prop: 'icon', form: 'icon' },
      { prop: 'accessibilityLabel', form: 'string' },
      {
        options: {
          activeIcon: 'icon',
          popOnActivate: ['pop', 'boolean'],
          rollCount: 'boolean',
          busy: 'boolean',
        },
      },
    ],
    props: {
      count: p('count', 'number'),
      active: p('active', 'boolean'),
      tone: p('tint', 'token', tokens('engagementTone')),
      onPress: p('onPress', 'handler'),
      onLongPress: p('onLongPress', 'handler'),
      accessibilityHint: p('hint', 'string'),
      testID: p('testID', 'string'),
    },
  },
  // parity/containers.cases.tsx, Chip: an `Icon` before its `Text` leads it, one after trails it.
  '@oxy.so/bloom/chip#Chip': {
    node: 'Chip',
    // Bloom draws `leading` (or `startIcon`) and `trailing` (or `endIcon`) in the glyph's slot.
    params: [
      {
        label: {
          leading: 'leadingIcon',
          trailing: 'trailingIcon',
          leadingViews: ['leading', 'startIcon'],
          trailingViews: ['trailing', 'endIcon'],
        },
      },
    ],
    props: {
      // `inverted` is Bloom's chip variant; the appearances are its `appearance`, which
      // Bloom reads over a variant of the same name (`solid`, `subtle`).
      variant: p('style', 'token', { inverted: 'inverted', solid: 'solid', subtle: 'subtle' }),
      appearance: p('style', 'token', tokens('appearance')),
      tone: { ...p('tint', 'token', tokens('tone')), unset: true },
      // An accent tone is the Bloom tone Bloom's Chip paints it in (`bloomToneOf`).
      color: { ...p('tint', 'token', ACCENT_TONE), unset: true },
      size: p('size', 'token', tokens('chipSize')),
      hue: p('hue', 'token', tokens('chipHue')),
      selected: p('selected', 'flag'),
      disabled: p('disabled', 'flag'),
      onPress: p('onPress', 'handler'),
      onLongPress: p('onLongPress', 'handler'),
      ...NAMED,
    },
  },
  // parity/containers.cases.tsx, Admonition: its text as a `Text`, which it draws as its AdmonitionText.
  '@oxy.so/bloom/admonition#Admonition': {
    node: 'Admonition',
    params: [{ label: {} }],
    props: {
      type: p('style', 'token', tokens('admonitionStyle')),
      size: p('size', 'token', tokens('controlSize')),
    },
  },
  // parity/screen.cases.tsx and top toolbar cases: Bloom's TopToolbar, in the page on every platform.
  '@oxy.so/bloom/top-toolbar#TopToolbar': {
    node: 'TopToolbar',
    params: [{ prop: 'title', form: 'content', optional: true }],
    always: ['inPage'],
    props: {
      subtitle: p('subtitle', 'content'),
      actions: p('toolbar', 'view'),
      leading: p('toolbarLeading', 'view'),
      // Bloom's own back (`undefined`) or none (`null`), chosen at render as written.
      onBack: { ...p('onBack', 'handler'), unset: true },
      backLabel: p('backLabel', 'string'),
      headingLevel: p('headingLevel', 'number'),
      scrim: p('scrollEdge', 'token', tokens('scrollEdge')),
      presentation: p('presentation', 'token', tokens('topToolbarPresentation')),
      safeArea: p('safeArea', 'flag'),
      titleAlign: p('titleAlign', 'token', tokens('titleAlign')),
      accessory: p('accessory', 'view'),
      tone: p('tone', 'token', tokens('topToolbarTone')),
      scrimFalloff: p('scrimFalloff', 'token', tokens('scrimFalloff')),
      // A theme colour as its role, an app colour (`#000000`) as its own.
      scrimColor: p('scrimColor', 'ink'),
      titleReveal: p('titleReveal', 'token', tokens('titleReveal')),
      testID: p('testID', 'string'),
    },
  },
  '@oxy.so/bloom/loading#SpinnerIcon': {
    node: 'SpinnerIcon',
    props: {
      size: p('size', 'token', ICON_SIZE),
      // A theme colour as its role, an app colour as its own (`ON_VIDEO_COLOR`).
      color: p('tint', 'ink'),
      testID: p('testID', 'string'),
    },
  },
  // parity/slider.cases.tsx.
  '@oxy.so/bloom/slider#Slider': {
    node: 'Slider',
    params: [
      { binding: ['value', 'onValueChange'], hole: 'number' },
      { prop: 'label', form: 'string', optional: true },
    ],
    props: {
      min: { ...p('bounds', 'number'), with: ['max', 'number'] },
      step: p('step', 'number'),
      keyboardStep: p('keyboardStep', 'number'),
      size: p('size', 'token', tokens('controlSize')),
      tone: p('tint', 'token', tokens('tone')),
      disabled: p('disabled', 'flag'),
      showTooltip: p('showsValue', 'boolean'),
      formatValue: p('valueFormat', 'handler'),
      onSlidingComplete: p('onCommit', 'handler'),
      ...NAMED,
    },
  },
  // parity/containers.cases.tsx, Tabs: the strip and its tabs, one node.
  '@oxy.so/bloom/tabs#Tabs': {
    node: 'Tabs',
    params: [{ binding: ['value', 'onValueChange'], hole: 'string' }],
    parts: ['@oxy.so/bloom/tabs#TabsTrigger'],
    props: {
      variant: p('style', 'token', tokens('tabsStyle')),
      fullWidth: p('fullWidth', 'flag'),
      onReorder: p('onReorder', 'handler'),
      pressOpenTab: p('pressOpenTab', 'token', tokens('pressOpenTab')),
      label: p('label', 'string'),
      testID: p('testID', 'string'),
      style: p('box', 'style'),
    },
  },
  '@oxy.so/bloom/tabs#TabsTrigger': {
    node: 'TabItem',
    partOf: '@oxy.so/bloom/tabs#Tabs',
    params: [
      { prop: 'value', form: 'string' },
      { prop: 'label', form: 'string' },
    ],
    props: {
      leadingIcon: p('icon', 'icon'),
      count: p('count', 'number'),
      disabled: p('disabled', 'flag'),
      iconOnly: p('iconOnly', 'mark'),
      reorderable: p('reorderable', 'flag'),
      trailing: p('trailing', 'view'),
      onLongPress: p('onLongPress', 'handler'),
      testID: p('testID', 'string'),
      style: p('box', 'style'),
      textStyle: p('label', 'textStyle'),
    },
  },
  // parity/inputs.cases.tsx, Segmented (SegmentedControl): its items are its options.
  '@oxy.so/bloom/segmented-control#SegmentedControl': {
    node: 'Segmented',
    params: [{ binding: ['value', ['onValueChange', 'onChange']], hole: 'string' }],
    parts: ['@oxy.so/bloom/segmented-control#SegmentedControlItem'],
    props: {
      // Bloom's `type` is `radio` by default; the node draws `tabs` with `.tabs()`.
      type: { ...p('tabs', 'mark'), marks: { radio: false, tabs: true } },
      variant: p('style', 'token', tokens('segmentedStyle')),
      size: p('size', 'token', tokens('controlSize')),
      disabled: p('disabled', 'flag'),
      label: p('label', 'string'),
      accessibilityHint: p('hint', 'string'),
      testID: p('testID', 'string'),
    },
  },
  '@oxy.so/bloom/segmented-control#SegmentedControlItem': {
    node: 'Option',
    partOf: '@oxy.so/bloom/segmented-control#SegmentedControl',
    params: [
      { prop: 'value', form: 'string' },
      { text: '@oxy.so/bloom/segmented-control#SegmentedControlItemText' },
    ],
    props: { disabled: p('disabled', 'flag'), testID: p('testID', 'string') },
  },
  // parity/settings.cases.tsx: the settings row's select, from either entry.
  '@oxy.so/bloom/settings-modal#SettingsSelect': SETTINGS_SELECT,
  '@oxy.so/bloom/settings-modal/select#SettingsSelect': SETTINGS_SELECT,
  // parity/avatar.cases.tsx, AvatarGroup.
  '@oxy.so/bloom/avatar-group#AvatarGroup': {
    node: 'AvatarGroup',
    params: [{ prop: 'items', form: 'items' }],
    props: {
      layout: p('layout', 'token', tokens('avatarLayout')),
      size: p('size', 'token', AVATAR_SIZE),
      shape: p('shape', 'token', tokens('shapeName')),
      motion: p('motion', 'token', tokens('avatarMotion')),
      max: p('max', 'number'),
      total: p('total', 'number'),
      spacing: p('spacing', 'token', SPACE),
      overflow: p('overflow', 'token', tokens('avatarOverflow')),
      showInitials: p('initials', 'mark'),
      onPressItem: p('onPressItem', 'handler'),
      hoverCard: p('hoverCard', 'flag'),
      ringColor: p('ringColor', 'ink'),
      renderItemAction: p('itemAction', 'row'),
      variant: p('variant', 'string'),
      accessibilityLabel: p('label', 'string'),
      testID: p('testID', 'string'),
    },
  },
  // parity/list.cases.tsx, List: its rows from data.
  '@oxy.so/bloom/list#List': {
    node: 'List',
    params: [{ prop: 'items', form: 'items' }],
    props: {
      separator: p('separator', 'token', tokens('listSeparator')),
      scrollable: p('scrollable', 'flag'),
      stickyHeaders: p('stickyHeaders', 'flag'),
      header: p('headerContent', 'view'),
      footer: p('footerContent', 'view'),
      empty: p('emptyState', 'view'),
      loading: p('loading', 'flag'),
      loadingCount: p('loadingRows', 'number'),
      accessibilityLabel: p('label', 'string'),
      testID: p('testID', 'string'),
    },
  },
  // parity/list.cases.tsx, VirtualList: its data and the row each item draws.
  '@oxy.so/bloom/list#VirtualList': {
    node: 'VirtualList',
    params: [
      { prop: 'data', form: 'items' },
      { prop: 'renderItem', form: 'row' },
    ],
    props: {
      keyExtractor: p('itemKey', 'handler'),
      getItemType: p('itemType', 'handler'),
      estimatedItemSize: p('estimatedItemSize', 'number'),
      contentContainerStyle: p('contentMargins', 'contentStyle'),
      numColumns: p('columns', 'number'),
      overrideItemLayout: p('itemLayout', 'handler'),
      onEndReached: {
        ...p('onEndReached', 'handler'),
        with: ['onEndReachedThreshold', 'number'],
        unset: true,
      },
      restorationKey: p('restorationKey', 'string'),
      stickyHeaderIndices: p('stickyIndices', 'items'),
      ListHeaderComponent: p('headerContent', 'element'),
      ListHeaderComponentStyle: p('headerFitsContent', 'headerStyle'),
      ListFooterComponent: p('footerContent', 'element'),
      ListEmptyComponent: p('emptyState', 'element'),
      // A query-driven pull to refresh: `.refreshable({ refreshing, onRefresh })`, as written.
      refreshing: { ...p('refreshable', 'boolean'), key: 'refreshing' },
      onRefresh: { ...p('refreshable', 'handler'), key: 'onRefresh', unset: true },
      screen: { ...p('screen', 'empty'), within: '@oxy.so/bloom/screen#Screen' },
      scrollbar: p('scrollbar', 'token', tokens('scrollbarVisibility')),
      keyboardShouldPersistTaps: p('keyboardTaps', 'token', tokens('keyboardTaps')),
      keyboardDismissMode: p('scrollDismissesKeyboard', 'token', DISMISS_MODE),
      testID: p('testID', 'string'),
    },
    // The engine's knobs, as the language's `VirtualListTuning` names them.
    gather: {
      modifier: 'tuning',
      props: {
        overscan: 'number',
        removeClippedSubviews: 'flag',
        maxToRenderPerBatch: 'number',
        windowSize: 'number',
        initialNumToRender: 'number',
        recycleItems: 'flag',
        maintainVisibleContentPosition: 'flag',
        drawDistance: 'number',
        maxItemsInRecyclePool: 'number',
      },
    },
  },
  // parity/chat.cases.tsx, ChatSearchField: the query a binding, the rest its options.
  '@oxy.so/bloom/chat-list#ChatSearchField': {
    node: 'ChatSearchField',
    params: [
      { binding: ['value', 'onChangeText'], hole: 'string' },
      {
        options: {
          placeholder: 'string',
          clearLabel: 'string',
          onClear: 'handler',
          onSubmit: 'handler',
          onFocus: 'handler',
          onBlur: 'handler',
          trailing: 'view',
          autoFocus: 'boolean',
        },
      },
    ],
    props: { accessibilityLabel: p('label', 'string'), testID: p('testID', 'string') },
  },
};

/**
 * Bloom's typography components, each its Text in a text style
 * (parity/text.cases.tsx, `textStyle`). `Blockquote` is a View around its Text.
 */
export const TEXT_STYLES: Readonly<Record<string, string>> = {
  Title: 'title',
  Subtitle: 'subtitle',
  H1: 'h1',
  H2: 'h2',
  H3: 'h3',
  H4: 'h4',
  H5: 'h5',
  H6: 'h6',
  P: 'paragraph',
  Lead: 'lead',
  Large: 'large',
  Small: 'small',
  Muted: 'muted',
};

/** Components removed in Bloom 22 that apps on 21 still draw, and what replaces each (docs/migrating-to-22.mdx). */
export const REMOVED: Readonly<Record<string, string>> = {
  '@oxy.so/bloom/settings-modal#SettingsRow':
    '`GroupedSectionItem` (its `title` and `rightElement`) in a `GroupedSection`',
  '@oxy.so/bloom/settings-modal#SettingsCard': '`GroupedSection`',
  '@oxy.so/bloom/button#GlyphButton':
    '`Button appearance="plain" tone="neutral"` (`glyphSize` is `iconSize`, `busy` is `loading`)',
  '@oxy.so/bloom/button#CloseButton': '`Button icon={CloseIcon}` with an `accessibilityLabel`',
  '@oxy.so/bloom/button-group#ButtonGroup': '`Button.Group` holding ordinary `Button`s',
  '@oxy.so/bloom/button-group#ButtonGroupItem': 'a `Button` in a `Button.Group`',
};

/**
 * Bloom components that stay JSX whatever their props, and why: the language
 * draws them, but not as a node a region can hold in their place.
 */
export const KEPT: Readonly<Record<string, string>> = {
  '@oxy.so/bloom/fab#Fab':
    'a Bloom Fab is the language’s `FAB(Icon(icon), Text(label)).glass(identity)`, its solid fill: it converts with its icon and label props (`convertFab`)',
  '@oxy.so/bloom/dropdown-menu#DropdownMenu':
    "a Bloom DropdownMenu is the language’s `Menu(trigger, ...rows).menuStyle('dropdown')`: it converts with its trigger and its rows (`convertDropdownMenu`)",
  '@oxy.so/bloom/screen#Screen':
    'a Bloom Screen is what a `screen()` body returns in the language, its chrome the modifiers of what each branch returns: a component whose every return is a Screen converts whole (`SCREEN`)',
  '@oxy.so/bloom/app-shell#AppShell':
    'a Bloom AppShell is a layout route’s `AppLayout(navigator)` in the language (`.shellLayout()`, `.panels(Panel(…))`); no node a region holds draws one',
  '@oxy.so/bloom/app-shell#AppShellPanels':
    'Bloom’s AppShellPanels are an `AppLayout`’s `.panels(Panel(…))` in the language, not a node a region holds',
  '@oxy.so/bloom/app-shell#AppShellPanel':
    'a Bloom AppShellPanel is a `Panel(id, content)` of an `AppLayout`’s `.panels()` in the language, not a node a region holds',
};

/** Bloom Screen's `bottomBarKeyboardBehavior`, the bottom toolbar's `keyboard`: the same names. */
const BOTTOM_TOOLBAR_KEYBOARD = { hide: 'hide', visible: 'visible', follow: 'follow' } as const;

/**
 * A Bloom `Screen` returned by a route (parity/screen.cases.tsx, `ScreenHost`):
 * its one child is the body's root, and several (a fragment's included) are a
 * `Group`'s; its props are the root's screen modifiers. Its top toolbar element is
 * its view: Bloom's TopToolbar is `TopToolbar(…).inPage()`, the Screen's own top toolbar
 * on every platform (a bare `TopToolbar` would be the system bar on iOS in a native
 * stack). Its bottom bar is the screen's `.bottomToolbar()`.
 */
export const SCREEN: ComponentRule = {
  node: 'screen',
  children: true,
  fragments: true,
  props: {
    topToolbar: p('topToolbar', 'element'),
    // Bloom 22 named the same slot `header`: apps the codemod reads still write it.
    header: p('topToolbar', 'element'),
    bottomBar: {
      ...p('bottomToolbar', 'element'),
      options: {
        bottomBarPlacement: ['placement', 'token', tokens('chromePlacement')],
        bottomBarKeyboardBehavior: ['keyboard', 'token', BOTTOM_TOOLBAR_KEYBOARD],
      },
    },
    scroll: p('screenScroll', 'token', tokens('screenScroll')),
    kind: p('screenKind', 'token', tokens('screenKind')),
    documentScroll: p('documentScroll', 'flag'),
    topToolbarPlacement: p('topToolbarPlacement', 'token', tokens('chromePlacement')),
    headerPlacement: p('topToolbarPlacement', 'token', tokens('chromePlacement')),
    contentClearance: p('contentClearance', 'token', SPACE),
    navigationScope: p('navigationScope', 'token', tokens('navigationScope')),
    colorPreset: p('colorPreset', 'token', tokens('colorPreset')),
    style: p('screenBackground', 'fill'),
    reselect: p('onReselect', 'reselect'),
    testID: p('testID', 'string'),
  },
};

/**
 * The rules by the component an app writes. The codemod reads apps written against Bloom 22, whose
 * `PageHeader` and `PageFooter` are today's `TopToolbar` and `BottomToolbar`, so both names reach the
 * same rule: keying the rules by the new names alone leaves a 22-era page's toolbar as JSX.
 */
export const COMPONENT_RULES: Readonly<Record<string, ComponentRule>> = {
  ...CURRENT_COMPONENT_RULES,
  '@oxy.so/bloom/page-header#PageHeader': CURRENT_COMPONENT_RULES[
    '@oxy.so/bloom/top-toolbar#TopToolbar'
  ] as ComponentRule,
  '@oxy.so/bloom/page-footer#PageFooter': CURRENT_COMPONENT_RULES[
    '@oxy.so/bloom/bottom-toolbar#BottomToolbar'
  ] as ComponentRule,
};

/** The rule for a Bloom component, when the checked-out language draws its node. */
export function ruleFor(module: string, imported: string): ComponentRule | undefined {
  const rule = COMPONENT_RULES[`${module}#${imported}`];
  return rule && MODULE_OF.has(rule.node) ? rule : undefined;
}
