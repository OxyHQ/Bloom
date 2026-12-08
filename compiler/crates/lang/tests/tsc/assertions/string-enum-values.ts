// The declarations of a String-raw enum (`fixtures/emit/string_enum_values`) as a TS importer
// reads them: its value of the same name, and `allCases`' literal tuple, still a
// `readonly FeedCategory[]`.
import { FeedCategory, FeedCategory$$allCases, Mode } from '../out/string_enum_values.bloom';

export const every: readonly FeedCategory[] = FeedCategory$$allCases;
export const first: 'public' = FeedCategory$$allCases[0];
export const open: FeedCategory = FeedCategory.PUBLIC;
export const listOnly: 'list-only' = FeedCategory.listOnly;
export const fast: Mode = Mode.fast;
// @ts-expect-error: the tuple is read-only.
FeedCategory$$allCases.push('public');
