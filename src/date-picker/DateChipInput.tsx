import React, { useEffect, useMemo, useState } from 'react';
import { Platform, TextInput, type TextStyle } from 'react-native';

import { MENU_FONT_FAMILY } from '../floating/menu-type';
import { useIsRtl } from '../hooks/use-is-rtl';
import { LEFT_TO_RIGHT_VALUE_IN_RTL } from '../styles/left-to-right-value';
import type { WebCssStyle } from '../styles/web-view-style';
import { TYPE_SCALE } from '../typography';

import { chipOrder, formatChipDate, maskChipDraft, parseChipDate } from './calendar-grid';
import type { CalendarPalette } from './palette';

/**
 * An editable date chip, `DD/MM/YYYY` in the locale's field order
 * (`MM/DD/YYYY` in en-US, `YYYY/MM/DD` in ja): 104 wide, 38 tall (8px inset around a
 * 14/20 line, 1px border), radius 10, shadow-xs, border darkening on focus.
 *
 * Keeps its own draft while typing; commits on blur or submit, and reverts to
 * the last valid day when the draft does not parse. The keyboard is the number
 * pad, which has no `/`: typing inserts the separators as each field fills
 * (`maskChipDraft`), and eight bare digits parse too. Focus selects the whole
 * date, so the first digit typed starts a new one: a tap would otherwise put
 * the caret mid-text, where digits go in unmasked and the date cannot parse.
 */
/** `transition-colors duration-100 ease-out` on the border. Web only. */
const CHIP_TRANSITION: WebCssStyle | null =
  Platform.OS === 'web'
    ? {
        transitionProperty: 'border-color',
        transitionDuration: '100ms',
        transitionTimingFunction: 'ease-out',
      }
    : null;

export function DateChipInput({
  date,
  label,
  onCommit,
  palette,
  locale,
  testID,
}: {
  date: Date;
  label: string;
  onCommit: (date: Date) => void;
  palette: CalendarPalette;
  /** The locale whose field order the chip writes and reads. */
  locale?: string;
  testID?: string;
}) {
  const order = useMemo(() => chipOrder(locale), [locale]);
  const formatted = formatChipDate(date, order);
  const [text, setText] = useState(formatted);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    setText(formatted);
  }, [formatted]);

  const commit = () => {
    const parsed = parseChipDate(text, order);
    if (parsed) onCommit(parsed);
    else setText(formatted);
  };

  const rtl = useIsRtl();
  const style: TextStyle = {
    width: 104,
    height: 38,
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 8,
    paddingBottom: 8,
    borderWidth: 1,
    borderRadius: 10,
    borderColor: focused ? palette.chipBorderFocused : palette.chipBorder,
    backgroundColor: palette.panel,
    boxShadow: palette.shadowXs,
    color: palette.text,
    // `text-body-medium` in Inter — a `TextInput` does not inherit the face.
    ...TYPE_SCALE['body-medium'],
    ...MENU_FONT_FAMILY,
    // `outline-none`: the border change is the focus indicator.
    outlineWidth: 0,
    // `DD/MM/YYYY`.
    ...(rtl ? LEFT_TO_RIGHT_VALUE_IN_RTL : null),
  };

  return (
    <TextInput
      value={text}
      onChangeText={(next) => setText((previous) => maskChipDraft(previous, next, order))}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        commit();
      }}
      onSubmitEditing={commit}
      onKeyPress={(event) => {
        if (event.nativeEvent.key === 'Escape') setText(formatted);
      }}
      inputMode="numeric"
      selectTextOnFocus
      accessibilityLabel={label}
      style={[CHIP_TRANSITION, style]}
      testID={testID}
    />
  );
}
