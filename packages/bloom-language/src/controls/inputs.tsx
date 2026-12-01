import {
  type ComponentRef,
  createElement,
  type ReactElement,
  type RefObject,
  useEffect,
  useRef,
} from 'react';
import type { TextInput, TextInputSelectionChangeEvent } from 'react-native';
import type { BloomSize, BloomTone } from '@oxy.so/bloom/appearance';
import { Field as BloomField } from '@oxy.so/bloom/field';
import { Label as BloomLabel } from '@oxy.so/bloom/label';
import { Search as BloomSearch, type SearchToken } from '@oxy.so/bloom/search';
import { Switch } from '@oxy.so/bloom/switch';
import {
  TextField as BloomTextField,
  TextFieldGhost,
  TextFieldIcon,
  TextFieldInput,
  TextFieldPrefix,
  TextFieldSuffix,
} from '@oxy.so/bloom/text-field';
import { Textarea } from '@oxy.so/bloom/textarea';

import type { Binding } from '../binding';
import type { ENUMS } from '../generated/spec.generated';
import {
  type ButtonView,
  type Child,
  type IconComponent,
  Node,
  type ViewModifiers,
  type ViewNode,
} from '../node';
import type { ColorName, TextContentType } from '../tokens';
import { boxAs, type ControlDraw, type ControlRenderer, defineControl, lastOf, slot } from './draw';
import type { OptionGroupProps, OptionProps } from './inputs-options';

/** Inputs: text fields, toggles, pickers and search. */
export type InputKind =
  | 'textField'
  | 'textEditor'
  | 'field'
  | 'label'
  | 'toggle'
  | 'checkbox'
  | 'radioGroup'
  | 'segmented'
  | 'picker'
  | 'option'
  | 'optionGroup'
  | 'search';

/** The keyboard a text input asks for (React Native's `keyboardType`). */
export type Keyboard = (typeof ENUMS.keyboard)[number];
/** The kind of text it takes, as the web's `inputmode` (React Native's `inputMode`): what keyboard each platform shows. */
export type InputMode = (typeof ENUMS.inputMode)[number];
/** Which letters the keyboard capitalises (`autoCapitalize`). */
export type Autocapitalize = (typeof ENUMS.autocapitalize)[number];
/** What the input holds, for autofill (`autoComplete`). */
export type ContentType = (typeof ENUMS.contentType)[number];
/** The return key's label (`returnKeyType`). */
export type SubmitLabel = (typeof ENUMS.submitLabel)[number];
export type TextareaResize = (typeof ENUMS.textareaResize)[number];
export type LabelSize = (typeof ENUMS.labelSize)[number];
export type RadioStyle = (typeof ENUMS.radioStyle)[number];
export type SegmentedStyle = (typeof ENUMS.segmentedStyle)[number];
export type SearchCollapse = (typeof ENUMS.searchCollapse)[number];

/** A picker's selection: its value (none yet, for a picker with a placeholder) and its setter. */
export type Selection<V extends string> = readonly [value: V | undefined, set: (value: V) => void];

// ── Nodes ────────────────────────────────────────────────────────

interface TextFieldProps {
  readonly text: Binding<string>;
  readonly label: string;
  readonly secure: boolean;
}
interface TextEditorProps {
  readonly text: Binding<string>;
  readonly label: string | undefined;
}
interface FieldProps {
  readonly label: string | undefined;
}
interface LabelProps {
  readonly text: string;
}
interface ToggleProps {
  readonly isOn: Binding<boolean>;
}
interface SearchProps {
  readonly text: Binding<string>;
}

/** The text-input modifiers every text input takes. */
interface TextInputModifiers<Self> {
  /** The keyboard it asks for. */
  keyboard(value: Keyboard): Self;
  /** The kind of text it takes (React Native's `inputMode`, the web's `inputmode`). */
  inputMode(value: InputMode): Self;
  /** The ref of its text input itself (React Native's `TextInput`): to focus it or move its caret. */
  inputRef(value: RefObject<ComponentRef<typeof TextInput> | null>): Self;
  /** React Native's `onSelectionChange`: the input's caret or selection moved. */
  onSelectionChange(value: (event: TextInputSelectionChangeEvent) => void): Self;
  autocapitalize(value: Autocapitalize): Self;
  autocorrect(value: boolean): Self;
  /** Takes the keyboard's focus when it appears. */
  autoFocus(): Self;
  /**
   * Whether it holds the keyboard's focus: focusing or leaving it writes the
   * binding, and setting the binding focuses or blurs it.
   */
  focused(value: Binding<boolean>): Self;
}

