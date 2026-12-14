// Who hears the preferred locale change, where nothing draws (a library on Node, a test): no one. The web reads the DOM
// runtime's signal instead (`locale-signal.web.ts`), so every binding that localized a string or formatted a date draws again.

/** Reads the preferred locale where a renderer tracks reads: here, nothing does. */
export function trackLocale(): void {}

/** The preferred locale is now `identifier`, or its strings arrived: here, no one is told. */
export function localeChanged(_identifier: string): void {}

/** The catalogs' lookup, for a renderer's own controls (the web's, `locale-signal.web.ts`): here there are none. */
export function provideCatalogLookup(
  _lookup: (
    key: string,
    args: Readonly<Record<string, string>>,
    count: number | undefined,
    locale?: string,
    defaultValue?: string,
  ) => string,
): void {}
