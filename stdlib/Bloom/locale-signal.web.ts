// The web's: the preferred locale is the DOM runtime's one signal (`runtime/web/src/locale.ts`). `localize` and
// `preferredLocale` read it, so a binding that localized a string or formatted a date, in a view or in a helper it called,
// draws again when `Locale.prefer` changes the locale or its catalog arrives; the page's `<html lang>` and `dir` follow it.

export { localeChanged, localeRead as trackLocale } from '@oxy.so/bloom-language/dom';