/** Bloom `TextFieldInput` in its `TextField` shell. */
export interface TextFieldView
  extends ViewModifiers<TextFieldView>,
    TextInputModifiers<TextFieldView> {
  /** Shown while the field is empty; `null` shows none (not even the label, which Bloom draws in its place otherwise). */
  placeholder(value: string | null): TextFieldView;
  size(value: BloomSize): TextFieldView;
  disabled(value?: boolean): TextFieldView;
  /** Painted as wrong (the error ring) and announced as invalid. */
  invalid(value?: boolean): TextFieldView;
  /** The label sits in the field and floats above the text once there is some. */
  floatingLabel(): TextFieldView;
  /** A `SecureField` the reader can show and hide again. */
  revealable(): TextFieldView;
  /** A glyph before the text. */
  icon(value: IconComponent): TextFieldView;
  /** A glyph after the text (and after a suffix). */
  trailingIcon(value: IconComponent): TextFieldView;
  /** The rest of a suggested text, drawn faintly after what is typed (Bloom's `TextFieldGhost`). */
  completion(value: string): TextFieldView;
  /** Text before the input (a currency, a protocol). */
  prefix(value: string): TextFieldView;
  /** Text after the input (a unit, a domain). */
  suffix(value: string): TextFieldView;
  contentType(value: ContentType): TextFieldView;
  /**
   * iOS: what the text is (React Native's `textContentType`: `URL`,
   * `emailAddress`, `oneTimeCode`…), which its autofill and keyboard offer;
   * `.contentType()` is Android's and the web's `autoComplete`.
   */
  textContentType(value: TextContentType): TextFieldView;
  submitLabel(value: SubmitLabel): TextFieldView;
  /** The return key's action. */
  onSubmit(value: () => void): TextFieldView;
  maxLength(value: number): TextFieldView;
  /** Text over several lines, the field growing with it (React Native's `multiline`). */
  multiline(value?: boolean): TextFieldView;
  /** `false`: the text is shown and selectable but takes no typing (React Native's `editable`). */
  editable(value: boolean): TextFieldView;
}

/** Bloom `Textarea`: text over several lines. */
export interface TextEditorView
  extends ViewModifiers<TextEditorView>,
    TextInputModifiers<TextEditorView> {
  placeholder(value: string): TextEditorView;
  /** The hint under the field. */
  description(value: string): TextEditorView;
  size(value: BloomSize): TextEditorView;
  disabled(value?: boolean): TextEditorView;
  invalid(value?: boolean): TextEditorView;
  required(value?: boolean): TextEditorView;
  /** Its height in lines. */
  rows(value: number): TextEditorView;
  /** Grows with its text, up to `maxRows` lines. */
  autoResize(maxRows?: number): TextEditorView;
  resize(value: TextareaResize): TextEditorView;
  maxLength(value: number): TextEditorView;
  /** The count of characters against `maxLength`. */
  showCount(): TextEditorView;
}

/** Bloom `Field`: a label, its control, a description and an error, associated for assistive technology. */
export interface FieldView extends ViewModifiers<FieldView> {
  description(value: string): FieldView;
  /** The error under the control; the control is announced as invalid. */
  error(value: string | null | undefined): FieldView;
  required(value?: boolean): FieldView;
  disabled(value?: boolean): FieldView;
  /** A field of several controls (chips, two inputs): its label names the group, not one control (Bloom's `multiple`). */
  multiple(value?: boolean): FieldView;
}

/** Bloom `Label`: a form label. */
export interface LabelView extends ViewModifiers<LabelView> {
  size(value: LabelSize): LabelView;
  required(value?: boolean): LabelView;
  disabled(value?: boolean): LabelView;
}

