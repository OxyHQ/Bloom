import { useChoiceSpaceKey } from '../hooks/use-choice-space-key';
import { useControllableState } from '../hooks/use-controllable-state';
import { useBloomAppearance } from '../appearance';
import { resolveBloomColors } from '../appearance/colors';
import React, { memo, useCallback, useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { interactiveWebCss, useInteractiveWebCss } from '../styles/interactive-web-css';
import type { WebCssStyle } from '../styles/web-view-style';
import { useInteractionState } from '../hooks/use-interaction-state';
import {
  CHECKBOX_GLYPH_CSS,
  CHECKBOX_GLYPH_STYLE_ID,
  CHECKBOX_SIZE_CONFIG,
  CheckboxGlyph,
  checkboxLabelLineHeight,
  resolveCheckboxPaint,
} from './shared';
import { useFieldMembership } from '../field/membership';
import type { CheckboxProps } from './types';
import { IS_WEB } from '../styles/platform';
import { useHitTarget } from '../styles/hit-target';
import { useRingOffsetStyle } from '../styles/surface-levels';
import { webDataSet } from '../styles/web-data';
import { borderRadius } from '../styles/tokens';

/**
 * The checkbox. Colours are Bloom's theme run through the shared recipe
 * (`button/shared.ts` ramps). The box itself is `CheckboxGlyph` (`./shared`),
 * shared with `CheckboxCard`.
 *
 *              small           medium        large
 *   box        14              16            20
 *   label      body-2-medium   body-medium   headline-medium
 *   gap        6               8             8
 *
 * `large` extends the ramp beyond the standard two sizes.
 *
 * Hover lightens the box (border, or the gradient when marked); disabled dims
 * the BOX only — the label stays at full strength; keyboard focus rings the box.
 * The check draws itself in over 200ms, skipped under reduced motion. No press
 * scale.
 */

/**
 * The label's column beside the box: its own width, shrinking to what the row leaves (and then
 * wrapping), never growing.
 */
const LABEL_STYLE = { flexShrink: 1, minWidth: 0 } as const;

/** Space between the label and the description under it. */
const DESCRIPTION_GAP = 2;

// The row's reset. The focus ring and the box's motion live in the glyph's
// sheet (`./shared`), which `CheckboxCard` adopts too.
const STYLE_ID = 'bloom-checkbox-web-css';
const ROW = '[data-bloom-checkbox]';

const BLOOM_CHECKBOX_CSS = interactiveWebCss({
  selector: ROW,
  varPrefix: 'bloom-checkbox',
  // Puts the LAYOUT half of the shared reset back. That reset is written for a
  // raw `<button>`, and an adopted stylesheet applies after the document's own,
  // so left alone its `display: inline-flex` / `align-items: center` would win
  // over react-native-web's `View` classes and re-align the row.
  base: `
    display: flex;
    align-items: flex-start;
    justify-content: flex-start;
    box-sizing: border-box;
  `,
  transition: 'none',
  hover: { declarations: 'opacity: 1;' },
  outlineOffset: 2,
  extraRules: `${ROW}:disabled,
${ROW}[aria-disabled="true"] {
  opacity: 1;
  cursor: not-allowed;
}
${ROW}:focus-visible {
  outline: none;
}`,
});

const CheckboxComponent: React.FC<CheckboxProps> = (props) => {
  const {
    checked: checkedProp,
    defaultChecked = false,
    onCheckedChange,
    renderIndicator,
    label,
    labelContent,
    description,
    size: sizeProp,
    disabled = false,
    readOnly = false,
    indeterminate = false,
    tone: toneProp,
    style,
    labelStyle,
    accessibilityLabel,
    nativeID,
    testID,
  } = props;
  const [checked, setChecked] = useControllableState({
    value: checkedProp ?? false,
    controlled: Object.prototype.hasOwnProperty.call(props, 'checked'),
    defaultValue: defaultChecked,
    onChange: onCheckedChange,
  });
  const theme = useTheme();
  // The label is ADJACENT — the words beside the box ARE the control, so they
  // name it and a `Field` around it only supplies what is missing. `disabled`
  // is the other direction: the field's constrains, so it is OR-ed in.
  const field = useFieldMembership({
    accessibilityLabel,
    label,
    labelPlacement: 'adjacent',
    disabled,
    nativeID,
  });
  const isDisabled = field.disabled;
  const { size: scopedSize, tone } = useBloomAppearance(
    { size: sizeProp, tone: toneProp },
    { size: 'md', tone: 'accent' },
  );
  const size = scopedSize;
  const { background: color, foreground } = resolveBloomColors(theme.colors, tone, 'solid');
  useInteractiveWebCss(STYLE_ID, BLOOM_CHECKBOX_CSS);
  useInteractiveWebCss(CHECKBOX_GLYPH_STYLE_ID, CHECKBOX_GLYPH_CSS);
  const { state: hovered, onIn: onHoverIn, onOut: onHoverOut } = useInteractionState();
  // Native has no hover, so a held press borrows the hover paint — the
  // only other state the design defines. No press scale.
  const { state: pressed, onIn: onPressIn, onOut: onPressOut } = useInteractionState();
  const sizeConfig = CHECKBOX_SIZE_CONFIG[size];
  const paint = useMemo(
    () => resolveCheckboxPaint(theme, color, foreground),
    [theme, color, foreground],
  );
  const highlighted = !isDisabled && (hovered || pressed);
  const ringOffset = useRingOffsetStyle();

  const handlePress = useCallback(() => {
    if (!isDisabled && !readOnly) {
      setChecked(!checked);
    }
  }, [checked, isDisabled, readOnly, setChecked]);

  const hasLabel = labelContent != null || Boolean(label);
  const hasText = hasLabel || Boolean(description);

  const rowStyle = useMemo(
    (): WebCssStyle => ({
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: sizeConfig.gap,
      // Disabled dims the BOX only; the inline value also outranks
      // the shared recipe's `[aria-disabled] { opacity: .5 }`.
      opacity: 1,
    }),
    [sizeConfig],
  );

  // One hit-area rule (`styles/hit-target`): the box reaches 44 (48 on Android) under a finger, and
  // 24 under a pointer.
  const hitTarget = useHitTarget({ width: sizeConfig.box, height: sizeConfig.box });

  const spaceKey = useChoiceSpaceKey(isDisabled || readOnly, handlePress);

  const body = (
    <>
      {renderIndicator ? (
        <View
          {...webDataSet({ bloomCheckboxRing: '' })}
          style={
            {
              borderRadius: borderRadius.full,
              '--bloom-checkbox-ring': paint.ring,
              ...ringOffset,
            } as WebCssStyle
          }
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          {renderIndicator({ checked, disabled: isDisabled })}
        </View>
      ) : (
        <CheckboxGlyph
          size={size}
          checked={checked}
          indeterminate={indeterminate}
          disabled={isDisabled}
          highlighted={highlighted && !readOnly}
          paint={paint}
          // Centre the box on the label's first line box.
          marginTop={hasText ? (checkboxLabelLineHeight(size) - sizeConfig.box) / 2 : 0}
        />
      )}

      {/* The label as wide as its words, at most what is left: a control beside others in a
          row (a settings row's name, its menu) keeps theirs. `flex: 1` grew it to the whole
          row on a native layout, which sizes a row's child to the space it is offered. */}
      {hasText && (
        <View style={LABEL_STYLE}>
          {labelContent != null ? (
            <View
              pointerEvents="none"
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {labelContent}
            </View>
          ) : (
            label && (
              <Text variant={sizeConfig.label} style={[{ color: paint.text }, labelStyle]}>
                {label}
              </Text>
            )
          )}
          {description && (
            <Text
              variant={sizeConfig.description}
              style={{ color: paint.description, marginTop: hasLabel ? DESCRIPTION_GAP : 0 }}
            >
              {description}
            </Text>
          )}
        </View>
      )}
    </>
  );

  if (readOnly) {
    // A presentation, not a control: a `View`, so there is no press, hover or
    // tab stop to suppress, and nothing dims it. It still IS a checkbox to
    // assistive technology, with its state and `aria-readonly` (ARIA 1.2
    // allows it on `checkbox`); `accessible` keeps the box and its label one
    // element on native, as the pressable row is. `tabIndex={-1}` because
    // react-native-web gives every `checkbox` role a tab stop, and a published
    // page of checkmarks is read, not tabbed through.
    return (
      <View
        style={[rowStyle, style]}
        accessible
        tabIndex={-1}
        role="checkbox"
        accessibilityRole="checkbox"
        aria-checked={indeterminate ? 'mixed' : checked}
        aria-readonly
        aria-disabled={isDisabled || undefined}
        nativeID={field.nativeID}
        aria-describedby={field.describedBy}
        accessibilityHint={field.accessibilityHint}
        accessibilityLabel={field.accessibilityLabel}
        testID={testID}
      >
        {body}
      </View>
    );
  }

  return (
    <Pressable
      {...spaceKey}
      // The DOM hooks the adopted sheets hang off. Through `dataSet`, because
      // react-native-web drops any prop outside its own fixed list — a literal
      // `'data-bloom-checkbox'` prop never reaches the DOM. See the longer note
      // in `chip/Chip.tsx`, where this was measured.
      // biome-ignore format: keeps `as Record<string, unknown>` on one line for the line-based cast census in classname-interop.test.ts
      {...(IS_WEB
        ? ({ dataSet: { bloomCheckbox: '', bloomCheckboxFocusable: '', ...hitTarget.dataSet } } as Record<string, unknown>)
        : {})}
      style={[rowStyle, hitTarget.style, style]}
      onPress={handlePress}
      onPressIn={isDisabled ? undefined : onPressIn}
      onPressOut={isDisabled ? undefined : onPressOut}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      disabled={isDisabled}
      nativeID={field.nativeID}
      aria-describedby={field.describedBy}
      accessibilityHint={field.accessibilityHint}
      aria-invalid={field.invalid || undefined}
      accessibilityRole="checkbox"
      // `aria-checked`, not `accessibilityState`: react-native-web's
      // `createDOMProps` never reads `accessibilityState`, so a checkbox that
      // set only that announced no state at all on web — the box was drawn
      // checked while assistive tech saw an unchecked control. React Native's
      // `Pressable` folds `aria-checked` back into `accessibilityState`, so
      // this one prop is the spelling both platforms honour. `disabled`
      // travels on the `disabled` prop above, which both platforms map.
      aria-checked={indeterminate ? 'mixed' : checked}
      accessibilityLabel={field.accessibilityLabel}
      hitSlop={hitTarget.hitSlop}
      testID={testID}
    >
      {body}
    </Pressable>
  );
};

export const Checkbox = memo(CheckboxComponent);
Checkbox.displayName = 'Checkbox';