/** Bloom `Switch`. Name it with `.label()`: a switch draws no words. */
export interface ToggleView extends ViewModifiers<ToggleView> {
  size(value: BloomSize): ToggleView;
  tint(value: BloomTone): ToggleView;
  disabled(value?: boolean): ToggleView;
}

/** Bloom `Checkbox`, its label beside the box. */
export interface CheckboxView extends ViewModifiers<CheckboxView> {
  description(value: string): CheckboxView;
  size(value: BloomSize): CheckboxView;
  tint(value: BloomTone): CheckboxView;
  disabled(value?: boolean): CheckboxView;
  /** The state, at full strength, without taking input. */
  readOnly(): CheckboxView;
  /** Neither on nor off: some of what it stands for is. */
  indeterminate(value?: boolean): CheckboxView;
}

/** Bloom `RadioGroup`: one of its options. `.label()` names the group. */
export interface RadioGroupView extends ViewModifiers<RadioGroupView> {
  style(value: RadioStyle): RadioGroupView;
  size(value: BloomSize): RadioGroupView;
  tint(value: BloomTone): RadioGroupView;
  disabled(value?: boolean): RadioGroupView;
}

/** Bloom `SegmentedControl`: one of its options, side by side. `.label()` names it. */
export interface SegmentedView extends ViewModifiers<SegmentedView> {
  style(value: SegmentedStyle): SegmentedView;
  size(value: BloomSize): SegmentedView;
  disabled(value?: boolean): SegmentedView;
  /** It switches what is shown below it: announced as tabs, not as a choice. */
  tabs(): SegmentedView;
}

/** Bloom `Select`: one of its options, from a list it opens. `.label()` names it. */
export interface PickerView extends ViewModifiers<PickerView> {
  /** Shown while nothing is chosen. */
  placeholder(value: string): PickerView;
  /** Whether its list is open: opening or dismissing it writes the binding. */
  presented(value: Binding<boolean>): PickerView;
  size(value: BloomSize): PickerView;
  disabled(value?: boolean): PickerView;
}

/** One option of a `RadioGroup`, a `Segmented` or a `Picker`. */
export interface OptionView<V extends string = string> extends ViewNode {
  /** Keys the view among its siblings (a list's item, a branch): its identity. */
  id(value: string | number): OptionView<V>;
  /** A line under the label (a radio option's). */
  description(value: string): OptionView<V>;
  disabled(value?: boolean): OptionView<V>;
  testID(value: string): OptionView<V>;
  /** A mark before the label in a picker's row, and in its trigger while it is the one chosen. */
  leadingView(...value: Child[]): OptionView<V>;
  /** A swatch radio's colour (`RadioGroup(...).style('swatch')`). */
  tint(value: ColorName): OptionView<V>;
  /** The chosen swatch's centre dot, readable on its colour (white by default). */
  foreground(value: ColorName): OptionView<V>;
}
/** A picker's options under a heading (Bloom's `SelectGroup` and `SelectLabel`). */
export type OptionGroupView<V extends string = string> = ViewNode & {
  readonly __options?: V;
  /** Keys the view among its siblings (a list's item, a branch): its identity. */
  id(value: string | number): OptionGroupView<V>;
};
export type OptionChild<V extends string> =
  | OptionView<V>
  | OptionGroupView<V>
  | false
  | null
  | undefined
  | readonly OptionChild<V>[];

/** Bloom `Search`: a search field, or a button that opens one. */
export interface SearchView extends ViewModifiers<SearchView>, TextInputModifiers<SearchView> {
  placeholder(value: string): SearchView;
  size(value: BloomSize): SearchView;
  disabled(value?: boolean): SearchView;
  /** A button that opens the field (`'auto'`: a field where there is room). */
  collapsible(value?: SearchCollapse): SearchView;
  /** Whether a collapsible search is open. */
  presented(value: Binding<boolean>): SearchView;
  /** Filters drawn as tokens before the text; removing one takes it out. */
  tokens(value: Binding<readonly SearchToken[]>): SearchView;
  submitLabel(value: SubmitLabel): SearchView;
  onSubmit(value: () => void): SearchView;
  /** Called when the clear button is pressed: the screen empties its text (and, with tokens, its tokens). */
  onClearText(value: () => void): SearchView;
  /** The collapsed search's button: a `Button`'s style, tint, size and test id (Search owns its glyph and name). */
  trigger(value: ButtonView): SearchView;
  /** An action at the field's end (a voice search). */
  trailing(...value: Child[]): SearchView;
  /** The most characters the field takes (React Native's `maxLength`). */
  maxLength(value: number): SearchView;
  /**
   * `false`: the text is shown but takes no typing (React Native's
   * `editable`), as a search that is full; `.disabled()` is Bloom's disabled look.
   */
  editable(value: boolean): SearchView;
}

const NO_CHILDREN: readonly Child[] = [];

/** A one-line text input: Bloom's `TextFieldInput` in its `TextField` shell. `label` names it. */
export function TextField(text: Binding<string>, label: string): TextFieldView {
  defineControl('textField', textField);
  return new Node(
    'textField',
    { text, label, secure: false } satisfies TextFieldProps,
    NO_CHILDREN,
  );
}

/** A text input whose text is hidden (`secureTextEntry`); `.revealable()` lets the reader show it. */
export function SecureField(text: Binding<string>, label: string): TextFieldView {
  defineControl('textField', textField);
  return new Node('textField', { text, label, secure: true } satisfies TextFieldProps, NO_CHILDREN);
}

/** Text over several lines: Bloom's `Textarea`, with its label above when given. */
export function TextEditor(text: Binding<string>, label?: string): TextEditorView {
  defineControl('textEditor', textEditor);
  return new Node('textEditor', { text, label } satisfies TextEditorProps, NO_CHILDREN);
}

/** Bloom `Field`: `label` above its control, a description and an error below. */
export function Field(label: string | undefined, ...content: Child[]): FieldView {
  defineControl('field', field);
  return new Node('field', { label } satisfies FieldProps, content);
}

/** Bloom `Label`: a form label. */
export function Label(text: string): LabelView {
  defineControl('label', label);
  return new Node('label', { text } satisfies LabelProps, NO_CHILDREN);
}

/** An on/off switch: Bloom's `Switch`. */
export function Toggle(isOn: Binding<boolean>): ToggleView {
  defineControl('toggle', toggle);
  return new Node('toggle', { isOn } satisfies ToggleProps, NO_CHILDREN);
}

/** One choice of a picker: its value and what it says. */
export function Option<V extends string>(value: V, label: string): OptionView<V> {
  return new Node('option', { value, label } satisfies OptionProps, NO_CHILDREN);
}

/** Options under `label` in a picker's list. */
export function OptionGroup<V extends string>(
  label: string,
  ...options: OptionChild<V>[]
): OptionGroupView<V> {
  return new Node('optionGroup', { label } satisfies OptionGroupProps, options as Child[]);
}

/** Bloom `Search`: a search field over `text`. */
export function Search(text: Binding<string>): SearchView {
  defineControl('search', search);
  return new Node('search', { text } satisfies SearchProps, NO_CHILDREN);
}

// Each family below draws one Bloom component family: a constructor and its renderer in a module
// of their own, re-exported here, so a bundle that tree-shakes drops a family it never calls (its
// module, and the Bloom family it draws, with it). A renderer here keeps its Bloom import alive
// while the tree shaker runs, whatever the minifier drops after.
export { Checkbox } from './inputs-checkbox';
export { RadioGroup } from './inputs-radio';
export { Segmented } from './inputs-segmented';
export { Picker } from './inputs-picker';

// ── Rendering ────────────────────────────────────────────────────

/** The props an input's focus binding gives it: its ref, and handlers that write the binding. */
interface FocusProps {
  readonly ref: RefObject<ComponentRef<typeof TextInput> | null>;
  readonly onFocus: () => void;
  readonly onBlur: () => void;
}

/**
 * An input whose focus is a binding: focusing or leaving it writes the binding,
 * and a change of the binding focuses or blurs the input. Draws only the input.
 */
function FocusBound({
  focused: [isFocused, setFocused],
  inputRef,
  draw,
}: {
  focused: Binding<boolean>;
  /** The app's own ref of the input (`.inputRef()`), which the binding then reads too. */
  inputRef: RefObject<ComponentRef<typeof TextInput> | null> | undefined;
  draw: (focus: FocusProps) => ReactElement;
}): ReactElement {
  const own = useRef<ComponentRef<typeof TextInput>>(null);
  const ref = inputRef ?? own;
  useEffect(() => {
    const input = ref.current;
    if (input === null || input.isFocused() === isFocused) return;
    if (isFocused) input.focus();
    else input.blur();
  }, [isFocused]);
  return draw({ ref, onFocus: () => setFocused(true), onBlur: () => setFocused(false) });
}

/** `draw` with the input's focus bound when the node has `.focused()`, as it is otherwise. */
function withFocus(
  d: ControlDraw,
  draw: (focus: Partial<FocusProps>) => ReactElement,
): ReactElement {
  const focused = d.own('focused')?.value;
  const inputRef = d.own('inputRef')?.value;
  if (focused === undefined) return draw(inputRef === undefined ? {} : { ref: inputRef });
  return createElement(FocusBound, { key: d.key, focused, inputRef, draw });
}

/**
 * The text-input props the language's modifiers set, as React Native names
 * them; only those set, so a component's own defaults (Search's) stay.
 */
function textInputProps(d: ControlDraw): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  for (const [kind, prop] of TEXT_INPUT_PROPS) {
    const modifier = d.own(kind);
    if (modifier !== undefined) props[prop] = kind === 'autoFocus' ? true : modifier.value;
  }
  return props;
}
const TEXT_INPUT_PROPS = [
  ['keyboard', 'keyboardType'],
  ['inputMode', 'inputMode'],
  ['onSelectionChange', 'onSelectionChange'],
  ['autocapitalize', 'autoCapitalize'],
  ['autocorrect', 'autoCorrect'],
  ['contentType', 'autoComplete'],
  ['textContentType', 'textContentType'],
  ['submitLabel', 'returnKeyType'],
  ['onSubmit', 'onSubmitEditing'],
  ['autoFocus', 'autoFocus'],
  ['maxLength', 'maxLength'],
  ['multiline', 'multiline'],
  ['editable', 'editable'],
] as const;

const textField: ControlRenderer = (d) => {
  const { text, label, secure } = d.node.props as TextFieldProps;
  const size = d.own('size')?.value as BloomSize | undefined;
  const invalid = d.own('invalid')?.value;
  const disabled = d.own('disabled')?.value;
  const icon = d.own('icon')?.value as IconComponent | undefined;
  const trailingIcon = d.own('trailingIcon')?.value;
  const prefix = d.own('prefix')?.value as string | undefined;
  const suffix = d.own('suffix')?.value as string | undefined;
  const completion = d.own('completion')?.value;
  // The shell is what an app writes around the input; a bare `TextFieldInput`
  // draws the same shell itself. The box is the shell's.
  return withFocus(d, ({ ref, onFocus, onBlur }) =>
    d.component(
      BloomTextField,
      { key: d.key, size, invalid, disabled },
      icon === undefined ? null : <TextFieldIcon icon={icon} />,
      prefix === undefined ? null : <TextFieldPrefix label={prefix}>{prefix}</TextFieldPrefix>,
      completion === undefined ? null : (
        <TextFieldGhost value={completion}>{text[0]}</TextFieldGhost>
      ),
      <TextFieldInput
        inputRef={ref}
        onFocus={onFocus}
        onBlur={onBlur}
        label={label}
        value={text[0]}
        onValueChange={text[1]}
        placeholder={d.own('placeholder')?.value}
        invalid={invalid}
        disabled={disabled}
        floatingLabel={d.own('floatingLabel') === undefined ? undefined : true}
        secureTextEntry={secure ? true : undefined}
        revealable={d.own('revealable') === undefined ? undefined : true}
        accessibilityHint={d.hint}
        testID={d.testID}
        {...textInputProps(d)}
      />,
      suffix === undefined ? null : <TextFieldSuffix label={suffix}>{suffix}</TextFieldSuffix>,
      trailingIcon === undefined ? null : <TextFieldIcon icon={trailingIcon} position="trailing" />,
    ),
  );
};

const textEditor: ControlRenderer = (d) => {
  const { text, label } = d.node.props as TextEditorProps;
  return withFocus(d, ({ ref, onFocus, onBlur }) =>
    d.component(Textarea, {
      key: d.key,
      inputRef: ref,
      onFocus,
      onBlur,
      label,
      value: text[0],
      onValueChange: text[1],
      placeholder: d.own('placeholder')?.value,
      hint: d.own('description')?.value,
      size: d.own('size')?.value,
      disabled: d.own('disabled')?.value,
      invalid: d.own('invalid')?.value,
      required: d.own('required')?.value,
      rows: d.own('rows')?.value,
      autoResize: d.own('autoResize') === undefined ? undefined : true,
      maxRows: d.own('autoResize')?.value,
      resize: d.own('resize')?.value,
      showCount: d.own('showCount') === undefined ? undefined : true,
      accessibilityLabel: d.label,
      accessibilityHint: d.hint,
      testID: d.testID,
      ...textInputProps(d),
    }),
  );
};

const field: ControlRenderer = (d) =>
  d.component(
    BloomField,
    {
      key: d.key,
      label: (d.node.props as FieldProps).label,
      description: d.own('description')?.value,
      error: d.own('error')?.value,
      required: d.own('required')?.value,
      disabled: d.own('disabled')?.value,
      multiple: d.own('multiple')?.value,
      testID: d.testID,
    },
    ...d.children(d.node.children),
  );

const label: ControlRenderer = (d) =>
  d.component(
    BloomLabel,
    {
      key: d.key,
      size: d.own('size')?.value,
      required: d.own('required')?.value,
      disabled: d.own('disabled')?.value,
      testID: d.testID,
    },
    (d.node.props as LabelProps).text,
  );

const toggle: ControlRenderer = (d) => {
  const [checked, setChecked] = (d.node.props as ToggleProps).isOn;
  return d.component(Switch, {
    key: d.key,
    checked,
    onCheckedChange: setChecked,
    size: d.own('size')?.value,
    tone: d.own('tint')?.value,
    disabled: d.own('disabled')?.value,
    accessibilityLabel: d.label,
    testID: d.testID,
  });
};

const search: ControlRenderer = (d) => {
  const [value, setValue] = (d.node.props as SearchProps).text;
  const collapsible = d.own('collapsible');
  const presented = d.own('presented')?.value;
  const tokens = d.own('tokens')?.value;
  const trigger = d.own('trigger')?.value;
  // Search's box is its outer view (`containerStyle`); its `style` is the input's.
  return withFocus(d, ({ ref, onFocus, onBlur }) =>
    d.component(boxAs(BloomSearch, 'containerStyle'), {
      key: d.key,
      ref,
      onFocus,
      onBlur,
      value,
      onValueChange: setValue,
      label: d.label,
      placeholder: d.own('placeholder')?.value,
      size: d.own('size')?.value as BloomSize | undefined,
      disabled: d.own('disabled')?.value,
      presentation:
        collapsible === undefined || collapsible.value === false
          ? undefined
          : collapsible.value === true
            ? 'collapsible'
            : collapsible.value,
      open: presented?.[0],
      onOpenChange: presented?.[1],
      tokens: tokens?.[0],
      onRemoveToken:
        tokens === undefined
          ? undefined
          : (key: string) => tokens[1](tokens[0].filter((token) => token.key !== key)),
      onClearText: d.own('onClearText')?.value,
      triggerProps: trigger === undefined ? undefined : triggerProps(trigger),
      trailing: slot(d, d.own('trailing')?.value),
      testID: d.testID,
      ...textInputProps(d),
    }),
  );
};

/** A collapsed search's button, read from a `Button` node: its look and test id. */
function triggerProps(button: ViewNode): Record<string, unknown> {
  const node = button as Node;
  return {
    appearance: lastOf(node, 'style')?.value,
    tone: lastOf(node, 'tint')?.value,
    size: lastOf(node, 'size')?.value,
    testID: lastOf(node, 'testID')?.value,
  };
}
